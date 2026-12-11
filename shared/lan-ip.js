// 共享：本机局域网 IP 的探测，以及把 localhost 地址改写成 IP 地址
// 通过 <script src="../shared/lan-ip.js"> 引入，函数挂在 window.QRLanIp 命名空间下。
//
// 探测原理：扩展页面（chrome-extension://）里的 WebRTC 不做 mDNS 隐藏，
// ICE 的 host 候选会直接给出各网卡的真实地址；全程在本地完成，不连接任何服务器，
// 也不需要额外权限。

(function () {
  'use strict';

  const PREF_KEY = 'preferredLanIp';

  // 主机名是否指向本机回环：localhost、*.localhost、127.x.x.x、[::1]、0.0.0.0
  function isLoopbackHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    return h === 'localhost'
      || h.endsWith('.localhost')
      || /^127(\.\d{1,3}){3}$/.test(h)
      || h === '[::1]'
      || h === '0.0.0.0';
  }

  // 是否为 http(s) 的本机回环地址
  function isLoopbackUrl(url) {
    try {
      const u = new URL(url);
      return /^https?:$/.test(u.protocol) && isLoopbackHost(u.hostname);
    } catch {
      return false;
    }
  }

  // 把回环地址的主机名换成 ip，端口/路径/查询/锚点原样保留；
  // 不是回环地址或没有 ip 时返回 null。
  function loopbackToIp(url, ip) {
    if (!ip || !isLoopbackUrl(url)) return null;
    const u = new URL(url);
    u.hostname = ip;
    return u.href;
  }

  // 是否为 RFC1918 私有网段（10/8、172.16/12、192.168/16）
  function isPrivateV4(ip) {
    const p = ip.split('.').map(Number);
    return p[0] === 10
      || (p[0] === 172 && p[1] >= 16 && p[1] <= 31)
      || (p[0] === 192 && p[1] === 168);
  }

  // 给候选地址打分，分数越低越可能是「手机能访问到的那个」：
  //   - network-cost >= 50：VPN / 代理隧道 / 蜂窝等，最不可能
  //   - 非私有网段：如代理 TUN 的 198.18.x.x
  //   - 以 .1 结尾：多半是本机充当网关的虚拟网桥（Docker / 虚拟机）
  //   - 有线（未标注 network-cost，即 0）优先于 Wi-Fi（network-cost 为 10）
  function scoreOf(ip, cost) {
    let s = 0;
    if (cost >= 50) s += 8;
    if (!isPrivateV4(ip)) s += 4;
    if (/\.1$/.test(ip)) s += 2;
    if (cost > 0) s += 1;
    return s;
  }

  // 探测本机 IPv4 地址，按「最可能是局域网地址」排序后返回字符串数组。
  // 永不 reject：探测失败或超时返回已收集到的结果（可能为空数组）。
  function detectLanIps(timeoutMs) {
    return new Promise((resolve) => {
      const found = new Map(); // ip -> { ip, score, order }
      let pc = null;
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { if (pc) pc.close(); } catch { /* 忽略 */ }
        const list = Array.from(found.values())
          .sort((a, b) => a.score - b.score || a.order - b.order)
          .map(x => x.ip);
        resolve(list);
      };
      const timer = setTimeout(finish, timeoutMs || 1500);

      try {
        pc = new RTCPeerConnection({ iceServers: [] });
        pc.createDataChannel('');
        pc.onicecandidate = (e) => {
          if (!e.candidate) { finish(); return; } // 收集结束
          const text = e.candidate.candidate || '';
          const ip = e.candidate.address || text.split(' ')[4] || '';
          // 只要 IPv4，排除回环、链路本地与全零地址
          if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return;
          if (/^(127|0)\.|^169\.254\./.test(ip)) return;
          if (found.has(ip)) return;
          const m = /network-cost (\d+)/.exec(text);
          const cost = m ? Number(m[1]) : 0; // 未标注即为 0（有线）
          found.set(ip, { ip: ip, score: scoreOf(ip, cost), order: found.size });
        };
        pc.createOffer()
          .then(offer => pc.setLocalDescription(offer))
          .catch(finish);
      } catch {
        finish();
      }
    });
  }

  // 用户上次手动选择的 IP（仅存本机，不随账号同步）
  async function loadPreferredIp() {
    try {
      const data = await chrome.storage.local.get(PREF_KEY);
      return typeof data[PREF_KEY] === 'string' ? data[PREF_KEY] : '';
    } catch {
      return '';
    }
  }

  async function savePreferredIp(ip) {
    try {
      await chrome.storage.local.set({ [PREF_KEY]: ip });
    } catch { /* 记不住也不影响本次使用 */ }
  }

  window.QRLanIp = {
    isLoopbackUrl,
    loopbackToIp,
    detectLanIps,
    loadPreferredIp,
    savePreferredIp
  };
})();
