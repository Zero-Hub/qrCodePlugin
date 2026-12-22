# QR Code for Mobile

一款面向前端开发者的 Microsoft Edge 扩展（Manifest V3）。
点击工具栏图标，把当前标签页地址生成二维码，方便用手机扫码访问。
支持配置「映射规则」，把本机开发地址（如 `http://127.0.0.1:5500`、
`http://localhost:63342/static-design`，甚至本地 `file://` 文件）自动替换成
公网代理地址（如 `https://xxxx.dpdns.org`），剩余路径、查询参数与锚点原样保留，
方便在真机上调试本地页面。

> 代码符合 MV3 规范，理论上 Chrome 也可加载使用，但本仓库以 **Microsoft Edge Add-ons** 上架为准。

## 目录结构

```
qrCodePlugin/
├── manifest.json           # MV3 清单
├── popup/                  # 工具栏弹窗（HTML/CSS/JS）
├── options/                # 配置页（HTML/CSS/JS）
├── shared/                 # popup 与 options 共用的工具函数
├── lib/                    # 第三方库（qrcodejs，本地引入）
├── icons/                  # 16/48/128 PNG 图标
├── tools/
│   ├── generate-icons.py   # 重新生成图标的脚本
│   └── build-zip.sh        # 一键打包提交用的 zip
├── PRIVACY.md              # 隐私政策（中英）
├── STORE_LISTING.md        # Edge 商店字段填空指引
└── README.md
```

## 安装

[在 Microsoft Edge Add-ons 安装](https://microsoftedge.microsoft.com/addons/detail/ohdkbgokiemfbgggkeliojeanajfmfib)（免费，Public）。

## 本地加载（开发期）

1. 打开 `edge://extensions`
2. 左下角打开「开发人员模式」
3. 点「加载解压缩的扩展」，选择本目录

## 使用

1. **生成二维码**：点击工具栏图标，弹窗自动显示当前标签页 URL 的二维码。
2. **配置映射规则**：点弹窗右上角齿轮 → 打开配置页 → 添加 / 编辑规则 → 保存。
   - 源地址可只写域名（协议+主机+端口），也可带路径前缀；多条规则同时命中时，
     路径前缀更具体的优先。
   - 例：源 `http://127.0.0.1:5500` → 目标 `https://xxxxx.dpdns.org`
     时，访问 `http://127.0.0.1:5500/foo?x=1` 会生成 `https://xxxxx.dpdns.org/foo?x=1` 的二维码。
   - 本地文件例：源 `file:///Users/you/static-design` → 目标 `https://static.example.org`，
     打开该目录下的 html 文件即可生成公网地址的二维码。
3. **本次禁用映射**：弹窗里的「使用域名映射」开关，关闭后立即用原始地址重画二维码。
   只在本次弹窗有效，不会影响保存的规则。
4. **复制链接**：弹窗里的「复制」按钮一键复制二维码对应的链接。
5. **导入 / 导出规则**：配置页可把规则导出为 JSON 文件，在另一台电脑导入合并
   （源地址重复的自动跳过）。
6. **端口域名模板**（可选）：配置页填 `https://p{port}.example.com` 后，
   当前页是 localhost / 127.0.0.1 带端口且没命中规则时，自动把 `{port}`
   换成本地端口生成二维码。配合通配域名隧道 + 本机 Caddy 使用，
   见 [`tools/caddy/`](./tools/caddy/)：隧道只配一条 `*.example.com` 通配路由
   送到本机 18080，Caddy 按子域名 `p<端口>` 转发到对应本地端口，
   每个新项目不用再逐个配置域名。

## 打包提交

```bash
# 重新生成图标（可选，仅在你想换图标颜色/图案时）
python3 tools/generate-icons.py

# 打包成可上传到 Microsoft Partner Center 的 zip
bash tools/build-zip.sh
# → dist/qr-code-for-mobile-v<版本号>.zip
```

打包脚本会自动排除 `.idea/`、`tools/`、`*.md`、`*.zip`、`.DS_Store` 等开发期文件，
确保 `manifest.json` 在 zip 的第一层。

## 提交到 Microsoft Edge Add-ons

v1.0.0 已于 2026-12-21 上架 Microsoft Edge Add-ons（中英双语商店页，Public，免费）。
后续版本：改 `manifest.json` 版本号 → `bash tools/build-zip.sh` 打包 →
Partner Center 上传新包 → 按 [`STORE_LISTING.md`](./STORE_LISTING.md) 核对商店页 → 提交。

## 数据存储

规则保存在 `chrome.storage.sync`，登录同一 Microsoft 账号的 Edge 浏览器会自动同步。
不希望同步的话，把 `shared/mapping.js` 里 `chrome.storage.sync` 改成 `chrome.storage.local`。

## 不支持的页面

`edge://`、`chrome://`、`about:` 等内部协议页面无法生成二维码，弹窗会显示提示。
本地 `file://` 页面需先配置映射规则、转换成 http(s) 公网地址后才能生成可扫码的二维码。

## 第三方代码

- 二维码生成：[davidshimjs/qrcodejs](https://github.com/davidshimjs/qrcodejs) (MIT License)
  通过 `lib/qrcode.min.js` 本地引入。

## 许可

MIT


## Cookie 管理（v1.3.0）

弹窗顶部「Cookie」页签可查看、编辑、新增、删除当前站点的 Cookie。导入支持 JSON、Header String、Netscape，导出支持这三种格式并直接复制到剪贴板，格式与 Cookie-Editor 兼容。Cookie 功能使用一次性授予的 Cookie 和全站访问权限，授权后切换站点无需重复申请。只用二维码功能不会读取 Cookie。Cookie 数据只在本机处理，不上传。
