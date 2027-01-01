# Mailbrief 邮件简报（dsh-mailbrief）

在 DeepSeek Harness **左侧边栏**添加“邮件简报”入口。入口只显示**未读邮件总数**；点击后在中间主区域打开多邮箱汇总页面：把已连接邮箱的最新邮件合并为**最新 15 封**，点击任意一封查看**纯文本内容总结**，并可标为已读/未读、标记/取消标记或删除（同步远程邮箱）。支持**多个邮箱账号**；服务商只保留 **Gmail、Outlook 和自定义 IMAP**：Gmail 和 Outlook 都是**只有一个授权按钮的一键浏览器 OAuth 登录**（完成本机 Google / Microsoft OAuth 公共客户端预配置后，无需填写邮箱、Client ID、Client Secret 或回调地址）；自定义 IMAP 支持**授权码**和**密码**两种登录方式。

## 功能说明

- **左侧边栏入口 + 未读数量**：通过 `sidebar.panellist` 与 `sidebar.panellist.trailing` 注册。展开时在“邮件简报”文字右侧显示未读数量徽标，收起时数字显示在图标右上角；配置了邮箱且无未读时显示 `0`，展开时超过 999 显示 `999+`，收起时使用更紧凑的 `99+` 上限。首次加载未读数时显示 `…` 占位；未连接任何邮箱时不显示徽标。未读数是所有已连接邮箱收件箱 `UID SEARCH UNSEEN` 的真实总数（不是最新 15 封里的未读数）。全部邮箱连接失败时显示 `!`；部分邮箱失败时仍显示成功邮箱的未读数，并用警示色边框提示。
- **多邮箱账号汇总**：可添加、编辑、移除多个 IMAP 邮箱账号。每个账号分别读取自己收件箱最新 15 封邮件，再按邮件时间合并、排序并取全局最新 15 封（因此某个邮箱不会独占列表）。列表每封邮件下方显示所属邮箱，详情页显示邮箱标签。
- **收取邮件**：主页面右上角提供 **“收取邮件”** 按钮，点击后立即连接所有已配置邮箱，强制绕过缓存获取最新邮件列表与未读数；按钮在收取期间显示“正在收取…”，列表上方显示“上次收取”时间。后台仍每 2 分钟自动静默收取一次，页面隐藏时跳过，重新变为可见时立即刷新。
- **点击查看总结**：在主页面选择邮件后，右侧显示发件人、主题、时间、所属邮箱、附件名称、**内容总结**和可展开的原文纯文本摘录。
- **邮件操作并同步远程邮箱**：在详情页可点击“标为已读 / 标为未读”“标记 / 取消标记”和“删除”。已读状态同步 `\Seen`，标记同步 `\Flagged`；删除优先移动到远程邮箱的废纸篓（服务器支持 `MOVE` 时使用 `UID MOVE`，否则 `UID COPY` 到废纸篓后用 `\Deleted` + `UID EXPUNGE` / `EXPUNGE`），不会直接永久删除。操作前校验 `UIDVALIDITY`，操作后清空缓存并刷新列表、未读数和详情状态；找不到废纸篓时取消删除并提示。左侧列表显示未读圆点，已标记的邮件显示星标。
- **AI 摘要（可选）+ 本地回退**：默认只用本地摘录式摘要，不向模型发送邮件内容。手动勾选“使用 AI 生成邮件摘要”后，点击邮件会把发件人、主题、时间和正文（最多 12,000 字符）发送给设置页指定的 **AI 总结模型**（未指定时使用当前 DSH 默认模型），请用简体中文总结；模型不可用、未配置模型或请求失败时，自动改用本地摘录式摘要，并在总结卡片下方提示“AI 摘要暂不可用，已显示本地摘要”。
- **指定总结模型**：设置页提供 **“AI 总结模型”** 下拉框，可选择“跟随 DSH 默认模型”或列出 DSH 当前可用的各个服务商与具体模型。选择会保存到本机 `.dsh/mailbrief-preferences.json`；切换后已选邮件的详情会按新模型重新获取摘要。每个账号仍独立选择是否开启 AI 摘要。
- **AI 摘要持久化（仅当前页 15 封）**：同一封邮件（同一邮箱账号、`UIDVALIDITY`、UID）对同一模型只生成一次 AI 摘要，结果保存到本机 `~/.dsh/mailbrief-summary-cache.json`（Windows 为 `%USERPROFILE%\.dsh\mailbrief-summary-cache.json`），之后再次点击、强制刷新或重启 DSH 都会直接复用，不会重复请求模型。**持久文件始终只保留当前聚合页最新 15 封邮件对应的摘要**：新邮件到达、列表刷新或账号变化导致某封邮件被挤出当前页时，它的缓存会被立即移除；不在当前页的邮件即使通过详情接口读取也不会写入持久文件。缓存文件只保存摘要文本、服务商、模型名和时间，不保存邮件正文、附件或凭据；同一封邮件尝试不同模型时分别保存（仍只属于当前页这 15 封）。模型调用失败后的本地回退摘要不会写入持久缓存，30 秒后可重试 AI。邮箱全部临时离线时保留上一次已知页面的摘要，避免因连接故障清空缓存。
- **邮箱设置**：设置页列出已连接邮箱及其未读数/连接状态，可分别编辑或移除，也可继续“添加邮箱账号”。服务商下拉只提供 **Gmail、Outlook、自定义** 三项。每个账号独立选择是否开启 AI 摘要、独立保存凭据。
- **Gmail 一键浏览器 OAuth 登录**：
  - 选择 **Gmail** 后表单**只保留一个“使用 Google 账号授权”按钮**。不需要填写邮箱地址、Client ID、Client Secret 或 Redirect URI；插件从本机 `~/.dsh/mailbrief-google-oauth.json`（Windows 为 `%USERPROFILE%\.dsh\mailbrief-google-oauth.json`）读取预先配置好的 Google **Desktop app** OAuth 客户端，并使用其中的 Client ID 与 Client Secret。
  - 点击按钮时，插件在 `127.0.0.1` 上临时启动一次性回环回调端口（例如 `http://127.0.0.1:<随机端口>/`），并打开 Google 授权页。该地址不依赖 DSH 的端口，也不需要提前在 Google 控制台登记；授权页中登录的 Google 账号由 Google 账号选择器决定，插件从 Google 的 ID token / userinfo 自动确认邮箱。
  - 如果编辑的是已有 Gmail OAuth 账号，表单只显示当前账号和“重新授权 Google 账号”按钮；授权时必须选择同一个邮箱，否则会被拒绝。
  - Gmail 使用 `openid email https://mail.google.com/` 范围。`https://mail.google.com/` 是 Gmail 的完整邮件范围（权限文案包含撰写、发送和删除）；Google 没有提供只允许 IMAP 读取的只读范围，而 Mailbrief 默认只用 `BODY.PEEK` 浏览，只有你在详情页主动点击已读、标记或删除按钮时才会修改远程邮箱，且不会发送邮件。
