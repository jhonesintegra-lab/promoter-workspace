const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#notification');
const permissions = {
  ledger: { label: '查看流水', description: '查看本人流水和关联明细' },
  announcements: { label: '查看公告', description: '查看平台发布的通知' },
  library: { label: '知识库', description: '查找操作指南和培训资料' },
  support: { label: '官方客服', description: '打开平台客服入口' },
};
const portalItems = {
  overview: ['工作台', '▦'],
  ledger: ['我的流水', '⇄'],
  announcements: ['平台公告', '◫'],
  library: ['知识库', '⌘'],
  support: ['官方客服', '?'],
  account: ['账号设置', '⚙'],
};
const adminItems = { users: ['用户与权限', '▦'], account: ['账号设置', '⚙'] };
const state = { user: null, demo: false, mode: 'portal', entries: [], users: [] };
let requestVersion = 0;
let toastTimer;

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    method: options.method ?? 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || '请求失败，请重试。'), { status: response.status });
  return result;
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
}

function appPath(role) {
  return role === 'admin' ? '/admin' : '/portal';
}

function loginPath() {
  return state.mode === 'admin' ? '/login?end=admin' : '/login';
}

function goToLogin() {
  location.replace(loginPath());
}

function brand(title) {
  return `<div class="brand"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>${title}</span></div>`;
}

function renderLogin() {
  const admin = new URLSearchParams(location.search).get('end') === 'admin' || state.mode === 'admin';
  document.title = admin ? '管理后台登录' : '推广员平台登录';
  app.className = 'login-layout';
  app.innerHTML = `
    <aside class="login-aside">
        ${brand('Michi 推广员工作台')}
      <div class="login-aside-copy">
        <h2>推广员工作台</h2>
        <p>查询流水、查看公告和联系官方客服。</p>
      </div>
      <div class="login-art" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    </aside>
    <section class="login-main">
      <div class="login-card">
        <div class="mobile-brand">${brand('Michi 推广员工作台')}</div>
        <h1>${admin ? '登录管理后台' : '登录推广员平台'}</h1>
        <p class="muted">请输入平台分配的账号和密码。</p>
        <form id="login-form" class="form-stack">
          <label>账号<input name="username" autocomplete="username" maxlength="48" required autofocus></label>
          <label>密码<input type="password" name="password" autocomplete="current-password" maxlength="128" required></label>
          <p class="form-error" role="alert" hidden></p>
          <button class="button primary wide" type="submit">登录</button>
        </form>
        <a class="subtle-link" href="${admin ? '/login' : '/login?end=admin'}">${admin ? '前往推广员登录' : '前往管理后台登录'} <span aria-hidden="true">→</span></a>
      </div>
    </section>`;
  app.removeAttribute('aria-busy');
  bindForm(document.querySelector('#login-form'), async input => {
    const { user } = await api('/login', { method: 'POST', body: input });
    location.replace(appPath(user.role));
  });
}

function availableRoutes() {
  if (state.mode === 'admin') return adminItems;
  const granted = state.user.permissions;
  return Object.fromEntries(Object.entries(portalItems).filter(([id]) =>
    id === 'overview' || id === 'account' || granted.includes(id)));
}

