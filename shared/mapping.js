// 共享：域名映射规则的存取与匹配逻辑
// popup.js 与 options.js 都通过 <script src="../shared/mapping.js"> 引入，
// 函数挂在 window.QRMapping 命名空间下。

(function () {
  'use strict';

  // 计算 origin = 协议 + // + host。
  // 不用 URL.origin，因为 file:// 的 origin 是字符串 "null"，无法用于匹配；
  // 自算后 file 得到 "file://"，http/https 结果与 URL.origin 一致。
  function originOf(u) {
    return u.protocol + '//' + u.host;
  }

  // 规范化用户输入为 base（origin + 路径前缀）；非法时返回 null
  // 返回 { origin, path, base } —— path 去掉末尾斜杠（根路径归一化为空串），
  // base = origin + path，丢弃查询与锚点。
  // 仅输入 origin（如 http://127.0.0.1:5500）时 path 为 ''，等价于旧的纯 origin 行为。
  // 也支持 file:// 本地文件地址（origin 为 "file://"，path 为完整文件路径前缀）。
  function normalizeBase(input) {
    if (!input || typeof input !== 'string') return null;
    try {
      const u = new URL(input.trim());
      const origin = originOf(u);
      const path = u.pathname.replace(/\/+$/, ''); // 去掉末尾斜杠，'/' → ''
      return { origin: origin, path: path, base: origin + path };
    } catch {
      return null;
    }
  }

  // 兼容旧调用：仅规范化为 origin
  function normalizeOrigin(input) {
    const b = normalizeBase(input);
    return b ? b.origin : null;
  }

  // 判断 path 是否在「段边界」上以 prefix 开头：
  //   prefix='' 匹配任意 path；否则要求 path 等于 prefix 或以 prefix + '/' 开头。
  //   这样 /static-design 命中 /static-design 与 /static-design/foo，但不命中 /static-designX。
  function pathUnder(path, prefix) {
    if (prefix === '') return true;
    return path === prefix || path.startsWith(prefix + '/');
  }

  // 在 mappings 中匹配并替换：先比 origin，再按路径前缀（段边界）匹配；
  // 命中后剥掉源前缀、拼到目标 base 之后，路径剩余部分与查询/锚点保持不变。
  // 多条规则命中时，路径前缀更长（更具体）的优先；同长按列表先后。
  // 返回 { url, hit } —— hit 为命中的规则对象或 null。
  function applyMapping(originalUrl, mappings) {
    try {
      const u = new URL(originalUrl);
      const uOrigin = originOf(u);
      const list = Array.isArray(mappings) ? mappings : [];
      // 预解析 + 过滤无效/未启用，并按前缀具体度降序排序（不改动原数组）
      const candidates = list
        .map(r => ({ rule: r, from: r && r.enabled ? normalizeBase(r.from) : null }))
        .filter(c => c.from && c.from.origin === uOrigin && pathUnder(u.pathname, c.from.path))
        .sort((a, b) => b.from.path.length - a.from.path.length);

      const c = candidates[0];
      if (!c) return { url: originalUrl, hit: null };

      const toBase = normalizeBase(c.rule.to);
      const toPart = toBase ? toBase.base : c.rule.to;
      const remainder = u.pathname.slice(c.from.path.length); // 剥掉源前缀
      const mappedUrl = toPart + remainder + u.search + u.hash;
      return { url: mappedUrl, hit: c.rule };
    } catch {
      return { url: originalUrl, hit: null };
    }
  }

  // 规则存 storage.sync，随浏览器账号同步到其他设备。
  // sync 单项上限 8KB，全部规则塞一个 key 时规则多会保存失败，
  // 因此按 ~6KB 分片存 mappings0..N，并用 mappingsMeta 记录片数；
  // 旧版本单 key（mappings）仍可读，下次保存时迁移为分片。
  const CHUNK_BYTES = 6000;

  function chunkMappings(mappings) {
    const chunks = [];
    let current = [];
    let currentSize = 2; // "[]"
    for (const rule of mappings) {
      const size = JSON.stringify(rule).length + 1; // 含逗号
      if (current.length && currentSize + size > CHUNK_BYTES) {
        chunks.push(current);
        current = [];
        currentSize = 2;
      }
      current.push(rule);
      currentSize += size;
    }
    if (current.length || chunks.length === 0) chunks.push(current);
    return chunks;
  }

  async function loadMappings() {
    const { mappingsMeta } = await chrome.storage.sync.get('mappingsMeta');
    if (mappingsMeta && Number.isInteger(mappingsMeta.chunks)) {
      const keys = [];
      for (let i = 0; i < mappingsMeta.chunks; i++) keys.push('mappings' + i);
      const stored = await chrome.storage.sync.get(keys);
      const out = [];
      for (const key of keys) {
        if (Array.isArray(stored[key])) out.push(...stored[key]);
      }
      return out;
    }
    const { mappings } = await chrome.storage.sync.get('mappings');
    return Array.isArray(mappings) ? mappings : [];
  }

  async function saveMappings(mappings) {
    const { mappingsMeta: oldMeta } = await chrome.storage.sync.get('mappingsMeta');
    const chunks = chunkMappings(mappings);
    const payload = { mappingsMeta: { chunks: chunks.length } };
    chunks.forEach((chunk, i) => { payload['mappings' + i] = chunk; });
    await chrome.storage.sync.set(payload);
    // 清理旧单 key 与多余分片（规则变少时）
    const stale = ['mappings'];
    const oldCount = oldMeta && Number.isInteger(oldMeta.chunks) ? oldMeta.chunks : 0;
    for (let i = chunks.length; i < oldCount; i++) stale.push('mappings' + i);
    await chrome.storage.sync.remove(stale);
  }

  // 端口域名模板：如 https://p{port}.example.com
  // 当前页是 localhost/127.0.0.1/[::1] 且带显式端口、又没命中映射规则时，
  // 把 {port} 换成本地端口，路径/查询/锚点保持不变。
  function normalizePortTemplate(input) {
    const t = (input || '').trim();
    if (!t) return '';
    if (!t.includes('{port}')) return null;
    try {
      const u = new URL(t.replaceAll('{port}', '5173'));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return t.replace(/\/+$/, '');
    } catch { return null; }
  }

  function applyPortTemplate(originalUrl, template) {
    const t = normalizePortTemplate(template);
    if (!t) return null;
    try {
      const u = new URL(originalUrl);
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
      if (!local || !u.port) return null;
      return t.replaceAll('{port}', u.port) + u.pathname + u.search + u.hash;
    } catch { return null; }
  }

  async function loadPortTemplate() {
    const { portTemplate } = await chrome.storage.sync.get('portTemplate');
    return typeof portTemplate === 'string' ? portTemplate : '';
  }

  async function savePortTemplate(template) {
    await chrome.storage.sync.set({ portTemplate: template || '' });
  }

  function newId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  window.QRMapping = {
    normalizeBase,
    normalizeOrigin,
    applyMapping,
    loadMappings,
    saveMappings,
    normalizePortTemplate,
    applyPortTemplate,
    loadPortTemplate,
    savePortTemplate,
    newId
  };
})();