- **Outlook 一键浏览器 OAuth 登录**：
  - 选择 **Outlook** 后表单**只保留一个“使用 Microsoft 账号授权”按钮**，与 Gmail 一样不显示邮箱、Client ID、Client Secret 或 Redirect URI。插件从本机 `~/.dsh/mailbrief-microsoft-oauth.json`（Windows 为 `%USERPROFILE%\.dsh\mailbrief-microsoft-oauth.json`）读取预先配置好的 Microsoft Entra 公共客户端 Client ID；默认不需要 Client Secret。
  - 点击按钮时，插件在 `127.0.0.1` 上临时启动一次性回环端口（`http://localhost:<随机端口>/mailbrief-oauth-callback`），并打开 Microsoft 授权页。Microsoft 对 `localhost` 忽略端口，因此应用注册只需登记 `http://localhost/mailbrief-oauth-callback`；该地址不依赖 DSH 的端口。登录的 Microsoft 账号由 Microsoft 账号选择器决定，邮箱从 ID token 的 `email` / `preferred_username` / `upn` 自动确认。
  - 编辑已有 Outlook OAuth 账号时，表单只显示当前账号和“重新授权 Microsoft 账号”按钮；必须选择同一个 Microsoft 邮箱，否则会被拒绝。
  - Microsoft 使用 `openid profile email offline_access https://outlook.office.com/IMAP.AccessAsUser.All` 范围；IMAP 通过 `AUTHENTICATE XOAUTH2` 认证。授权页打开后，登录并同意 IMAP 访问权限即可。
  - 授权得到的刷新令牌与 Client Secret 只保存在本机 DSH 凭据库；访问令牌仅保存在宿主进程内存中，过期前自动用刷新令牌续期。访问令牌失效且刷新失败时，对应账号会显示连接失败，并可在设置页重新授权。
  - **OAuth 应用前提**：Google 与 Microsoft 都要求应用拥有自己的 OAuth Client ID，插件不能凭空生成。Gmail 和 Outlook 的客户端都由插件安装者在本机配置一次（见下方配置步骤）；配置完成后，两者的日常使用都只需点击一个按钮，无需再填写任何表单。
