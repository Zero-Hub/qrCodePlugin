// Cookie 页签：当前站点 Cookie 的查看/编辑/新增/删除/导入导出（兼容 Cookie-Editor JSON 格式）
// cookies 与全站访问均为可选权限，首次点开页签时才申请；二维码功能不依赖它。
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const els = {
    tabQr: $('#tab-qr'), tabCookie: $('#tab-cookie'),
    panelQr: $('#panel-qr'), panelCookie: $('#panel-cookie'),
    site: $('#cookie-site'), search: $('#cookie-search'),
    list: $('#cookie-list'), empty: $('#cookie-empty'),
    editor: $('#cookie-editor'),
    name: $('#ck-name'), value: $('#ck-value'), domain: $('#ck-domain'),
    path: $('#ck-path'), expires: $('#ck-expires'), samesite: $('#ck-samesite'),
    session: $('#ck-session'), secure: $('#ck-secure'),
    httponly: $('#ck-httponly'), hostonly: $('#ck-hostonly'),
    save: $('#ck-save'), del: $('#ck-delete'), cancel: $('#ck-cancel'),
    add: $('#ck-add'), imp: $('#ck-import'), exp: $('#ck-export'), file: $('#ck-file'),
    toast: $('#toast')
  };

  let tabUrl = '';
  let cookies = [];
  let editing = null; // 正在编辑的原 cookie，null 表示新增
  let loaded = false;

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => els.toast.classList.add('hidden'), 1400);
  }

  function switchTab(cookie) {
    els.tabQr.classList.toggle('active', !cookie);
    els.tabCookie.classList.toggle('active', cookie);
    els.panelQr.classList.toggle('hidden', cookie);
    els.panelCookie.classList.toggle('hidden', !cookie);
    if (cookie && !loaded) initCookies();
  }
  els.tabQr.addEventListener('click', () => switchTab(false));
  els.tabCookie.addEventListener('click', () => switchTab(true));

  async function initCookies() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabUrl = tab && tab.url ? tab.url : '';
    if (!/^https?:\/\//i.test(tabUrl)) {
      els.site.textContent = '当前页面没有可管理的 Cookie（仅 http/https 站点）';
      return;
    }
    els.site.textContent = new URL(tabUrl).hostname;
    // 分开申请：Edge 对 permissions+origins 合并申请支持不佳，合并会报
    // "Only permissions specified in the manifest may be requested"
    let granted = false;
    try {
      granted = await chrome.permissions.request({ permissions: ['cookies'] });
      if (granted) {
        granted = await chrome.permissions.request({ origins: ['<all_urls>'] });
      }
    } catch (e) {
      els.site.textContent = '申请 Cookie 权限失败：' + (e.message || e) +
        '。请确认已在 edge://extensions 刷新扩展使新 manifest 生效。';
      return;
    }
    if (!granted) {
      els.site.textContent = '未授权 Cookie 权限，无法管理。再次点 Cookie 页签可重新申请。';
      return;
    }
    loaded = true;
    try {
      await refresh();
    } catch (e) {
      els.empty.textContent = '读取 Cookie 失败：' + (e.message || e);
      els.empty.classList.remove('hidden');
    }
  }

  async function refresh() {
    // url 查询只返回适用于当前地址的；再按域名查一遍合并，避免漏掉父域 Cookie
    const host = new URL(tabUrl).hostname;
    const byUrl = await chrome.cookies.getAll({ url: tabUrl });
    const byDomain = await chrome.cookies.getAll({ domain: host });
    const seen = new Map();
    for (const c of [...byUrl, ...byDomain]) {
      seen.set([c.name, c.domain, c.path, c.storeId].join('|'), c);
    }
    cookies = [...seen.values()];
    cookies.sort((a, b) => a.name.localeCompare(b.name));
    renderList();
  }

  function renderList() {
    const q = els.search.value.trim().toLowerCase();
    const shown = cookies.filter((c) => !q || c.name.toLowerCase().includes(q));
    els.list.innerHTML = '';
    els.empty.classList.toggle('hidden', shown.length > 0);
    els.empty.textContent = cookies.length ? '没有匹配的 Cookie' : '当前站点没有 Cookie';
    for (const c of shown) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'cookie-row';
      const name = document.createElement('span');
      name.className = 'cookie-name';
      name.textContent = c.name;
      const val = document.createElement('span');
      val.className = 'cookie-value';
      val.textContent = c.value;
      row.append(name, val);
      row.title = c.domain + c.path;
      row.addEventListener('click', () => openEditor(c));
      els.list.appendChild(row);
    }
  }
  els.search.addEventListener('input', renderList);

  function toLocalInput(unixSec) {
    const d = new Date(unixSec * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function openEditor(c) {
    editing = c || null;
    const host = new URL(tabUrl).hostname;
    els.name.value = c ? c.name : '';
    els.value.value = c ? c.value : '';
    els.domain.value = c ? c.domain : host;
    els.path.value = c ? c.path : '/';
    els.session.checked = c ? !!c.session : false;
    els.expires.value = c && c.expirationDate ? toLocalInput(c.expirationDate)
      : toLocalInput(Date.now() / 1000 + 30 * 86400);
    els.samesite.value = c && c.sameSite ? c.sameSite : 'unspecified';
    els.secure.checked = c ? !!c.secure : tabUrl.startsWith('https:');
    els.httponly.checked = c ? !!c.httpOnly : false;
    els.hostonly.checked = c ? !!c.hostOnly : true;
    els.del.classList.toggle('hidden', !c);
    els.editor.classList.remove('hidden');
    els.name.focus();
  }

  function cookieUrl(domain, path, secure) {
    const host = domain.replace(/^\./, '');
    return (secure ? 'https://' : 'http://') + host + (path || '/');
  }

  async function save() {
    const name = els.name.value.trim();
    if (!name) { toast('名称不能为空'); return; }
    const domain = els.domain.value.trim() || new URL(tabUrl).hostname;
    const details = {
      url: cookieUrl(domain, els.path.value.trim() || '/', els.secure.checked),
      name,
      value: els.value.value,
      path: els.path.value.trim() || '/',
      secure: els.secure.checked,
      httpOnly: els.httponly.checked,
      sameSite: els.samesite.value
    };
    if (!els.hostonly.checked) details.domain = domain;
    if (!els.session.checked && els.expires.value) {
      details.expirationDate = Math.floor(new Date(els.expires.value).getTime() / 1000);
    }
    // 改名/改域名/改路径时先删旧的，避免留下一条旧 Cookie
    if (editing && (editing.name !== name || editing.domain !== domain ||
        editing.path !== details.path)) {
      await chrome.cookies.remove({
        url: cookieUrl(editing.domain, editing.path, editing.secure),
        name: editing.name, storeId: editing.storeId
      });
    }
    const result = await chrome.cookies.set(details);
    if (!result) {
      toast('保存失败：' + (chrome.runtime.lastError?.message || '参数不被浏览器接受'));
      return;
    }
    els.editor.classList.add('hidden');
    toast('已保存');
    await refresh();
  }
  els.save.addEventListener('click', save);

  els.del.addEventListener('click', async () => {
    if (!editing) return;
    await chrome.cookies.remove({
      url: cookieUrl(editing.domain, editing.path, editing.secure),
      name: editing.name, storeId: editing.storeId
    });
    els.editor.classList.add('hidden');
    toast('已删除');
    await refresh();
  });
  els.cancel.addEventListener('click', () => els.editor.classList.add('hidden'));
  els.add.addEventListener('click', () => { if (loaded) openEditor(null); });

  // 导出：Cookie-Editor 兼容的 JSON 数组
  els.exp.addEventListener('click', () => {
    if (!loaded) return;
    const data = cookies.map((c) => ({
      domain: c.domain, expirationDate: c.expirationDate, hostOnly: c.hostOnly,
      httpOnly: c.httpOnly, name: c.name, path: c.path, sameSite: c.sameSite,
      secure: c.secure, session: c.session, storeId: c.storeId, value: c.value
    }));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cookies-' + new URL(tabUrl).hostname + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出 ' + data.length + ' 条');
  });

  // 导入：接受 Cookie-Editor 导出的 JSON 数组，逐条写入
  els.imp.addEventListener('click', () => { if (loaded) els.file.click(); });
  els.file.addEventListener('change', async () => {
    const file = els.file.files[0];
    els.file.value = '';
    if (!file) return;
    let items;
    try { items = JSON.parse(await file.text()); }
    catch { toast('文件不是合法 JSON'); return; }
    if (!Array.isArray(items)) { toast('格式不对：应为 Cookie 数组'); return; }
    let ok = 0, fail = 0;
    for (const c of items) {
      if (!c || !c.name || !c.domain) { fail++; continue; }
      const details = {
        url: cookieUrl(c.domain, c.path || '/', !!c.secure),
        name: c.name, value: c.value || '', path: c.path || '/',
        secure: !!c.secure, httpOnly: !!c.httpOnly,
        sameSite: c.sameSite || 'unspecified'
      };
      if (!c.hostOnly) details.domain = c.domain;
      if (!c.session && c.expirationDate) details.expirationDate = c.expirationDate;
      try {
        const r = await chrome.cookies.set(details);
        r ? ok++ : fail++;
      } catch { fail++; }
    }
    toast('导入完成：成功 ' + ok + '，失败 ' + fail);
    await refresh();
  });
})();
