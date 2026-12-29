import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export async function openDatabase(root, dataPath, connectionString) {
  if (!connectionString) {
    mkdirSync(dataPath, { recursive: true });
    const sqlite = new DatabaseSync(resolve(dataPath, 'workspace.sqlite'));
    sqlite.exec(readFileSync(resolve(root, 'sql/sqlite.sql'), 'utf8'));
    return {
      query(statement, ...parameters) {
        const sql = statement.replaceAll('promoter_workspace.', '');
        const prepared = sqlite.prepare(sql);
        if (/^\s*(SELECT|WITH)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) {
          return prepared.all(...parameters);
        }
        prepared.run(...parameters);
        return [];
      },
      async transaction(task) {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const result = await task(this.query);
          sqlite.exec('COMMIT');
          return result;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      },
    };
  }

  const { Pool } = await import('pg');
  const url = new URL(connectionString);
  for (const argument of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl']) {
    url.searchParams.delete(argument);
  }
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  const certificate = process.env.DATABASE_SSL_CA;
  const pool = new Pool({
    connectionString: url.toString(),
    ssl: isLoopback ? false : (certificate ? { rejectUnauthorized: true, ca: certificate } : { rejectUnauthorized: false }),
    max: 4,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 15_000,
  });
  pool.on('error', error => console.error('Database connection ended:', error.code || error.name));
  const initialize = await pool.connect();
  try {
    await initialize.query('BEGIN');
    await initialize.query('SELECT pg_advisory_xact_lock(46823101)');
    await initialize.query(readFileSync(resolve(root, 'sql/postgres.sql'), 'utf8'));
    await initialize.query('COMMIT');
  } catch (error) {
    await initialize.query('ROLLBACK');
    throw error;
  } finally {
    initialize.release();
  }

  function queryWith(client) {
    return async (statement, ...parameters) => {
      let index = 0;
      const { rows } = await client.query(statement.replace(/\?/g, () => '$' + ++index), parameters);
      return rows;
    };
  }

  return {
    query: queryWith(pool),
    async transaction(task) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await task(queryWith(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
