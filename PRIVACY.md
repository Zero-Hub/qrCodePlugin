# Privacy Policy / 隐私政策

_Last updated: 2026-12-22_

## English

**QR Code for Mobile** ("the extension") generates a QR code for the URL of the active browser tab. It can rewrite that URL using user-defined mapping rules (origin and optional path prefix) and an optional port-domain template for local development servers.

### What data the extension accesses

- **The URL of the currently active tab.** Read only when you click the toolbar icon, used in-memory to generate the QR code. It is not persisted, transmitted, or shared.
- **User-defined settings.** Mapping rules and the optional port-domain template you enter in the options page. Stored via the browser's sync storage; if you are signed in, the browser may sync them across your own devices. The extension operates no server.
- **Cookies for the active site.** When you open the Cookie tab, the extension reads, edits, creates, deletes, imports, or exports cookies for the current `http` or `https` site. Cookie data is processed locally and is not transmitted.
- **Rule export/import.** Export writes your rules to a JSON file you choose; import reads a JSON file you pick. Both happen only when you click the corresponding button, and the file stays on your device.

### Network requests

The extension makes no network requests during normal use. The single exception is the optional "Check local Caddy" button in the options page: when you click it, the extension sends one health-check request either to the health subdomain derived from your own port-domain template, or, if no template is set, to the local address 127.0.0.1 port 18080. No personal data is sent; the response is only used to show whether your local proxy is running.

### What the extension does NOT do

- No collection, transmission, remote storage, sale, or sharing of personal data.
- No browsing-history tracking, analytics, telemetry, advertising, or third-party SDKs.
- No requests to servers controlled by the extension author.

### Permissions explained

- `activeTab` — read the current tab URL when you open the popup.
- `storage` — save your mapping rules and template.
- `cookies` — read and edit cookies for the current site when you use the Cookie tab.
- `tabs` — read the active tab URL and identify the current site.
- Host permission for all URLs — used by the optional Cookie management feature and the local Caddy health check. Cookie data is read and edited only when you open and use the Cookie tab.

### Data retention

Settings persist until you delete them in the options page or uninstall the extension.

### Contact

Please open an issue on the project repository.

---

## 简体中文

**QR Code for Mobile**（下称「本扩展」）用于把当前标签页 URL 生成二维码，并可按用户配置的映射规则（域名及可选路径前缀）和可选的端口域名模板改写地址，方便本地开发真机调试。

### 本扩展访问的数据

- **当前标签页的 URL**：仅在点击工具栏图标时读取，在内存中生成二维码，不持久化、不上传、不共享。
- **用户配置**：你在配置页填写的映射规则和端口域名模板，通过浏览器同步存储保存；登录账号时浏览器可能在你自己的设备间同步。本扩展不运行任何服务器。
- **当前站点 Cookie**：打开 Cookie 页签时，扩展读取、编辑、新增、删除、导入或导出当前 `http` 或 `https` 站点的 Cookie。Cookie 数据只在本机处理，不上传。
- **规则导入导出**：导出把规则写成你选择的 JSON 文件，导入读取你选择的 JSON 文件，均只在你点击对应按钮时发生，文件只留在本机。

### 网络请求

日常使用不发起任何网络请求。唯一例外是配置页可选的「检测本机 Caddy」按钮：点击时发出一次健康检查请求，目标是你自己端口模板推导出的 health 子域名；未填模板时，目标为本机 127.0.0.1 的 18080 端口。请求不携带个人数据，响应仅用于显示本机代理是否运行。

### 本扩展不做的事

- 不收集、不上传、不在远程服务器存储、不出售、不共享任何个人数据。
- 不跟踪浏览历史，不使用分析、遥测、广告或第三方 SDK。
- 不向扩展作者控制的服务器发起请求。

### 权限说明

- `activeTab`：打开弹窗时读取当前标签页 URL。
- `storage`：保存映射规则和端口模板。
- `cookies`：在使用 Cookie 页签时读取和编辑当前站点 Cookie。
- `tabs`：读取当前标签页 URL 并识别当前站点。
- 全站访问权限：用于 Cookie 管理功能和本机 Caddy 健康检查。只有打开并使用 Cookie 页签时，扩展才会读取或修改 Cookie 数据。

### 数据保留

配置保留至你在配置页删除或卸载扩展为止。

### 联系方式

请在项目仓库提 Issue。
