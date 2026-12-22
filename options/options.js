// 配置页逻辑：加载/编辑/保存映射规则
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const els = {
    list:    $('#rules-list'),
    btnAdd:  $('#btn-add'),
    btnSave: $('#btn-save'),
    btnExport: $('#btn-export'),
    btnImport: $('#btn-import'),
    fileImport: $('#file-import'),
    status:  $('#status'),
    portTemplate: $('#port-template'),
    btnCaddyCheck: $('#btn-caddy-check'),
    caddyStatus: $('#caddy-status'),
    btnCopyInstall: $('#btn-copy-install'),
    cmdInstall: $('#cmd-install')
  };

  // 内存中的草稿；保存时校验并写入 storage
  let draft = [];

  function setStatus(text, kind) {
    els.status.textContent = text || '';
    els.status.classList.remove('ok', 'err');
    if (kind) els.status.classList.add(kind);
  }

  function render() {
    els.list.innerHTML = '';
    if (draft.length === 0) {
      const tip = document.createElement('div');
      tip.className = 'empty-tip';
      tip.textContent = '暂无规则，点击下方「+ 新增规则」开始配置';
      els.list.appendChild(tip);
      return;
    }

    draft.forEach((rule, idx) => {
      const row = document.createElement('div');
      row.className = 'rule-row';
      row.dataset.id = rule.id;
      row.innerHTML = `
        <span class="col-en"><input type="checkbox" data-field="enabled" ${rule.enabled ? 'checked' : ''} /></span>
        <input type="text" data-field="from" placeholder="http://127.0.0.1:5500/static-design" />
        <span class="col-arrow">→</span>
        <input type="text" data-field="to"   placeholder="https://static.example.com" />
        <span class="col-act"><button type="button" class="btn-del" data-idx="${idx}">删除</button></span>
      `;
      // 设置值（避免插值时引号转义问题）
      row.querySelector('input[data-field="from"]').value = rule.from || '';
      row.querySelector('input[data-field="to"]').value = rule.to || '';
      els.list.appendChild(row);
    });
  }

  function readBackToDraft() {
    const rows = els.list.querySelectorAll('.rule-row');
    rows.forEach((row, idx) => {
      const r = draft[idx];
      if (!r) return;
      r.enabled = row.querySelector('input[data-field="enabled"]').checked;
      r.from    = row.querySelector('input[data-field="from"]').value.trim();
      r.to      = row.querySelector('input[data-field="to"]').value.trim();
    });
  }

  function clearInvalidMarks() {
    els.list.querySelectorAll('.rule-row.invalid')
      .forEach(r => r.classList.remove('invalid'));
  }

  function markRowInvalid(idx) {
    const rows = els.list.querySelectorAll('.rule-row');
    if (rows[idx]) rows[idx].classList.add('invalid');
  }

  // 校验 + 规范化；返回 { ok, message, normalized? }
  // 源/目标按 base（origin + 路径前缀）保存，支持带路径前缀的映射。
  function validateAndNormalize() {
    const seenFrom = new Map(); // base -> idx
    const out = [];

    for (let i = 0; i < draft.length; i++) {
      const r = draft[i];
      // 允许整行空白：跳过保存（视作未填写）
      if (!r.from && !r.to) continue;

      const fromBase = QRMapping.normalizeBase(r.from);
      const toBase   = QRMapping.normalizeBase(r.to);

      if (!fromBase) {
        markRowInvalid(i);
        return { ok: false, message: `第 ${i + 1} 行「源地址」不是合法 URL（示例：http://127.0.0.1:5500 或 http://127.0.0.1:5500/static-design）` };
      }
      if (!toBase) {
        markRowInvalid(i);
        return { ok: false, message: `第 ${i + 1} 行「目标地址」不是合法 URL（示例：https://static.example.com）` };
      }
      if (fromBase.base === toBase.base) {
        markRowInvalid(i);
        return { ok: false, message: `第 ${i + 1} 行源与目标相同，无意义` };
      }
      if (seenFrom.has(fromBase.base)) {
        markRowInvalid(i);
        return { ok: false, message: `第 ${i + 1} 行源地址 ${fromBase.base} 与第 ${seenFrom.get(fromBase.base) + 1} 行重复` };
      }
      seenFrom.set(fromBase.base, i);

      out.push({
        id: r.id || QRMapping.newId(),
        from: fromBase.base,
        to: toBase.base,
        enabled: r.enabled !== false
      });
    }

    return { ok: true, normalized: out };
  }

  async function init() {
    const stored = await QRMapping.loadMappings();
    draft = stored.map(r => ({
      id: r.id || QRMapping.newId(),
      from: r.from || '',
      to: r.to || '',
      enabled: r.enabled !== false
    }));
    els.portTemplate.value = await QRMapping.loadPortTemplate();
    render();
  }

  els.btnAdd.addEventListener('click', () => {
    readBackToDraft();
    draft.push({ id: QRMapping.newId(), from: '', to: '', enabled: true });
    render();
    // 自动聚焦新增行的 from 输入
    const rows = els.list.querySelectorAll('.rule-row');
    const last = rows[rows.length - 1];
    if (last) last.querySelector('input[data-field="from"]').focus();
  });

  els.list.addEventListener('click', (e) => {
    const target = e.target;
    if (target instanceof HTMLElement && target.classList.contains('btn-del')) {
      const idx = Number(target.dataset.idx);
      readBackToDraft();
      draft.splice(idx, 1);
      render();
    }
  });

  els.btnSave.addEventListener('click', async () => {
    setStatus('');
    clearInvalidMarks();
    readBackToDraft();
    const result = validateAndNormalize();
    if (!result.ok) {
      setStatus(result.message, 'err');
      return;
    }
    try {
      await QRMapping.saveMappings(result.normalized);
      // 用规范化后的结果替换草稿，让界面也展示清理后的 origin
      draft = result.normalized.map(r => ({ ...r }));
      render();
      setStatus(`已保存 ${result.normalized.length} 条规则`, 'ok');
    } catch (e) {
      setStatus('保存失败：' + (e.message || e), 'err');
    }
  });

  // 导出：先校验当前草稿（含未保存修改），导出规范化后的规则
  els.btnExport.addEventListener('click', () => {
    setStatus('');
    clearInvalidMarks();
    readBackToDraft();
    const result = validateAndNormalize();
    if (!result.ok) {
      setStatus(result.message, 'err');
      return;
    }
    if (result.normalized.length === 0) {
      setStatus('暂无规则可导出', 'err');
      return;
    }
    const payload = {
      app: 'qr-code-for-mobile',
      version: 1,
      exportedAt: new Date().toISOString(),
      mappings: result.normalized.map(r => ({
        from: r.from,
        to: r.to,
        enabled: r.enabled
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `qr-code-rules-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`已导出 ${result.normalized.length} 条规则`, 'ok');
  });

  // 导入：解析 JSON（兼容本扩展导出格式与纯数组），与草稿合并，
  // 源地址重复或不合法的跳过；不自动保存，由用户检查后点「保存」。
  els.btnImport.addEventListener('click', () => {
    els.fileImport.value = '';
    els.fileImport.click();
  });

  els.fileImport.addEventListener('change', async () => {
    const file = els.fileImport.files && els.fileImport.files[0];
    if (!file) return;
    setStatus('');
    clearInvalidMarks();
    readBackToDraft();

    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setStatus('导入失败：文件不是合法 JSON', 'err');
      return;
    }
    const list = Array.isArray(parsed) ? parsed
      : (parsed && Array.isArray(parsed.mappings) ? parsed.mappings : null);
    if (!list) {
      setStatus('导入失败：未找到规则列表（需要 mappings 数组）', 'err');
      return;
    }

    const existingFrom = new Set(
      draft.map(r => {
        const b = QRMapping.normalizeBase(r.from);
        return b ? b.base : null;
      }).filter(Boolean)
    );

    let added = 0, skippedDup = 0, skippedInvalid = 0;
    for (const item of list) {
      const fromBase = item && QRMapping.normalizeBase(item.from);
      const toBase = item && QRMapping.normalizeBase(item.to);
      if (!fromBase || !toBase || fromBase.base === toBase.base) {
        skippedInvalid++;
        continue;
      }
      if (existingFrom.has(fromBase.base)) {
        skippedDup++;
        continue;
      }
      existingFrom.add(fromBase.base);
      draft.push({
        id: QRMapping.newId(),
        from: fromBase.base,
        to: toBase.base,
        enabled: item.enabled !== false
      });
      added++;
    }

    render();
    const parts = [`导入 ${added} 条`];
    if (skippedDup) parts.push(`跳过重复 ${skippedDup} 条`);
    if (skippedInvalid) parts.push(`跳过不合法 ${skippedInvalid} 条`);
    setStatus(parts.join('，') + (added ? '；请检查后点击「保存」生效' : ''),
      added ? 'ok' : 'err');
  });

  // 端口模板独立保存：失焦时校验并写入，不依赖规则区的「保存」
  els.portTemplate.addEventListener('change', async () => {
    const template = QRMapping.normalizePortTemplate(els.portTemplate.value);
    if (template === null) {
      els.portTemplate.classList.add('invalid');
      setStatus('端口域名模板不合法：需包含 {port} 且为 http(s) 地址，如 https://p{port}.example.com', 'err');
      return;
    }
    els.portTemplate.classList.remove('invalid');
    try {
      await QRMapping.savePortTemplate(template);
      els.portTemplate.value = template;
      setStatus(template ? '端口模板已保存' : '端口模板已清空', 'ok');
    } catch (e) {
      setStatus('端口模板保存失败：' + (e.message || e), 'err');
    }
  });

  // 探测本机 Caddy（127.0.0.1:18080/healthz）。
  // 扩展不能启停本地进程，这里只报状态；权限为可选权限，点击时才申请。
  els.btnCaddyCheck.addEventListener('click', async () => {
    els.caddyStatus.textContent = '检测中…';
    els.caddyStatus.className = 'status';
    try {
      // 优先走公网健康域名（模板 p{port}.域名 -> health.域名，经隧道到 Caddy），
      // 浏览器不拦截；没填模板时退回本机探测（可能被私有网络限制拦截）。
      const template = QRMapping.normalizePortTemplate(els.portTemplate.value);
      let url = 'http://127.0.0.1:18080/healthz';
      if (template) {
        url = template.replace('p{port}', 'health').replace('{port}', 'health') + '/healthz';
      } else {
        const granted = await chrome.permissions.request({ origins: ['http://127.0.0.1/*'] });
        if (!granted) {
          els.caddyStatus.textContent = '未授权访问本机地址，无法检测；填好端口模板后可走公网检测';
          els.caddyStatus.classList.add('err');
          return;
        }
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const resp = await fetch(url, { signal: ctrl.signal, mode: 'no-cors' });
      clearTimeout(timer);
      if (resp.ok || resp.type === 'opaque') {
        els.caddyStatus.textContent = 'Caddy 运行中（18080）';
        els.caddyStatus.classList.add('ok');
      } else {
        els.caddyStatus.textContent = '健康检查返回 HTTP ' + resp.status + '，Caddy 可能未运行';
        els.caddyStatus.classList.add('err');
      }
    } catch (e) {
      els.caddyStatus.textContent = '检测不到 Caddy（' + (e.name || 'Error') + '）：若 p端口地址能打开则是浏览器拦截了探测，可忽略；否则终端执行 launchctl kickstart -k gui/$(id -u)/com.qr-mobile.caddy';
      els.caddyStatus.classList.add('err');
    }
  });

  els.btnCopyInstall.addEventListener('click', async () => {
    // 模板里已填域名时，把命令中的占位换成真实域名
    let cmd = els.cmdInstall.textContent.trim();
    const template = QRMapping.normalizePortTemplate(els.portTemplate.value);
    if (template) {
      try {
        const host = new URL(template.replaceAll('{port}', '5173')).hostname;
        const domain = host.replace(/^p5173\./, '');
        cmd = cmd.replace('你的域名', domain);
      } catch { /* 保持占位 */ }
    }
    try {
      await navigator.clipboard.writeText(cmd);
      setStatus('安装命令已复制', 'ok');
    } catch {
      setStatus('复制失败，请手动复制', 'err');
    }
  });

  init();
})();