function shell(route, title, subtitle, html, action = '') {
  const admin = state.mode === 'admin';
  const username = escapeHTML(state.user.displayName);
  app.className = 'workspace';
  document.title = `${title} · ${admin ? '管理后台' : '推广员平台'}`;
  const links = Object.entries(availableRoutes()).map(([key, [label, icon]]) => `
    <a href="#${key}" class="nav-link${key === route ? ' active' : ''}" ${key === route ? 'aria-current="page"' : ''}>
      <span class="nav-icon" aria-hidden="true">${icon}</span>${label}
    </a>`).join('');
  app.innerHTML = `
    <aside class="sidebar">
      <a class="brand-link" href="${appPath(state.user.role)}">${brand(admin ? 'Michi 管理后台' : 'Michi 推广员工作台')}</a>
      <nav class="nav" aria-label="主要导航">${links}</nav>
      <div class="side-profile">
        <span class="avatar" aria-hidden="true">${escapeHTML([...state.user.displayName][0])}</span>
        <div><strong>${username}</strong><small>${admin ? '管理员' : '推广员'}</small></div>
        <button type="button" class="exit-button" data-action="logout" aria-label="退出登录">退出</button>
      </div>
    </aside>
    <div class="main-panel">
      <header class="topbar">
        <span class="top-path">${admin ? '管理后台' : '推广员端'} <span aria-hidden="true">/</span> ${escapeHTML(availableRoutes()[route]?.[0] || '页面')}</span>
        <span class="top-user">${state.demo ? '<span class="badge neutral">演示环境</span>' : ''}<span>${username}</span></span>
      </header>
      <section class="content" aria-labelledby="page-title">
        <div class="page-heading">
          <div><h1 id="page-title">${escapeHTML(title)}</h1>${subtitle ? `<p>${escapeHTML(subtitle)}</p>` : ''}</div>
          ${action}
        </div>
        ${html}
      </section>
    </div>`;
  app.removeAttribute('aria-busy');
}

function empty(title, detail) {
  return `<div class="empty"><span aria-hidden="true">◇</span><h2>${title}</h2><p>${detail}</p></div>`;
}

function dateTime(value, onlyDate = false) {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
  if (!onlyDate) Object.assign(options, { hour: '2-digit', minute: '2-digit', hour12: false });
  return new Intl.DateTimeFormat('zh-CN', options).format(new Date(value));
}

function money(amount, currency = 'BRL') {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount / 100);
}

function ledgerBadge(status) {
  return status === 'received' ? '<span class="badge green">已到账</span>' : '<span class="badge amber">待到账</span>';
}

function overview(entries, announcements) {
  const name = state.user.displayName;
  const received = entries.filter(entry => entry.status === 'received').reduce((sum, entry) => sum + entry.amount, 0);
  const pending = entries.filter(entry => entry.status === 'pending').reduce((sum, entry) => sum + entry.amount, 0);
  const metrics = entries.length && new Set(entries.map(entry => entry.currency)).size === 1 ? `
      <div class="metrics">
        <div class="metric accent"><span>已到账金额</span><strong>${money(received, entries[0].currency)}</strong></div>
        <div class="metric"><span>待到账金额</span><strong>${money(pending, entries[0].currency)}</strong></div>
        <div class="metric"><span>流水笔数</span><strong>${entries.length}</strong></div>
      </div>` : '';
  const shortcuts = Object.entries(permissions).filter(([key]) => state.user.permissions.includes(key))
    .map(([key, item]) => `<a class="shortcut" href="#${key}"><span class="shortcut-icon" aria-hidden="true">${portalItems[key][1]}</span><div><strong>${portalItems[key][0]}</strong><small>${item.description}</small></div><span class="chevron" aria-hidden="true">›</span></a>`);
  const recent = entries.slice(0, 3).map(entry => `
      <button type="button" class="recent-row" data-action="entry" data-id="${entry.id}">
        <span><strong>${escapeHTML(entry.category)}</strong><small>${escapeHTML(entry.source)} · ${dateTime(entry.happenedAt)}</small></span>
        <span class="recent-amount">${escapeHTML(money(entry.amount, entry.currency))} ${ledgerBadge(entry.status)}</span>
      </button>`).join('');
  const announcementCards = announcements.slice(0, 2).map(item => `
      <div class="notice"><strong>${escapeHTML(item.title)}</strong><time datetime="${escapeHTML(item.publishedAt)}">${dateTime(item.publishedAt, true)}</time><p>${escapeHTML(item.body)}</p></div>`).join('');
  shell('overview', `你好，${name}`, '查看流水与平台公告，或打开常用功能。', `
    ${metrics}
    <section class="panel"><div class="panel-heading"><h2>常用功能</h2></div>
      ${shortcuts.length ? `<div class="shortcuts">${shortcuts.join('')}</div>` : empty('暂无已开通功能', '可联系管理员分配功能权限。')}
    </section>
    ${state.user.permissions.includes('ledger') ? `<section class="panel"><div class="panel-heading"><h2>最近流水</h2><a href="#ledger">查看全部 →</a></div>
      ${recent || empty('暂无流水', '有官方流水后会显示在这里。')}</section>` : ''}
    ${state.user.permissions.includes('announcements') ? `<section class="panel"><div class="panel-heading"><h2>最新公告</h2><a href="#announcements">查看全部 →</a></div>
      ${announcementCards || empty('暂无公告', '平台更新会显示在这里。')}</section>` : ''}`);
}

