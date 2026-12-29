import { createServer } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './database.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(process.env.PLATFORM_DATA || resolve(root, 'data'));
const port = Number(process.env.PORT || 8787);
const databaseUrl = process.env.DATABASE_URL;
if (process.env.PLATFORM_REQUIRE_DATABASE === '1' && !databaseUrl) {
  throw new Error('DATABASE_URL is required for this deployment.');
}
const database = await openDatabase(root, dataPath, databaseUrl);

const permissionKeys = ['ledger', 'announcements', 'library', 'support'];
const sessionLifetime = 8 * 60 * 60 * 1000;
const maxLoginWindow = 15 * 60 * 1000;
const attempts = new Map();
const cookieName = 'promoter_session';
const validUsername = /^[\p{L}\p{N}_.-]{3,48}$/u;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const digest = scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${digest.toString('hex')}`;
}

function matchesPassword(password, stored) {
  const [salt, digest] = stored.split(':');
  const actual = scryptSync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(digest, 'hex'));
}

const dummyHash = hashPassword(randomBytes(32));

function usernameValue(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
}

function requireNewPassword(value) {
  if (typeof value !== 'string' || value.length < 10 || value.length > 128) {
    throw new HttpError(400, '密码需要 10 至 128 个字符。');
  }
  return value;
}

function promoterDetails(input) {
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  if (!displayName || displayName.length > 60) throw new HttpError(400, '请输入 1 至 60 个字符的显示名称。');
  if (!Array.isArray(input.permissions) || input.permissions.some(permission => !permissionKeys.includes(permission))) {
    throw new HttpError(400, '请检查功能权限。');
  }
  return { displayName, permissions: permissionKeys.filter(permission => input.permissions.includes(permission)) };
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    permissions: JSON.parse(user.permissions),
    status: user.status,
    createdAt: user.created_at,
  };
}

const usersTable = 'promoter_workspace.users';
const sessionsTable = 'promoter_workspace.sessions';
const newUser = `
  INSERT INTO promoter_workspace.users (username, display_name, password_hash, role, permissions)
  VALUES (?, ?, ?, ?, ?) ON CONFLICT (username) DO NOTHING RETURNING *
