#!/usr/bin/env bash
# 在 macOS 上安装/更新本机 Caddy 端口分发，并设为 launchd 常驻（开机自启、崩溃重启）。
# 用法: ./install-macos.sh <你的通配域名>   例: ./install-macos.sh bernie.kdns.fr
# 前置: Cloudflare Tunnel 已加通配路由 *.<域名> -> http://localhost:18080
set -euo pipefail

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  echo "用法: $0 <通配域名>  例: $0 bernie.kdns.fr" >&2
  exit 1
fi

# 1. 确保 caddy 已安装
if ! command -v caddy >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "未找到 caddy，用 Homebrew 安装…"
    brew install caddy
  else
    echo "未找到 caddy 且没有 Homebrew，请先安装: https://caddyserver.com/docs/install" >&2
    exit 1
  fi
fi
CADDY_BIN="$(command -v caddy)"
echo "caddy: $CADDY_BIN ($("$CADDY_BIN" version | head -1))"

# 2. 生成 Caddyfile（域名里的点在正则中需转义）
CONF_DIR="$HOME/.config/qr-mobile"
mkdir -p "$CONF_DIR" "$HOME/Library/Logs"
DOMAIN_REGEX="${DOMAIN//./\\.}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
sed -e "s/DOMAIN_REGEX/$DOMAIN_REGEX/g" -e "s/DOMAIN/$DOMAIN/g" \
  "$SCRIPT_DIR/Caddyfile.template" > "$CONF_DIR/Caddyfile"
"$CADDY_BIN" validate --config "$CONF_DIR/Caddyfile" --adapter caddyfile >/dev/null
echo "已生成并校验: $CONF_DIR/Caddyfile"

# 3. launchd 常驻
LABEL="com.qr-mobile.caddy"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$CADDY_BIN</string>
    <string>run</string>
    <string>--config</string>
    <string>$CONF_DIR/Caddyfile</string>
    <string>--adapter</string>
    <string>caddyfile</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/qr-mobile-caddy.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/qr-mobile-caddy.log</string>
</dict>
</plist>
PLIST_EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/$LABEL"

# 4. 健康检查
for i in 1 2 3 4 5; do
  if [[ "$(curl -s -m 2 http://127.0.0.1:18080/healthz || true)" == "ok" ]]; then
    echo "✔ Caddy 已常驻运行（127.0.0.1:18080）"
    echo "  本地项目跑在 5173 时，公网地址就是 https://p5173.$DOMAIN"
    echo "  插件配置页把端口模板填为 https://p{port}.$DOMAIN 即可自动生成二维码"
    echo "  停止: launchctl bootout gui/\$(id -u)/$LABEL"
    exit 0
  fi
  sleep 1
done
echo "✘ 健康检查未通过，看日志: ~/Library/Logs/qr-mobile-caddy.log" >&2
exit 1
