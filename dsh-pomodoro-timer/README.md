# 番茄时钟（dsh-pomodoro-timer）/ Pomodoro timer

DeepSeek Harness (DSH) 客户端番茄时钟插件：在对话右侧的 Session 信息面板中以卡片形式显示，带数字计时表盘，帮助保持专注。A lightweight client-only Pomodoro timer card with a numeric dial in the DSH Session panel.

- 包名：`@local/pomodoro-timer`
- 插件版本：`1.3.0`
- 适配 DSH 版本：`^0.3.0-rc.2 || ^0.4.0-rc.2`（已在 DSH `0.4.0-rc.2` 实测验证）

## 功能说明 / Features

- **数字计时表盘**：60 格刻度、相位色进度圆环、中央大号 `MM:SS` 倒计时、阶段名（专注 / 短休息 / 长休息）与本轮循环计数。
- **四档专注时长**：`60 min / 40 min / 30 min / 15 min` 一键切换，是专注时长的唯一设置入口（默认 30 分钟；旧配置中的非档位值自动归到最接近的一档）。
  - 暂停中点击：停在满时长待命，按「开始」再计时。
  - 计时中点击：立即按新时长继续计时。
  - 休息中点击：切回对应时长的专注。
- **控制与统计**：开始/暂停主按钮、跳过当前阶段、重置当前阶段、今日完成数、本轮循环圆点。
- **卡片折叠**：卡片右上角的箭头按钮可折叠 / 展开；折叠后仅保留当前阶段、计时状态（计时中 / 已暂停）与剩余时间（如「专注 · 已暂停 29:00」），计时、阶段切换与提示音仍在后台继续。折叠状态保存在浏览器 `localStorage` 的 `@local/pomodoro-timer:collapsed`，刷新或重开后保持；要操作开始/暂停、跳过、重置或设置，展开卡片即可。
- **设置面板（行内展开）**：短休息时长、长休息时长（单位 `min`）、长休息间隔（单位 `focuses`，每 N 个专注后长休息）、自动进入下一阶段、提示音、系统通知（专注时长不在此处重复提供）。
- **经典循环**：默认专注 30 分钟 → 短休息 5 分钟，每完成 4 个专注后进入长休息（时长均可按上述入口调整）。
- **文案与主题**：面板文案固定为中文（不随宿主界面语言切换），单位保留英文（`min` / `focuses`）；所有样式使用 `--dsw-alias-*` 主题 token，适配浅色/深色主题；窗口较窄面板变为右上角浮层时自动使用紧凑布局。
- **可靠的计时与同步**：
  - 基于时间戳计时，后台标签页节流、系统休眠后仍准确，回到前台（`visibilitychange`）立即校正。
  - 状态持久化到浏览器 `localStorage`（键 `@local/pomodoro-timer:v1`），刷新/重开恢复；离开期间到期的阶段按完成处理（专注计入今日数，静默完成不响铃）。
  - 跳过专注不计入今日完成数、不推进循环；本地日期翻转自动清零今日数。
  - 多标签页通过 `storage` 事件同步，阶段完成带 CAS 防护避免重复计数。
  - 提示音由 Web Audio 实时合成（无音频文件）；系统通知首次开启时请求浏览器权限（被拒绝时开关自动回退）。

### 已知限制

- 计时仅在页面打开期间运行；关闭页面即停止（重开后按上述规则恢复/补算）。
- 卡片仅在有会话打开时挂载（`session` 作用域插槽）；面板被隐藏或分区被折叠期间，计时与通知仍在后台继续。
- 统计只保留「今日完成数」，无历史趋势记录。

## 安装说明 / Installation

### 前置条件

- DSH 版本满足 `^0.3.0-rc.2 || ^0.4.0-rc.2`（桌面版或 Web 版均可）。
- 本插件位于公开合集仓库 [dsh-liam-plugins](https://github.com/liamliu1986/dsh-liam-plugins) 的子目录中，本机需已安装 Git（可直接公开克隆）。

### 方式一：从克隆的子目录安装（推荐）

1. 将合集仓库克隆到本地：
   ```sh
   git clone https://github.com/liamliu1986/dsh-liam-plugins.git
   ```
2. 在 DSH 中打开 **设置 → 插件管理器**，选择「添加本地插件 / Add plugin」，目录选择克隆下来的 **插件子目录**：
   `<你克隆的位置>/dsh-liam-plugins/dsh-pomodoro-timer`
   - **注意**：必须选到含有 `package.json` 和 `cordis.patch.yml` 的 `dsh-pomodoro-timer` 这一层，**不要选仓库根目录**。
   - 也可以通过 Agent 执行：`plugin_manager` → `action: "install_bundle"`，`target` 填上述子目录的绝对路径。
3. 安装后插件会以 `link:` 本地链接方式登记并自动启用（包名 `@local/pomodoro-timer`）。
4. **验证是否生效**：打开任意一个会话（Chat 视图），在对话右侧的 Session 信息面板中应看到 **「番茄时钟」** 分区卡片（排在 Environment 之后）。若右侧看不到面板，点击会话顶部标题栏右侧的 **Session 面板开关按钮** 展开即可。

### 更新方式

因为是通过 `link:` 链接到本地目录安装的，后续更新源码只需在克隆目录里拉取最新代码（`git pull`），客户端改动通常会自动热加载；若需重新装载，调用 `plugin_manager` 的 `set_plugin`（`target: "include:pomodoro-timer"`, `enabled: true`）或在插件管理器中开关一次即可。原有 localStorage 设置与计时状态会保留。

### 卸载方式

在 **设置 → 插件管理器** 中找到 `@local/pomodoro-timer` 移除即可；或让 Agent 调用 `plugin_manager` 的 `remove_bundle`（`target: "@local/pomodoro-timer"`）。移除插件不会自动清除浏览器 localStorage 中保存的计时记录，如需彻底清空可手动删除键 `@local/pomodoro-timer:v1`。

## 目录结构与测试

```text
dsh-pomodoro-timer/
├── index.js           # 宿主侧空壳入口（纯客户端插件）
├── client.js          # 浏览器端实现（计时引擎 + Session 面板卡片 UI + 样式 + 字典）
├── cordis.patch.yml   # Cordis 补丁：插入插件行 pomodoro-timer
├── package.json       # 包与 DSH 元数据（exports、engines.dsh、dsh.client 等）
├── icon.svg           # 原创番茄图标
├── locale/            # 插件市场展示元数据（zh.json / en.json）
├── docs/design.md     # v1.0 原始设计稿（顶部附后续演进说明）
└── test/engine.test.mjs # 引擎回归测试（12 个场景，纯 Node 零依赖）
```

运行测试（无需安装任何 npm 依赖，Node.js ≥ 18）：

```sh
cd dsh-pomodoro-timer
npm test
# 或直接运行：
node --check client.js && node test/engine.test.mjs
```