- **示例模式**：没有真实邮箱时，可在设置里点击“先看示例简报”。示例包含 2 个示例邮箱、15 封示例邮件、7 封未读，用来预览多邮箱汇总、左侧未读徽标和点击总结的完整界面；示例数据不会连接网络，也不会写入真实邮箱配置。
- **读取与浏览**：读取邮件头、正文和列表 Flag 都使用 `BODY.PEEK[...]` / `UID FETCH`，浏览和打开正文不会自动设置 `\Seen` 或 `\Flagged`。只有详情页的显式操作按钮会修改远程邮箱；不会发送邮件。附件不提供下载或预览，只显示文件名与大小；为读取正文，整封 MIME 原文（包含附件编码）会作为邮件正文的一部分一并取回宿主内存，附件不会写入磁盘。
- **自定义 IMAP（授权码 / 密码）**：服务商选择“自定义 IMAP”后，可在“登录方式”中选择 **授权码** 或 **密码**，填写 IMAP 服务器、端口（默认 993，SSL/TLS）、邮箱地址、可选用户名和对应凭据。两者都通过 `LOGIN` 认证，区别在于表单文案与使用提示：授权码适用于 QQ、163、126 等使用客户端授权码的邮箱（请先在网页端开启 IMAP），密码适用于允许 IMAP 密码登录的自建或企业邮箱。QQ 常见服务器如 `imap.qq.com:993`，163 / 126 为 `imap.163.com:993` / `imap.126.com:993`。
- **HTML 清洗**：邮件 HTML 只在宿主端转换为纯文本，脚本、样式与标签不会进入 Web UI；总结与邮件字段均按纯文本渲染。
- **凭据保护**：邮箱授权码、OAuth Client Secret、OAuth 刷新令牌只保存在本机 DSH 凭据库的 `mailbrief/accounts` 记录中（`kind: 'grant'`，`payload.version: 2`），不会返回浏览器，也不会写入插件配置文件；面板展示的邮箱信息始终不含这些密钥。Google Desktop 客户端 JSON（含 Client ID 与 Client Secret）保存在用户主目录的 `.dsh/mailbrief-google-oauth.json`，Microsoft Entra 公共客户端配置保存在 `.dsh/mailbrief-microsoft-oauth.json`，均不放进插件包、不提交 Git；建议仅当前 Windows 用户可读。修改服务商、邮箱地址、用户名、IMAP 服务器或端口后，必须重新输入授权码，旧授权码不会被发送到新的服务器；同一账号的连接身份完全不变时才允许在密码模式下留空沿用授权码。旧版 Outlook OAuth 账号的 Client Secret 仍按原来的规则保存在凭据库中。
- **兼容旧版单账号记录**：如果本机凭据库中还有上一版的 `mailbrief/account` 记录，会先作为 ID 为 `account-1` 的账号读取出来；首次成功保存或移除账号时写入新的 v2 多账号记录并删除旧记录。未执行写入前不会改动旧记录。
- **本机接口防护与回调**：所有 `/mailbrief/*` 接口只接受回环主机与同源页面（以及 DSH 桌面应用自身协议）的请求，拒绝跨站来源、`Sec-Fetch-Site: cross-site` 与 DNS 重绑定 Host；响应使用 `no-store`，不添加 CORS 头。Gmail 与 Outlook 的一次性回环端口都只绑定 `127.0.0.1`，只处理带有效 `state` 的回调；state 不可猜测、10 分钟过期，完成、出错或取消后立即停止监听。DSH 的匿名回调路径 `/mailbrief-oauth-callback` 仅为兼容旧版 Web 客户端保留，不再用于 Gmail / Outlook 的默认流程。
- **缓存**：每个账号的收件箱列表分别缓存 30 秒，邮件详情与成功摘要缓存 10 分钟（浏览器端详情缓存同样带 10 分钟有效期并绑定账号的 `UIDVALIDITY`）；“刷新”强制绕过列表缓存与详情缓存（重试详情时）。AI 失败后回退的本地摘要只缓存 30 秒（浏览器端不缓存回退结果），过期或点击“重试”会重新尝试模型；成功的 AI 摘要按“账号 + 连接信息 + UIDVALIDITY + UID + 模型”持久保存，优先于内存缓存复用，但每次刷新列表都会按当前页最新 15 封裁剪持久文件。切换所选模型后会按新模型读取或生成摘要；保存/移除账号、邮件操作成功、账号连接信息或 `UIDVALIDITY` 变化时清空相关内存缓存，移除账号或断开全部账号时同步删除其持久摘要；若当前正在阅读的邮件只是被新邮件挤出最新 15 封，会保留当前总结并显示提示，不会自动跳走。

## Gmail OAuth 配置步骤

