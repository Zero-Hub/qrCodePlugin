// 弹窗逻辑：取当前 tab URL → 应用映射 →（localhost 转局域网 IP）→ 画二维码
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const els = {
    qr:        $('#qrcode'),
    error:     $('#error-box'),
    toggle:    $('#toggle-mapping'),
    mappedUrl: $('#mapped-url'),
    rawUrl:    $('#raw-url'),
    btnCopy:   $('#btn-copy'),
    btnOpen:   $('#btn-open'),
    btnOpts:   $('#btn-options'),
    noRuleTip: $('#no-rule-tip'),
    mappedLbl: $('#mapped-label'),
    lanBlock:  $('#lan-block'),
    lanSelect: $('#lan-select'),
    lanUrl:    $('#lan-url'),
    lanTip:    $('#lan-tip'),
    lanActions: $('#lan-actions'),
    btnCopyLan: $('#btn-copy-lan'),
    btnOpenLan: $('#btn-open-lan'),
    toast:     $('#toast')
  };

  let state = {
    rawUrl: '',
    mappings: [],
    lanIps: [],   // 探测到的本机 IPv4，按可能性排序
    lanIp: '',    // 当前选用的 IP；空串表示没探测到
    qr: null
  };

  async function getActiveTabUrl() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab && tab.url ? tab.url : '';
  }

  // http(s) 地址可直接生成可用二维码
  function isHttp(url) {
    return /^https?:\/\//i.test(url);
  }

  // 受支持的页面：http(s) 或本地文件 file://（file:// 需经映射变成 http(s) 才有意义）。
  // chrome:// edge:// about: 等内部协议仍不支持。
  function isSupported(url) {
    return isHttp(url) || /^file:\/\//i.test(url);
  }

  function showError(msg) {
    els.error.textContent = msg;
    els.error.classList.remove('hidden');
    els.qr.innerHTML = '';
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => els.toast.classList.add('hidden'), 1200);
  }

  function drawQr(text) {
    els.qr.innerHTML = '';
    state.qr = new QRCode(els.qr, {
      text: text,
      width: 240,
      height: 240,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  // 「IP 地址」区块：仅当原始地址是 localhost / 127.0.0.1 这类本机地址时显示
  function renderLan() {
    if (!QRLanIp.isLoopbackUrl(state.rawUrl)) {
      els.lanBlock.classList.add('hidden');
      return;
    }
    const url = QRLanIp.loopbackToIp(state.rawUrl, state.lanIp);
    els.lanBlock.classList.remove('hidden');
    els.lanUrl.textContent = url || '';
    els.lanUrl.classList.toggle('hidden', !url);
    els.lanActions.classList.toggle('hidden', !url);
    els.lanTip.classList.toggle('hidden', !!url);
  }

  // 多个网卡地址时填充下拉框供切换；只有一个时不显示下拉框
  function fillLanSelect() {
    els.lanSelect.innerHTML = '';
    state.lanIps.forEach((ip) => {
      const opt = document.createElement('option');
      opt.value = ip;
      opt.textContent = ip;
      els.lanSelect.appendChild(opt);
    });
    els.lanSelect.value = state.lanIp;
    els.lanSelect.classList.toggle('hidden', state.lanIps.length < 2);
  }

  // 探测本机 IP 并确定选用哪个：优先用上次手动选过且仍然存在的，否则取排序第一个
  async function initLanIp() {
    const [ips, preferred] = await Promise.all([
      QRLanIp.detectLanIps(1500),
      QRLanIp.loadPreferredIp()
    ]);
    state.lanIps = ips;
    state.lanIp = ips.includes(preferred) ? preferred : (ips[0] || '');
    fillLanSelect();
  }

  function render() {
    const useMapping = els.toggle.checked;
    const result = useMapping
      ? QRMapping.applyMapping(state.rawUrl, state.mappings)
      : { url: state.rawUrl, hit: null };

    // 手机访问不了 localhost：最终地址若仍是本机地址，自动换成局域网 IP
    const ipUrl = QRLanIp.loopbackToIp(result.url, state.lanIp);
    const finalUrl = ipUrl || result.url;

    els.rawUrl.textContent = state.rawUrl;
    els.mappedUrl.textContent = finalUrl;
    els.btnOpen.classList.toggle('hidden', !isHttp(finalUrl)); // 只有 http(s) 地址才能打开
    renderLan();

    // 最终地址若不是 http(s)（如本地 file:// 未命中映射），二维码扫了也没用，给提示
    if (!isHttp(finalUrl)) {
      els.mappedLbl.textContent = '当前地址';
      els.noRuleTip.classList.add('hidden');
      showError('本地文件地址需要先配置「域名映射规则」（源填 file://… 前缀），映射成公网地址后才能生成可扫码的二维码。');
      return;
    }

    // 有可用结果：清掉之前可能显示的提示
    els.error.classList.add('hidden');

    if (!useMapping) {
      els.mappedLbl.textContent = ipUrl
        ? '二维码内容（已禁用映射，已转局域网 IP）'
        : '当前二维码内容（已临时禁用映射）';
      els.noRuleTip.classList.add('hidden');
    } else if (result.hit) {
      els.mappedLbl.textContent = ipUrl ? '映射后地址（已转为局域网 IP）' : '映射后地址';
      els.noRuleTip.classList.add('hidden');
    } else {
      els.mappedLbl.textContent = ipUrl ? '当前二维码内容（已转为局域网 IP）' : '当前二维码内容';
      els.noRuleTip.textContent = ipUrl
        ? '未配置匹配规则，已自动把本机地址换成局域网 IP'
        : '未配置匹配规则，使用原始地址';
      els.noRuleTip.classList.remove('hidden');
    }

    drawQr(finalUrl);
  }

  async function init() {
    try {
      state.rawUrl = await getActiveTabUrl();
    } catch (e) {
      showError('无法获取当前标签页：' + (e.message || e));
      return;
    }

    if (!state.rawUrl) {
      showError('未取到当前标签页地址。');
      return;
    }

    if (!isSupported(state.rawUrl)) {
      showError('当前页面不支持生成二维码（仅支持 http/https 网址或本地 file:// 文件）。');
      els.rawUrl.textContent = state.rawUrl;
      return;
    }

    // 读取规则；原始地址是本机地址时，同时探测局域网 IP
    const [mappings] = await Promise.all([
      QRMapping.loadMappings(),
      QRLanIp.isLoopbackUrl(state.rawUrl) ? initLanIp() : null
    ]);
    state.mappings = mappings;
    render();
  }

  els.toggle.addEventListener('change', () => {
    if (!isSupported(state.rawUrl)) return;
    render();
  });

  // 切换网卡地址：记住选择并重画
  els.lanSelect.addEventListener('change', () => {
    state.lanIp = els.lanSelect.value;
    QRLanIp.savePreferredIp(state.lanIp);
    render();
  });

  async function copyText(text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制');
    } catch {
      // 降级：使用临时 textarea
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('已复制'); }
      catch { showToast('复制失败'); }
      document.body.removeChild(ta);
    }
  }

  // 在新标签页打开地址（chrome.tabs.create 不需要额外权限）
  function openUrl(url) {
    if (!isHttp(url)) return;
    chrome.tabs.create({ url: url });
  }

  els.btnCopy.addEventListener('click', () => copyText(els.mappedUrl.textContent || ''));
  els.btnCopyLan.addEventListener('click', () => copyText(els.lanUrl.textContent || ''));
  els.btnOpen.addEventListener('click', () => openUrl(els.mappedUrl.textContent || ''));
  els.btnOpenLan.addEventListener('click', () => openUrl(els.lanUrl.textContent || ''));

  els.btnOpts.addEventListener('click', () => {
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('options/options.html'));
    }
  });

  init();
})();