`;
const byName = async username => (await database.query(`SELECT * FROM ${usersTable} WHERE username = ?`, username))[0];
const promoterById = async id => (await database.query(`SELECT * FROM ${usersTable}
  WHERE id = ? AND role = 'promoter' AND status <> 'deleted'`, id))[0];

if (!(await database.query(`SELECT id FROM ${usersTable} WHERE role = 'admin' LIMIT 1`)).length) {
  const password = process.env.PLATFORM_ADMIN_PASSWORD || randomBytes(15).toString('base64url');
  requireNewPassword(password);
  const [created] = await database.query(newUser, 'admin', '平台管理员', hashPassword(password), 'admin', '[]');
  if (created) {
    console.log('首次启动管理员账号：admin');
    if (!process.env.PLATFORM_ADMIN_PASSWORD) console.log(`首次启动管理员密码：${password}`);
  }
}
if (process.env.PLATFORM_RESET_ADMIN_PASSWORD === '1' && process.env.PLATFORM_ADMIN_PASSWORD) {
  const [admin] = await database.query(`SELECT id FROM ${usersTable} WHERE role = 'admin' LIMIT 1`);
  if (admin) {
    await database.query(`UPDATE ${usersTable} SET password_hash = ?, status = 'active' WHERE id = ?`,
      hashPassword(process.env.PLATFORM_ADMIN_PASSWORD), admin.id);
    await database.query(`DELETE FROM ${sessionsTable} WHERE user_id = ?`, admin.id);
    console.log('管理员开发密码已重置。');
  }
}

const demoMode = process.env.PLATFORM_DEMO === '1';
if (demoMode && !await byName('demo')) {
  const password = process.env.PLATFORM_DEMO_PASSWORD || randomBytes(15).toString('base64url');
  requireNewPassword(password);
  const added = await database.transaction(async query => {
    const [user] = await query(newUser, 'demo', '演示推广员', hashPassword(password), 'promoter', JSON.stringify(permissionKeys));
    if (!user) return false;
    const time = Date.now();
    const examples = [
      ['A-903-01', '903', '官方系统 A', '提现本金', '尾号 1042', 'received', 15000, 2],
      ['A-903-02', '903', '官方系统 A', '提现本金', '尾号 2087', 'received', 15000, 2],
      ['B-903-01', '903', '官方系统 B', '推广佣金', '佣金账户', 'pending', 3000, 2],
      ['B-901-01', '901', '官方系统 B', '推广佣金', '尾号 1042', 'received', 4500, 6],
      ['A-897-01', '897', '官方系统 A', '提现本金', '尾号 1042', 'received', 18000, 20],
    ];
    for (const [official, business, source, category, account, status, amount, hours] of examples) {
      await query(`INSERT INTO promoter_workspace.ledger
        (user_id, official_id, business_id, source, category, account, status, amount, currency, happened_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'BRL', ?)`, user.id, official, business, source, category, account,
        status, amount, new Date(time - hours * 60 * 60 * 1000).toISOString());
    }
    await query('INSERT INTO promoter_workspace.announcements (title, body, published_at) VALUES (?, ?, ?)',
      '工作台试用说明', '试用期间可用演示账号查看逐笔流水，以及同一业务单下的到账和待到账明细。', new Date().toISOString());
    return true;
  });
  if (added) {
    console.log('演示推广员账号：demo');
    if (!process.env.PLATFORM_DEMO_PASSWORD) console.log(`演示推广员密码：${password}`);
  }
}

const librarySeed = [
  ['工作台使用指南', '了解首页、流水、公告和客服入口的使用方法。', 'material', '2026-12-28T00:00:00.000Z', null, 1],
  ['如何查看一笔流水', '从官方流水号、业务单号和到账状态定位一笔记录。', 'link', '2026-12-27T00:00:00.000Z', null, 1],
  ['银行与商店配置流程', '提交配置表单前需要准备的资料和办理步骤。', 'file', '2026-12-26T00:00:00.000Z', null, 2],
  ['异常流水处理说明', '金额不符、未到账和重复记录的处理入口。', 'material', '2026-12-25T00:00:00.000Z', null, 1],
  ['推广员安全操作手册', '账号、密码和敏感资料的基础保护要求。', 'file', '2026-12-24T00:00:00.000Z', null, 3],
];
for (const [title, summary, itemType, publishedAt, href, attachmentCount] of librarySeed) {
  await database.query(`INSERT INTO promoter_workspace.knowledge_items
    (title, summary, item_type, published_at, href, attachment_count)
    SELECT ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM promoter_workspace.knowledge_items WHERE title = ?)`,
  title, summary, itemType, publishedAt, href, attachmentCount, title);
}

function cookieToken(request) {
  return (request.headers.cookie || '').match(/(?:^|;\s*)promoter_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function sessionCookie(request, value, expires) {
  const secure = request.socket.encrypted || process.env.PLATFORM_SECURE_COOKIE === '1';
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${expires}${secure ? '; Secure' : ''}`;
}

async function loggedIn(request) {
  const token = cookieToken(request);
  if (!token) return null;
  const [user] = await database.query(`SELECT u.* FROM ${usersTable} u JOIN ${sessionsTable} s ON s.user_id = u.id
    WHERE s.token = ? AND s.expires_at > ? AND u.status = 'active' AND s.credential_hash = u.password_hash`, token, Date.now());
  return user;
}

function send(response, status, payload, extra = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  });
  response.end(JSON.stringify(payload));
}

async function jsonInput(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
    throw new HttpError(415, '请求格式无效。');
  }
  const origin = request.headers.origin;
  const expectedOrigin = process.env.PLATFORM_ORIGIN || process.env.RENDER_EXTERNAL_URL || `http://${request.headers.host}`;
  if ((origin && origin !== expectedOrigin) || request.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, '请求来源无效。');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 16_384) chunks.push(chunk);
  }
  if (size > 16_384) throw new HttpError(413, '请求内容过大。');
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    throw new HttpError(400, '请求内容无效。');
  }
  throw new HttpError(400, '请求内容无效。');
}

function takeLoginAttempt(key, limit) {
  const now = Date.now();
  let record = attempts.get(key);
  if (!record || record.expires <= now) {
    record = { count: 0, expires: now + maxLoginWindow };
    attempts.set(key, record);
  }
  if (record.count >= limit) throw new HttpError(429, '尝试次数较多，请稍后再试。');
  record.count += 1;
}