> Google 应用只需要配置一次：完成后，Gmail 的日常使用只保留一个授权按钮，不再填写邮箱或应用凭据。下面的步骤由插件安装者完成；普通使用不必重复。

1. 打开 [Google Cloud Console](https://console.cloud.google.com/) → **Google Auth Platform → 品牌塑造 / 目标对象**。填写应用名称与支持邮箱，用户类型选择“外部”；测试阶段把要登录的 Gmail 地址添加到 **测试用户**。数据访问中需要 `openid`、`https://www.googleapis.com/auth/userinfo.email`（或 `email`）以及 `https://mail.google.com/`。
2. 打开 **Google Auth Platform → 客户端 → 创建客户端**，应用类型选择 **桌面应用**（不要选 Web 应用）。无需登记重定向 URI：Google Desktop 客户端允许授权请求使用任意端口的回环地址。
3. 创建后下载 JSON，或复制 Client ID 与 Client Secret，保存为 `%USERPROFILE%\.dsh\mailbrief-google-oauth.json`（Linux/macOS 为 `~/.dsh/mailbrief-google-oauth.json`）。文件格式为标准的 `{"installed":{"client_id":"…","client_secret":"…"}}`；不要把它放进插件目录或提交到 Git。
4. 在 Mailbrief 设置中点击“添加邮箱账号”，服务商选择 **Gmail**。表单只有一个“使用 Google 账号授权”按钮；点击后在浏览器里选择 Google 账号并同意访问。授权完成后插件自动验证 IMAP 登录、保存账号并返回邮件简报，全程不需要填写邮箱地址或应用凭据。若弹窗被拦截，表单会显示“重新打开授权页面”链接。

说明：Google 测试模式下的授权同意屏幕有有效期，且仅测试用户可登录；如需长期给他人使用，需要按 Google 的 OAuth 验证政策发布应用。未验证应用会出现“此应用未经 Google 验证”的提示，确认应用名是自己配置的 Mailbrief 后可点击“继续”。Gmail 的一次性回环回调地址形如 `http://127.0.0.1:<随机端口>/`，与 DSH 的端口无关；企业网络或 Google 账号策略禁止本机回环回调时，仍需要在受控设备上完成授权。

### 网络与系统代理

如果本机访问 Google / Microsoft 依赖系统代理（例如 Clash 的 `127.0.0.1:7897`），Mailbrief 会自动读取 Windows 当前用户的系统 HTTP 代理设置（环境变量 `HTTPS_PROXY` / `HTTP_PROXY` 优先），并把 OAuth 令牌交换、用户信息请求以及 Gmail / Outlook / 自定义 IMAP 的 TLS 连接都通过该 HTTP 代理的 `CONNECT` 隧道发出。OAuth 页面在浏览器里能打开、但 Node 直连超时的环境中，无需额外给 DSH 设置环境变量。暂不支持 SOCKS-only 代理；如果系统代理只提供 SOCKS，请开启 HTTP/混合端口或使用 TUN 模式。

## Outlook / Microsoft OAuth 配置步骤

> 与 Gmail 一样，Microsoft 应用只需配置一次；完成后的 Outlook 日常使用只保留一个授权按钮，不再填写邮箱、Client ID、Client Secret 或回调地址。

1. 使用拥有 **Microsoft Entra 租户**的账号登录 [Azure 门户](https://portal.azure.com/)（工作/学校账号，或已经为个人 Microsoft 账号创建了 Azure 租户的账号）。注意：尚未创建 Azure 租户的纯个人 Outlook.com 账号会进入占位“Microsoft Services”租户，无法注册应用；需要先创建工作/学校账号或创建 Azure 租户。打开 **Microsoft Entra ID → 应用注册 → 新注册**。
2. 名称填写 `Mailbrief Desktop`；受支持的账户类型选择 **任何组织目录中的账户和个人 Microsoft 账户**（插件使用 `/common` 端点）。在“重定向 URI”处选择平台 **移动和桌面应用程序**，填写 `http://localhost/mailbrief-oauth-callback`（不要写端口；Microsoft 对 `localhost` 忽略端口，因此插件每次授权可使用随机端口）。点击“注册”。
3. 打开新应用的 **身份验证** 页面，在“高级设置”中把 **允许公共客户端流** 设为 **是**。本插件使用授权码 + PKCE 的公共客户端流程，不需要创建 Client Secret。若使用机密客户端，也可以在本地 JSON 中额外提供 `clientSecret`。
4. 打开 **API 权限**，确认已有 Microsoft Graph 的 `openid`、`profile`、`email`、`offline_access`；再添加委托权限 **Office 365 Exchange Online → IMAP.AccessAsUser.All**（可在“我的组织使用的 API”中搜索 Office 365 Exchange Online）。组织账户可能需要管理员同意；个人 Outlook.com 账户同意时由用户授权。
5. 复制应用概览中的 **应用程序(客户端) ID**，保存为 `%USERPROFILE%\.dsh\mailbrief-microsoft-oauth.json`（Linux/macOS 为 `~/.dsh/mailbrief-microsoft-oauth.json`）：

   ```json
   { "clientId": "你的应用程序客户端 ID" }
   ```

   可选字段 `clientSecret` 仅在使用机密客户端时需要；默认公共客户端留空。不要把该文件放进插件目录或提交到 Git。
6. 在 Mailbrief 设置中添加账号，服务商选择 **Outlook**。表单只有一个“使用 Microsoft 账号授权”按钮；点击后在浏览器里选择 Microsoft 账号并同意 Outlook IMAP 权限。授权完成后插件自动验证 IMAP 登录、保存账号并返回邮件简报。若弹窗被拦截，表单会显示“重新打开授权页面”链接。

说明：Microsoft 365 或 Exchange 管理员可能禁用 IMAP 或阻止未授权应用访问 IMAP，此时会看到“授权成功，但无法通过 IMAP 登录邮箱”的提示；请确认邮箱已开启 IMAP 且有相应权限。个人 Outlook.com 账户也需要在邮箱设置中启用 IMAP。一次性回环地址形如 `http://localhost:<随机端口>/mailbrief-oauth-callback`，与 DSH 的端口无关。

## 安装说明

### 前置条件

- DSH `^0.4.0-rc.2`（当前会话运行版本为 `0.4.0-rc.2`）。
- Node.js ≥ 18（插件无第三方 npm 运行时依赖，使用 Node 内置 `tls` / `net` / `crypto` 与 Web 标准 API）。
- 一个或多个已开启 IMAP 服务的邮箱账号。Gmail / Outlook 使用一键浏览器 OAuth（插件安装者需按上方步骤一次性配置本机 Google Desktop 客户端或 Microsoft Entra 公共客户端）；QQ / 163 / 126 或其他邮箱请选择“自定义 IMAP”，开启 IMAP 服务后使用授权码或密码登录（QQ / 163 / 126 通常使用授权码；服务器与端口请填写对应服务商提供的 IMAP 信息）。

### 方式一：通过 DSH 插件管理器安装本地目录

1. 在 DSH 中打开 **设置 → 插件管理器**，添加本地插件，选择本目录（即 `dsh-mailbrief`，`package.json` 所在目录），或在 Agent 中对本目录调用 `plugin_manager` 的 `install_bundle`。
2. 安装后，左侧边栏会出现 **邮件简报** 入口；尚未连接邮箱时中间页面显示“还没有连接邮箱”。
3. 点击入口，在页面右上角点击齿轮按钮（或空状态里的“连接邮箱”），添加第一个邮箱账号。Gmail / Outlook 都只需点击各自的授权按钮；其他邮箱选择“自定义 IMAP”，再选择授权码或密码。

### 更新与卸载

- 本目录以链接方式安装时，修改文件后可在插件管理器中对该插件行重新启用（`plugin_manager` 的 `set_plugin`，`enabled: true`）以触发重载；浏览器端模块由 DSH 客户端热更新机制加载。
- 可以在设置页逐个移除邮箱账号，移除时会删除对应的本机授权码、OAuth 刷新令牌与 Client Secret；也可调用 `/mailbrief/disconnect` 删除全部账号。移除账号不会自动前往 Google/Microsoft 撤销该 OAuth 应用在账号上的授权，如需彻底撤销，请到 Google/Microsoft 账户安全页移除该应用的访问权限。卸载插件本身不会自动清理凭据库中的 `mailbrief/accounts` 记录。

## 使用说明

1. **打开页面并收取邮件**：点击左侧边栏“邮件简报”，数字徽标代表所有已连接邮箱的总未读数。点击主页面右上角的“收取邮件”按钮可立即连接所有邮箱获取最新邮件；列表上方显示上次收取时间。
2. **连接邮箱**：在空状态点击“连接邮箱”，或在设置页点击“添加邮箱账号”。Gmail 只显示“使用 Google 账号授权”按钮；Outlook 只显示“使用 Microsoft 账号授权”按钮；点击后选择账号并同意即可。自定义 IMAP 填写 IMAP 服务器、端口、邮箱地址，并选择“授权码”或“密码”后填写对应凭据。
3. **选择总结方式与模型**：默认不勾选“使用 AI 生成邮件摘要”，点击邮件只在本机做摘录式摘要；勾选后点击邮件会调用设置页上方“AI 总结模型”指定的模型，未指定则跟随 DSH 默认模型。同一封邮件对同一模型只生成一次 AI 摘要并持久保存；持久文件只保留当前页最新 15 封邮件的摘要，被挤出页面的邮件缓存会被移除。每个邮箱账号分别保存是否开启 AI 摘要的选项，模型选择为全局设置。
4. **添加更多邮箱**：在设置页点击“添加邮箱账号”，重复上述表单。账号会出现在“已连接的邮箱”列表中，各自显示未读数和连接状态。返回邮件简报即可看到合并后的最新 15 封邮件。
5. **查看与筛选**：主页面左侧列出合并后的最新 15 封邮件及所属邮箱，右侧显示内容总结；可展开“查看原文摘录”，或点击“在邮箱中打开”跳转到对应服务商的网页邮箱首页。
6. **编辑 / 重新授权**：在设置页对某个邮箱点击“编辑”。自定义 IMAP 可修改显示名称、AI 摘要开关、登录方式、授权码/密码或 IMAP 服务器；Gmail / Outlook OAuth 账号只显示当前账号和对应的“重新授权”按钮，点击后重新走浏览器授权。Gmail / Outlook OAuth 账号保存时都会重新走浏览器授权；自定义 IMAP 若更改了邮箱地址、用户名、IMAP 服务器或端口，需要重新输入授权码或密码。旧版本保存的 QQ / 163 / 126 / iCloud / 密码模式 Gmail 或 Outlook 账号仍会正常读取，点击编辑时会以“自定义 IMAP”呈现并保留原服务器地址。点击“移除”并确认后，该账号的凭据会从本机删除，左侧未读数随之更新。
7. **自动收取**：除手动“收取邮件”外，插件每 2 分钟自动静默收取一次；页面不可见时跳过，切回页面时会立即收取一次。手动收取会显示“正在收取…”状态。

## 数据与隐私

- Mailbrief 只连接你显式配置的 IMAP 服务器，使用隐式 TLS（`tls.connect`，校验证书，最低 TLS 1.2）。密码模式使用 `LOGIN`；OAuth 模式使用 `AUTHENTICATE XOAUTH2`。不支持 STARTTLS 端口 143 或非加密连接。
- 每个邮箱的列表请求只读取服务器上最新 15 个 UID 的 `FROM / TO / CC / SUBJECT / DATE / MESSAGE-ID / CONTENT-TYPE` 头与 `FLAGS / INTERNALDATE / RFC822.SIZE`，再用 `UID SEARCH UNSEEN` 统计整个收件箱的未读总数；点击邮件时才按账号 ID 与 UID 获取正文。正文读取始终使用带上限的 `BODY.PEEK[]<0.N>`：已知邮件大于 8 MB 时只取前 512 KB，大小未知时最多取前 8 MB，并按 `RFC822.SIZE` 标记是否截断。超过 8 MB 的邮件摘要可能不完整。
- 默认不开启 AI 摘要；手动开启后，点击邮件时邮件正文（最多 12,000 字符）会被发送给设置的总结模型（未指定时跟随 DSH 默认模型）。关闭后只在本机做摘录式总结。成功的 AI 摘要按邮件和模型持久保存，但只保留当前页最新 15 封邮件对应的缓存；本地回退摘要不持久保存。持久缓存只包含摘要文本、模型标识与生成时间，不包含正文或附件，并会在邮件离开当前页、移除账号或断开账号时清理。
- OAuth 登录只在你的浏览器与 Google/Microsoft 授权页面之间进行；授权码在宿主端换取访问令牌与刷新令牌。访问令牌只缓存在宿主内存中；刷新令牌、Client Secret 与邮箱授权码保存在本机 DSH 凭据库。OAuth 回调页不会回显任何令牌或密钥。
- 本地摘要为确定性抽取式算法，不调用模型，适合短邮件或模型不可用时兜底；它不是语义理解，可能漏掉长邮件中的次要信息。
- 附件仅显示文件名与大小，不提供下载、预览或落盘；为计算大小，宿主会在内存中解码当前邮件（受 12 MB 字面量上限保护）中的附件编码。邮件中的链接不会自动打开。
- 服务器 `UIDVALIDITY` 变化意味着 UID 可能指向不同邮件：客户端会把列表中的 `UIDVALIDITY` 随详情请求发送，宿主校验不一致时返回 `uidvalidity-changed`，客户端刷新账号列表并重新选择邮件，而不是读取旧 UID 对应的另一封邮件。
- 当前实现不修改邮件状态，因此点击查看总结不会把未读邮件标为已读。

## 已知限制

- IMAP 仅支持隐式 TLS（通常 993 端口）。密码模式仅支持 `LOGIN`；OAuth 模式仅支持 `XOAUTH2`（当前支持 Gmail 与 Outlook），不支持仅 STARTTLS、验证码、设备码流程、客户端证书或需要额外代理认证的服务器。
- Gmail / Outlook 的 OAuth 需要自备 OAuth 应用与 Client ID；Google 的测试同意屏幕、应用验证政策、测试用户限制，以及 Microsoft 租户要求、管理员同意/IMAP 策略均由服务商侧决定。Gmail 与 Outlook 都使用插件临时启动的一次性回环端口，不依赖 DSH 端口；Microsoft Entra 中只需登记不带端口的 `http://localhost/mailbrief-oauth-callback`。
- Gmail / Outlook 现已统一使用浏览器 OAuth，不再在表单中提供应用专用密码入口（旧版本保存的密码模式账号仍可读取，编辑时会转为自定义 IMAP）。自定义 IMAP 的“授权码”和“密码”底层都是 IMAP `LOGIN`，不会以明文 HTTP 传输，且始终要求 SSL/TLS。
- 最多支持 20 个邮箱账号（`MAX_ACCOUNTS`）。每个账号仅读取 `INBOX`，不包含归档文件夹、标签、垃圾邮件或已删除邮件。
- “最新 15 封”是按各账号最新 15 封合并后，再按邮件的 `Date` 头（缺失时用服务器 `INTERNALDATE`）倒序取前 15 封；同一账号内若有日期头异常，跨账号顺序可能与该账号的 UID 到达顺序略有差异。
- 如果某个账号连接失败，其未读数不会计入总数；页面会列出失败账号，侧栏数字仅代表成功连接的邮箱并带警示样式。全部账号失败时侧栏显示 `!`。
- OAuth 刷新令牌失效、被撤销或 Client Secret 更改后，账号会进入连接失败状态，需要在设置页重新授权。刷新令牌续期是尽力而为的；如果服务商在刷新时轮换刷新令牌，宿主会尝试写回凭据库，写入失败不会影响当前访问令牌，但之后可能需要重新授权。
- 超大邮件（已知超过 8 MB）只读取前 512 KB，大小未知时最多读取前 8 MB，用于总结的原文可能不完整；IMAP 响应行长 4 MB、字面量 12 MB 的安全上限也限制了极端邮件的读取。控制类命令超时 45 秒，正文读取超时 120 秒。
- 本地摘录式摘要对中文/英文按句子和词频启发式选择，不保证覆盖所有要点。AI 摘要依赖所选模型（或 DSH 默认模型）的可用性、凭证与配额，失败时自动回退。
- 不提供邮件回复、转发、发送、永久删除或移动到任意文件夹的功能；删除只会移动到远程邮箱的废纸篓，找不到废纸篓时会取消。标记指 IMAP `\Flagged`（星标），不是自定义文件夹或标签。

## 目录结构与测试

```
dsh-mailbrief/
├─ index.js              # Host：多账号凭据、IMAP、OAuth PKCE/令牌刷新、未读统计、汇总、摘要、HTTP 路由
├─ client.js             # Client：左侧边栏入口与未读数、主页面、OAuth 授权表单/轮询、多账号设置、示例模式
├─ lib/
│  ├─ imap.js            # 无依赖 IMAP4rev1 客户端（TLS、LOGIN/XOAUTH2、字面量、BODY.PEEK、STORE 标记、移动到废纸篓）
│  ├─ mime.js            # MIME/编码/HTML 清洗（纯文本化）
│  ├─ proxy.js           # 系统 HTTP 代理 CONNECT 隧道（OAuth 与 IMAP）
│  └─ summary.js         # DSH 模型摘要与本地摘录式摘要
├─ locale/
│  ├─ en.json            # 插件管理器英文显示信息
│  └─ zh.json            # 插件管理器中文显示信息
├─ test/
│  ├─ mime.test.mjs      # MIME 解析、编码、HTML 清洗、截断 multipart
│  ├─ imap.test.mjs      # 本地 mock IMAP：登录、字面量、部分读取、SEARCH UNSEEN、FLAGS/MOVE 写入、错误
│  ├─ summary.test.mjs   # 模型摘要、回退、本地摘要
│  ├─ client.test.mjs    # 客户端模块、多账号示例数据、未读徽标文案、主题 CSS
│  ├─ host.test.mjs      # 双邮箱 mock：汇总、未读总数、CRUD、缓存、失败隔离、旧记录迁移、邮件操作路由
│  └─ oauth.test.mjs     # Google/Microsoft OAuth PKCE 流程、XOAUTH2、刷新令牌、取消/拒绝/错配
├─ icon.svg              # 插件管理器图标
├─ cordis.patch.yml      # Bundle 插入行
├─ package.json
└─ README.md
```

在本目录运行测试：

```sh
npm test
# 或单独运行：
node --check client.js && node --check index.js
node test/mime.test.mjs
node test/imap.test.mjs
node test/summary.test.mjs
node test/client.test.mjs
node test/host.test.mjs
node test/oauth.test.mjs
```

测试全部使用 Node 内置模块，不需要联网或真实邮箱账号。`oauth.test.mjs` 使用本地 OAuth mock 与 XOAUTH2 mock IMAP，验证 PKCE verifier 与 challenge 匹配、Google/Microsoft 授权 URL 范围、Client Secret 可选/必填规则、授权码交换、XOAUTH2 登录、缓存访问令牌、过期后刷新并写回轮换后的刷新令牌、账号错配/拒绝/取消/缺少 refresh token 等失败路径；不会访问 Google 或 Microsoft 的真实网络服务。

## 宿主接口（供维护者）

- `GET /mailbrief/accounts`：读取脱敏的邮箱账号列表（不含授权码、Client Secret、刷新令牌）。
- `POST /mailbrief/accounts`：添加账号（无 `id`）或编辑已有账号（带 `id`）；密码模式在此验证连接并保存。OAuth 模式请使用 `/oauth/start`。
- `POST /mailbrief/accounts/remove`：按 `id` 移除单个账号及其凭据。
- `POST /mailbrief/disconnect`：删除全部账号与凭据。
- `GET /mailbrief/inbox?refresh=1`：汇总所有邮箱：`accounts`（各账号的 `ok / authType / unreadCount / totalCount / uidValidity / error`）、`emails`（全局最新 15 封，带 `accountId / accountName / accountEmail / accountProvider`）、`unreadCount`、`failedCount`。没有账号时返回 `configured: false`。
- `GET /mailbrief/email?account=<账号ID>&uid=<UID>&uidv=<UIDVALIDITY>&refresh=1`：读取并总结指定账号的一封邮件，返回 `unread` 与 `flagged` 状态。
- `POST /mailbrief/email/action`：请求体为 `{ account, uid, uidv, action }`，`action` 支持 `markRead` / `markUnread` / `flag` / `unflag` / `delete`。宿主校验 `UIDVALIDITY` 与 UID 是否存在，执行 `UID STORE` 更新 `\Seen` / `\Flagged`，删除时移动到废纸篓；成功后清空邮件缓存并返回更新后的 `unread` / `flagged` 或 `deleted`。
- `GET /mailbrief/models`：返回 DSH 当前可用模型的分组列表、已保存的 `selected` 总结模型和 `defaultModel`（DSH 默认模型）。模型为空或 DSH 不提供列表接口时返回错误，不返回任何模型凭据。
- `POST /mailbrief/summary-model`：请求体为 `{ summaryModel: { provider, model } | null }`；校验模型在当前 DSH 模型列表中可用后保存到本机 `.dsh/mailbrief-preferences.json`。`null` 表示跟随 DSH 默认模型。
- `GET /mailbrief/oauth/config`：返回支持的邮箱服务商以及 `oneClickProviders: ['gmail', 'outlook']`；不返回任何密钥或固定回调地址。
- `POST /mailbrief/oauth/start`：创建待授权请求并返回 `state`、`authUrl`、`redirectUri`；不返回任何密钥。Gmail / Outlook 都只接受 provider 与 `authType: 'oauth'`（可选 `id` 用于重新授权），会忽略表单传来的邮箱、Client ID 与 Client Secret，分别使用本机 Google Desktop 客户端与 Microsoft Entra 公共客户端：Gmail 返回一次性 `http://127.0.0.1:<随机端口>/` 回调地址，Outlook 返回 `http://localhost:<随机端口>/mailbrief-oauth-callback`。
- `GET /mailbrief/oauth/status?state=<state>`：查询授权状态（`pending / completed / error`）；完成时仅返回脱敏账号。
- `POST /mailbrief/oauth/cancel`：取消尚未完成的授权请求。
- `GET /mailbrief-oauth-callback`：历史兼容的 OAuth 回调（独立注册为匿名路由；只有携带未过期且随机的 `state`、并通过 PKCE 校验的请求才会换取令牌）。Gmail 与 Outlook 的默认回调都由插件在 `127.0.0.1` 上临时启动的一次性回环 HTTP 服务接收，授权完成、出错或取消后立即关闭，不占用 DSH 端口。

除历史兼容回调外，接口只在 Host Web 服务上以默认鉴权注册，客户端通过同源 `fetch` 调用。一次性回环端口只处理带有效 `state` 的回调请求。
