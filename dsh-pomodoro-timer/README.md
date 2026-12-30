# 番茄时钟 / Pomodoro timer

DeepSeek Harness (DSH) 客户端番茄时钟插件：在对话右侧的 Session 信息面板中以卡片形式显示，带数字计时表盘，帮助保持专注。A lightweight client-only Pomodoro timer card with a numeric dial in the DSH Session panel.

- 适用版本 / Compatibility: `engines.dsh` = `^0.3.0-rc.2 || ^0.4.0-rc.2`（已在 DSH `0.4.0-rc.2` 验证）
- 纯浏览器端实现：无宿主服务、无 Agent 工具、无后端存储

## 功能特性

- **数字计时表盘**：60 格刻度、相位色进度圆环、中央大号 `MM:SS` 倒计时、阶段名与本轮循环计数。
- **四档专注时长**：`60 min / 40 min / 30 min / 15 min` 一键切换（专注时长的唯一设置入口；默认 30 分钟；旧配置中的非档位值自动归到最接近的一档）。暂停时停在满时长待命，计时中立即按新时长继续，休息中点击切回专注。
- **控制与统计**：开始/暂停、跳过当前阶段、重置当前阶段、今日完成数、本轮循环圆点。
- **设置面板（行内展开）**：短休息时长、长休息时长（`min`）、长休息间隔（`focuses`）、自动进入下一阶段、提示音、系统通知。
- **中英文与单位约定**：面板文案固定为中文（不随宿主界面语言切换），单位保留英文（`min` / `focuses`）。插件市场元数据（`locale/zh.json`、`locale/en.json`）分别提供中英文标题与简介。
- **经典循环**：专注 → 短休息，每完成 `longEvery`（默认 4）个专注后进入长休息（默认 15 分钟）。

## 行为说明

- 计时基于时间戳（`endsAt - Date.now()`）：后台标签页节流、系统休眠后仍准确，页面回到前台（`visibilitychange`）立即校正。
- 状态持久化到浏览器 `localStorage`（单键 `@local/pomodoro-timer:v1`）：刷新/重开页面后恢复；若离开期间阶段已过截止时刻，视为完成（自然完成的专注计入今日数）并进入下一阶段（离开期间静默完成，不响铃）。
- 跳过专注不计入今日完成数，也不推进长休息循环；日期翻转（本地日界）自动清零今日数。
- 多标签页通过 `storage` 事件同步；阶段完成判定带 CAS 防护，避免多标签重复计数。
- 提示音由 Web Audio 实时合成（无音频文件）；系统通知需浏览器授权（首次开启时请求权限，被拒绝时开关回退）。
- 所有可见样式均使用 `--dsw-alias-*` 主题 token，适配浅色/深色主题；宽屏面板停靠时标准布局，窄窗浮层时自动紧凑布局。

## 已知限制

- 计时仅在页面打开期间运行；关闭页面即停止（重开后按上述规则恢复/补算）。
- 卡片仅在有会话打开时挂载（`session` 作用域插槽）；面板被隐藏或分区被折叠期间，计时与通知仍在后台继续。
- 统计只保留「今日完成数」，无历史趋势记录。

## 安装

### 方式一：通过 DSH 插件管理器从本地目录安装

1. 克隆插件合集仓库到本地：`git clone https://github.com/liamliu1986/dsh-liam-plugins.git`
2. 在 DSH 中进入 **设置 → 插件管理器**，选择添加本地插件，指向合集下的插件子目录 `dsh-liam-plugins/dsh-pomodoro-timer`（**注意是子目录，不是仓库根目录**）；或让 Agent 执行：
   `plugin_manager` → `install_bundle`，`target` 指向该子目录。
   （本地目录会以 `link:` 方式链接安装，之后直接修改源码即可热更新或重新装载。）

### 方式二：直接通过 GitHub 仓库安装

本插件位于多插件合集仓库的子目录 `dsh-pomodoro-timer/` 中，请使用上述本地子目录方式安装。

## 目录结构与测试

```text
├── index.js           # 宿主侧空壳入口（纯客户端插件）
├── client.js          # 浏览器端实现（计时引擎 + Session 面板卡片 UI + 样式 + 字典）
├── cordis.patch.yml   # Cordis 补丁：插入插件行 pomodoro-timer
├── package.json       # 包与 DSH 元数据（exports、engines.dsh、dsh.client 等）
├── icon.svg           # 原创番茄图标
├── locale/            # 插件市场展示元数据（zh.json / en.json）
├── docs/design.md     # v1.0 原始设计稿（含后续演进说明）
└── test/engine.test.mjs # 引擎回归测试（12 个场景，纯 Node 零依赖）
```

运行测试（无需安装任何 npm 依赖，Node.js ≥ 18）：

```sh
# 在 dsh-pomodoro-timer 目录下执行
npm test
# 或直接运行：
node --check client.js && node test/engine.test.mjs
```

## 历史

`docs/design.md` 保留了 v1.0 的原始设计记录，其顶部附有后续演进说明，当前行为以上文与代码为准。