function ledgerPage() {
  const sources = [...new Set(state.entries.map(item => item.source))];
  shell('ledger', '我的流水', '按时间查看每笔交易，点开可查看对应的官方记录。', `
    <section class="panel">
      <form id="ledger-filter" class="toolbar" aria-label="流水筛选">
        <label class="toolbar-search">搜索<input name="query" type="search" placeholder="官方流水号或业务单号"></label>
        <label>时间<select name="period"><option value="">全部时间</option><option value="1">今天</option><option value="7">近 7 天</option><option value="30">近 30 天</option></select></label>
        <label>来源<select name="source"><option value="">全部来源</option>${sources.map(source => `<option>${escapeHTML(source)}</option>`).join('')}</select></label>
        <label>到账状态<select name="status"><option value="">全部状态</option><option value="received">已到账</option><option value="pending">待到账</option></select></label>
      </form>
      <div id="ledger-results"></div>
    </section>`);
  const form = document.querySelector('#ledger-filter');
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', fillLedger);
  fillLedger();
}

function fillLedger() {
  const filter = Object.fromEntries(new FormData(document.querySelector('#ledger-filter')));
  const query = filter.query.trim().toLowerCase();
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - Number(filter.period) + 1);
  const entries = state.entries.filter(item =>
    (!filter.source || item.source === filter.source) && (!filter.status || item.status === filter.status)
    && (!filter.period || new Date(item.happenedAt) >= cutoff)
    && (!query || [item.officialId, item.businessId].some(value => value.toLowerCase().includes(query))));
  document.querySelector('#ledger-results').innerHTML = entries.length ? `
    <p class="result-count">${entries.length} 笔流水</p>
    <div class="table-wrap"><table class="data-table ledger-table">
      <thead><tr><th>交易时间</th><th>类型和单号</th><th>来源及账号</th><th>到账状态</th><th class="numeric">金额</th><th><span class="sr-only">操作</span></th></tr></thead>
      <tbody>${entries.map(item => `<tr>
        <td data-label="时间">${dateTime(item.happenedAt)}</td>
        <td data-label="类型"><strong>${escapeHTML(item.category)}</strong><small>${escapeHTML(item.officialId)}</small></td>
        <td data-label="来源">${escapeHTML(item.source)}<small>${escapeHTML(item.account)}</small></td>
        <td data-label="状态">${ledgerBadge(item.status)}</td>
        <td data-label="金额" class="numeric"><strong>${escapeHTML(money(item.amount, item.currency))}</strong></td>
        <td><button class="text-button" data-action="entry" data-id="${item.id}">详情 <span aria-hidden="true">›</span></button></td>
      </tr>`).join('')}</tbody>
    </table></div>` : empty('未找到流水', '可调整筛选条件，或稍后再查看。');
}

function showEntry(id) {
  const item = state.entries.find(entry => entry.id === id);
  if (!item) return;
  const related = state.entries.filter(entry => entry.businessId === item.businessId);
  openDialog('流水详情', `
    <div class="detail-total"><div><span>${escapeHTML(item.category)}</span><strong>${escapeHTML(money(item.amount, item.currency))}</strong></div>${ledgerBadge(item.status)}</div>
    <dl class="details">
      <div><dt>来源系统</dt><dd>${escapeHTML(item.source)}</dd></div>
      <div><dt>收付账号</dt><dd>${escapeHTML(item.account)}</dd></div>
      <div><dt>官方流水号</dt><dd>${escapeHTML(item.officialId)}</dd></div>
      <div><dt>业务单号</dt><dd>${escapeHTML(item.businessId)}</dd></div>
      <div><dt>交易时间</dt><dd>${dateTime(item.happenedAt)}</dd></div>
    </dl>
    ${related.length > 1 ? `<h3>同一业务单</h3><div class="related">${related.map(entry => `
      <div class="related-row${entry.id === id ? ' selected' : ''}"><span>${escapeHTML(entry.category)}<small>${escapeHTML(entry.account)}</small></span><strong>${escapeHTML(money(entry.amount, entry.currency))}</strong>${ledgerBadge(entry.status)}</div>`).join('')}</div>` : ''}`);
}

