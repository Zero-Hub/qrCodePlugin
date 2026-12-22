// Cookie 页签：当前站点 Cookie 的查看/编辑/新增/删除，以及 Cookie-Editor 兼容的导入导出
// cookies 与全站访问在 manifest 中一次性声明，避免切换站点后重复申请权限。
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
    add: $('#ck-add'), imp: $('#ck-import'), exp: $('#ck-export'),
    importModal: $('#cookie-import-modal'), importText: $('#ck-import-text'),
    importClose: $('#ck-import-close'), importCancel: $('#ck-import-cancel'),
    importSubmit: $('#ck-import-submit'), exportMenu: $('#cookie-export-menu'),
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
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tabUrl = tab && tab.url ? tab.url : '';
      if (!/^https?:\/\//i.test(tabUrl)) {
        els.site.textContent = '当前页面没有可管理的 Cookie（仅 http/https 站点）';
        return;
      }
      els.site.textContent = new URL(tabUrl).hostname;
      loaded = true;
      await refresh();
    } catch (e) {
      els.empty.textContent = '读取 Cookie 失败：' + (e.message || e);
      els.empty.classList.remove('hidden');
      els.site.textContent = '读取 Cookie 失败：' + (e.message || e);
      loaded = false;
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

  function cookieExportItems() {
    return cookies.map((c) => ({
      domain: c.domain, expirationDate: c.expirationDate, hostOnly: c.hostOnly,
      httpOnly: c.httpOnly, name: c.name, path: c.path, sameSite: c.sameSite,
      secure: c.secure, session: c.session, storeId: null, value: c.value
    }));
  }

  function formatJson(items) {
    return JSON.stringify(items.map((c) => ({
      ...c, sameSite: c.sameSite === 'unspecified' ? null : c.sameSite
    })), null, 4);
  }

  function formatHeader(items) {
    return items.map((c) => c.name + '=' + c.value).join(';');
  }

  function formatNetscape(items) {
    let output = '# Netscape HTTP Cookie File\n' +
      '# http://curl.haxx.se/rfc/cookie_spec.html\n' +
      '# This file was generated by QR Code for Mobile';
    for (const c of items) {
      let expiration = 0;
      if (c.session) expiration = Math.trunc(Date.now() / 1000) + 86400;
      else if (c.expirationDate) expiration = Math.trunc(c.expirationDate);
      const domain = c.httpOnly ? '#HttpOnly_' + c.domain : c.domain;
      output += '\n' + [
        domain, c.hostOnly ? 'FALSE' : 'TRUE', c.path || '/',
        c.secure ? 'TRUE' : 'FALSE', expiration, c.name, c.value
      ].join('\t');
    }
    return output;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      document.execCommand('copy');
      area.remove();
    }
  }

  // 导出：选择 Cookie-Editor 格式并复制到剪贴板
  els.exp.addEventListener('click', (event) => {
    if (!loaded) return;
    els.exportMenu.classList.toggle('hidden');
    event.stopPropagation();
  });
  els.exportMenu.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-export-format]');
    if (!button) return;
    const items = cookieExportItems();
    const format = button.dataset.exportFormat;
    const text = format === 'json' ? formatJson(items)
      : format === 'header' ? formatHeader(items) : formatNetscape(items);
    await copyText(text);
    els.exportMenu.classList.add('hidden');
    toast('已复制 ' + items.length + ' 条 Cookie');
  });
  document.addEventListener('click', () => els.exportMenu.classList.add('hidden'));

  function openImport() {
    if (!loaded) return;
    els.exportMenu.classList.add('hidden');
    els.importText.value = '';
    els.importModal.classList.remove('hidden');
    els.importText.focus();
  }

  function closeImport() {
    els.importModal.classList.add('hidden');
  }

  function parseHeader(text) {
    const result = [];
    for (const raw of text.split(';')) {
      const item = raw.trim();
      if (!item) continue;
      const pos = item.indexOf('=');
      if (pos === -1) continue;
      result.push({ name: item.slice(0, pos).trim(), value: item.slice(pos + 1).trim() });
    }
    if (!result.length) throw new Error('没有找到有效的 Header String Cookie');
    return result;
  }

  function parseNetscape(text) {
    const result = [];
    for (let line of text.split(/\r?\n/)) {
      line = line.trimStart();
      if (!line) continue;
      const httpOnly = line.startsWith('#HttpOnly_');
      if (httpOnly) line = line.slice('#HttpOnly_'.length);
      if (line.startsWith('#')) continue;
      const parts = line.split('\t');
      if (parts.length < 6 || parts.length > 7) throw new Error('Netscape 格式无效');
      result.push({
        domain: parts[0], hostOnly: parts[1].toLowerCase() === 'false',
        path: parts[2], secure: parts[3].toLowerCase() === 'true',
        expirationDate: Number(parts[4]) || 0, name: parts[5],
        value: parts[6] || '', httpOnly
      });
    }
    if (!result.length) throw new Error('没有找到有效的 Netscape Cookie');
    return result;
  }

  function parseImport(text) {
    const value = text.trim();
    if (!value) throw new Error('请输入 Cookie 内容');
    if (value.startsWith('[') || value.startsWith('{')) {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) throw new Error('JSON 应为 Cookie 数组');
      return parsed;
    }
    if (/^#(?:HttpOnly_)? Netscape|^# Netscape/i.test(value) || value.includes('\t')) {
      return parseNetscape(value);
    }
    return parseHeader(value);
  }

  function importedDetails(c) {
    const currentHost = new URL(tabUrl).hostname;
    const domain = c.domain || currentHost;
    const path = c.path || '/';
    const secure = c.secure === undefined ? tabUrl.startsWith('https:') : !!c.secure;
    const details = {
      url: cookieUrl(domain, path, secure), name: c.name, value: c.value || '', path,
      secure, httpOnly: !!c.httpOnly, sameSite: c.sameSite || 'unspecified'
    };
    if (c.domain && c.hostOnly === false) details.domain = domain;
    if (!c.session && c.expirationDate) details.expirationDate = Number(c.expirationDate);
    return details;
  }

  els.imp.addEventListener('click', openImport);
  els.importClose.addEventListener('click', closeImport);
  els.importCancel.addEventListener('click', closeImport);
  els.importModal.addEventListener('click', (event) => {
    if (event.target === els.importModal) closeImport();
  });
  els.importSubmit.addEventListener('click', async () => {
    let items;
    try { items = parseImport(els.importText.value); }
    catch (e) { toast('导入失败：' + (e.message || e)); return; }
    let ok = 0;
    let fail = 0;
    for (const c of items) {
      if (!c || !c.name) { fail++; continue; }
      try {
        const result = await chrome.cookies.set(importedDetails(c));
        result ? ok++ : fail++;
      } catch { fail++; }
    }
    closeImport();
    toast('导入完成：成功 ' + ok + ' 条，失败 ' + fail + ' 条');
    await refresh();
  });
})();
