/**
 * @local/mailbrief — browser half.
 *
 * A left-sidebar entry shows only the total unread email count. Selecting it
 * opens the merged brief in the main panel: the latest 15 emails across all
 * connected mailboxes, with click-to-open summaries. Mailbox management
 * (add / edit / remove) lives inside the same page.
 *
 * Hand-written plain-script factory source; no build step. The module id must
 * equal the installed package name verbatim.
 */
window.__ModuleLoader__.load({
  id: '@local/mailbrief',
  factory: function (require) {
    'use strict';

    var React = require('react');
    var h = React.createElement;

    var PACKAGE_NAME = '@local/mailbrief';
    var NS = 'mailbrief';
    var CSS_ID = 'client';
    var ROW_ID = 'mailbrief';
    var API_BASE = '/mailbrief';
    var INBOX_LIMIT = 15;
    var INBOX_POLL_MS = 120000;
    var DETAIL_CACHE_TTL_MS = 10 * 60 * 1000;
    var SIDEBAR_ORDER = 30;
    var MAX_UNREAD_BADGE = 999;

    /* ---------------- dictionaries ---------------- */

    var zhDict = {
      'title': 'Mailbrief',
      'demo.badge': '示例',
      'sidebar.label': '邮件简报',
      'sidebar.unreadAria': '未读邮件 {count} 封',
      'sidebar.unreadError': '未读邮件获取失败',
      'sidebar.partial': '部分邮箱连接失败，未读数来自其余邮箱',
      'sidebar.unreadSuffix': '封未读',
      'sidebar.loading': '正在获取未读邮件数',
      'page.title': '邮件简报',
      'page.settingsTitle': '邮箱设置',
      'page.subtitleEmpty': '汇总多个邮箱的最新邮件',
      'page.summary': '{accounts} 个邮箱 · {unread} 封未读',
      'page.demoSummary': '{accounts} 个示例邮箱 · {unread} 封未读',
      'page.summaryPartial': '{accounts} 个邮箱 · {unread} 封未读（{failed} 个连接失败）',
      'page.summaryError': '{accounts} 个邮箱 · 未读获取失败',
      'page.refresh': '刷新邮件',
      'page.fetchMail': '收取邮件',
      'page.fetching': '正在收取…',
      'page.settings': '邮箱设置',
      'page.back': '返回简报',
      'page.unconfiguredTitle': '还没有连接邮箱',
      'page.unconfiguredDesc': '连接一个或多个邮箱账号，Mailbrief 会把各收件箱的最新邮件汇总成最新 15 封简报，并把未读总数显示在左侧栏。',
      'page.connectMailbox': '连接邮箱',
      'page.loading': '正在获取最新邮件…',
      'page.errorTitle': '无法获取邮件',
      'mail.listTitle': '最新邮件',
      'mail.count': '{count} 封',
      'mail.unreadTotal': '共 {count} 封未读',
      'mail.lastFetched': '上次收取：{time}',
      'mail.unreadUnavailable': '未读数暂不可用',
      'mail.loading': '正在获取最新邮件…',
      'mail.emptyTitle': '收件箱里暂时没有邮件',
      'mail.emptyDesc': '有新邮件到达后，它们会自动出现在这里。',
      'mail.errorTitle': '无法获取最新邮件',
      'mail.refreshErrorTitle': '刷新失败，无法确认收件箱状态',
      'mail.retry': '重试',
      'mail.refreshError': '刷新失败，当前显示的是上次成功获取的邮件。',
      'mail.partialError': '有 {count} 个邮箱获取失败：{accounts}',
      'mail.selectTitle': '选择一封邮件',
      'mail.selectDesc': '从左侧列表中点击邮件，查看它的内容总结。',
      'mail.detailTitle': '邮件内容',
      'mail.outsideWindow': '这封邮件已不在最新 15 封中；下面仍是你刚才打开的邮件总结。',
      'mail.summary': '内容总结',
      'mail.aiBadge': 'AI 摘要',
      'mail.localBadge': '本地摘要',
      'mail.demoBadge': '示例摘要',
      'mail.aiFallback': 'AI 摘要暂不可用，已显示本地摘要。',
      'mail.original': '查看原文摘录',
      'mail.originalTruncated': '仅显示前 {count} 字，完整正文请前往邮箱查看。',
      'mail.summaryModel': '模型：{model}',
      'mail.attachments': '附件 {count} 个',
      'mail.noSubject': '（无主题）',
      'mail.unknownSender': '未知发件人',
      'mail.openInMailbox': '在邮箱中打开',
      'mail.markRead': '标为已读',
      'mail.markUnread': '标为未读',
      'mail.flag': '标记',
      'mail.unflag': '取消标记',
      'mail.flagged': '已标记',
      'mail.delete': '删除',
      'mail.deleteConfirm': '确认将这封邮件移到远程邮箱的废纸篓？',
      'mail.deleteConfirmButton': '确认删除',
      'mail.cancel': '取消',
      'mail.detailLoading': '正在阅读并生成总结…',
      'mail.detailErrorTitle': '无法读取这封邮件',
      'mail.noBody': '（这封邮件没有可提取的纯文本正文。）',
      'mail.to': '收件人',
      'mail.cc': '抄送',
      'mail.toLabel': '收件人：{value}',
      'mail.ccLabel': '抄送：{value}',
      'mail.unread': '未读',
      'mail.demoNotice': '示例邮件仅用于预览界面与交互，不会连接真实邮箱。',
      'mail.demoAccountLabel': '示例收件箱 · 仅用于预览',
      'time.yesterday': '昨天',
      'settings.introTitle': '连接你的邮箱',
      'settings.introDesc': 'Mailbrief 通过 IMAP 读取每个邮箱收件箱的最新 15 封邮件，合并为最新 15 封汇总简报，并统计各邮箱未读总数。默认使用 BODY.PEEK 只读浏览；只有在详情页点击“已读 / 标记 / 删除”等按钮时，才会把这些修改同步到远程邮箱。',
      'settings.accountsTitle': '已连接的邮箱',
      'settings.accountCount': '{count} 个邮箱',
      'settings.accountUnread': '{count} 封未读',
      'settings.accountError': '连接失败',
      'settings.accountErrorWith': '连接失败：{error}',
      'settings.addAccount': '添加邮箱账号',
      'settings.edit': '编辑',
      'settings.remove': '移除',
      'settings.removeConfirm': '移除 {email}？本机保存的授权码会一并删除。',
      'settings.removeConfirmButton': '确认移除',
      'settings.removing': '正在移除…',
      'settings.addTitle': '添加邮箱账号',
      'settings.editTitle': '编辑邮箱账号',
      'settings.formHint': '每个邮箱账号独立保存；可以继续添加多个账号，所有收件箱会合并到同一份简报。',
      'settings.cancel': '取消',
      'settings.provider': '邮箱服务商',
      'settings.email': '邮箱地址',
      'settings.emailPlaceholder': 'name@example.com',
      'settings.displayName': '显示名称（可选）',
      'settings.displayNamePlaceholder': '例如：工作邮箱',
      'settings.username': 'IMAP 用户名（可选）',
      'settings.usernamePlaceholder': '留空则使用邮箱地址',
      'settings.password': '邮箱密码',
      'settings.passwordPlaceholder': '请输入邮箱登录密码',
      'settings.passwordSavedPlaceholder': '已保存，留空表示不修改',
      'settings.authMethod': '登录方式',
      'settings.method.authCode': '授权码',
      'settings.method.password': '密码',
      'settings.authCode': '邮箱授权码',
      'settings.authCodePlaceholder': '请输入邮箱授权码（例如 QQ / 163 的客户端授权码）',
      'settings.hint.customAuthCode': '适用于 QQ、163、126 等需要授权码的邮箱：请填写对应 IMAP 服务器与端口（通常 993，SSL/TLS），并在邮箱网页端开启 IMAP 服务。',
      'settings.hint.customPassword': '适用于允许 IMAP 密码登录的自建或企业邮箱：请填写 IMAP 服务器、端口与邮箱登录密码，仍然只通过 SSL/TLS 连接。',
      'settings.passwordIdentityHint': '邮箱地址、用户名、IMAP 服务器或端口已更改，请重新填写授权码或密码。',
      'settings.imapHost': 'IMAP 服务器',
      'settings.imapPort': '端口',
      'settings.securityNote': '仅支持 SSL/TLS 加密的 IMAP 连接（通常端口 993）。',
      'settings.ai': '使用 AI 生成邮件摘要',
      'settings.modelTitle': 'AI 总结模型',
      'settings.modelLabel': '用于生成邮件摘要的模型',
      'settings.modelFollowDefault': '跟随 DSH 默认模型（{model}）',
      'settings.modelDefaultMissing': '未配置默认模型',
      'settings.modelHint': '这里指定后，所有开启 AI 摘要的邮箱都会使用该模型。同一封邮件对同一模型只生成一次并保存，之后直接复用。',
      'settings.modelLoading': '正在读取 DSH 可用模型…',
      'settings.modelSaving': '正在保存模型设置…',
      'settings.modelSaved': '已保存并切换摘要模型。',
      'settings.aiHint': '开启后，点击邮件时会把正文发送给上方指定的总结模型（未指定则使用 DSH 默认模型）；同一封邮件对同一模型只生成一次并保存，模型不可用时自动回退本地摘要。',
      'settings.aiOffHint': '关闭后仅使用本地摘录式摘要，不会把邮件正文发送给模型。',
      'settings.submit': '连接并验证邮箱',
      'settings.submitSaved': '保存并验证',
      'settings.saving': '正在连接并验证邮箱…',
      'settings.previewDemo': '先看示例简报',
      'settings.demoNotice': '当前是示例模式，展示的是内置示例邮件，不会连接真实邮箱。',
      'settings.exitDemo': '退出示例',
      'settings.privacy': '授权码仅保存在本机 DSH 凭据库，不会返回浏览器或写入插件配置文件。修改服务商、邮箱地址、用户名、IMAP 服务器或端口后必须重新填写授权码。',
      'settings.errEmail': '请填写有效的邮箱地址',
      'settings.errPassword': '请填写邮箱授权码或登录密码',
      'settings.errPasswordIdentity': '邮箱地址、用户名、IMAP 服务器或端口已更改，请重新填写授权码或登录密码',
      'settings.errHost': '请填写 IMAP 服务器地址',
      'settings.errPort': '端口必须是 1–65535 之间的整数',
      'settings.hint.qq': 'QQ 邮箱请先在网页版设置中开启 IMAP 服务，并使用授权码作为密码。',
      'settings.hint.163': '163 邮箱请先在网页版设置中开启 IMAP 服务，并使用客户端授权密码。',
      'settings.hint.126': '126 邮箱请先在网页版设置中开启 IMAP 服务，并使用客户端授权密码。',
      'settings.hint.gmail': 'Gmail 使用一键浏览器 OAuth 授权，无需在此填写应用专用密码。',
      'settings.hint.outlook': 'Outlook 使用一键浏览器 OAuth 授权，无需在此填写邮箱或应用凭据。',
      'settings.hint.icloud': 'iCloud 需开启双重认证，并使用 App 专用密码。',
      'settings.hint.custom': '填写支持 SSL/TLS 的 IMAP 服务器地址与端口。',
      'oauth.authMethod': '认证方式',
      'oauth.method.oauth': '浏览器授权登录',
      'oauth.method.password': '应用专用密码 / 授权码',
      'oauth.authMethodHint': '由邮箱服务商网页完成登录授权，不需要应用专用密码；授权完成后自动保存账号。',
      'oauth.googleHint': '点击下方按钮，使用 Google 账号登录并授权读取 Gmail；无需填写邮箱、Client ID 或 Client Secret。',
      'oauth.microsoftHint': '点击下方按钮，使用 Microsoft 账号登录并授权读取 Outlook 邮箱；无需填写邮箱、Client ID 或 Client Secret。',
      'oauth.emailHint': '浏览器中登录并授权的账号必须与填写的邮箱一致。',
      'oauth.clientId': 'OAuth Client ID',
      'oauth.clientIdPlaceholder': '粘贴 Client ID / 应用程序(客户端) ID',
      'oauth.clientSecret': 'OAuth Client Secret',
      'oauth.clientSecretGooglePlaceholder': 'Google OAuth 客户端通常都提供 Client Secret',
      'oauth.clientSecretSavedPlaceholder': '已保存的 Client Secret，留空表示不修改',
      'oauth.clientSecretOptionalPlaceholder': 'Web 客户端请填写 Client Secret；公共/桌面客户端可留空',
      'oauth.redirectUri': 'OAuth 回调地址（Redirect URI）',
      'oauth.copy': '复制',
      'oauth.copied': '已复制',
      'oauth.startButton': '跳转授权并保存',
      'oauth.reauthButton': '重新授权并保存',
      'oauth.googleStartButton': '使用 Google 账号授权',
      'oauth.googleReauthButton': '重新授权 Google 账号',
      'oauth.gmailCurrent': '当前 Gmail 账号：{email}。重新授权后会更新该账号的访问令牌。',
      'oauth.microsoftStartButton': '使用 Microsoft 账号授权',
      'oauth.microsoftReauthButton': '重新授权 Microsoft 账号',
      'oauth.microsoftCurrent': '当前 Outlook 账号：{email}。重新授权后会更新该账号的访问令牌。',
      'oauth.waiting': '等待浏览器完成授权…',
      'oauth.pendingTitle': '请在浏览器中完成授权',
      'oauth.pendingDesc': '已打开 {provider} 授权页面。请登录并同意访问邮件；完成后会自动回到 Mailbrief。',
      'oauth.openPage': '重新打开授权页面',
      'oauth.cancel': '取消授权',
      'oauth.errClientId': '请填写有效的 OAuth Client ID',
      'oauth.errClientSecret': '请填写 OAuth Client Secret',
      'oauth.secretCopy': '复制回调地址',
      'error.oauth-expired': '授权请求已失效，请重新发起授权。',
      'error.oauth-config': '未找到本机的邮箱授权配置，请重新安装或配置插件。',
      'error.trash-not-found': '未找到远程邮箱的废纸篓文件夹，已取消删除。',
      'error.store': '无法同步邮件标记，请重试。',
      'error.move': '无法将邮件移到废纸篓，请重试。',
      'error.copy': '无法将邮件复制到废纸篓，请重试。',
      'error.expunge': '邮件已移到废纸篓，但无法从收件箱移除原邮件。',
      'error.oauth-denied': '你已取消授权，或授权被拒绝。',
      'error.oauth-failed': '授权失败，请稍后重试。',
      'error.oauth-network': '无法连接 OAuth 服务，请检查网络后重试。',
      'error.oauth-token': 'OAuth 令牌请求失败，请检查 Client ID、Client Secret 与回调地址配置。',
      'error.oauth-no-refresh': '未获得刷新令牌，请在授权页面同意离线访问后重试。',
      'error.oauth-no-email': '未能从 OAuth 响应中确认邮箱地址，请重新授权并确认同意 email 权限。',
      'error.oauth-cancelled': '授权已取消。',
      'error.oauth-mismatch': '浏览器中授权的账号与填写的邮箱不一致，请核对后重新授权。',
      'error.oauth-imap': 'OAuth 授权成功，但无法通过 IMAP 登录邮箱；请确认邮箱已开启 IMAP 且管理员允许相应访问。',
      'error.oauth-refresh': '邮箱授权已失效或无法刷新，请在邮箱设置中重新授权。',
      'provider.qq': 'QQ 邮箱',
      'provider.163': '163 邮箱',
      'provider.126': '126 邮箱',
      'provider.gmail': 'Gmail',
      'provider.outlook': 'Outlook',
      'provider.icloud': 'iCloud 邮件',
      'provider.custom': '自定义 IMAP',
      'error.auth': '邮箱登录失败，请检查邮箱地址和授权码/应用专用密码。QQ、163 等邮箱需要先开启 IMAP 服务并使用授权码；Gmail / Outlook 如无法使用应用密码，请改用“浏览器授权登录”。',
      'error.timeout': '连接邮箱超时，请检查服务器地址、端口和网络。',
      'error.not-configured': '尚未配置邮箱账号。',
      'error.forbidden': '仅允许来自本机 DSH 页面的请求。',
      'error.too-large': '这封邮件过大，无法读取正文。',
      'error.not-found': '这封邮件已不在收件箱中，请刷新列表。',
      'error.uidvalidity-changed': '邮箱的邮件编号已更新，正在刷新最新列表，请重新选择邮件。',
      'error.account-not-found': '未找到该邮箱账号，列表已刷新。',
      'error.bad-request': '请求无效，请检查填写内容。',
      'error.connection': '无法连接邮箱服务器，请检查服务器地址、端口与网络。',
      'error.select': '无法打开收件箱，请确认邮箱已开启 IMAP 服务。',
      'error.config': '邮箱连接配置无效。',
      'error.fetch': '无法读取邮件，请稍后重试。',
      'error.search': '无法检索收件箱，请稍后重试。',
      'error.protocol': '邮箱服务器返回了无法解析的响应。',
      'error.imap-error': '读取邮箱失败，请稍后重试。',
      'error.internal-error': '操作失败，请稍后重试。',
      'error.generic': '操作失败，请稍后重试。'
    };

    var enDict = {
      'title': 'Mailbrief',
      'demo.badge': 'Demo',
      'sidebar.label': 'Mailbrief',
      'sidebar.unreadAria': '{count} unread emails',
      'sidebar.unreadError': 'Could not fetch the unread count',
      'sidebar.partial': 'Some mailboxes failed; the count is from the remaining mailboxes',
      'sidebar.unreadSuffix': 'unread',
      'sidebar.loading': 'Fetching the unread count',
      'page.title': 'Mailbrief',
      'page.settingsTitle': 'Mailbox settings',
      'page.subtitleEmpty': 'The latest emails from all your mailboxes',
      'page.summary': '{accounts} mailboxes · {unread} unread',
      'page.demoSummary': '{accounts} demo mailboxes · {unread} unread',
      'page.summaryPartial': '{accounts} mailboxes · {unread} unread ({failed} failed)',
      'page.summaryError': '{accounts} mailboxes · unread count unavailable',
      'page.refresh': 'Refresh emails',
      'page.fetchMail': 'Check mail',
      'page.fetching': 'Checking…',
      'page.settings': 'Mailbox settings',
      'page.back': 'Back to brief',
      'page.unconfiguredTitle': 'No mailbox connected yet',
      'page.unconfiguredDesc': 'Connect one or more mailboxes. Mailbrief merges each inbox into the latest 15 emails and shows the total unread count in the left sidebar.',
      'page.connectMailbox': 'Connect mailbox',
      'page.loading': 'Fetching the latest emails…',
      'page.errorTitle': 'Could not fetch email',
      'mail.listTitle': 'Latest emails',
      'mail.count': '{count} emails',
      'mail.unreadTotal': '{count} unread in total',
      'mail.lastFetched': 'Last checked: {time}',
      'mail.unreadUnavailable': 'Unread count unavailable',
      'mail.loading': 'Fetching the latest emails…',
      'mail.emptyTitle': 'Your inboxes are empty',
      'mail.emptyDesc': 'New emails will appear here automatically.',
      'mail.errorTitle': 'Could not fetch the latest emails',
      'mail.refreshErrorTitle': 'Refresh failed; inbox state is unknown',
      'mail.retry': 'Try again',
      'mail.refreshError': 'Refresh failed; showing the last successfully fetched emails.',
      'mail.partialError': '{count} mailbox(es) failed: {accounts}',
      'mail.selectTitle': 'Select an email',
      'mail.selectDesc': 'Pick an email from the list to see its summary.',
      'mail.detailTitle': 'Email content',
      'mail.outsideWindow': 'This email is no longer in the latest 15; its summary is still shown below.',
      'mail.summary': 'Summary',
      'mail.aiBadge': 'AI summary',
      'mail.localBadge': 'Local summary',
      'mail.demoBadge': 'Demo summary',
      'mail.aiFallback': 'AI summary was unavailable; showing a local summary instead.',
      'mail.original': 'Show original excerpt',
      'mail.originalTruncated': 'Showing the first {count} characters. Open the mailbox for the full message.',
      'mail.summaryModel': 'Model: {model}',
      'mail.attachments': '{count} attachments',
      'mail.noSubject': '(No subject)',
      'mail.unknownSender': 'Unknown sender',
      'mail.openInMailbox': 'Open in mailbox',
      'mail.markRead': 'Mark as read',
      'mail.markUnread': 'Mark as unread',
      'mail.flag': 'Flag',
      'mail.unflag': 'Unflag',
      'mail.flagged': 'Flagged',
      'mail.delete': 'Delete',
      'mail.deleteConfirm': 'Move this message to the mailbox Trash folder?',
      'mail.deleteConfirmButton': 'Delete',
      'mail.cancel': 'Cancel',
      'mail.detailLoading': 'Reading the email and building a summary…',
      'mail.detailErrorTitle': 'Could not read this email',
      'mail.noBody': '(No readable plain-text body was found in this email.)',
      'mail.to': 'To',
      'mail.cc': 'Cc',
      'mail.toLabel': 'To: {value}',
      'mail.ccLabel': 'Cc: {value}',
      'mail.unread': 'Unread',
      'mail.demoNotice': 'Demo emails preview the interface only. They do not connect to a real mailbox.',
      'mail.demoAccountLabel': 'Demo inboxes · preview only',
      'time.yesterday': 'Yesterday',
      'settings.introTitle': 'Connect your mailbox',
      'settings.introDesc': 'Mailbrief reads the latest 15 inbox emails from every connected mailbox through IMAP, merges them into one latest-15 brief, and counts each inbox’s total unread messages. Browsing uses BODY.PEEK; only explicit Read, Flag, or Delete actions in the detail view sync changes to the remote mailbox.',
      'settings.accountsTitle': 'Connected mailboxes',
      'settings.accountCount': '{count} mailboxes',
      'settings.accountUnread': '{count} unread',
      'settings.accountError': 'Connection failed',
      'settings.accountErrorWith': 'Connection failed: {error}',
      'settings.addAccount': 'Add mailbox',
      'settings.edit': 'Edit',
      'settings.remove': 'Remove',
      'settings.removeConfirm': 'Remove {email}? Its locally stored authorization code will be deleted.',
      'settings.removeConfirmButton': 'Remove mailbox',
      'settings.removing': 'Removing…',
      'settings.addTitle': 'Add mailbox',
      'settings.editTitle': 'Edit mailbox',
      'settings.formHint': 'Each mailbox is stored separately. Add as many as you need; all inboxes are merged into the same brief.',
      'settings.cancel': 'Cancel',
      'settings.provider': 'Email provider',
      'settings.email': 'Email address',
      'settings.emailPlaceholder': 'name@example.com',
      'settings.displayName': 'Display name (optional)',
      'settings.displayNamePlaceholder': 'e.g. Work mailbox',
      'settings.username': 'IMAP username (optional)',
      'settings.usernamePlaceholder': 'Leave empty to use the email address',
      'settings.password': 'Mailbox password',
      'settings.passwordPlaceholder': 'Enter your mailbox login password',
      'settings.passwordSavedPlaceholder': 'Saved — leave empty to keep it',
      'settings.authMethod': 'Sign-in method',
      'settings.method.authCode': 'Authorization code',
      'settings.method.password': 'Password',
      'settings.authCode': 'Mailbox authorization code',
      'settings.authCodePlaceholder': 'Enter the mailbox authorization code (e.g. a QQ / 163 client code)',
      'settings.hint.customAuthCode': 'For mailboxes such as QQ, 163, or 126 that use an authorization code: enter the IMAP server and port (usually 993, SSL/TLS) and enable IMAP in the mailbox’s web settings.',
      'settings.hint.customPassword': 'For self-hosted or business mailboxes that allow IMAP password sign-in: enter the IMAP server, port, and login password. Connections still use SSL/TLS only.',
      'settings.passwordIdentityHint': 'The email address, username, IMAP server, or port changed. Enter the authorization code or password again.',
      'settings.imapHost': 'IMAP server',
      'settings.imapPort': 'Port',
      'settings.securityNote': 'IMAP over SSL/TLS only (usually port 993).',
      'settings.ai': 'Summarize emails with AI',
      'settings.modelTitle': 'AI summary model',
      'settings.modelLabel': 'Model used for email summaries',
      'settings.modelFollowDefault': 'Follow DSH default ({model})',
      'settings.modelDefaultMissing': 'No default model configured',
      'settings.modelHint': 'When chosen, every mailbox with AI summaries enabled uses this model. Each email is summarized once per model and the result is reused.',
      'settings.modelLoading': 'Loading available DSH models…',
      'settings.modelSaving': 'Saving model setting…',
      'settings.modelSaved': 'Summary model saved and switched.',
      'settings.aiHint': 'When on, clicking an email sends its body to the summary model chosen above (or the DSH default when none is chosen). Each email is summarized once per model and reused; failures fall back to a local summary.',
      'settings.aiOffHint': 'When off, Mailbrief uses an extractive local summary and sends no email body to a model.',
      'settings.submit': 'Connect and verify mailbox',
      'settings.submitSaved': 'Save and verify',
      'settings.saving': 'Connecting and verifying the mailbox…',
      'settings.previewDemo': 'Preview with demo emails',
      'settings.demoNotice': 'You are viewing the demo. It shows built-in sample emails and does not connect to a real mailbox.',
      'settings.exitDemo': 'Exit demo',
      'settings.privacy': 'The authorization code is stored only in the local DSH credential store; it is never returned to the browser or written into plugin configuration files. Changing the provider, email address, username, IMAP server, or port requires re-entering the code.',
      'settings.errEmail': 'Enter a valid email address',
      'settings.errPassword': 'Enter the mailbox authorization code or login password',
      'settings.errPasswordIdentity': 'The email address, username, IMAP server, or port changed. Enter the authorization code or password again.',
      'settings.errHost': 'Enter the IMAP server address',
      'settings.errPort': 'The port must be an integer from 1 to 65535',
      'settings.hint.qq': 'Enable IMAP in QQ Mail settings and use the authorization code as the password.',
      'settings.hint.163': 'Enable IMAP in 163 Mail settings and use the client authorization password.',
      'settings.hint.126': 'Enable IMAP in 126 Mail settings and use the client authorization password.',
      'settings.hint.gmail': 'Gmail uses one-click browser OAuth; no app password needs to be entered here.',
      'settings.hint.outlook': 'Outlook uses one-click browser OAuth; no email or application credentials need to be entered here.',
      'settings.hint.icloud': 'Enable two-factor authentication for iCloud and create an app-specific password.',
      'settings.hint.custom': 'Enter an IMAP server and port that support SSL/TLS.',
      'oauth.authMethod': 'Authentication',
      'oauth.method.oauth': 'Sign in with browser (OAuth)',
      'oauth.method.password': 'App password / authorization code',
      'oauth.authMethodHint': 'Sign in on the provider’s web page. No app password is needed; the account is saved automatically when authorization completes.',
      'oauth.googleHint': 'Click the button below to sign in with Google and allow Gmail access. No email, Client ID, or Client Secret needs to be entered.',
      'oauth.microsoftHint': 'Click the button below to sign in with Microsoft and allow Outlook mailbox access. No email, Client ID, or Client Secret needs to be entered.',
      'oauth.emailHint': 'The account you sign in and authorize in the browser must match this email address.',
      'oauth.clientId': 'OAuth Client ID',
      'oauth.clientIdPlaceholder': 'Paste the Client ID / Application (client) ID',
      'oauth.clientSecret': 'OAuth Client Secret',
      'oauth.clientSecretGooglePlaceholder': 'Google OAuth clients usually include a Client Secret',
      'oauth.clientSecretSavedPlaceholder': 'Saved Client Secret — leave empty to keep it',
      'oauth.clientSecretOptionalPlaceholder': 'Enter a Client Secret for Web clients; leave empty for public/desktop clients',
      'oauth.redirectUri': 'OAuth redirect URI',
      'oauth.copy': 'Copy',
      'oauth.copied': 'Copied',
      'oauth.startButton': 'Authorize in browser and save',
      'oauth.reauthButton': 'Re-authorize and save',
      'oauth.googleStartButton': 'Sign in with Google',
      'oauth.googleReauthButton': 'Re-authorize Google account',
      'oauth.gmailCurrent': 'Current Gmail account: {email}. Re-authorizing refreshes this account’s access token.',
      'oauth.microsoftStartButton': 'Sign in with Microsoft',
      'oauth.microsoftReauthButton': 'Re-authorize Microsoft account',
      'oauth.microsoftCurrent': 'Current Outlook account: {email}. Re-authorizing refreshes this account’s access token.',
      'oauth.waiting': 'Waiting for browser authorization…',
      'oauth.pendingTitle': 'Finish authorization in your browser',
      'oauth.pendingDesc': 'The {provider} authorization page is open. Sign in and allow email access; Mailbrief continues automatically when done.',
      'oauth.openPage': 'Reopen authorization page',
      'oauth.cancel': 'Cancel authorization',
      'oauth.errClientId': 'Enter a valid OAuth Client ID',
      'oauth.errClientSecret': 'Enter the OAuth Client Secret',
      'oauth.secretCopy': 'Copy redirect URI',
      'error.oauth-expired': 'The authorization request expired. Start authorization again.',
      'error.oauth-config': 'The local mailbox authorization configuration could not be found. Reinstall or reconfigure the plugin.',
      'error.trash-not-found': 'No Trash folder was found in the remote mailbox; deletion was cancelled.',
      'error.store': 'Could not sync the message flag. Try again.',
      'error.move': 'Could not move the message to Trash. Try again.',
      'error.copy': 'Could not copy the message to Trash. Try again.',
      'error.expunge': 'The message was copied to Trash, but the original could not be removed from the inbox.',
      'error.oauth-denied': 'Authorization was cancelled or denied.',
      'error.oauth-failed': 'Authorization failed. Try again.',
      'error.oauth-network': 'Could not reach the OAuth service. Check your network and try again.',
      'error.oauth-token': 'OAuth token exchange failed. Check the Client ID, Client Secret, and redirect URI configuration.',
      'error.oauth-no-refresh': 'No refresh token was returned. Approve offline access on the authorization page and try again.',
      'error.oauth-no-email': 'The mailbox address could not be confirmed from the OAuth response. Authorize again and approve the email permission.',
      'error.oauth-cancelled': 'Authorization was cancelled.',
      'error.oauth-mismatch': 'The account authorized in the browser does not match the email address entered. Check it and authorize again.',
      'error.oauth-imap': 'OAuth succeeded, but IMAP sign-in failed. Make sure IMAP is enabled and allowed by your administrator.',
      'error.oauth-refresh': 'Mailbox authorization expired or could not be refreshed. Re-authorize it in mailbox settings.',
      'provider.qq': 'QQ Mail',
      'provider.163': '163 Mail',
      'provider.126': '126 Mail',
      'provider.gmail': 'Gmail',
      'provider.outlook': 'Outlook',
      'provider.icloud': 'iCloud Mail',
      'provider.custom': 'Custom IMAP',
      'error.auth': 'Mailbox sign-in failed. Check the email address and authorization code. QQ and 163 mailboxes require IMAP to be enabled and an authorization code. For Gmail or Outlook accounts without app passwords, use “Sign in with browser (OAuth)” instead.',
      'error.timeout': 'Connecting to the mailbox timed out. Check the server, port, and network.',
      'error.not-configured': 'No mailbox account is configured yet.',
      'error.forbidden': 'Only requests from the local DSH page are allowed.',
      'error.too-large': 'This email is too large to read its body.',
      'error.not-found': 'This email is no longer in the inbox. Refresh the list.',
      'error.uidvalidity-changed': 'The mailbox message numbering changed. Refreshing the list; please select the email again.',
      'error.account-not-found': 'This mailbox account was not found. The list has been refreshed.',
      'error.bad-request': 'The request was invalid. Check the form values.',
      'error.connection': 'Could not connect to the mailbox server. Check the server, port, and network.',
      'error.select': 'Could not open the inbox. Make sure IMAP is enabled for this mailbox.',
      'error.config': 'The mailbox connection settings are invalid.',
      'error.fetch': 'Could not read the email. Try again later.',
      'error.search': 'Could not search the inbox. Try again later.',
      'error.protocol': 'The mailbox server returned an unreadable response.',
      'error.imap-error': 'Reading the mailbox failed. Try again later.',
      'error.internal-error': 'Something went wrong. Please try again.',
      'error.generic': 'Something went wrong. Please try again.'
    };

    var C = null;
    var T = null;

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key);
    }

    function fillParams(template, params) {
      if (!params) return template;
      var out = template;
      for (var name in params) {
        if (hasOwn(params, name)) out = out.split('{' + name + '}').join(String(params[name]));
      }
      return out;
    }

    function activeLocale() {
      try {
        if (C && C.locale) {
          var snap = typeof C.locale.getSnapshot === 'function'
            ? C.locale.getSnapshot()
            : (typeof C.locale.getLocale === 'function' ? C.locale.getLocale() : null);
          if (snap && typeof snap.active === 'string') return snap.active;
        }
      } catch (e) { /* fall through */ }
      try {
        if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
      } catch (e2) { /* fall through */ }
      return 'zh';
    }

    function isZh() {
      return /^zh(?:-|$)/i.test(String(activeLocale() || ''));
    }

    function fallbackTranslate(key, params) {
      var dict = isZh() ? zhDict : enDict;
      var template = hasOwn(dict, key) ? dict[key] : (hasOwn(enDict, key) ? enDict[key] : key);
      return fillParams(template, params);
    }

    function tr(key, params) {
      if (typeof T === 'function') {
        try { return T(key, params); } catch (e) { /* fall through */ }
      }
      return fallbackTranslate(key, params);
    }

    /* ---------------- providers and demo content ---------------- */

    var PROVIDER_OPTIONS = [
      { id: 'gmail', host: 'imap.gmail.com', port: 993 },
      { id: 'outlook', host: 'outlook.office365.com', port: 993 },
      { id: 'custom', host: '', port: 993 }
    ];

    var DEMO_ACCOUNT_DEFS = [
      { id: 'demo-work', email: 'work@mailbrief.local', displayName: '示例工作邮箱', provider: 'qq', imapHost: 'imap.qq.com', imapPort: 993 },
      { id: 'demo-personal', email: 'personal@mailbrief.local', displayName: '示例个人邮箱', provider: 'gmail', imapHost: 'imap.gmail.com', imapPort: 993 }
    ];

    var DEMO_DEFS = [
      {
        account: 'demo-work', fromName: '林晓 · 产品部', fromEmail: 'lin.xiao@example.com', subject: '产品周会纪要：Mailbrief 进入内测', unread: true,
        summary: '本周产品周会确认 Mailbrief 进入内测，重点是滚动简报与点击总结两项体验。\n• 设计稿周三前定稿，开发周四联调。\n• 内测名单周五确认，首批 20 人。',
        excerpt: '各位好，今天产品周会确认 Mailbrief 进入内测阶段，首批开放 20 个名额。设计稿请在周三前定稿，开发同学周四联调，周五确认最终内测名单。'
      },
      {
        account: 'demo-work', fromName: '财务共享中心', fromEmail: 'finance@example.com', subject: '12 月报销单据待补充', unread: true,
        summary: '你有 2 笔 12 月报销单需要补充发票信息，请在 12 月 31 日 18:00 前处理。\n• 加班打车费缺少行程单。\n• 差旅住宿发票抬头需改为公司全称。',
        excerpt: '你好，你的 12 月报销单中有两笔需要补充材料：加班打车费缺少行程单；差旅住宿发票抬头需改为公司全称。请在 12 月 31 日 18:00 前提交。',
        attachments: [{ filename: '报销单明细.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 18432 }]
      },
      {
        account: 'demo-work', fromName: '数据智能组', fromEmail: 'data-lab@example.com', subject: '周报：搜索与推荐实验进展', unread: false,
        summary: '本周搜索与推荐实验整体正向，摘要点击率提升明显。\n• 新版排序策略进入 20% 灰度。\n• 推荐去重规则预计下周上线。',
        excerpt: '本周搜索与推荐实验进展如下：新版排序策略在 A/B 实验中摘要点击率提升 8.4%，已进入 20% 灰度；推荐去重规则完成评审，预计下周上线。'
      },
      {
        account: 'demo-work', fromName: '苏然 · 设计', fromEmail: 'su.ran@example.com', subject: '设计评审邀请：Mailbrief 移动端体验', unread: true,
        summary: '设计评审定于周四 14:30，重点检查移动端简报列表与总结面板的可读性。\n• 评审材料已附上。\n• 请提前在评论区标记问题。',
        excerpt: '邀请你参加周四 14:30 的 Mailbrief 移动端体验评审。我们会重点检查简报列表、总结面板以及窄屏下的操作空间，评审材料见附件。',
        attachments: [{ filename: 'Mailbrief-移动端评审.pdf', contentType: 'application/pdf', size: 642000 }]
      },
      {
        account: 'demo-work', fromName: '云服务通知', fromEmail: 'noreply@cloud.example.com', subject: '服务器资源续费提醒', unread: false,
        summary: '内测环境的一台应用服务器将在 7 天后到期，请确认是否续费。\n• 当前配置：2 核 4G，月付。\n• 如不续费，到期后资源会自动释放。',
        excerpt: '您好，您名下的内测环境应用服务器将在 7 天后到期。当前配置为 2 核 4G、月付实例；如不续费，到期后实例与数据盘会自动释放。'
      },
      {
        account: 'demo-work', fromName: '运维平台', fromEmail: 'ops@example.com', subject: '新版本发布窗口确认', unread: false,
        summary: '1 月 2 日 22:00–23:00 为 Mailbrief 预留了发布窗口。\n• 请在本周三前完成发布清单。\n• 回滚方案需同步到项目文档。',
        excerpt: '已为 Mailbrief 预留 1 月 2 日 22:00–23:00 的发布窗口。请在周三前提交发布清单与回滚方案，发布前 2 小时冻结代码合入。'
      },
      {
        account: 'demo-work', fromName: '客户成功部', fromEmail: 'success@example.com', subject: '客户反馈汇总（第 52 周）', unread: true,
        summary: '本周客户反馈主要集中在摘要准确度和长邮件加载速度。\n• 三条反馈提到摘要需要保留截止时间。\n• 两封长邮件在移动网络下超过 5 秒才打开。',
        excerpt: '本周共收集 12 条客户反馈，主要集中在摘要准确度与长邮件加载速度。有客户特别提到希望摘要保留截止时间和待办事项；另有两封长邮件在移动网络下加载超过 5 秒。'
      },
      {
        account: 'demo-work', fromName: '法务部', fromEmail: 'legal@example.com', subject: '合同盖章流程提醒', unread: false,
        summary: '供应商合同已完成审核，可以进入盖章流程。\n• 请确认最终签字页信息。\n• 盖章后寄回法务部备案。',
        excerpt: '供应商合同已完成法务审核，确认无误后可发起盖章流程。请核对签字页上的公司名称与银行账户信息，并在盖章完成后寄回法务部备案。',
        attachments: [{ filename: '供应商合同-终版.pdf', contentType: 'application/pdf', size: 893000 }]
      },
      {
        account: 'demo-work', fromName: '人力资源部', fromEmail: 'hr@example.com', subject: '年度绩效面谈时间收集', unread: true,
        summary: '请在下周一前填写年度绩效面谈的可用时间。\n• 面谈安排在 1 月 5 日至 1 月 9 日。\n• 每人约 45 分钟。',
        excerpt: '年度绩效面谈将在 1 月 5 日至 1 月 9 日进行，每人约 45 分钟。请在下周一前于日历链接中选择两个可用时间段，主管确认后会发送正式邀请。'
      },
      {
        account: 'demo-work', fromName: 'GitHub Security', fromEmail: 'noreply@github.com', subject: '[GitHub] 新设备登录提醒', unread: false,
        summary: '你的 GitHub 账号在新设备上完成登录。\n• 时间：今天 09:12。\n• 如非本人操作，请立即修改密码并检查已授权应用。',
        excerpt: 'We noticed a sign-in to your GitHub account from a new device today at 09:12. If this was not you, reset your password and review your authorized applications immediately.'
      },
      {
        account: 'demo-work', fromName: '行政文化组', fromEmail: 'culture@example.com', subject: '读书会报名：高效能人士的七个习惯', unread: true,
        summary: '本月读书会将于周五 17:00 在 3 楼分享区举行，主题是《高效能人士的七个习惯》。\n• 报名截止周四中午。\n• 现场提供简餐。',
        excerpt: '本月读书会定于周五 17:00 在 3 楼分享区举行，共读书目为《高效能人士的七个习惯》。请有兴趣的同事在周四中午前回复报名，现场会准备简餐。'
      },
      {
        account: 'demo-personal', fromName: '项目管理办公室', fromEmail: 'pmo@example.com', subject: '项目里程碑风险同步', unread: false,
        summary: 'Mailbrief 内测里程碑存在轻微延期风险，主要卡在邮箱兼容性验证。\n• QQ 与 163 邮箱验证已完成。\n• Gmail 应用专用密码流程仍需补充文档。',
        excerpt: '当前 Mailbrief 内测里程碑存在轻微延期风险，主要原因是邮箱兼容性验证。QQ 与 163 邮箱的授权码登录已完成验证，Gmail 应用专用密码流程仍需补充操作文档。'
      },
      {
        account: 'demo-personal', fromName: '采购部', fromEmail: 'purchase@example.com', subject: '发票已开具，请查收', unread: true,
        summary: '你申请的开票已完成，电子发票见附件。\n• 金额：¥1,280.00。\n• 发票抬头：示例科技。',
        excerpt: '你申请的开票已完成，电子发票随本邮件附上。开票金额为 1,280.00 元，抬头为示例科技。如信息有误，请在 3 个工作日内联系采购部。',
        attachments: [{ filename: '电子发票.pdf', contentType: 'application/pdf', size: 152000 }]
      },
      {
        account: 'demo-personal', fromName: '技术委员会', fromEmail: 'tech-talk@example.com', subject: '周五技术分享：如何做好邮件简报', unread: false,
        summary: '本周五 16:00 的技术分享将介绍邮件解析、摘要生成与隐私边界。\n• 地点：4 楼多功能厅。\n• 分享结束后有 15 分钟问答。',
        excerpt: '本周五 16:00 的技术分享主题是「如何做好邮件简报」，会介绍 MIME 解析、AI 摘要与本地回退、以及如何在读取邮件时保护隐私。地点为 4 楼多功能厅。'
      },
      {
        account: 'demo-personal', fromName: 'Mailbrief 团队', fromEmail: 'hello@mailbrief.local', subject: '欢迎加入 Mailbrief 示例收件箱', unread: false,
        summary: '这是 Mailbrief 的示例邮件，用来预览滚动简报和点击总结的交互。\n• 点击左侧列表可查看每封邮件的总结。\n• 示例数据不会连接网络，也不会上传任何内容。',
        excerpt: '欢迎来到 Mailbrief 示例收件箱。这里演示了多个示例邮箱汇总成最新 15 封邮件的列表和点击查看总结的流程。示例数据完全内置，不会连接网络或读取真实邮箱。'
      }
    ];

    function findDemoAccountDef(accountId) {
      for (var i = 0; i < DEMO_ACCOUNT_DEFS.length; i++) {
        if (DEMO_ACCOUNT_DEFS[i].id === accountId) return DEMO_ACCOUNT_DEFS[i];
      }
      return DEMO_ACCOUNT_DEFS[0];
    }

    function createDemoEmails(nowMs) {
      var now = typeof nowMs === 'number' ? nowMs : Date.now();
      var out = [];
      for (var i = 0; i < DEMO_DEFS.length; i++) {
        var def = DEMO_DEFS[i];
        var account = findDemoAccountDef(def.account);
        out.push({
          accountId: account.id,
          accountEmail: account.email,
          accountName: account.displayName,
          accountProvider: account.provider,
          uid: 9000 + (DEMO_DEFS.length - i),
          subject: def.subject,
          fromName: def.fromName,
          fromEmail: def.fromEmail,
          date: new Date(now - (i * 43 + 2) * 60000).toISOString(),
          unread: Boolean(def.unread),
          size: 4200 + i * 317
        });
      }
      return out;
    }

    function createDemoAccounts(emails) {
      var list = Array.isArray(emails) ? emails : [];
      return DEMO_ACCOUNT_DEFS.map(function (def) {
        var items = list.filter(function (item) { return item.accountId === def.id; });
        var unread = 0;
        for (var i = 0; i < items.length; i++) if (items[i].unread) unread += 1;
        return {
          id: def.id,
          provider: def.provider,
          email: def.email,
          displayName: def.displayName,
          imapHost: def.imapHost,
          imapPort: def.imapPort,
          tls: true,
          username: def.email,
          useAiSummary: false,
          hasPassword: false,
          ok: true,
          unreadCount: unread,
          totalCount: items.length,
          uidValidity: null,
          error: '',
          errorCode: ''
        };
      });
    }

    function findDemoDef(uid) {
      for (var i = 0; i < DEMO_DEFS.length; i++) {
        if (9000 + (DEMO_DEFS.length - i) === Number(uid)) return DEMO_DEFS[i];
      }
      return null;
    }

    function demoDetailFor(uid, nowMs) {
      var now = typeof nowMs === 'number' ? nowMs : Date.now();
      var list = createDemoEmails(now);
      var item = null;
      for (var i = 0; i < list.length; i++) if (list[i].uid === Number(uid)) item = list[i];
      var def = findDemoDef(uid);
      if (!item || !def) return null;
      return {
        accountId: item.accountId,
        accountEmail: item.accountEmail,
        accountName: item.accountName,
        accountProvider: item.accountProvider,
        uid: item.uid,
        subject: item.subject,
        from: { name: def.fromName, email: def.fromEmail },
        fromName: def.fromName,
        fromEmail: def.fromEmail,
        to: [{ name: item.accountName, email: item.accountEmail }],
        cc: [],
        date: item.date,
        unread: item.unread,
        bodyLength: def.excerpt.length,
        bodyExcerpt: def.excerpt,
        attachments: def.attachments || [],
        summary: def.summary,
        summaryKind: 'demo',
        fallbackReason: '',
        truncated: false,
        fetchedAt: new Date(now).toISOString()
      };
    }

    /* ---------------- formatting and API helpers ---------------- */

    function pad2(value) {
      return value < 10 ? '0' + value : String(value);
    }

    function parseDate(value) {
      if (!value) return null;
      var date = new Date(value);
      return Number.isFinite(date.getTime()) ? date : null;
    }

    function formatListTime(value) {
      var date = parseDate(value);
      if (!date) return '';
      var now = new Date();
      var todayKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
      var dateKey = date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
      var time = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
      if (dateKey === todayKey) return time;
      var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      var yesterdayKey = yesterday.getFullYear() + '-' + yesterday.getMonth() + '-' + yesterday.getDate();
      if (dateKey === yesterdayKey) return tr('time.yesterday') + ' ' + time;
      if (date.getFullYear() === now.getFullYear()) {
        return isZh() ? (date.getMonth() + 1) + '月' + date.getDate() + '日' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      }
      return isZh()
        ? date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日'
        : date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function formatFullTime(value) {
      var date = parseDate(value);
      if (!date) return '';
      try {
        return new Intl.DateTimeFormat(isZh() ? 'zh-CN' : 'en-US', {
          year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
        }).format(date);
      } catch (e) {
        return date.toLocaleString();
      }
    }

    function formatFileSize(bytes) {
      var n = Number(bytes);
      if (!Number.isFinite(n) || n < 0) return '';
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
      return (n / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function formatUnreadCount(count) {
      var n = Number(count);
      if (!Number.isFinite(n) || n <= 0) return '0';
      n = Math.floor(n);
      return n > MAX_UNREAD_BADGE ? MAX_UNREAD_BADGE + '+' : String(n);
    }

    function clampIndex(index, length) {
      if (!length || length < 1) return 0;
      var n = Number(index);
      if (!Number.isFinite(n)) return 0;
      n = Math.floor(n);
      if (n < 0) return 0;
      if (n >= length) return length - 1;
      return n;
    }

    function initialOf(name) {
      var text = String(name || '').trim();
      if (!text) return '?';
      var first = Array.from ? Array.from(text)[0] : text.charAt(0);
      return first.toUpperCase();
    }

    function webmailUrl(account) {
      if (!account) return null;
      var map = {
        qq: 'https://mail.qq.com/',
        '163': 'https://mail.163.com/',
        '126': 'https://mail.126.com/',
        gmail: 'https://mail.google.com/',
        outlook: 'https://outlook.office.com/mail/',
        icloud: 'https://www.icloud.com/mail/'
      };
      return hasOwn(map, account.provider) ? map[account.provider] : null;
    }

    function isAbortError(error) {
      return Boolean(error && (error.name === 'AbortError' || error.code === 20));
    }

    var LOCALIZED_ERROR_CODES = {
      auth: 1, timeout: 1, 'not-configured': 1, forbidden: 1, 'too-large': 1,
      'not-found': 1, 'uidvalidity-changed': 1, 'account-not-found': 1,
      'bad-request': 1, connection: 1, select: 1, config: 1, fetch: 1, search: 1,
      protocol: 1, 'imap-error': 1, 'internal-error': 1,
      'oauth-expired': 1, 'oauth-denied': 1, 'oauth-failed': 1, 'oauth-network': 1,
      'oauth-token': 1, 'oauth-no-refresh': 1, 'oauth-mismatch': 1, 'oauth-imap': 1,
      'oauth-refresh': 1, 'oauth-no-email': 1, 'oauth-cancelled': 1, 'oauth-config': 1,
      'trash-not-found': 1, store: 1, move: 1, copy: 1, expunge: 1
    };

    // These codes carry more specific (Chinese) server diagnostics that are
    // preserved in the Chinese UI; English falls back to a localized summary.
    var SERVER_DETAIL_CODES = {
      'bad-request': 1, connection: 1, select: 1, config: 1, fetch: 1, search: 1,
      protocol: 1, 'imap-error': 1, 'internal-error': 1,
      'oauth-expired': 1, 'oauth-denied': 1, 'oauth-failed': 1, 'oauth-network': 1,
      'oauth-token': 1, 'oauth-no-refresh': 1, 'oauth-mismatch': 1, 'oauth-imap': 1,
      'oauth-refresh': 1, 'oauth-no-email': 1, 'oauth-cancelled': 1, 'oauth-config': 1
    };

    function localizedError(error) {
      var code = error && error.code ? String(error.code) : '';
      if (code && hasOwn(LOCALIZED_ERROR_CODES, code)) {
        if (isZh() && hasOwn(SERVER_DETAIL_CODES, code) && error && typeof error.message === 'string' && error.message.trim() !== '') {
          return error.message;
        }
        return tr('error.' + code);
      }
      if (error && typeof error.message === 'string' && error.message.trim() !== '') return error.message;
      return tr('error.generic');
    }

    function apiFetch(path, options) {
      var opts = options || {};
      var init = { method: opts.method || 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' };
      if (opts.body !== undefined) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.body);
      }
      if (opts.signal) init.signal = opts.signal;
      return fetch(API_BASE + path, init).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
          if (!res.ok || !data || data.ok === false) {
            var message = data && data.error && data.error.message
              ? data.error.message
              : (isZh() ? '请求失败（HTTP ' + res.status + '）' : 'Request failed (HTTP ' + res.status + ')');
            var error = new Error(message);
            error.code = data && data.error && data.error.code ? data.error.code : '';
            error.status = res.status;
            throw error;
          }
          return data;
        });
      });
    }

    /* ---------------- icons ---------------- */

    function svgIcon(size, className, children) {
      return h('svg', {
        width: size || 14,
        height: size || 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        className: className
      }, children);
    }

    function IconMail(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('rect', { key: 'r', x: 3, y: 5, width: 18, height: 14, rx: 2 }),
        h('path', { key: 'p', d: 'M3.5 7l8.5 6 8.5-6' })
      ]);
    }

    function IconRefresh(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('path', { key: 'a', d: 'M20 11a8 8 0 0 0-14.3-4.9L4 8' }),
        h('path', { key: 'b', d: 'M4 4v4h4' }),
        h('path', { key: 'c', d: 'M4 13a8 8 0 0 0 14.3 4.9L20 16' }),
        h('path', { key: 'd', d: 'M20 20v-4h-4' })
      ]);
    }

    function IconSettings(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('path', { key: 'a', d: 'M4 7h10' }),
        h('path', { key: 'b', d: 'M18 7h2' }),
        h('circle', { key: 'c', cx: 16, cy: 7, r: 2 }),
        h('path', { key: 'd', d: 'M4 17h2' }),
        h('path', { key: 'e', d: 'M10 17h10' }),
        h('circle', { key: 'f', cx: 8, cy: 17, r: 2 })
      ]);
    }

    function IconChevron(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('path', { key: 'a', d: props && props.left ? 'M14.5 6l-6 6 6 6' : 'M9.5 6l6 6-6 6' })
      ]);
    }

    function IconSparkle(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('path', { key: 'a', d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z' }),
        h('path', { key: 'b', d: 'M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z' })
      ]);
    }

    function IconPaperclip(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('path', { key: 'a', d: 'M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.2 3.2 0 0 1 4.6 4.6l-8.5 8.5a1.5 1.5 0 0 1-2.1-2.1l7.8-7.8' })
      ]);
    }

    function IconExternal(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('path', { key: 'a', d: 'M14 4h6v6' }),
        h('path', { key: 'b', d: 'M20 4l-9 9' }),
        h('path', { key: 'c', d: 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5' })
      ]);
    }

    function IconLock(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('rect', { key: 'a', x: 5, y: 10, width: 14, height: 10, rx: 2 }),
        h('path', { key: 'b', d: 'M8 10V7a4 4 0 0 1 8 0v3' })
      ]);
    }

    function IconAlert(props) {
      return svgIcon(props && props.size, 'mb-svg', [
        h('circle', { key: 'a', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'b', d: 'M12 7.5v5.5' }),
        h('circle', { key: 'c', cx: 12, cy: 16.5, r: 0.8, fill: 'currentColor', stroke: 'none' })
      ]);
    }

    function Spinner(props) {
      var size = props && props.size ? props.size : 13;
      return h('span', { className: 'mb-spinner', style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' });
    }

    /* ---------------- summary and details ---------------- */

    function renderSummaryLines(text) {
      if (!text) return null;
      var lines = String(text).split(/\r?\n/);
      var nodes = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line) continue;
        if (/^[•\-*]\s+/.test(line)) {
          nodes.push(h('div', { key: 's' + i, className: 'mb-summary-bullet' },
            h('span', { className: 'mb-summary-dot', 'aria-hidden': 'true' }, '•'),
            h('span', null, line.replace(/^[•\-*]\s+/, ''))));
        } else {
          nodes.push(h('p', { key: 's' + i, className: 'mb-summary-line' }, line));
        }
      }
      return nodes;
    }

    function summaryBadge(kind) {
      if (kind === 'ai') return tr('mail.aiBadge');
      if (kind === 'demo') return tr('mail.demoBadge');
      return tr('mail.localBadge');
    }

    function selectTitleBlock(title, desc) {
      return h(React.Fragment, null,
        h('span', { className: 'mb-empty-icon' }, h(IconMail, { size: 24 })),
        h('h2', { className: 'mb-empty-title' }, title),
        h('p', { className: 'mb-empty-desc' }, desc));
    }

    function DetailView(props) {
      var selectedItem = props.selectedItem;
      var detail = props.detail;
      if (!selectedItem) {
        return h('div', { className: 'mb-detail mb-detail-empty' },
          selectTitleBlock(tr('mail.selectTitle'), tr('mail.selectDesc')));
      }
      var currentKey = selectedItem.accountId + ':' + selectedItem.uid;
      var isCurrent = detail && detail.key === currentKey;
      var loading = !isCurrent || detail.status === 'loading';
      var error = isCurrent && detail.status === 'error' ? detail.error : '';
      var data = isCurrent && detail.status === 'ready' ? detail.data : null;

      if (loading) {
        return h('div', { className: 'mb-detail' },
          h('div', { className: 'mb-detail-head' },
            h('h2', { className: 'mb-email-subject' }, selectedItem.subject || tr('mail.noSubject')),
            h('div', { className: 'mb-email-from' },
              h('span', { className: 'mb-avatar', 'aria-hidden': 'true' }, initialOf(selectedItem.fromName || selectedItem.fromEmail)),
              h('div', { className: 'mb-sender-text' },
                h('div', { className: 'mb-sender-name' }, selectedItem.fromName || selectedItem.fromEmail || tr('mail.unknownSender')),
                h('div', { className: 'mb-sender-email' }, selectedItem.fromEmail || '')))),
          h('div', { className: 'mb-detail-loading', role: 'status' },
            h(Spinner, { size: 18 }),
            h('span', null, tr('mail.detailLoading')),
            h('div', { className: 'mb-skeleton-line' }),
            h('div', { className: 'mb-skeleton-line mb-skeleton-short' })));
      }

      if (error) {
        return h('div', { className: 'mb-detail' },
          h('div', { className: 'mb-detail-head' },
            h('h2', { className: 'mb-email-subject' }, selectedItem.subject || tr('mail.noSubject')),
            h('div', { className: 'mb-email-from' },
              h('span', { className: 'mb-avatar', 'aria-hidden': 'true' }, initialOf(selectedItem.fromName || selectedItem.fromEmail)),
              h('div', { className: 'mb-sender-text' },
                h('div', { className: 'mb-sender-name' }, selectedItem.fromName || selectedItem.fromEmail || tr('mail.unknownSender')),
                h('div', { className: 'mb-sender-email' }, selectedItem.fromEmail || '')))),
          h('div', { className: 'mb-detail-error', role: 'alert' },
            h('span', { className: 'mb-alert-icon' }, h(IconAlert, { size: 18 })),
            h('div', null,
              h('div', { className: 'mb-error-title' }, tr('mail.detailErrorTitle')),
              h('div', { className: 'mb-error-text' }, error)),
            h('button', { type: 'button', className: 'mb-btn', onClick: props.onRetryDetail }, tr('mail.retry'))));
      }

      if (!data) return null;
      var fromName = data.fromName || data.from?.name || data.from?.email || tr('mail.unknownSender');
      var fromEmail = data.fromEmail || data.from?.email || '';
      var openUrl = props.demo ? null : webmailUrl({ provider: data.accountProvider });
      var summaryText = data.summary || tr('mail.noBody');
      var toText = (data.to || []).map(function (entry) { return entry.name ? entry.name + ' <' + entry.email + '>' : entry.email; }).filter(Boolean).join(', ');
      var ccText = (data.cc || []).map(function (entry) { return entry.name ? entry.name + ' <' + entry.email + '>' : entry.email; }).filter(Boolean).join(', ');
      var attachments = data.attachments || [];
      var summaryKind = data.summaryKind || 'local';
      var badgeText = summaryBadge(summaryKind);
      var accountName = data.accountName || data.accountEmail || '';
      var messageActions = null;
      if (!props.demo) {
        var isUnread = data.unread === true;
        var isFlagged = data.flagged === true;
        messageActions = h('div', { className: 'mb-message-actions' },
          props.actionError ? h('div', { className: 'mb-alert', role: 'alert' }, props.actionError) : null,
          h('div', { className: 'mb-message-action-row' },
            h('button', {
              type: 'button',
              className: 'mb-btn mb-btn-ghost',
              disabled: props.actionBusy,
              onClick: function () { props.onEmailAction(isUnread ? 'markRead' : 'markUnread'); }
            }, isUnread ? tr('mail.markRead') : tr('mail.markUnread')),
            h('button', {
              type: 'button',
              className: 'mb-btn mb-btn-ghost',
              disabled: props.actionBusy,
              onClick: function () { props.onEmailAction(isFlagged ? 'unflag' : 'flag'); }
            }, isFlagged ? tr('mail.unflag') : tr('mail.flag')),
            props.deleteConfirm
              ? h(React.Fragment, null,
                  h('span', { className: 'mb-muted' }, tr('mail.deleteConfirm')),
                  h('button', {
                    type: 'button',
                    className: 'mb-btn mb-btn-danger',
                    disabled: props.actionBusy,
                    onClick: function () { props.onEmailAction('delete'); }
                  }, tr('mail.deleteConfirmButton')),
                  h('button', {
                    type: 'button',
                    className: 'mb-btn mb-btn-ghost',
                    disabled: props.actionBusy,
                    onClick: props.onCancelDelete
                  }, tr('mail.cancel')))
              : h('button', {
                  type: 'button',
                  className: 'mb-btn mb-btn-ghost',
                  disabled: props.actionBusy,
                  onClick: function () { props.onEmailAction('delete'); }
                }, tr('mail.delete'))));
      }

      return h('div', { className: 'mb-detail' },
        props.outsideWindow
          ? h('div', { className: 'mb-outside-note', role: 'status' }, h(IconAlert, { size: 13 }), h('span', null, tr('mail.outsideWindow')))
          : null,
        h('div', { className: 'mb-detail-head' },
          h('h2', { className: 'mb-email-subject' }, data.subject || tr('mail.noSubject')),
          h('div', { className: 'mb-email-from' },
            h('span', { className: 'mb-avatar', 'aria-hidden': 'true' }, initialOf(fromName)),
            h('div', { className: 'mb-sender-text' },
              h('div', { className: 'mb-sender-name' }, fromName),
              h('div', { className: 'mb-sender-email' }, fromEmail)),
            data.unread ? h('span', { className: 'mb-unread-pill' }, tr('mail.unread')) : null),
          h('div', { className: 'mb-meta-row' },
            accountName ? h('span', { className: 'mb-account-chip', title: data.accountEmail || '' },
              h(IconMail, { size: 11 }),
              h('span', null, accountName)) : null,
            h('span', { className: 'mb-meta-time' }, formatFullTime(data.date)),
            toText ? h('span', { className: 'mb-meta-inline' }, tr('mail.toLabel', { value: toText })) : null,
            ccText ? h('span', { className: 'mb-meta-inline' }, tr('mail.ccLabel', { value: ccText })) : null)),
        messageActions,
        innerContent(data, summaryKind, badgeText, summaryText, attachments, openUrl, props));
    }

    function innerContent(data, summaryKind, badgeText, summaryText, attachments, openUrl, props) {
      var nodes = [];
      if (props.demo) {
        nodes.push(h('div', { key: 'demo', className: 'mb-demo-note' }, h(IconMail, { size: 13 }), h('span', null, tr('mail.demoNotice'))));
      }
      if (attachments.length > 0) {
        nodes.push(h('div', { key: 'attachments', className: 'mb-attachments' },
          h('div', { className: 'mb-attachments-title' }, h(IconPaperclip, { size: 13 }), h('span', null, tr('mail.attachments', { count: attachments.length }))),
          h('div', { className: 'mb-attachment-list' },
            attachments.map(function (file, index) {
              return h('span', { key: 'att' + index, className: 'mb-attachment-chip', title: file.contentType || '' },
                h('span', { className: 'mb-attachment-name' }, file.filename || 'attachment'),
                h('span', { className: 'mb-attachment-size' }, formatFileSize(file.size)));
            }))));
      }
      nodes.push(h('section', { key: 'summary', className: 'mb-summary-card', 'aria-label': tr('mail.summary') },
        h('div', { className: 'mb-summary-head' },
          h('div', { className: 'mb-summary-title' }, h(IconSparkle, { size: 15 }), h('span', null, tr('mail.summary'))),
          h('div', { className: 'mb-summary-meta' },
            summaryKind === 'ai' && data.summaryModel
              ? h('span', {
                  className: 'mb-summary-model',
                  title: data.summaryModel.provider + ' / ' + data.summaryModel.model
                }, tr('mail.summaryModel', { model: data.summaryModel.model }))
              : null,
            h('span', { className: 'mb-badge mb-badge-' + summaryKind }, badgeText))),
        h('div', { className: 'mb-summary-body' }, renderSummaryLines(summaryText)),
        summaryKind === 'local' && data.fallbackReason
          ? h('div', { className: 'mb-summary-note', title: String(data.fallbackReason) }, tr('mail.aiFallback'))
          : null));
      if (data.bodyExcerpt) {
        nodes.push(h('details', { key: 'original', className: 'mb-original' },
          h('summary', { className: 'mb-original-summary' }, tr('mail.original')),
          h('div', { className: 'mb-original-body' }, data.bodyExcerpt),
          data.bodyLength > data.bodyExcerpt.length
            ? h('div', { className: 'mb-original-note' }, tr('mail.originalTruncated', { count: data.bodyExcerpt.length }))
            : null));
      }
      if (openUrl) {
        nodes.push(h('div', { key: 'open', className: 'mb-detail-actions' },
          h('a', { className: 'mb-btn mb-link-btn', href: openUrl, target: '_blank', rel: 'noopener noreferrer' },
            h(IconExternal, { size: 13 }), h('span', null, tr('mail.openInMailbox')))));
      }
      return h('div', { className: 'mb-detail-stack' }, nodes);
    }

    /* ---------------- mailbox form ---------------- */

    function providerHint(provider) {
      if (hasOwn(zhDict, 'settings.hint.' + provider)) return tr('settings.hint.' + provider);
      return tr('settings.hint.custom');
    }

    function providerOption(provider) {
      for (var i = 0; i < PROVIDER_OPTIONS.length; i++) if (PROVIDER_OPTIONS[i].id === provider) return PROVIDER_OPTIONS[i];
      return PROVIDER_OPTIONS[PROVIDER_OPTIONS.length - 1];
    }

    function AccountForm(props) {
      var acc = props.account || null;
      var accUsesOAuth = Boolean(acc && acc.authType === 'oauth' && (acc.provider === 'gmail' || acc.provider === 'outlook'));
      var initialProvider = accUsesOAuth ? acc.provider : (acc ? 'custom' : 'gmail');
      var providerState = React.useState(providerOption(initialProvider).id);
      var provider = providerState[0], setProvider = providerState[1];
      var emailState = React.useState(acc && acc.email ? acc.email : '');
      var email = emailState[0], setEmail = emailState[1];
      var displayNameState = React.useState(acc && acc.displayName ? acc.displayName : '');
      var displayName = displayNameState[0], setDisplayName = displayNameState[1];
      var usernameState = React.useState(acc && acc.username ? acc.username : '');
      var username = usernameState[0], setUsername = usernameState[1];
      var hostState = React.useState(acc && acc.imapHost ? acc.imapHost : '');
      var imapHost = hostState[0], setImapHost = hostState[1];
      var portState = React.useState(acc && acc.imapPort ? String(acc.imapPort) : '993');
      var imapPort = portState[0], setImapPort = portState[1];
      var passwordState = React.useState('');
      var password = passwordState[0], setPassword = passwordState[1];
      var customMethodState = React.useState(acc && acc.credentialType === 'password' ? 'password' : 'authCode');
      var customMethod = customMethodState[0], setCustomMethod = customMethodState[1];
      var clientIdState = React.useState(acc && acc.oauth && acc.oauth.clientId ? acc.oauth.clientId : '');
      var clientId = clientIdState[0], setClientId = clientIdState[1];
      var clientSecretState = React.useState('');
      var clientSecret = clientSecretState[0], setClientSecret = clientSecretState[1];
      var redirectState = React.useState('');
      var redirectUri = redirectState[0], setRedirectUri = redirectState[1];
      var copiedState = React.useState(false);
      var copied = copiedState[0], setCopied = copiedState[1];
      var oauthPendingState = React.useState(null);
      var oauthPending = oauthPendingState[0], setOAuthPending = oauthPendingState[1];
      var aiState = React.useState(acc ? acc.useAiSummary === true : false);
      var useAi = aiState[0], setUseAi = aiState[1];
      var errorState = React.useState('');
      var error = errorState[0], setError = errorState[1];
      var errorFieldState = React.useState('');
      var errorField = errorFieldState[0], setErrorField = errorFieldState[1];
      var savingState = React.useState(false);
      var saving = savingState[0], setSaving = savingState[1];
      var mountedRef = React.useRef(true);
      var savingRef = React.useRef(false);
      var errorRef = React.useRef(null);
      var oauthTimerRef = React.useRef(null);
      var oauthPopupRef = React.useRef(null);
      var oauthPollCountRef = React.useRef(0);
      var oauthRunRef = React.useRef(0);
      var oauthPendingRef = React.useRef(null);
      var copiedTimerRef = React.useRef(null);

      React.useEffect(function () {
        mountedRef.current = true;
        var focusTimer = setTimeout(function () {
          if (typeof document === 'undefined') return;
          var targetId = (provider === 'gmail' || provider === 'outlook') ? 'mb-oauth-start' : (acc ? 'mb-displayName' : 'mb-email');
          var target = document.getElementById(targetId);
          if (!target) return;
          try { target.focus(); } catch (e) { /* ignore */ }
        }, 30);
        return function () {
          clearTimeout(focusTimer);
          oauthRunRef.current += 1;
          var pendingAtUnmount = oauthPendingRef.current;
          oauthPendingRef.current = null;
          if (pendingAtUnmount && pendingAtUnmount.state) {
            apiFetch('/oauth/cancel', { method: 'POST', body: { state: pendingAtUnmount.state } }).catch(function () { /* ignore */ });
          }
          if (oauthTimerRef.current) { clearTimeout(oauthTimerRef.current); oauthTimerRef.current = null; }
          if (copiedTimerRef.current) { clearTimeout(copiedTimerRef.current); copiedTimerRef.current = null; }
          if (oauthPopupRef.current) {
            try { if (!oauthPopupRef.current.closed) oauthPopupRef.current.close(); } catch (e) { /* ignore */ }
            oauthPopupRef.current = null;
          }
          mountedRef.current = false;
          if (savingRef.current && typeof props.onSavingChange === 'function') props.onSavingChange(false);
        };
      }, []);

      var selectedProvider = providerOption(provider);
      var isCustom = provider === 'custom';
      var isGmail = provider === 'gmail';
      var isMicrosoft = provider === 'outlook';
      var isOneClick = isGmail || isMicrosoft;
      var isOAuth = isOneClick;
      var normalizedEmail = email.trim().toLowerCase();
      var normalizedUsername = username.trim() || normalizedEmail;
      var currentHost = isCustom ? imapHost.trim().toLowerCase() : selectedProvider.host;
      var currentPort = isCustom ? Number(imapPort) : selectedProvider.port;
      var identitySame = Boolean(!isOAuth && acc && acc.hasPassword
        && acc.email === normalizedEmail
        && acc.username === normalizedUsername
        && acc.imapHost === currentHost
        && Number(acc.imapPort) === currentPort);
      var canReusePassword = identitySame;
      var serverInfo = selectedProvider.host ? selectedProvider.host + ' : ' + selectedProvider.port + ' · SSL/TLS' : '';
      var currentOAuthProvider = provider === 'gmail' ? 'google' : (provider === 'outlook' ? 'microsoft' : '');
      var hasSavedOAuthSecret = Boolean(acc && acc.authType === 'oauth' && acc.oauth
        && acc.oauth.hasClientSecret && acc.oauth.provider === currentOAuthProvider);
      var clientSecretPlaceholder = hasSavedOAuthSecret && acc.oauth.clientId === clientId.trim()
        ? tr('oauth.clientSecretSavedPlaceholder')
        : (provider === 'gmail' ? tr('oauth.clientSecretGooglePlaceholder') : tr('oauth.clientSecretOptionalPlaceholder'));

      function clearError() {
        setError('');
        setErrorField('');
      }

      function focusFieldLater(field) {
        if (typeof document === 'undefined') return;
        setTimeout(function () {
          var element = document.getElementById('mb-' + field);
          if (!element) return;
          try { element.focus(); } catch (e) { /* ignore */ }
          if (typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'center' });
        }, 30);
      }

      function failField(field, message) {
        setError(message);
        setErrorField(field);
        focusFieldLater(field);
      }

      function failForm(message) {
        setError(message);
        setErrorField('form');
        if (typeof document === 'undefined') return;
        setTimeout(function () {
          var element = errorRef.current;
          if (!element) return;
          try { element.focus(); } catch (e) { /* ignore */ }
          if (typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'nearest' });
        }, 30);
      }

      function onProviderChange(event) {
        var next = event.target.value;
        setProvider(next);
        setClientId('');
        setClientSecret('');
        setCopied(false);
        if (next === 'custom') {
          if (provider !== 'custom') {
            setImapHost('');
            setImapPort('993');
          }
        } else {
          var option = providerOption(next);
          setImapHost(option.host);
          setImapPort(String(option.port));
        }
        clearError();
      }

      function onCustomMethodChange(event) {
        setCustomMethod(event.target.value === 'password' ? 'password' : 'authCode');
        clearError();
      }

      function copyRedirectUri() {
        if (!redirectUri || saving) return;
        var markCopied = function () {
          if (!mountedRef.current) return;
          setCopied(true);
          if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
          copiedTimerRef.current = setTimeout(function () {
            if (mountedRef.current) setCopied(false);
          }, 1600);
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(redirectUri).then(markCopied).catch(function () { /* ignore */ });
          return;
        }
        if (typeof document !== 'undefined') {
          var input = document.getElementById('mb-oauth-redirect');
          if (input) {
            try { input.select(); document.execCommand('copy'); markCopied(); } catch (e) { /* ignore */ }
          }
        }
      }

      function stopOAuthTimer() {
        if (oauthTimerRef.current) { clearTimeout(oauthTimerRef.current); oauthTimerRef.current = null; }
      }

      function closeOAuthPopup() {
        var popup = oauthPopupRef.current;
        oauthPopupRef.current = null;
        if (popup) { try { if (!popup.closed) popup.close(); } catch (e) { /* ignore */ } }
      }

      function finishOAuthError(code, message) {
        oauthRunRef.current += 1;
        oauthPendingRef.current = null;
        stopOAuthTimer();
        closeOAuthPopup();
        setOAuthPending(null);
        setSaving(false);
        savingRef.current = false;
        if (typeof props.onSavingChange === 'function') props.onSavingChange(false);
        failForm(localizedError({ code: code || 'oauth-failed', message: message || '' }));
      }

      function pollOAuth(state, run) {
        if (!mountedRef.current || run !== oauthRunRef.current) return;
        oauthPollCountRef.current += 1;
        if (oauthPollCountRef.current > 400) {
          finishOAuthError('oauth-expired', tr('error.oauth-expired'));
          return;
        }
        apiFetch('/oauth/status?state=' + encodeURIComponent(state))
          .then(function (res) {
            if (!mountedRef.current || run !== oauthRunRef.current) return;
            if (res.status === 'completed') {
              oauthPendingRef.current = null;
              stopOAuthTimer();
              closeOAuthPopup();
              setOAuthPending(null);
              setSaving(false);
              savingRef.current = false;
              if (typeof props.onSavingChange === 'function') props.onSavingChange(false);
              if (typeof props.onOAuthCompleted === 'function') props.onOAuthCompleted(res.account || null);
              return;
            }
            if (res.status === 'error') {
              finishOAuthError(res.errorCode, res.error);
              return;
            }
            oauthTimerRef.current = setTimeout(function () { pollOAuth(state, run); }, 1500);
          })
          .catch(function () {
            if (!mountedRef.current || run !== oauthRunRef.current) return;
            oauthTimerRef.current = setTimeout(function () { pollOAuth(state, run); }, 2000);
          });
      }

      function cancelOAuth() {
        var pending = oauthPendingRef.current || oauthPending;
        var run = ++oauthRunRef.current;
        oauthPendingRef.current = null;
        stopOAuthTimer();
        closeOAuthPopup();
        if (pending && pending.state) {
          apiFetch('/oauth/cancel', { method: 'POST', body: { state: pending.state } }).then(function (res) {
            if (!mountedRef.current || run !== oauthRunRef.current) return;
            // If the callback finished just before cancellation reached the
            // host, reflect the completed authorization instead of hiding it.
            if (res && res.cancelled === false && res.status === 'completed') {
              if (typeof props.onOAuthCompleted === 'function') props.onOAuthCompleted(res.account || null);
            }
          }).catch(function () { /* ignore */ });
        }
        setOAuthPending(null);
        setSaving(false);
        savingRef.current = false;
        if (typeof props.onSavingChange === 'function') props.onSavingChange(false);
        clearError();
      }

      function submitOAuth(event) {
        clearError();
        var run = ++oauthRunRef.current;
        var popup = null;
        if (typeof window !== 'undefined' && typeof window.open === 'function') {
          try {
            popup = window.open('about:blank', '_blank');
            if (popup) { try { popup.opener = null; } catch (e) { /* ignore */ } }
          } catch (e) { popup = null; }
        }
        var payload = {
          provider: provider,
          authType: 'oauth',
          useAiSummary: useAi
        };
        if (acc) payload.id = acc.id;
        savingRef.current = true;
        if (typeof props.onSavingChange === 'function') props.onSavingChange(true);
        setSaving(true);
        apiFetch('/oauth/start', { method: 'POST', body: payload })
          .then(function (res) {
            if (!mountedRef.current || run !== oauthRunRef.current) {
              try { if (popup && !popup.closed) popup.close(); } catch (e) { /* ignore */ }
              return;
            }
            oauthPopupRef.current = popup;
            if (popup) {
              try { popup.location.href = res.authUrl; } catch (e) { /* the manual link remains available */ }
            }
            oauthPollCountRef.current = 0;
            var pendingItem = {
              state: res.state,
              authUrl: res.authUrl,
              providerLabel: provider === 'gmail' ? 'Google' : 'Microsoft'
            };
            oauthPendingRef.current = pendingItem;
            setOAuthPending(pendingItem);
            pollOAuth(res.state, run);
          })
          .catch(function (err) {
            if (!mountedRef.current) return;
            if (popup) { try { if (!popup.closed) popup.close(); } catch (e) { /* ignore */ } }
            if (run !== oauthRunRef.current) return;
            setSaving(false);
            savingRef.current = false;
            if (typeof props.onSavingChange === 'function') props.onSavingChange(false);
            failForm(localizedError(err));
          });
      }

      function submit(event) {
        event.preventDefault();
        if (saving) return;
        clearError();
        if (isOAuth) {
          submitOAuth(event);
          return;
        }
        var emailValue = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) {
          failField('email', tr('settings.errEmail'));
          return;
        }
        if (!canReusePassword && password === '') {
          failField('password', acc ? tr('settings.errPasswordIdentity') : tr('settings.errPassword'));
          return;
        }
        var portValue = Number(imapPort);
        if (isCustom && !imapHost.trim()) {
          failField('host', tr('settings.errHost'));
          return;
        }
        if (isCustom && (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535)) {
          failField('port', tr('settings.errPort'));
          return;
        }
        var payload = {
          provider: provider,
          authType: 'password',
          credentialType: customMethod,
          email: emailValue,
          displayName: displayName.trim(),
          username: username.trim(),
          useAiSummary: useAi,
          imapHost: isCustom ? imapHost.trim() : selectedProvider.host,
          imapPort: isCustom ? portValue : selectedProvider.port
        };
        if (password !== '') payload.password = password;
        savingRef.current = true;
        if (typeof props.onSavingChange === 'function') props.onSavingChange(true);
        setSaving(true);
        props.saveAccount(payload, acc ? acc.id : null)
          .then(function (saved) {
            if (!mountedRef.current) return;
            props.onSaved(saved);
          })
          .catch(function (err) {
            if (!mountedRef.current) return;
            setSaving(false);
            savingRef.current = false;
            if (typeof props.onSavingChange === 'function') props.onSavingChange(false);
            failForm(localizedError(err));
          });
      }

      var invalidClass = function (field) { return 'mb-input' + (errorField === field ? ' mb-input-invalid' : ''); };
      var invalidAttr = function (field) { return errorField === field ? 'true' : undefined; };
      var describedBy = function (field) { return errorField === field ? 'mb-form-error' : undefined; };
      var providerExtra = isGmail
        ? h(React.Fragment, null,
            h('div', { className: 'mb-hint' }, tr('oauth.googleHint')),
            acc ? h('div', { className: 'mb-hint' }, tr('oauth.gmailCurrent', { email: acc.email })) : null)
        : (isMicrosoft
          ? h(React.Fragment, null,
              h('div', { className: 'mb-hint' }, tr('oauth.microsoftHint')),
              acc ? h('div', { className: 'mb-hint' }, tr('oauth.microsoftCurrent', { email: acc.email })) : null)
          : h('div', { className: 'mb-row-2' },
                h('div', { className: 'mb-field' },
                  h('label', { htmlFor: 'mb-host', className: 'mb-label' }, tr('settings.imapHost')),
                  h('input', { id: 'mb-host', className: invalidClass('host'), type: 'text', value: imapHost, onChange: function (e) { setImapHost(e.target.value); clearError(); }, placeholder: 'imap.example.com', autoComplete: 'off', spellCheck: false, disabled: saving, 'aria-invalid': invalidAttr('host'), 'aria-describedby': describedBy('host') })),
                h('div', { className: 'mb-field' },
                  h('label', { htmlFor: 'mb-port', className: 'mb-label' }, tr('settings.imapPort')),
                  h('input', { id: 'mb-port', className: invalidClass('port'), type: 'number', min: 1, max: 65535, value: imapPort, onChange: function (e) { setImapPort(e.target.value); clearError(); }, inputMode: 'numeric', disabled: saving, 'aria-invalid': invalidAttr('port'), 'aria-describedby': describedBy('port') }))));
      var customMethodBlock = isCustom
        ? h('div', { className: 'mb-auth-field' },
            h('label', { htmlFor: 'mb-customMethod', className: 'mb-label' }, tr('settings.authMethod')),
            h('select', { id: 'mb-customMethod', className: 'mb-input mb-select', value: customMethod, onChange: onCustomMethodChange, disabled: saving },
              h('option', { value: 'authCode' }, tr('settings.method.authCode')),
              h('option', { value: 'password' }, tr('settings.method.password'))),
            h('div', { className: 'mb-hint' }, customMethod === 'authCode' ? tr('settings.hint.customAuthCode') : tr('settings.hint.customPassword')))
        : null;
      var oauthPendingCard = oauthPending
        ? h('div', { className: 'mb-oauth-pending', role: 'status' },
            h('div', { className: 'mb-oauth-pending-title' }, h(Spinner, { size: 13 }), h('span', null, tr('oauth.pendingTitle'))),
            h('p', { className: 'mb-muted' }, tr('oauth.pendingDesc', { provider: oauthPending.providerLabel })),
            h('a', { className: 'mb-btn mb-link-btn', href: oauthPending.authUrl, target: '_blank', rel: 'noopener noreferrer' },
              h(IconExternal, { size: 13 }), h('span', null, tr('oauth.openPage'))))
        : null;
      var oauthFields = oauthPendingCard;
      var submitLabel;
      if (saving) submitLabel = isOAuth ? tr('oauth.waiting') : tr('settings.saving');
      else if (isGmail) submitLabel = acc ? tr('oauth.googleReauthButton') : tr('oauth.googleStartButton');
      else if (isMicrosoft) submitLabel = acc ? tr('oauth.microsoftReauthButton') : tr('oauth.microsoftStartButton');
      else if (isOAuth) submitLabel = acc ? tr('oauth.reauthButton') : tr('oauth.startButton');
      else submitLabel = acc ? tr('settings.submitSaved') : tr('settings.submit');

      return h('section', { className: 'mb-form-card' },
        h('div', { className: 'mb-form-card-head' },
          h('div', { className: 'mb-form-card-title' }, acc ? tr('settings.editTitle') : tr('settings.addTitle')),
          h('div', { className: 'mb-muted' }, tr('settings.formHint'))),
        error ? h('div', { id: 'mb-form-error', ref: errorRef, tabIndex: -1, className: 'mb-alert', role: 'alert' }, error) : null,
        h('form', { className: 'mb-form', onSubmit: submit, noValidate: true },
          h('div', { className: 'mb-field' },
            h('label', { htmlFor: 'mb-provider', className: 'mb-label' }, tr('settings.provider')),
            h('select', { id: 'mb-provider', className: 'mb-input mb-select', value: provider, onChange: onProviderChange, disabled: saving },
              PROVIDER_OPTIONS.map(function (option) {
                return h('option', { key: option.id, value: option.id }, tr('provider.' + option.id));
              })),
            providerExtra,
            customMethodBlock),
          isOneClick ? null : h('div', { className: 'mb-row-2 mb-row-2-even' },
            h('div', { className: 'mb-field' },
              h('label', { htmlFor: 'mb-email', className: 'mb-label' }, tr('settings.email')),
              h('input', { id: 'mb-email', className: invalidClass('email'), type: 'email', value: email, onChange: function (e) { setEmail(e.target.value); clearError(); }, placeholder: tr('settings.emailPlaceholder'), autoComplete: 'username', spellCheck: false, disabled: saving, 'aria-invalid': invalidAttr('email'), 'aria-describedby': describedBy('email'), 'data-autofocus': !acc ? 'true' : undefined })),
            h('div', { className: 'mb-field' },
              h('label', { htmlFor: 'mb-displayName', className: 'mb-label' }, tr('settings.displayName')),
              h('input', { id: 'mb-displayName', className: 'mb-input', type: 'text', value: displayName, onChange: function (e) { setDisplayName(e.target.value); clearError(); }, placeholder: tr('settings.displayNamePlaceholder'), disabled: saving }))),
          !isOAuth
            ? h(React.Fragment, null,
                h('div', { className: 'mb-field' },
                  h('label', { htmlFor: 'mb-username', className: 'mb-label' }, tr('settings.username')),
                  h('input', { id: 'mb-username', className: 'mb-input', type: 'text', value: username, onChange: function (e) { setUsername(e.target.value); clearError(); }, placeholder: tr('settings.usernamePlaceholder'), autoComplete: 'username', spellCheck: false, disabled: saving })),
                h('div', { className: 'mb-field' },
                  h('label', { htmlFor: 'mb-password', className: 'mb-label' }, customMethod === 'authCode' ? tr('settings.authCode') : tr('settings.password')),
                  h('input', {
                    id: 'mb-password',
                    className: invalidClass('password'),
                    type: 'password',
                    value: password,
                    onChange: function (e) { setPassword(e.target.value); clearError(); },
                    placeholder: canReusePassword ? tr('settings.passwordSavedPlaceholder') : (customMethod === 'authCode' ? tr('settings.authCodePlaceholder') : tr('settings.passwordPlaceholder')),
                    autoComplete: 'new-password',
                    spellCheck: false,
                    disabled: saving,
                    'aria-invalid': invalidAttr('password'),
                    'aria-describedby': describedBy('password')
                  }),
                  acc && !canReusePassword && password === ''
                    ? h('div', { className: 'mb-hint mb-hint-warn' }, tr('settings.passwordIdentityHint'))
                    : null))
            : oauthFields,
          h('div', { className: 'mb-ai-box' },
            h('label', { className: 'mb-check-label', htmlFor: 'mb-use-ai' },
              h('input', { id: 'mb-use-ai', type: 'checkbox', className: 'mb-checkbox', checked: useAi, onChange: function (e) { setUseAi(e.target.checked); }, disabled: saving }),
              h('span', { className: 'mb-check-text' }, tr('settings.ai'))),
            h('div', { className: 'mb-hint' }, useAi ? tr('settings.aiHint') : tr('settings.aiOffHint'))),
          h('div', { className: 'mb-security' }, h(IconLock, { size: 13 }), h('span', null, tr('settings.securityNote'))),
          h('div', { className: 'mb-actions-row' },
            h('button', { id: 'mb-oauth-start', type: 'submit', className: 'mb-btn mb-btn-primary', disabled: saving },
              saving ? h(Spinner, { size: 13 }) : null,
              h('span', null, submitLabel)),
            h('button', { type: 'button', className: 'mb-btn mb-btn-ghost', onClick: oauthPending ? cancelOAuth : props.onCancel, disabled: saving && !oauthPending }, oauthPending ? tr('oauth.cancel') : tr('settings.cancel')),
            props.canPreviewDemo ? h('button', { type: 'button', className: 'mb-btn mb-btn-ghost mb-preview-btn', onClick: props.onPreviewDemo, disabled: saving }, tr('settings.previewDemo')) : null)));
    }

    /* ---------------- mailbox settings page ---------------- */

    function SettingsPanel(props) {
      var accounts = props.accounts || [];
      var [editingId, setEditingId] = React.useState(null);
      var [removeId, setRemoveId] = React.useState(null);
      var [removing, setRemoving] = React.useState(false);
      var [actionError, setActionError] = React.useState('');
      var [modelCatalog, setModelCatalog] = React.useState(null);
      var [modelLoading, setModelLoading] = React.useState(false);
      var [modelSaving, setModelSaving] = React.useState(false);
      var [modelError, setModelError] = React.useState('');
      var [modelSaved, setModelSaved] = React.useState(false);
      var modelSavedTimerRef = React.useRef(null);
      var mountedRef = React.useRef(true);

      React.useEffect(function () {
        mountedRef.current = true;
        return function () {
          mountedRef.current = false;
          if (modelSavedTimerRef.current) {
            clearTimeout(modelSavedTimerRef.current);
            modelSavedTimerRef.current = null;
          }
        };
      }, []);

      React.useEffect(function () {
        if (props.demo) return undefined;
        var alive = true;
        setModelLoading(true);
        setModelError('');
        apiFetch('/models')
          .then(function (res) {
            if (!alive) return;
            setModelCatalog(res);
          })
          .catch(function (err) {
            if (!alive) return;
            setModelError(localizedError(err));
          })
          .then(function () {
            if (alive) setModelLoading(false);
          });
        return function () { alive = false; };
      }, [props.demo]);

      if (props.demo) {
        return h('div', { className: 'mb-settings-scroll' },
          h('div', { className: 'mb-settings' },
            h('div', { className: 'mb-demo-panel' },
              h('div', { className: 'mb-demo-panel-icon' }, h(IconMail, { size: 20 })),
              h('div', null,
                h('div', { className: 'mb-demo-panel-title' }, tr('settings.demoNotice')),
                h('p', { className: 'mb-muted' }, tr('settings.introDesc')))),
            h('div', { className: 'mb-actions-row' },
              h('button', { type: 'button', className: 'mb-btn mb-btn-primary', onClick: props.onExitDemo }, tr('settings.exitDemo')),
              h('button', { type: 'button', className: 'mb-btn mb-btn-ghost', onClick: props.onBack }, tr('page.back')))));
      }

      if (props.status === 'booting' || props.status === 'loading') {
        return h('div', { className: 'mb-settings-scroll' },
          h('div', { className: 'mb-settings' },
            h('div', { className: 'mb-detail-loading', role: 'status' }, h(Spinner, { size: 16 }), h('span', null, tr('page.loading')))));
      }

      var hasAccounts = accounts.length > 0;
      var showForm = !hasAccounts || editingId !== null;
      var editingAccount = editingId && editingId !== '__new__'
        ? (accounts.filter(function (account) { return account.id === editingId; })[0] || null)
        : null;

      function handleModelChange(event) {
        if (modelSaving) return;
        var raw = event.target.value;
        var selection = null;
        if (raw) {
          try {
            selection = JSON.parse(raw);
          } catch (err) {
            return;
          }
        }
        setModelSaving(true);
        setModelError('');
        setModelSaved(false);
        apiFetch('/summary-model', { method: 'POST', body: { summaryModel: selection } })
          .then(function (res) {
            if (!mountedRef.current) return;
            setModelSaving(false);
            setModelSaved(true);
            setModelCatalog(function (prev) {
              return Object.assign({}, prev || {}, {
                selected: res.summaryModel || null,
                defaultModel: res.defaultModel || null,
              });
            });
            if (modelSavedTimerRef.current) clearTimeout(modelSavedTimerRef.current);
            modelSavedTimerRef.current = setTimeout(function () {
              if (mountedRef.current) setModelSaved(false);
            }, 1800);
            if (typeof props.onSummaryModelChanged === 'function') props.onSummaryModelChanged();
          })
          .catch(function (err) {
            if (!mountedRef.current) return;
            setModelSaving(false);
            setModelError(localizedError(err));
          });
      }

      function handleRemove(id) {
        if (removing) return;
        setActionError('');
        setRemoving(true);
        props.removeAccount(id)
          .then(function () {
            if (!mountedRef.current) return;
            setRemoving(false);
            setRemoveId(null);
          })
          .catch(function (err) {
            if (!mountedRef.current) return;
            setRemoving(false);
            setActionError(localizedError(err));
          });
      }

      function handleCancelForm() {
        setActionError('');
        if (hasAccounts) setEditingId(null);
        else props.onBack();
      }

      var accountList = null;
      if (hasAccounts && editingId === null) {
        accountList = h('section', { className: 'mb-account-section' },
          h('div', { className: 'mb-account-section-head' },
            h('div', { className: 'mb-account-section-title' }, tr('settings.accountsTitle')),
            h('span', { className: 'mb-list-count' }, tr('settings.accountCount', { count: accounts.length }))),
          h('div', { className: 'mb-account-list' },
            accounts.map(function (account) {
              var failed = account.ok === false;
              var statusText = failed
                ? (account.error
                    ? tr('settings.accountErrorWith', { error: localizedError({ code: account.errorCode, message: account.error }) })
                    : tr('settings.accountError'))
                : tr('settings.accountUnread', { count: account.unreadCount || 0 });
              return h('div', { key: account.id, className: 'mb-account-card' },
                h('div', { className: 'mb-account-row' },
                  h('div', { className: 'mb-account-main' },
                    h('span', { className: 'mb-avatar', 'aria-hidden': 'true' }, initialOf(account.displayName || account.email)),
                    h('div', { className: 'mb-account-info' },
                      h('div', { className: 'mb-account-email' }, account.email),
                      h('div', { className: 'mb-muted' }, (account.displayName ? account.displayName + ' · ' : '') + account.imapHost + ' : ' + account.imapPort + (account.authType === 'oauth' ? ' · OAuth' : '')),
                      h('div', { className: 'mb-account-status' + (failed ? ' mb-account-status-error' : '') }, statusText))),
                  h('div', { className: 'mb-account-actions' },
                    h('button', { type: 'button', className: 'mb-btn mb-btn-ghost', disabled: removing, onClick: function () { setEditingId(account.id); setRemoveId(null); setActionError(''); } }, tr('settings.edit')),
                    h('button', { type: 'button', className: 'mb-btn mb-btn-ghost', disabled: removing, onClick: function () { setRemoveId(account.id); setActionError(''); } }, tr('settings.remove')))),
                removeId === account.id
                  ? h('div', { className: 'mb-account-confirm' },
                      h('span', { className: 'mb-muted' }, tr('settings.removeConfirm', { email: account.email })),
                      h('div', { className: 'mb-account-actions' },
                        h('button', { type: 'button', className: 'mb-btn mb-btn-ghost', disabled: removing, onClick: function () { setRemoveId(null); } }, tr('settings.cancel')),
                        h('button', { type: 'button', className: 'mb-btn mb-btn-danger', disabled: removing, onClick: function () { handleRemove(account.id); } }, removing ? tr('settings.removing') : tr('settings.removeConfirmButton'))))
                  : null);
            })));
      }

      var selectedModelValue = modelCatalog && modelCatalog.selected
        && modelCatalog.selected.provider && modelCatalog.selected.model
        ? JSON.stringify({ provider: modelCatalog.selected.provider, model: modelCatalog.selected.model })
        : '';
      var defaultModelLabel = modelCatalog && modelCatalog.defaultModel
        ? modelCatalog.defaultModel.provider + ' / ' + modelCatalog.defaultModel.model
        : tr('settings.modelDefaultMissing');
      var modelOptions = [
        h('option', { key: 'follow-default', value: '' }, tr('settings.modelFollowDefault', { model: defaultModelLabel }))
      ];
      if (modelCatalog && Array.isArray(modelCatalog.providers)) {
        modelCatalog.providers.forEach(function (provider) {
          modelOptions.push(h('optgroup', { key: provider.id, label: provider.name || provider.id },
            (provider.models || []).map(function (model) {
              return h('option', {
                key: provider.id + '|' + model.id,
                value: JSON.stringify({ provider: provider.id, model: model.id })
              }, model.name || model.id);
            })));
        });
      }
      var modelHelp = modelLoading
        ? tr('settings.modelLoading')
        : (modelSaving ? tr('settings.modelSaving') : (modelSaved ? tr('settings.modelSaved') : tr('settings.modelHint')));
      var modelSection = h('section', { className: 'mb-account-section mb-model-section' },
        h('div', { className: 'mb-account-section-head' },
          h('div', { className: 'mb-account-section-title' }, tr('settings.modelTitle'))),
        modelError ? h('div', { className: 'mb-alert', role: 'alert' }, modelError) : null,
        h('div', { className: 'mb-field' },
          h('label', { htmlFor: 'mb-summary-model', className: 'mb-label' }, tr('settings.modelLabel')),
          h('select', {
            id: 'mb-summary-model',
            className: 'mb-input mb-select',
            value: selectedModelValue,
            disabled: modelLoading || modelSaving,
            onChange: handleModelChange
          }, modelOptions),
          h('div', { className: 'mb-hint' }, modelHelp)));

      return h('div', { className: 'mb-settings-scroll' },
        h('div', { className: 'mb-settings' },
          !hasAccounts ? h('div', { className: 'mb-intro' },
            h('div', { className: 'mb-intro-title' }, tr('settings.introTitle')),
            h('p', { className: 'mb-muted' }, tr('settings.introDesc'))) : null,
          props.inboxError ? h('div', { className: 'mb-alert', role: 'alert' }, props.inboxError) : null,
          actionError ? h('div', { className: 'mb-alert', role: 'alert' }, actionError) : null,
          modelSection,
          accountList,
          hasAccounts && editingId === null ? h('div', { className: 'mb-actions-row' },
            h('button', { type: 'button', className: 'mb-btn mb-btn-primary', onClick: function () { setEditingId('__new__'); setRemoveId(null); setActionError(''); } }, tr('settings.addAccount'))) : null,
          showForm ? h(AccountForm, {
            key: editingId || 'new',
            account: editingAccount,
            saveAccount: props.saveAccount,
            onSaved: props.onSaved,
            onSavingChange: props.onSavingChange,
            onOAuthCompleted: props.onOAuthCompleted,
            onCancel: handleCancelForm,
            canPreviewDemo: !hasAccounts,
            onPreviewDemo: props.onPreviewDemo
          }) : null,
          h('div', { className: 'mb-privacy' }, h(IconLock, { size: 12 }), h('span', null, tr('settings.privacy')))));
    }

    /* ---------------- page shell and inbox view ---------------- */

    function PageShell(props) {
      return h('div', { className: 'mb-page', 'data-mailbrief-page': 'true' },
        h('div', { className: 'mb-page-card' },
          h('div', { className: 'mb-page-head' },
            h('div', { className: 'mb-page-mark' }, h(IconMail, { size: 18 })),
            h('div', { className: 'mb-head-text' },
              h('h1', { className: 'mb-page-title', ref: props.titleRef, tabIndex: -1 }, props.title),
              props.subtitle ? h('div', { className: 'mb-page-sub' }, props.subtitle) : null),
            h('div', { className: 'mb-head-actions' }, props.headerActions || null)),
          h('div', { className: 'mb-page-body' }, props.children)));
    }

    function EmptyBlock(props) {
      return h('div', { className: 'mb-page-empty' },
        h('span', { className: 'mb-empty-icon' + (props.error ? ' mb-empty-icon-error' : '') }, h(props.error ? IconAlert : IconMail, { size: 24 })),
        h('h2', { className: 'mb-empty-title' }, props.title),
        h('p', { className: 'mb-empty-desc' }, props.desc),
        h('div', { className: 'mb-actions-row mb-empty-actions' },
          props.actionLabel ? h('button', { type: 'button', className: 'mb-btn mb-btn-primary', onClick: props.onAction, disabled: props.busy }, props.actionLabel) : null,
          props.secondaryLabel ? h('button', { type: 'button', className: 'mb-btn', onClick: props.onSecondary, disabled: props.busy }, props.secondaryLabel) : null));
    }

    function InboxLayout(props) {
      var state = props.state;
      var emails = state.emails || [];
      var failedAccounts = (state.accounts || []).filter(function (account) { return account.ok === false; });
      var selectedItem = props.selectedItem;
      var listChildren = [];

      var unreadText = state.status === 'error'
        ? tr('mail.unreadUnavailable')
        : tr('mail.unreadTotal', { count: state.unreadCount || 0 });
      listChildren.push(h('div', { key: 'list-head', className: 'mb-list-head' },
        h('div', { className: 'mb-list-title-row' },
          h('span', { className: 'mb-list-title' }, tr('mail.listTitle')),
          h('span', { className: 'mb-list-count' }, tr('mail.count', { count: emails.length }))),
        h('div', { className: 'mb-list-unread' }, unreadText),
        state.fetchedAt && !state.demo
          ? h('div', { className: 'mb-list-fetched' }, tr('mail.lastFetched', { time: formatListTime(state.fetchedAt) }))
          : null));

      if (state.refreshError && emails.length > 0 && state.status !== 'error') {
        listChildren.push(h('div', { key: 'refresh-error', className: 'mb-alert mb-alert-inline', role: 'alert' }, state.refreshError));
      }

      if (state.status === 'error' && emails.length === 0) {
        listChildren.push(h('div', { key: 'fetch-error', className: 'mb-list-state mb-list-state-error', role: 'alert' },
          h('span', { className: 'mb-empty-icon mb-empty-icon-error' }, h(IconAlert, { size: 22 })),
          h('div', { className: 'mb-empty-title' }, tr('mail.errorTitle')),
          h('div', { className: 'mb-empty-desc' }, state.error || state.refreshError || tr('error.generic')),
          h('div', { className: 'mb-actions-row mb-list-state-actions' },
            h('button', { type: 'button', className: 'mb-btn', onClick: props.onRetryInbox, disabled: state.refreshing }, tr('mail.retry')),
            h('button', { type: 'button', className: 'mb-btn mb-btn-ghost', onClick: props.onOpenSettings }, tr('page.settings')))));
      } else if (state.refreshError && emails.length === 0) {
        listChildren.push(h('div', { key: 'refresh-error-empty', className: 'mb-list-state mb-list-state-error', role: 'alert' },
          h('span', { className: 'mb-empty-icon mb-empty-icon-error' }, h(IconAlert, { size: 22 })),
          h('div', { className: 'mb-empty-title' }, tr('mail.refreshErrorTitle')),
          h('div', { className: 'mb-empty-desc' }, state.refreshError),
          h('button', { type: 'button', className: 'mb-btn', onClick: props.onRetryInbox, disabled: state.refreshing }, tr('mail.retry'))));
      } else if (emails.length === 0) {
        listChildren.push(h('div', { key: 'empty', className: 'mb-list-state' },
          h('span', { className: 'mb-empty-icon' }, h(IconMail, { size: 22 })),
          h('div', { className: 'mb-empty-title' }, tr('mail.emptyTitle')),
          h('div', { className: 'mb-empty-desc' }, tr('mail.emptyDesc')),
          failedAccounts.length > 0
            ? h('div', { className: 'mb-alert mb-alert-inline', role: 'alert' }, tr('mail.partialError', { count: failedAccounts.length, accounts: failedAccounts.map(function (a) { return a.email; }).join(isZh() ? '、' : ', ') }))
            : null,
          h('button', { type: 'button', className: 'mb-btn', onClick: props.onRetryInbox, disabled: state.refreshing }, tr('mail.retry'))));
      } else {
        if (failedAccounts.length > 0) {
          listChildren.push(h('div', { key: 'partial-error', className: 'mb-alert mb-alert-inline', role: 'alert' },
            tr('mail.partialError', { count: failedAccounts.length, accounts: failedAccounts.map(function (a) { return a.email; }).join(isZh() ? '、' : ', ') })));
        }
        listChildren.push(h('div', { key: 'items', className: 'mb-list-items' },
          emails.map(function (item) {
            var selected = selectedItem && selectedItem.accountId === item.accountId && selectedItem.uid === item.uid;
            var itemKey = item.accountId + ':' + item.uid;
            return h('button', {
              key: itemKey,
              type: 'button',
              className: 'mb-list-item' + (selected ? ' mb-list-item-active' : ''),
              'aria-current': selected ? 'true' : undefined,
              'data-mailbrief-item': itemKey,
              onClick: function () { props.onSelect(item); }
            },
              h('div', { className: 'mb-list-row' },
                h('span', { className: 'mb-list-sender' },
                  item.unread ? h('span', { className: 'mb-unread-dot', 'aria-hidden': 'true' }) : null,
                  h('span', { className: 'mb-list-sender-text' }, item.fromName || item.fromEmail || tr('mail.unknownSender'))),
                item.flagged ? h('span', { className: 'mb-flag-star', title: tr('mail.flagged'), 'aria-label': tr('mail.flagged') }, '★') : null,
                h('span', { className: 'mb-list-time' }, formatListTime(item.date))),
              h('span', { className: 'mb-list-subject' }, item.subject || tr('mail.noSubject')),
              h('span', { className: 'mb-list-account' }, item.accountName || item.accountEmail || ''),
              item.unread ? h('span', { className: 'mb-sr' }, tr('mail.unread')) : null);
          })));
      }

      return h('div', { className: 'mb-layout' },
        h('aside', { className: 'mb-list', 'aria-label': tr('mail.listTitle') }, listChildren),
        h('section', { className: 'mb-detail-wrap', 'aria-label': tr('mail.detailTitle') },
          h(DetailView, {
            detail: props.detail,
            selectedItem: selectedItem,
            outsideWindow: props.outsideWindow,
            demo: props.demo,
            onRetryDetail: props.onRetryDetail,
            actionBusy: props.actionBusy,
            actionError: props.actionError,
            deleteConfirm: props.deleteConfirm,
            onEmailAction: props.onEmailAction,
            onCancelDelete: props.onCancelDelete
          })));
    }

    /* ---------------- shared store ---------------- */

    function createMailbriefStore() {
      var state = {
        status: 'booting',
        demo: false,
        accounts: [],
        emails: [],
        unreadCount: 0,
        failedCount: 0,
        refreshing: false,
        error: '',
        refreshError: '',
        fetchedAt: null
      };
      var listeners = new Set();
      var started = false;
      var disposed = false;
      var pollTimer = null;
      var seq = 0;
      var abortRef = null;
      var inflight = null;

      function get() { return state; }

      function set(patch) {
        state = Object.assign({}, state, patch);
        var snapshot = Array.from(listeners);
        for (var i = 0; i < snapshot.length; i++) {
          try { snapshot[i](); } catch (e) { /* ignore listener errors */ }
        }
      }

      function visibilityHandler() {
        if (disposed || state.demo) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          refresh(false, { silent: true });
        }
      }

      function refresh(force, options) {
        if (disposed) return Promise.resolve();
        if (state.demo) return Promise.resolve();
        if (inflight && !force) return inflight;
        var silent = Boolean(options && options.silent);
        var mySeq = ++seq;
        if (abortRef) { try { abortRef.abort(); } catch (e) { /* ignore */ } abortRef = null; }
        if (typeof AbortController !== 'undefined') abortRef = new AbortController();
        var signal = abortRef ? abortRef.signal : undefined;
        var patch = {};
        if (!silent) patch.refreshing = true;
        if (state.status === 'booting' || (state.status === 'loading' && state.accounts.length === 0) || (state.status === 'unconfigured' && state.accounts.length === 0)) {
          patch.status = 'loading';
        }
        if (Object.keys(patch).length > 0) set(patch);
        var promise = apiFetch('/inbox' + (force ? '?refresh=1' : ''), { signal: signal })
          .then(function (data) {
            if (disposed || mySeq !== seq) return;
            if (!data.configured) {
              set({
                status: 'unconfigured', demo: false, accounts: [], emails: [], unreadCount: 0, failedCount: 0,
                error: '', refreshError: '', fetchedAt: data.fetchedAt || null, refreshing: false
              });
              return;
            }
            var accounts = data.accounts || [];
            var failed = data.failedCount || 0;
            var allFailed = accounts.length > 0 && failed >= accounts.length;
            var firstError = '';
            if (allFailed) {
              for (var i = 0; i < accounts.length; i++) {
                if (accounts[i].ok === false) { firstError = accounts[i].error || ''; break; }
              }
            }
            set({
              status: allFailed ? 'error' : 'ready',
              demo: false,
              accounts: accounts,
              emails: data.emails || [],
              unreadCount: data.unreadCount || 0,
              failedCount: failed,
              error: allFailed ? (firstError || tr('error.generic')) : '',
              refreshError: '',
              fetchedAt: data.fetchedAt || null,
              refreshing: false
            });
          })
          .catch(function (err) {
            if (disposed || mySeq !== seq || isAbortError(err)) return;
            var message = localizedError(err);
            if (state.accounts.length > 0) {
              set({ refreshing: false, refreshError: message });
            } else {
              set({
                status: 'error', demo: false, accounts: [], emails: [], unreadCount: 0, failedCount: 0,
                error: message, refreshError: '', refreshing: false
              });
            }
          })
          .then(function () {
            if (mySeq === seq) inflight = null;
          });
        inflight = promise;
        return promise;
      }

      function startPolling() {
        if (pollTimer || typeof setInterval === 'undefined') return;
        pollTimer = setInterval(function () {
          if (disposed || state.demo) return;
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          refresh(false, { silent: true });
        }, INBOX_POLL_MS);
      }

      function subscribe(listener) {
        listeners.add(listener);
        if (!started && !disposed) {
          started = true;
          startPolling();
          if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', visibilityHandler);
          }
          setTimeout(function () { if (!disposed) refresh(false); }, 0);
        }
        return function () { listeners.delete(listener); };
      }

      function saveAccount(payload, accountId) {
        var body = Object.assign({}, payload);
        if (accountId) body.id = accountId;
        return apiFetch('/accounts', { method: 'POST', body: body }).then(function (res) {
          return refresh(true).then(function () { return res.account; });
        });
      }

      function removeAccount(accountId) {
        return apiFetch('/accounts/remove', { method: 'POST', body: { id: accountId } }).then(function (res) {
          return refresh(true).then(function () { return res; });
        });
      }

      function emailAction(item, action) {
        if (state.demo) return Promise.resolve({ ok: false, demo: true });
        var account = null;
        for (var i = 0; i < state.accounts.length; i++) {
          if (state.accounts[i].id === item.accountId) { account = state.accounts[i]; break; }
        }
        var body = { account: item.accountId, uid: item.uid, action: action };
        if (account && account.uidValidity !== null && account.uidValidity !== undefined) {
          body.uidv = account.uidValidity;
        }
        return apiFetch('/email/action', { method: 'POST', body: body }).then(function (res) {
          return refresh(true).then(function () { return res; });
        });
      }

      function startDemo() {
        seq += 1;
        if (abortRef) { try { abortRef.abort(); } catch (e) { /* ignore */ } abortRef = null; }
        inflight = null;
        var emails = createDemoEmails();
        var accounts = createDemoAccounts(emails);
        var unread = 0;
        for (var i = 0; i < emails.length; i++) if (emails[i].unread) unread += 1;
        set({
          status: 'ready', demo: true, accounts: accounts, emails: emails, unreadCount: unread,
          failedCount: 0, error: '', refreshError: '', refreshing: false, fetchedAt: new Date().toISOString()
        });
      }

      function exitDemo() {
        set({ demo: false, accounts: [], emails: [], unreadCount: 0, failedCount: 0, error: '', refreshError: '', status: 'loading', refreshing: true });
        return refresh(true);
      }

      function getDetail(item, options) {
        var opts = options || {};
        if (state.demo) return Promise.resolve(demoDetailFor(item.uid));
        var account = null;
        for (var i = 0; i < state.accounts.length; i++) if (state.accounts[i].id === item.accountId) account = state.accounts[i];
        var path = '/email?account=' + encodeURIComponent(item.accountId) + '&uid=' + encodeURIComponent(item.uid);
        if (account && account.uidValidity !== null && account.uidValidity !== undefined) {
          path += '&uidv=' + encodeURIComponent(account.uidValidity);
        }
        if (opts.force) path += '&refresh=1';
        return apiFetch(path, { signal: opts.signal }).then(function (res) { return res.email; });
      }

      function dispose() {
        disposed = true;
        seq += 1;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', visibilityHandler);
        }
        if (abortRef) { try { abortRef.abort(); } catch (e) { /* ignore */ } abortRef = null; }
        listeners.clear();
      }

      return {
        get: get,
        subscribe: subscribe,
        refresh: refresh,
        saveAccount: saveAccount,
        removeAccount: removeAccount,
        emailAction: emailAction,
        startDemo: startDemo,
        exitDemo: exitDemo,
        getDetail: getDetail,
        dispose: dispose
      };
    }

    function useMailbriefStore(store) {
      var pair = React.useState(function () { return store.get(); });
      var setState = pair[1];
      React.useEffect(function () {
        var alive = true;
        function sync() { if (alive) setState(store.get()); }
        sync();
        var unsubscribe = store.subscribe(sync);
        return function () { alive = false; unsubscribe(); };
      }, [store]);
      return pair[0];
    }

    function useLocaleRevision() {
      var pair = React.useState(0);
      var bump = pair[1];
      React.useEffect(function () {
        if (!C || !C.locale || typeof C.locale.subscribe !== 'function') return undefined;
        return C.locale.subscribe(function () { bump(function (n) { return n + 1; }); });
      }, []);
    }

    /* ---------------- main page ---------------- */

    function MailbriefPage(props) {
      useLocaleRevision();
      var store = props.store;
      var state = useMailbriefStore(store);
      var viewState = React.useState('inbox');
      var view = viewState[0], setView = viewState[1];
      var selectedState = React.useState(null);
      var selected = selectedState[0], setSelected = selectedState[1];
      var detailState = React.useState(null);
      var detail = detailState[0], setDetail = detailState[1];
      var mountedRef = React.useRef(true);
      var detailSeqRef = React.useRef(0);
      var detailAbortRef = React.useRef(null);
      var detailCacheRef = React.useRef(new Map());
      var titleRef = React.useRef(null);
      var lastViewRef = React.useRef('inbox');
      var accountSignaturesRef = React.useRef(new Map());
      var settingsBusyState = React.useState(false);
      var settingsBusy = settingsBusyState[0], setSettingsBusy = settingsBusyState[1];
      var actionBusyState = React.useState(false);
      var actionBusy = actionBusyState[0], setActionBusy = actionBusyState[1];
      var actionErrorState = React.useState('');
      var actionError = actionErrorState[0], setActionError = actionErrorState[1];
      var deleteConfirmState = React.useState(false);
      var deleteConfirm = deleteConfirmState[0], setDeleteConfirm = deleteConfirmState[1];

      function findAccount(accountId) {
        var accounts = state.accounts || [];
        for (var i = 0; i < accounts.length; i++) {
          if (accounts[i].id === accountId) return accounts[i];
        }
        return null;
      }

      function accountSignature(account) {
        return [
          account.provider,
          account.email,
          account.displayName || '',
          account.imapHost,
          account.imapPort,
          account.username,
          account.useAiSummary === true ? 'ai' : 'local',
          account.uidValidity === null || account.uidValidity === undefined ? '' : String(account.uidValidity)
        ].join('|');
      }

      function clearCacheForAccount(accountId) {
        var prefix = accountId + ':';
        var keys = Array.from(detailCacheRef.current.keys());
        for (var i = 0; i < keys.length; i++) {
          if (keys[i].indexOf(prefix) === 0) detailCacheRef.current.delete(keys[i]);
        }
      }

      function loadDetail(item, force) {
        var key = item.accountId + ':' + item.uid;
        var refreshRequested = force === true;
        var seq = ++detailSeqRef.current;
        if (detailAbortRef.current) detailAbortRef.current.abort();
        var account = findAccount(item.accountId);
        var accountValidity = account && account.uidValidity !== undefined ? account.uidValidity : null;
        if (!refreshRequested) {
          var cached = detailCacheRef.current.get(key);
          if (cached && account && cached.validity === accountValidity && (Date.now() - cached.at) < DETAIL_CACHE_TTL_MS) {
            setDetail({ key: key, status: 'ready', data: cached.email, error: '' });
            return;
          }
        }
        if (typeof AbortController !== 'undefined') detailAbortRef.current = new AbortController();
        var signal = detailAbortRef.current ? detailAbortRef.current.signal : undefined;
        setDetail({ key: key, status: 'loading', data: null, error: '' });
        store.getDetail(item, { force: refreshRequested, signal: signal })
          .then(function (email) {
            if (!mountedRef.current || seq !== detailSeqRef.current) return;
            if (!(email.summaryKind === 'local' && email.fallbackReason) && !state.demo) {
              detailCacheRef.current.set(key, {
                email: email,
                validity: email.uidValidity !== undefined ? email.uidValidity : null,
                at: Date.now()
              });
            }
            setDetail({ key: key, status: 'ready', data: email, error: '' });
          })
          .catch(function (err) {
            if (!mountedRef.current || seq !== detailSeqRef.current || isAbortError(err)) return;
            setDetail({ key: key, status: 'error', data: null, error: localizedError(err) });
            if (err && (err.code === 'uidvalidity-changed' || err.code === 'account-not-found')) {
              detailCacheRef.current.delete(key);
              store.refresh(true);
            }
          });
      }

      function selectEmail(item) {
        if (!item) return;
        setActionError('');
        setDeleteConfirm(false);
        setSelected({
          accountId: item.accountId,
          uid: item.uid,
          subject: item.subject,
          fromName: item.fromName,
          fromEmail: item.fromEmail,
          accountName: item.accountName,
          accountEmail: item.accountEmail
        });
        loadDetail(item);
      }

      function handleEmailAction(action) {
        if (!selected || actionBusy || state.demo) return;
        if (action === 'delete' && !deleteConfirm) {
          setDeleteConfirm(true);
          setActionError('');
          return;
        }
        var item = selected;
        var key = item.accountId + ':' + item.uid;
        setActionBusy(true);
        setActionError('');
        store.emailAction(item, action)
          .then(function (res) {
            if (!mountedRef.current) return;
            setActionBusy(false);
            setDeleteConfirm(false);
            if (action === 'delete' || res.deleted) {
              detailCacheRef.current.delete(key);
              setSelected(null);
              setDetail(null);
              return;
            }
            var cached = detailCacheRef.current.get(key);
            if (cached && cached.email) {
              var nextCached = Object.assign({}, cached.email);
              if (res.unread !== undefined) nextCached.unread = res.unread;
              if (res.flagged !== undefined) nextCached.flagged = res.flagged;
              detailCacheRef.current.set(key, Object.assign({}, cached, { email: nextCached }));
            }
            setDetail(function (prev) {
              if (!prev || prev.key !== key || !prev.data) return prev;
              var nextData = Object.assign({}, prev.data);
              if (res.unread !== undefined) nextData.unread = res.unread;
              if (res.flagged !== undefined) nextData.flagged = res.flagged;
              return { key: prev.key, status: prev.status, data: nextData, error: prev.error };
            });
          })
          .catch(function (err) {
            if (!mountedRef.current) return;
            setActionBusy(false);
            setDeleteConfirm(false);
            setActionError(localizedError(err));
            if (err && (err.code === 'uidvalidity-changed' || err.code === 'not-found' || err.code === 'account-not-found')) {
              store.refresh(true);
            }
          });
      }

      React.useEffect(function () {
        mountedRef.current = true;
        return function () {
          mountedRef.current = false;
          detailSeqRef.current += 1;
          if (detailAbortRef.current) detailAbortRef.current.abort();
        };
      }, []);

      React.useEffect(function () {
        if (view !== 'inbox') return;
        var emails = state.emails || [];
        if (selected === null && emails.length > 0) selectEmail(emails[0]);
      }, [state.emails, view, selected]);

      // Drop cached/visible details whose account was removed, re-pointed, or
      // renumbered. Ordinary inbox refreshes that only push an already-selected
      // email out of the latest 15 keep the open summary instead of jumping.
      React.useEffect(function () {
        var accounts = state.accounts || [];
        var previous = accountSignaturesRef.current;
        var next = new Map();
        for (var i = 0; i < accounts.length; i++) next.set(accounts[i].id, accountSignature(accounts[i]));
        if (previous.size === 0) {
          accountSignaturesRef.current = next;
          return;
        }
        var invalid = [];
        previous.forEach(function (signature, id) {
          if (!next.has(id) || next.get(id) !== signature) invalid.push(id);
        });
        accountSignaturesRef.current = next;
        if (invalid.length === 0) return;
        for (var j = 0; j < invalid.length; j++) clearCacheForAccount(invalid[j]);
        if (selected && invalid.indexOf(selected.accountId) >= 0) {
          detailSeqRef.current += 1;
          if (detailAbortRef.current) detailAbortRef.current.abort();
          setSelected(null);
          setDetail(null);
        }
      }, [state.accounts, selected]);

      React.useEffect(function () {
        if (lastViewRef.current === view) return;
        lastViewRef.current = view;
        if (titleRef.current) {
          try { titleRef.current.focus(); } catch (e) { /* ignore */ }
        }
      }, [view]);

      var selectedItem = selected;
      var selectedInList = false;
      if (selected) {
        var emailsForSelection = state.emails || [];
        for (var si = 0; si < emailsForSelection.length; si++) {
          if (emailsForSelection[si].accountId === selected.accountId && emailsForSelection[si].uid === selected.uid) {
            selectedInList = true;
            break;
          }
        }
      }

      function openSettings() {
        setSettingsBusy(false);
        setView('settings');
      }

      function backToInbox() {
        if (settingsBusy) return;
        setSettingsBusy(false);
        setView('inbox');
      }

      function handleSaved() {
        setSettingsBusy(false);
        detailCacheRef.current.clear();
        accountSignaturesRef.current = new Map();
        setSelected(null);
        setDetail(null);
        setView('inbox');
      }

      function handleOAuthCompleted() {
        setSettingsBusy(false);
        return store.refresh(true).then(function () { handleSaved(); });
      }

      function handleSummaryModelChanged() {
        detailCacheRef.current.clear();
        if (selected) loadDetail(selected, true);
      }

      function handleStartDemo() {
        detailSeqRef.current += 1;
        if (detailAbortRef.current) detailAbortRef.current.abort();
        setSettingsBusy(false);
        detailCacheRef.current.clear();
        accountSignaturesRef.current = new Map();
        setSelected(null);
        setDetail(null);
        setView('inbox');
        store.startDemo();
      }

      function handleExitDemo() {
        detailSeqRef.current += 1;
        if (detailAbortRef.current) detailAbortRef.current.abort();
        setSettingsBusy(false);
        detailCacheRef.current.clear();
        accountSignaturesRef.current = new Map();
        setSelected(null);
        setDetail(null);
        setView('inbox');
        store.exitDemo();
      }

      var accountCount = (state.accounts || []).length;
      var failedCount = state.failedCount || 0;
      var subtitle;
      if (state.demo) subtitle = tr('page.demoSummary', { accounts: accountCount, unread: state.unreadCount || 0 });
      else if (accountCount > 0 && state.status === 'error') subtitle = tr('page.summaryError', { accounts: accountCount });
      else if (accountCount > 0 && failedCount > 0) subtitle = tr('page.summaryPartial', { accounts: accountCount, unread: state.unreadCount || 0, failed: failedCount });
      else if (accountCount > 0) subtitle = tr('page.summary', { accounts: accountCount, unread: state.unreadCount || 0 });
      else subtitle = tr('page.subtitleEmpty');

      var headerActions;
      if (view === 'settings') {
        headerActions = h('button', {
          type: 'button',
          className: 'mb-btn mb-btn-ghost mb-head-back',
          onClick: backToInbox,
          disabled: settingsBusy,
          title: settingsBusy ? tr('settings.saving') : tr('page.back')
        },
          h(IconChevron, { size: 13, left: true }),
          h('span', null, tr('page.back')));
      } else {
        headerActions = h(React.Fragment, null,
          h('button', {
            id: 'mb-fetch-mail',
            type: 'button',
            className: 'mb-btn mb-btn-ghost mb-fetch-btn',
            onClick: function () { store.refresh(true); },
            disabled: state.demo || state.refreshing || state.status === 'booting' || state.status === 'loading' || state.status === 'unconfigured',
            'aria-label': state.refreshing ? tr('page.fetching') : tr('page.fetchMail'),
            title: tr('page.fetchMail')
          },
            state.refreshing ? h(Spinner, { size: 14 }) : h(IconRefresh, { size: 14 }),
            h('span', null, state.refreshing ? tr('page.fetching') : tr('page.fetchMail'))),
          h('button', {
            type: 'button',
            className: 'mb-icon-btn',
            onClick: openSettings,
            disabled: state.status === 'booting' || state.status === 'loading',
            'aria-label': tr('page.settings'),
            title: tr('page.settings')
          }, h(IconSettings, { size: 15 })));
      }

      var body = null;
      if (view === 'settings') {
        body = h(SettingsPanel, {
          accounts: state.accounts || [],
          demo: state.demo,
          status: state.status,
          inboxError: state.status === 'error' ? (state.error || '') : (state.refreshError || ''),
          saveAccount: store.saveAccount,
          removeAccount: store.removeAccount,
          onSaved: handleSaved,
          onSavingChange: setSettingsBusy,
          onOAuthCompleted: handleOAuthCompleted,
          onSummaryModelChanged: handleSummaryModelChanged,
          onBack: backToInbox,
          onExitDemo: handleExitDemo,
          onPreviewDemo: handleStartDemo
        });
      } else if (state.status === 'booting' || (state.status === 'loading' && accountCount === 0)) {
        body = h('div', { className: 'mb-page-empty', role: 'status' },
          h(Spinner, { size: 18 }),
          h('p', { className: 'mb-empty-desc' }, tr('page.loading')));
      } else if (!state.demo && state.status === 'unconfigured') {
        body = h(EmptyBlock, {
          title: tr('page.unconfiguredTitle'),
          desc: tr('page.unconfiguredDesc'),
          actionLabel: tr('page.connectMailbox'),
          onAction: openSettings
        });
      } else if (state.status === 'error' && accountCount === 0) {
        body = h(EmptyBlock, {
          error: true,
          title: tr('page.errorTitle'),
          desc: state.error || tr('error.generic'),
          actionLabel: tr('mail.retry'),
          onAction: function () { store.refresh(true); },
          secondaryLabel: tr('page.settings'),
          onSecondary: openSettings
        });
      } else {
        body = h(React.Fragment, null,
          state.demo ? h('div', { className: 'mb-demo-banner' }, h(IconMail, { size: 13 }), h('span', null, tr('mail.demoNotice'))) : null,
          h(InboxLayout, {
            state: state,
            demo: state.demo,
            selectedItem: selectedItem,
            outsideWindow: selected !== null && !selectedInList,
            detail: detail,
            onSelect: selectEmail,
            onRetryInbox: function () { store.refresh(true); },
            onRetryDetail: function () { if (selectedItem) loadDetail(selectedItem, true); },
            onOpenSettings: openSettings,
            actionBusy: actionBusy,
            actionError: actionError,
            deleteConfirm: deleteConfirm,
            onEmailAction: handleEmailAction,
            onCancelDelete: function () { setDeleteConfirm(false); }
          }));
      }

      return h(PageShell, {
        title: view === 'settings' ? tr('page.settingsTitle') : tr('page.title'),
        subtitle: subtitle,
        headerActions: headerActions,
        titleRef: titleRef
      }, body);
    }

    /* ---------------- sidebar integration ---------------- */

    function SidebarIcon(props) {
      return h('span', { className: 'mb-side-icon', 'aria-hidden': 'true' },
        h(IconMail, { size: props && typeof props.size === 'number' && props.size > 0 ? props.size : 18 }));
    }

    function SidebarUnread(props) {
      useLocaleRevision();
      var state = useMailbriefStore(props.store);
      var rail = props.wide === false;
      var railClass = rail ? ' mb-side-count-rail' : '';
      if (state.status === 'booting' || state.status === 'loading') {
        return h('span', {
          className: 'mb-side-count mb-side-count-loading' + railClass,
          title: tr('sidebar.loading'),
          'data-mailbrief-unread': 'loading'
        }, '…', h('span', { className: 'mb-sr' }, ' ' + tr('sidebar.loading')));
      }
      if (state.status === 'unconfigured') return null;
      if (state.status === 'error') {
        var errorMessage = state.error || state.refreshError || tr('sidebar.unreadError');
        return h('span', {
          className: 'mb-side-count mb-side-count-error' + railClass,
          title: errorMessage,
          'data-mailbrief-unread': 'error'
        }, '!', h('span', { className: 'mb-sr' }, ' ' + tr('sidebar.unreadError') + (isZh() ? '：' : ': ') + errorMessage));
      }
      if (state.status !== 'ready') return null;
      var count = state.unreadCount || 0;
      var text = rail ? (count > 99 ? '99+' : String(count)) : formatUnreadCount(count);
      var warn = (state.failedCount || 0) > 0;
      var label = tr('sidebar.unreadAria', { count: count }) + (warn ? ' · ' + tr('sidebar.partial') : '');
      var hiddenSuffix = ' ' + tr('sidebar.unreadSuffix') + (warn ? (isZh() ? '，' : ', ') + tr('sidebar.partial') : '');
      var className = 'mb-side-count'
        + (count === 0 ? ' mb-side-count-zero' : '')
        + (warn ? ' mb-side-count-warn' : '')
        + railClass;
      return h('span', {
        className: className,
        title: label,
        'data-mailbrief-unread': 'true'
      }, text,
        h('span', { className: 'mb-sr' }, hiddenSuffix));
    }

    /* ---------------- styles ---------------- */

    var CSS = [
      '.mb-sr { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
      '.mb-svg { display: block; flex: none; }',
      '.mb-spinner { display: inline-block; flex: none; border: 1.6px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: mb-spin 0.8s linear infinite; }',
      '.mb-side-icon { display: inline-flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: inherit; }',
      '.mb-side-count, .mb-side-count * { box-sizing: border-box; }',
      '.mb-side-count { display: inline-flex; align-items: center; justify-content: center; gap: 2px; min-width: 19px; height: 19px; padding: 0 6px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 11px; font-weight: 650; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }',
      '.mb-side-count-zero { border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font-weight: 550; }',
      '.mb-side-count-warn { border-color: var(--dsw-alias-state-warn-primary); }',
      '.mb-side-count-error { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.mb-side-count-loading { border-style: dashed; border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font-weight: 550; }',
      '.mb-side-count-rail { min-width: 15px; height: 15px; padding: 0 3px; font-size: 9px; }',
      '.mb-page, .mb-page * { box-sizing: border-box; }',
      '.mb-page { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; padding: 18px 22px; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; line-height: 1.5; }',
      '.mb-page-card { flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-overlay); container-type: inline-size; container-name: mbpage; }',
      '.mb-page-head { flex: none; display: flex; align-items: center; gap: 10px; min-height: 61px; padding: 12px 14px 12px 18px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }',
      '.mb-page-mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }',
      '.mb-head-text { flex: 1 1 auto; min-width: 0; }',
      '.mb-page-title { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.25; color: var(--dsw-alias-label-primary); }',
      '.mb-page-title:focus { outline: none; }',
      '.mb-page-sub { margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }',
      '.mb-head-actions { flex: none; display: inline-flex; align-items: center; gap: 4px; }',
      '.mb-fetch-btn { gap: 5px; height: 30px; padding: 0 9px; font-size: 11.5px; white-space: nowrap; }',
      '.mb-page-body { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; min-width: 0; overflow: hidden; }',
      '.mb-head-back { padding: 0 10px; }',
      '.mb-icon-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
      '.mb-icon-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }',
      '.mb-icon-btn:disabled { opacity: 0.5; cursor: default; }',
      '.mb-icon-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.mb-layout { flex: 1 1 auto; min-height: 0; min-width: 0; display: grid; grid-template-columns: clamp(230px, 31%, 330px) minmax(0, 1fr); width: 100%; }',
      '.mb-list { min-height: 0; overflow-y: auto; padding: 10px 8px 14px; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }',
      '.mb-list-head { padding: 4px 8px 9px; }',
      '.mb-list-title-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }',
      '.mb-list-title { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.mb-list-count { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }',
      '.mb-list-unread { margin-top: 2px; font-size: 11px; color: var(--dsw-alias-label-secondary); }',
      '.mb-list-fetched { margin-top: 2px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); opacity: 0.9; }',
      '.mb-list-items { display: flex; flex-direction: column; gap: 2px; }',
      '.mb-list-item { display: block; width: 100%; padding: 9px 10px 10px 11px; border: 1px solid transparent; border-left: 2px solid transparent; border-radius: 10px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }',
      '.mb-list-item:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.mb-list-item-active { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); border-left-color: var(--dsw-alias-brand-primary); }',
      '.mb-list-item:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }',
      '.mb-list-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 3px; }',
      '.mb-list-sender { display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }',
      '.mb-list-sender-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.mb-list-time { flex: none; font-size: 10.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }',
      '.mb-list-subject { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.mb-list-item-active .mb-list-subject { color: var(--dsw-alias-label-primary); }',
      '.mb-list-account { display: block; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10.5px; line-height: 1.35; color: var(--dsw-alias-label-secondary); opacity: 0.9; }',
      '.mb-unread-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-brand-primary); }',
      '.mb-flag-star { flex: none; color: var(--dsw-alias-brand-primary); font-size: 11px; line-height: 1; }',
      '.mb-list-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 40px 18px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; }',
      '.mb-list-state-error .mb-empty-desc { color: var(--dsw-alias-state-error-primary); }',
      '.mb-list-state-actions { justify-content: center; }',
      '.mb-detail-wrap { min-width: 0; min-height: 0; overflow-y: auto; }',
      '.mb-detail { display: flex; flex-direction: column; gap: 15px; padding: 22px 26px 26px; }',
      '.mb-detail-empty { align-items: center; justify-content: center; min-height: 100%; padding: 48px 24px; text-align: center; }',
      '.mb-detail-head { display: flex; flex-direction: column; gap: 9px; }',
      '.mb-email-subject { margin: 0; font-size: 20px; line-height: 1.35; font-weight: 650; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }',
      '.mb-email-from { display: flex; align-items: center; gap: 9px; min-width: 0; }',
      '.mb-avatar { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 50%; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 650; line-height: 1; }',
      '.mb-sender-text { min-width: 0; flex: 1 1 auto; }',
      '.mb-sender-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }',
      '.mb-sender-email { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }',
      '.mb-unread-pill { flex: none; padding: 2px 7px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 999px; color: var(--dsw-alias-brand-primary); font-size: 10.5px; line-height: 1.3; }',
      '.mb-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 12px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }',
      '.mb-meta-inline { overflow-wrap: anywhere; }',
      '.mb-account-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 1px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 10.5px; line-height: 1.5; }',
      '.mb-account-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.mb-detail-stack { display: flex; flex-direction: column; gap: 14px; }',
      '.mb-outside-note { display: flex; align-items: flex-start; gap: 7px; padding: 8px 10px; border: 1px solid var(--dsw-alias-state-warn-primary); border-radius: 9px; color: var(--dsw-alias-label-primary); font-size: 11.5px; line-height: 1.5; }',
      '.mb-outside-note .mb-svg { flex: none; margin-top: 2px; color: var(--dsw-alias-state-warn-primary); }',
      '.mb-demo-banner { flex: none; display: flex; align-items: center; gap: 7px; padding: 7px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.45; }',
      '.mb-demo-note { display: flex; align-items: flex-start; gap: 7px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.45; }',
      '.mb-summary-card { padding: 15px 17px 14px; border: 1px solid var(--dsw-alias-border-l1); border-left: 3px solid var(--dsw-alias-brand-primary); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.mb-summary-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }',
      '.mb-summary-meta { display: inline-flex; align-items: center; justify-content: flex-end; gap: 7px; min-width: 0; }',
      '.mb-summary-model { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 190px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }',
      '.mb-summary-title { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.mb-summary-title .mb-svg { color: var(--dsw-alias-brand-primary); }',
      '.mb-badge { flex: none; display: inline-flex; align-items: center; padding: 3px 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 11px; font-weight: 600; line-height: 1.3; white-space: nowrap; }',
      '.mb-summary-body { font-size: 13.5px; line-height: 1.68; color: var(--dsw-alias-label-primary); }',
      '.mb-summary-line { margin: 0 0 7px; }',
      '.mb-summary-line:last-child { margin-bottom: 0; }',
      '.mb-summary-bullet { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 6px; }',
      '.mb-summary-bullet:last-child { margin-bottom: 0; }',
      '.mb-summary-dot { flex: none; line-height: 1.68; color: var(--dsw-alias-brand-primary); }',
      '.mb-summary-note { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 11px; color: var(--dsw-alias-label-secondary); }',
      '.mb-attachments { display: flex; flex-direction: column; gap: 6px; }',
      '.mb-attachments-title { display: flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }',
      '.mb-attachment-list { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.mb-attachment-chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); font-size: 11.5px; }',
      '.mb-attachment-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); }',
      '.mb-attachment-size { flex: none; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }',
      '.mb-original { border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 10px; }',
      '.mb-original-summary { cursor: pointer; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); outline: none; }',
      '.mb-original-summary:hover { color: var(--dsw-alias-label-primary); }',
      '.mb-original-summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }',
      '.mb-original-body { margin-top: 8px; max-height: 220px; overflow-y: auto; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }',
      '.mb-original-note { margin-top: 5px; font-size: 10.5px; color: var(--dsw-alias-label-secondary); }',
      '.mb-detail-actions { display: flex; gap: 8px; }',
      '.mb-message-actions { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }',
      '.mb-message-action-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }',
      '.mb-detail-loading { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 22px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12.5px; }',
      '.mb-skeleton-line { width: 92%; height: 10px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }',
      '.mb-skeleton-short { width: 62%; }',
      '.mb-detail-error { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 15px 16px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 12px; color: var(--dsw-alias-state-error-primary); font-size: 12.5px; }',
      '.mb-error-title { font-weight: 650; }',
      '.mb-error-text { margin-top: 2px; color: var(--dsw-alias-label-secondary); line-height: 1.55; }',
      '.mb-alert-icon { color: var(--dsw-alias-state-error-primary); }',
      '.mb-page-empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 44px 24px; text-align: center; }',
      '.mb-empty-actions { justify-content: center; padding-top: 6px; }',
      '.mb-empty-icon { display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 48px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 50%; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }',
      '.mb-empty-icon-error { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.mb-empty-title { margin: 0; font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.mb-empty-desc { margin: 0; max-width: 440px; font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.mb-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; font-weight: 500; line-height: 1.2; text-decoration: none; cursor: pointer; }',
      '.mb-btn:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.mb-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.mb-btn:disabled { opacity: 0.55; cursor: default; }',
      '.mb-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-1); }',
      '.mb-btn-primary:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.mb-btn-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }',
      '.mb-btn-ghost:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }',
      '.mb-btn-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: transparent; }',
      '.mb-btn-danger:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.mb-alert { padding: 9px 11px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 9px; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }',
      '.mb-alert:focus { outline: 2px solid var(--dsw-alias-state-error-primary); outline-offset: 1px; }',
      '.mb-alert-inline { margin: 0 6px 8px; }',
      '.mb-settings-scroll { flex: 1 1 auto; min-height: 0; width: 100%; overflow-y: auto; padding: 20px 22px 28px; }',
      '.mb-settings { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 820px; margin: 0 auto; }',
      '.mb-intro { display: flex; flex-direction: column; gap: 5px; }',
      '.mb-intro-title { font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.mb-muted { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }',
      '.mb-account-section { display: flex; flex-direction: column; gap: 9px; }',
      '.mb-account-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }',
      '.mb-account-section-title { font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.mb-account-list { display: flex; flex-direction: column; gap: 8px; }',
      '.mb-account-card { display: flex; flex-direction: column; gap: 8px; padding: 12px 13px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.mb-account-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }',
      '.mb-account-main { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1 1 240px; }',
      '.mb-account-info { min-width: 0; }',
      '.mb-account-email { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }',
      '.mb-account-status { margin-top: 2px; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.mb-account-status-error { color: var(--dsw-alias-state-error-primary); }',
      '.mb-account-actions { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }',
      '.mb-account-confirm { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding-top: 9px; border-top: 1px solid var(--dsw-alias-border-l1); }',
      '.mb-form-card { display: flex; flex-direction: column; gap: 12px; padding: 15px 16px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.mb-form-card-head { display: flex; flex-direction: column; gap: 4px; }',
      '.mb-form-card-title { font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-primary); }',
      '.mb-auth-field { display: flex; flex-direction: column; gap: 5px; margin-top: 6px; }',
      '.mb-form { display: flex; flex-direction: column; gap: 12px; }',
      '.mb-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
      '.mb-label { font-size: 12px; font-weight: 550; color: var(--dsw-alias-label-primary); }',
      '.mb-input { width: 100%; height: 35px; min-width: 0; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; outline: none; }',
      '.mb-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.72; }',
      '.mb-input:focus { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary); }',
      '.mb-input:disabled { opacity: 0.65; }',
      '.mb-input-invalid { border-color: var(--dsw-alias-state-error-primary); }',
      '.mb-select { padding-right: 6px; }',
      '.mb-row-2 { display: grid; grid-template-columns: minmax(0, 1fr) 112px; gap: 10px; margin-top: 6px; }',
      '.mb-row-2-even { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; margin-top: 0; }',
      '.mb-provider-host { padding: 0 2px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-variant-numeric: tabular-nums; }',
      '.mb-redirect-row { display: flex; align-items: flex-end; gap: 8px; }',
      '.mb-redirect-row .mb-field { flex: 1 1 auto; min-width: 0; }',
      '.mb-redirect-input { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; }',
      '.mb-oauth-pending { display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 10px; background: var(--dsw-alias-bg-base); }',
      '.mb-oauth-pending-title { display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }',
      '.mb-oauth-pending .mb-btn { align-self: flex-start; }',
      '.mb-hint { font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }',
      '.mb-hint-warn { color: var(--dsw-alias-state-warn-primary); }',
      '.mb-ai-box { display: flex; flex-direction: column; gap: 6px; padding: 10px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }',
      '.mb-check-label { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 550; }',
      '.mb-checkbox { flex: none; width: 15px; height: 15px; margin: 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }',
      '.mb-security, .mb-privacy { display: flex; align-items: flex-start; gap: 5px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }',
      '.mb-security .mb-svg, .mb-privacy .mb-svg { margin-top: 2px; }',
      '.mb-privacy { padding-top: 2px; }',
      '.mb-actions-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding-top: 2px; }',
      '.mb-preview-btn { margin-left: auto; }',
      '.mb-demo-panel { display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }',
      '.mb-demo-panel-icon { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }',
      '.mb-demo-panel-title { font-size: 13px; font-weight: 600; line-height: 1.55; color: var(--dsw-alias-label-primary); }',
      '@keyframes mb-spin { to { transform: rotate(360deg); } }',
      '@media (max-width: 900px) { .mb-page { padding: 12px 14px; } .mb-layout { grid-template-columns: 270px minmax(0, 1fr); } .mb-detail { padding: 18px 18px 22px; } .mb-settings-scroll { padding: 16px 16px 22px; } }',
      '@media (max-width: 700px) { .mb-page { padding: 8px; } .mb-page-card { border-radius: 14px; } .mb-page-head { padding: 10px 10px 10px 13px; } .mb-layout { grid-template-columns: 1fr; grid-template-rows: minmax(150px, 38%) minmax(0, 1fr); } .mb-list { border-right: none; border-bottom: 1px solid var(--dsw-alias-border-l1); } .mb-detail { padding: 16px 15px 20px; gap: 12px; } .mb-email-subject { font-size: 18px; } .mb-settings-scroll { padding: 14px 14px 20px; } .mb-row-2-even { grid-template-columns: 1fr; } .mb-preview-btn { margin-left: 0; } }',
      '@media (max-width: 520px) { .mb-page-sub { max-width: 180px; } .mb-list-item { padding: 7px 10px 8px 11px; } .mb-detail-wrap { overscroll-behavior: contain; } .mb-original-body { max-height: 150px; } .mb-empty-desc { font-size: 12px; } .mb-account-row { align-items: flex-start; } }',
      '@container mbpage (max-width: 760px) { .mb-layout { grid-template-columns: 1fr; grid-template-rows: minmax(150px, 38%) minmax(0, 1fr); } .mb-list { border-right: none; border-bottom: 1px solid var(--dsw-alias-border-l1); } .mb-detail { padding: 16px 15px 20px; gap: 12px; } .mb-email-subject { font-size: 18px; } .mb-row-2-even { grid-template-columns: 1fr; } }',
      '@container mbpage (max-width: 580px) { .mb-page-head { padding: 10px 10px 10px 13px; } .mb-page-sub { max-width: 230px; } .mb-original-body { max-height: 150px; } .mb-preview-btn { margin-left: 0; } .mb-account-row { align-items: flex-start; } }',
      '@media (prefers-reduced-motion: reduce) { .mb-spinner { animation: none !important; } .mb-btn, .mb-icon-btn, .mb-list-item, .mb-input { transition: none !important; } }'
    ].join('\n');

    /* ---------------- activation ---------------- */

    function apply(ctx) {
      C = ctx;
      T = ctx.locale && typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null;

      ctx.effect(function () {
        return ctx.locale && typeof ctx.locale.register === 'function'
          ? ctx.locale.register(NS, { zh: zhDict, en: enDict })
          : undefined;
      }, 'mailbrief: dictionaries');

      ctx.effect(function () {
        if (typeof document === 'undefined' || !document.head) return undefined;
        var selector = 'style[data-plugin=' + JSON.stringify(PACKAGE_NAME) + '][data-path=' + JSON.stringify(CSS_ID) + ']';
        var tag = document.querySelector(selector);
        if (!tag) {
          tag = document.createElement('style');
          tag.dataset.plugin = PACKAGE_NAME;
          tag.dataset.path = CSS_ID;
          document.head.appendChild(tag);
        }
        tag.textContent = CSS;
        return function () {
          if (tag && tag.parentNode) tag.parentNode.removeChild(tag);
        };
      }, 'mailbrief: styles');

      var store = createMailbriefStore();
      ctx.effect(function () {
        return function () { store.dispose(); };
      }, 'mailbrief: store');

      ctx.slots.inject('sidebar.panellist', function () {
        return ctx.slots.register({
          name: 'sidebar.panellist',
          id: ROW_ID,
          order: SIDEBAR_ORDER,
          label: function () { return tr('sidebar.label'); }
        }, SidebarIcon);
      });

      ctx.slots.inject('sidebar.panellist.trailing', function () {
        return ctx.slots.register({
          name: 'sidebar.panellist.trailing',
          id: ROW_ID,
          order: 0
        }, function SidebarUnreadEntry(props) {
          return h(SidebarUnread, { store: store, wide: props.wide, active: props.active });
        });
      });

      ctx.slots.inject('main', function () {
        return ctx.slots.register({
          name: 'main',
          key: ROW_ID
        }, function MailbriefMain() {
          return h(MailbriefPage, { store: store });
        });
      });
    }

    return {
      inject: ['slots', 'locale'],
      apply: apply,
      __test__: {
        ROW_ID: ROW_ID,
        SIDEBAR_ORDER: SIDEBAR_ORDER,
        INBOX_LIMIT: INBOX_LIMIT,
        PROVIDER_OPTIONS: PROVIDER_OPTIONS,
        createDemoEmails: createDemoEmails,
        createDemoAccounts: createDemoAccounts,
        demoDetailFor: demoDetailFor,
        clampIndex: clampIndex,
        formatFileSize: formatFileSize,
        formatUnreadCount: formatUnreadCount,
        webmailUrl: webmailUrl,
        initialOf: initialOf,
        summaryBadge: summaryBadge,
        localizedError: localizedError,
        tr: tr,
        dictionaries: { zh: zhDict, en: enDict }
      }
    };
  }
});