function libraryPage(items) {
  const labels = { all: '全部', material: '资料', file: '文件', image: '图片', link: '链接' };
  const favoriteKey = 'michi-library-favorites';
  let favorites = new Set(JSON.parse(localStorage.getItem(favoriteKey) || '[]'));
  let activeType = 'all';
  let onlyFavorites = false;
  const icon = item => item.itemType === 'file' ? '▤' : item.itemType === 'image' ? '▧' : item.itemType === 'link' ? '↗' : '☷';
  const tabs = Object.entries(labels).map(([key, label]) =>
    '<button type="button" role="tab" class="library-tab' + (key === 'all' ? ' active' : '') +
    '" data-library-type="' + key + '"><span>' + label + '</span><strong data-library-count="' + key + '">0</strong></button>').join('');
  shell('library', '知识库', '查找流水操作、业务流程和推广员培训资料。',
    '<section class="library-panel">' +
      '<div class="library-search"><span aria-hidden="true">⌕</span><input id="library-query" type="search" placeholder="搜索标题、内容或资料类型"></div>' +
      '<div class="library-actions"><button type="button" class="filter-chip active" data-library-filter="all">全部</button><button type="button" class="filter-chip" data-library-filter="favorites">☆ 收藏</button></div>' +
      '<div class="library-tabs" role="tablist" aria-label="资料类型">' + tabs + '</div><div id="library-results"></div></section>');

  const queryInput = document.querySelector('#library-query');
  const results = document.querySelector('#library-results');
  const saveFavorites = () => localStorage.setItem(favoriteKey, JSON.stringify([...favorites]));
  const render = () => {
    const query = queryInput.value.trim().toLowerCase();
    const filtered = items.filter(item =>
      (!query || [item.title, item.summary, labels[item.itemType]].some(value => value.toLowerCase().includes(query))) &&
      (activeType === 'all' || item.itemType === activeType) &&
      (!onlyFavorites || favorites.has(String(item.id))));
    Object.keys(labels).forEach(key => {
      const count = key === 'all' ? items.length : items.filter(item => item.itemType === key).length;
      const countElement = document.querySelector('[data-library-count="' + key + '"]');
      if (countElement) countElement.textContent = count;
    });
    document.querySelectorAll('[data-library-type]').forEach(button => button.classList.toggle('active', button.dataset.libraryType === activeType));
    document.querySelectorAll('[data-library-filter]').forEach(button => button.classList.toggle('active', button.dataset.libraryFilter === (onlyFavorites ? 'favorites' : 'all')));
    results.innerHTML = filtered.length ? '<p class="library-result-count">' + filtered.length + ' 项资料</p><div class="library-list">' +
      filtered.map(item => '<button type="button" class="library-row" data-library-item="' + item.id + '">' +
        '<span class="library-row-icon" aria-hidden="true">' + icon(item) + '</span>' +
        '<span class="library-row-copy"><strong>' + escapeHTML(item.title) + '</strong><small>' + escapeHTML(item.summary) + '</small></span>' +
        '<span class="library-row-meta"><time>' + dateTime(item.publishedAt, true) + '</time><small>' + (item.attachmentCount ? '⌕ ' + item.attachmentCount : '') + '</small></span>' +
        '<span class="library-star ' + (favorites.has(String(item.id)) ? 'saved' : '') + '">★</span></button>').join('') +
      '</div>' : empty('没有找到资料', onlyFavorites ? '收藏的资料会显示在这里。' : '可以换一个关键词试试。');
  };
  queryInput.addEventListener('input', render);
  document.querySelectorAll('[data-library-type]').forEach(button => button.addEventListener('click', () => {
    activeType = button.dataset.libraryType;
    render();
  }));
  document.querySelectorAll('[data-library-filter]').forEach(button => button.addEventListener('click', () => {
    onlyFavorites = button.dataset.libraryFilter === 'favorites';
    render();
  }));
  results.addEventListener('click', event => {
    const row = event.target.closest('[data-library-item]');
    if (!row) return;
    const item = items.find(entry => String(entry.id) === row.dataset.libraryItem);
    if (!item) return;
    if (event.target.closest('.library-star')) {
      const id = String(item.id);
      if (favorites.has(id)) favorites.delete(id); else favorites.add(id);
      saveFavorites();
      render();
      return;
    }
    openDialog(item.title, '<div class="library-detail"><span class="badge lilac">' + labels[item.itemType] + '</span><p>' + escapeHTML(item.summary) + '</p><time>' + dateTime(item.publishedAt, true) + '</time></div>');
  });
  render();
}