const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, record] of attempts) {
    if (record.expires <= now) attempts.delete(key);
  }
  Promise.resolve().then(() => database.query(`DELETE FROM ${sessionsTable} WHERE expires_at <= ?`, now))
    .catch(error => console.error('Session cleanup failed:', error.code || error.name));
}, 60_000);
cleanup.unref();

function requirePermission(user, permission) {
  if (user.role !== 'promoter' || !JSON.parse(user.permissions).includes(permission)) {
    throw new HttpError(403, '你的账号暂无此功能权限。');
  }
}

async function handleAPI(request, response, path) {
  const { method } = request;
  if (path === '/api/login' && method === 'POST') {
    const input = await jsonInput(request);
    const normalized = usernameValue(input.username);
    const username = validUsername.test(normalized) ? normalized : '';
    const password = typeof input.password === 'string' && input.password.length <= 128 ? input.password : '';
    const ip = request.socket.remoteAddress;
    const key = `${ip}:${username}`;
    takeLoginAttempt(ip, 60);
    takeLoginAttempt(key, 10);
    const candidate = await byName(username);
    const matches = matchesPassword(password, candidate?.password_hash || dummyHash);
    if (!matches || candidate?.status !== 'active') throw new HttpError(401, '账号或密码错误，或账号已停用。');
    attempts.delete(key);
    const token = randomBytes(32).toString('hex');
    const previousToken = cookieToken(request);
    if (previousToken) await database.query(`DELETE FROM ${sessionsTable} WHERE token = ?`, previousToken);
    const [session] = await database.query(`INSERT INTO ${sessionsTable} (token, user_id, expires_at, credential_hash)
      SELECT ?, id, ?, password_hash FROM ${usersTable} WHERE id = ? AND password_hash = ? AND status = 'active'
      RETURNING token`, token, Date.now() + sessionLifetime, candidate.id, candidate.password_hash);
    if (!session) throw new HttpError(401, '请重新登录。');
    return send(response, 200, { user: publicUser(candidate) }, {
      'Set-Cookie': sessionCookie(request, token, sessionLifetime / 1000),
    });
  }

  const user = await loggedIn(request);
  if (!user) throw new HttpError(401, '请先登录。');
  if (path === '/api/session' && method === 'GET') return send(response, 200, { user: publicUser(user), demo: demoMode });
  if (path === '/api/logout' && method === 'POST') {
    await jsonInput(request);
    await database.query(`DELETE FROM ${sessionsTable} WHERE token = ?`, cookieToken(request));
    return send(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }
  if (path === '/api/account/password' && method === 'POST') {
    const input = await jsonInput(request);
    const latest = await loggedIn(request);
    if (!latest || latest.id !== user.id) throw new HttpError(401, '请重新登录。');
    if (typeof input.currentPassword !== 'string' || input.currentPassword.length > 128 ||
        !matchesPassword(input.currentPassword, latest.password_hash)) {
      throw new HttpError(400, '当前密码不正确。');
    }
    const password = requireNewPassword(input.newPassword);
    const [updated] = await database.query(`UPDATE ${usersTable} SET password_hash = ?
      WHERE id = ? AND password_hash = ? AND status = 'active' RETURNING id`, hashPassword(password), user.id, latest.password_hash);
    if (!updated) throw new HttpError(401, '请重新登录。');
    return send(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }

  if (path.startsWith('/api/admin/')) {
    if (user.role !== 'admin') throw new HttpError(403, '只有管理员可以操作。');
    if (path === '/api/admin/users' && method === 'GET') {
      const users = await database.query(`SELECT * FROM ${usersTable} WHERE role = 'promoter' AND status <> 'deleted' ORDER BY id DESC`);
      return send(response, 200, { users: users.map(publicUser) });
    }
    if (path === '/api/admin/users' && method === 'POST') {
      const input = await jsonInput(request);
      if (!await loggedIn(request)) throw new HttpError(401, '请重新登录。');
      const username = usernameValue(input.username);
      if (!validUsername.test(username)) throw new HttpError(400, '账号需为 3 至 48 位字母、数字或 . _ -。');
      const { displayName, permissions } = promoterDetails(input);
      const password = requireNewPassword(input.password);
      const [created] = await database.query(newUser, username, displayName, hashPassword(password), 'promoter', JSON.stringify(permissions));
      if (!created) throw new HttpError(409, '该登录账号已被使用。');
      return send(response, 201, { user: publicUser(created) });
    }

    const route = /^\/api\/admin\/users\/(\d+)(?:\/(password|status))?$/.exec(path);
    if (route && ['PATCH', 'POST', 'DELETE'].includes(method)) {
      const input = await jsonInput(request);
      if (!await loggedIn(request)) throw new HttpError(401, '请重新登录。');
      const [, id, operation] = route;
      if (!await promoterById(id)) throw new HttpError(404, '推广员账号不存在。');
      const editable = `WHERE id = ? AND role = 'promoter' AND status <> 'deleted' RETURNING *`;
      let result;
      if (!operation && method === 'PATCH') {
        const { displayName, permissions } = promoterDetails(input);
        result = await database.query(`UPDATE ${usersTable} SET display_name = ?, permissions = ? ${editable}`,
          displayName, JSON.stringify(permissions), id);
      } else if (operation === 'password' && method === 'POST') {
        const password = requireNewPassword(input.password);
        result = await database.query(`UPDATE ${usersTable} SET password_hash = ? ${editable}`, hashPassword(password), id);
      } else if (operation === 'status' && method === 'POST') {
        if (!['active', 'suspended'].includes(input.status)) throw new HttpError(400, '账号状态无效。');
        result = await database.query(`UPDATE ${usersTable} SET status = ? ${editable}`, input.status, id);
      } else if (!operation && method === 'DELETE') {
        result = await database.query(`UPDATE ${usersTable} SET status = 'deleted' ${editable}`, id);
      } else {
        throw new HttpError(405, '不支持此操作。');
      }
      const [updated] = result;
      if (!updated) throw new HttpError(404, '推广员账号不存在。');
      return send(response, 200, method === 'DELETE' ? { ok: true } : { user: publicUser(updated) });
    }
  }

  if (path === '/api/portal/ledger' && method === 'GET') {
    requirePermission(user, 'ledger');
    const entries = await database.query(`SELECT id, official_id AS "officialId", business_id AS "businessId", source,
      category, account, status, amount, currency, happened_at AS "happenedAt"
      FROM promoter_workspace.ledger WHERE user_id = ? ORDER BY happened_at DESC, id ASC`, user.id);
    return send(response, 200, { entries });
  }
  if (path === '/api/portal/announcements' && method === 'GET') {
    requirePermission(user, 'announcements');
    const announcements = await database.query('SELECT id, title, body, published_at AS "publishedAt" FROM promoter_workspace.announcements ORDER BY published_at DESC');
    return send(response, 200, { announcements });
  }
  if (path === '/api/portal/library' && method === 'GET') {
    requirePermission(user, 'library');
    const items = await database.query(`SELECT id, title, summary, item_type AS "itemType",
      published_at AS "publishedAt", href, attachment_count AS "attachmentCount"
      FROM promoter_workspace.knowledge_items ORDER BY published_at DESC, id DESC`);
    return send(response, 200, { items });
  }
  if (path === '/api/portal/support' && method === 'GET') {
    requirePermission(user, 'support');
    return send(response, 200, { configured: false });
  }
  throw new HttpError(404, '找不到此页面。');
}

const staticFiles = new Map([
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
]);
const documentPaths = new Set(['/', '/login', '/admin', '/portal']);

createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:");
  try {
    const path = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '') || '/';
    if (path === '/healthz' && request.method === 'GET') {
      await database.query('SELECT 1');
      send(response, 200, { ok: true });
      return;
    }
    if (path.startsWith('/api/')) {
      await handleAPI(request, response, path);
      return;
    }
    const entry = documentPaths.has(path) ? ['index.html', 'text/html; charset=utf-8'] : staticFiles.get(path);
    if (!entry) throw new HttpError(404, '找不到此页面。');
    if (!['GET', 'HEAD'].includes(request.method)) throw new HttpError(405, '不支持此操作。');
    response.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : readFileSync(resolve(root, 'public', entry[0])));
  } catch (error) {
    if (error instanceof HttpError) send(response, error.status, { error: error.message });
    else {
      console.error('Request failed:', error.code || error.name);
      send(response, 500, { error: '平台暂时无法处理，请稍后重试。' });
    }
  }
}).listen(port, process.env.PLATFORM_HOST || '127.0.0.1', () => {
  console.log(`推广员端 http://127.0.0.1:${port}/portal`);
  console.log(`管理后台 http://127.0.0.1:${port}/admin`);
});