function announcementsPage(announcements) {
  shell('announcements', '平台公告', '查看官方发布的通知。', `<section class="panel">
    ${announcements.length ? announcements.map(item => `
      <article class="notice"><h2>${escapeHTML(item.title)}</h2><time datetime="${escapeHTML(item.publishedAt)}">${dateTime(item.publishedAt, true)}</time><p>${escapeHTML(item.body)}</p></article>`).join('')
      : empty('暂无公告', '平台更新会显示在这里。')}
  </section>`);
}

function accountPage() {
  shell('account', '账号设置', '管理你的登录密码。', `
    <section class="panel form-panel">
      <div class="account-name"><span>登录账号</span><strong>${escapeHTML(state.user.username)}</strong></div>
      <form id="account-password" class="form-stack">
        <label>当前密码<input type="password" name="currentPassword" autocomplete="current-password" required maxlength="128"></label>
        <label>新密码<input type="password" name="newPassword" autocomplete="new-password" minlength="10" maxlength="128" required><small>10 至 128 个字符</small></label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="button primary">修改密码并重新登录</button>
      </form>
    </section>`);
  bindForm(document.querySelector('#account-password'), async input => {
    await api('/account/password', { method: 'POST', body: input });
    goToLogin();
  });
}

function usersPage() {
  const active = state.users.filter(user => user.status === 'active').length;
  const suspended = state.users.length - active;
  shell('users', '用户与权限', '管理推广员账号，以及每个账号可使用的工作台功能。', `
    <div class="metrics">
      <div class="metric accent"><span>推广员账号</span><strong>${state.users.length}</strong></div>
      <div class="metric"><span>已启用</span><strong>${active}</strong></div>
      <div class="metric"><span>已停用</span><strong>${suspended}</strong></div>
    </div>
    <section class="panel">
      <div class="panel-heading user-list-heading"><h2>账号列表</h2><input type="search" id="user-search" aria-label="搜索账号" placeholder="搜索显示名称或登录账号"></div>
      <div id="user-results"></div>
    </section>`, '<button type="button" class="button primary" data-action="create">＋ 创建账号</button>');
  document.querySelector('#user-search').addEventListener('input', fillUsers);
  fillUsers();
}

function fillUsers() {
  const search = document.querySelector('#user-search').value.trim().toLowerCase();
  const users = state.users.filter(user => [user.displayName, user.username].some(value => value.toLowerCase().includes(search)));
  document.querySelector('#user-results').innerHTML = users.length ? `
    <div class="table-wrap"><table class="data-table user-table">
      <thead><tr><th>推广员</th><th>账号状态</th><th>功能权限</th><th>操作</th></tr></thead>
      <tbody>${users.map(user => `
        <tr>
          <td data-label="推广员"><div class="user-cell"><span class="avatar" aria-hidden="true">${escapeHTML([...user.displayName][0])}</span><div><strong>${escapeHTML(user.displayName)}</strong><small>${escapeHTML(user.username)}</small></div></div></td>
          <td data-label="状态">${user.status === 'active' ? '<span class="badge green">已启用</span>' : '<span class="badge neutral">已停用</span>'}</td>
          <td data-label="权限"><div class="permissions-cell">${user.permissions.map(key => `<span class="badge lilac">${permissions[key].label}</span>`).join('') || '<span class="muted">未分配</span>'}</div></td>
          <td><div class="row-actions"><button type="button" class="text-button" data-action="edit" data-id="${user.id}">编辑权限</button>
            <button type="button" class="text-button secondary" data-action="reset" data-id="${user.id}">重置密码</button>
            <button type="button" class="text-button secondary" data-action="manage" data-id="${user.id}">更多</button></div></td>
        </tr>`).join('')}</tbody>
    </table></div>` : empty(state.users.length ? '未找到匹配的账号' : '还没有推广员账号', state.users.length ? '试试其他搜索条件。' : '创建账号后，可为推广员分配功能权限。');
}

function openDialog(title, content) {
  if (dialog.open) dialog.close();
  dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${escapeHTML(title)}</h2>
    <button type="button" class="close" data-action="close" aria-label="关闭">×</button></div>${content}`;
  dialog.showModal();
}

function userForm(user) {
  openDialog(user ? '编辑账号与权限' : '创建推广员账号', `
    <form id="user-form" class="form-stack">
      ${user ? '' : '<label>登录账号<input name="username" autocomplete="off" minlength="3" maxlength="48" required></label>'}
      <label>显示名称<input name="displayName" value="${escapeHTML(user?.displayName)}" maxlength="60" required></label>
      ${user ? '' : '<label>初始密码<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="128" required><small>10 至 128 个字符</small></label>'}
      <fieldset><legend>功能权限</legend>
        ${Object.entries(permissions).map(([key, item]) => `<label class="permission-option">
          <input type="checkbox" name="permissions" value="${key}" ${user?.permissions.includes(key) ? 'checked' : ''}>
          <span><strong>${item.label}</strong><small>${item.description}</small></span>
        </label>`).join('')}
      </fieldset>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button type="button" class="button" data-action="close">取消</button><button type="submit" class="button primary">${user ? '保存修改' : '创建账号'}</button></div>
    </form>`);
  const form = dialog.querySelector('#user-form');
  bindForm(form, async input => {
    input.permissions = new FormData(form).getAll('permissions');
    await api(user ? `/admin/users/${user.id}` : '/admin/users', { method: user ? 'PATCH' : 'POST', body: input });
    await refreshUsers(user ? '已保存账号和权限。' : '已创建推广员账号。');
  });
}

function resetForm(user) {
  openDialog('重置账号密码', `<form id="reset-form" class="form-stack">
    <p class="muted">${escapeHTML(user.displayName)}（${escapeHTML(user.username)}）需要使用新密码重新登录。</p>
    <label>新密码<input type="password" name="password" autocomplete="new-password" minlength="10" maxlength="128" required><small>10 至 128 个字符</small></label>
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="button" data-action="close">取消</button><button type="submit" class="button primary">重置密码</button></div>
  </form>`);
  bindForm(dialog.querySelector('#reset-form'), async input => {
    await api(`/admin/users/${user.id}/password`, { method: 'POST', body: input });
    await refreshUsers('已重置密码。');
  });
}

function manageUser(user) {
  const active = user.status === 'active';
  openDialog('管理账号', `<p class="muted">${escapeHTML(user.displayName)}（${escapeHTML(user.username)}）</p>
    <p>${active ? '停用后，推广员将退出平台。你可以随时重新启用。' : '启用后，推广员可以再次使用账号和密码登录。'}</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="button danger" data-action="confirm-delete" data-id="${user.id}">删除账号</button>
      <button type="button" class="button primary" data-action="status" data-id="${user.id}">${active ? '停用账号' : '启用账号'}</button></div>`);
}

function confirmDelete(user) {
  openDialog('删除账号', `<p>确定删除 <strong>${escapeHTML(user.displayName)}</strong> 的平台账号？删除后账号无法登录，也无法从后台恢复。</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="button" data-action="close">取消</button>
      <button type="button" class="button danger solid" data-action="delete" data-id="${user.id}">确认删除</button></div>`);
}

function bindForm(form, submit) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submitButton = form.querySelector('[type=submit]');
    const error = form.querySelector('.form-error');
    error.hidden = true;
    submitButton.disabled = true;
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (failure) {
      if (failure.status === 401 && form.id !== 'login-form') goToLogin();
      else {
        error.textContent = failure.message;
        error.hidden = false;
      }
    } finally {
      submitButton.disabled = false;
    }
  });
}

async function refreshUsers(message) {
  const { users } = await api('/admin/users');
  state.users = users;
  dialog.close();
  fillUsers();
  notify(message);
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = Number(button.dataset.id);
  const user = state.users.find(item => item.id === id);
  const action = button.dataset.action;
  if (action === 'close') dialog.close();
  if (action === 'entry') showEntry(id);
  if (action === 'create') userForm();
  if (action === 'edit' && user) userForm(user);
  if (action === 'reset' && user) resetForm(user);
  if (action === 'manage' && user) manageUser(user);
  if (action === 'confirm-delete' && user) confirmDelete(user);
  if (!['logout', 'status', 'delete'].includes(action)) return;
  button.disabled = true;
  try {
    if (action === 'logout') {
      await api('/logout', { method: 'POST', body: {} });
      goToLogin();
    } else if (action === 'status' && user) {
      const status = user.status === 'active' ? 'suspended' : 'active';
      await api(`/admin/users/${id}/status`, { method: 'POST', body: { status } });
      await refreshUsers(status === 'active' ? '已启用账号。' : '已停用账号。');
    } else if (action === 'delete' && user) {
      await api(`/admin/users/${id}`, { method: 'DELETE', body: {} });
      await refreshUsers('已删除账号。');
    }
  } catch (error) {
    if (error.status === 401) goToLogin();
    else if (dialog.open) {
      const target = dialog.querySelector('.form-error');
      if (target) { target.textContent = error.message; target.hidden = false; }
    } else notify(error.message);
  } finally {
    button.disabled = false;
  }
});

async function render() {
  const version = ++requestVersion;
  const currentPath = location.pathname.replace(/\/$/, '');
  state.mode = currentPath === '/admin' ? 'admin' : 'portal';
  try {
    const session = await api('/session').catch(error => {
      if (error.status === 401) return null;
      throw error;
    });
    if (version !== requestVersion) return;
    if (!session) {
      if (currentPath === '/admin' || currentPath === '/portal') goToLogin();
      else renderLogin();
      return;
    }
    if (currentPath !== appPath(session.user.role)) {
      location.replace(appPath(session.user.role));
      return;
    }
    state.user = session.user;
    state.demo = session.demo;
    const route = location.hash.slice(1) || (state.mode === 'admin' ? 'users' : 'overview');
    if (!Object.hasOwn(availableRoutes(), route)) {
      shell(route, '功能暂不可用', '可联系管理员开通所需功能。', '');
      return;
    }
    if (route === 'account') {
      accountPage();
    } else if (route === 'users') {
      const { users } = await api('/admin/users');
      if (version !== requestVersion) return;
      state.users = users;
      usersPage();
    } else if (route === 'support') {
      await api('/portal/support');
      if (version === requestVersion) shell('support', '官方客服', '官方客服通道待配置。', `<section class="panel">${empty('客服暂未开放', '开通后可从这里发起咨询。')}</section>`);
    } else if (route === 'library') {
      const { items } = await api('/portal/library');
      if (version === requestVersion) libraryPage(items);
    } else {
      const granted = session.user.permissions;
      const [ledger, news] = await Promise.all([
        route !== 'announcements' && granted.includes('ledger') ? api('/portal/ledger') : { entries: [] },
        route !== 'ledger' && granted.includes('announcements') ? api('/portal/announcements') : { announcements: [] },
      ]);
      if (version !== requestVersion) return;
      state.entries = ledger.entries;
      if (route === 'ledger') ledgerPage();
      else if (route === 'announcements') announcementsPage(news.announcements);
      else overview(ledger.entries, news.announcements);
    }
  } catch (error) {
    if (version !== requestVersion) return;
    if (error.status === 401) goToLogin();
    else if (state.user) shell('error', '页面暂不可用', error.message, '');
    else {
      app.innerHTML = `<p class="initial">${escapeHTML(error.message || '连接失败，请刷新重试。')}</p>`;
      app.removeAttribute('aria-busy');
    }
  }
}

window.addEventListener('hashchange', () => {
  if (dialog.open) dialog.close();
  render();
});
render();
