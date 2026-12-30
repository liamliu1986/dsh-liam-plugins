# 番茄时钟插件设计 / Pomodoro timer plugin design

> **历史文档说明**：本文是 v1.0.0 的原始设计稿，记录了当时确认的架构与计时引擎设计。
> 当前实现（v1.2.3）已在此基础上演进：
> - 位置从输入框下方 `conversation.composer.dock` 移至对话右侧 Session 面板分区 `conversation.session.panel.section`（卡片式，带 60 刻度数字计时表盘）。
> - 专注时长改为卡片上的四档固定选择 `60 / 40 / 30 / 15` 分钟（默认 30，设置面板不再提供专注输入框）。
> - 面板文案固定为中文（不随宿主语言变化），单位保留英文（`min` / `focuses`）。
> - `engines.dsh` 兼容范围更新为 `^0.3.0-rc.2 || ^0.4.0-rc.2`。
> - 计时引擎、持久化键、CAS 防重复计数与循环语义保持不变，并以 `test/engine.test.mjs` 覆盖。

- 日期：2026-12-16（Asia/Shanghai）
- 状态：设计方案已获用户确认（会话内批准，用户回复「实施」）
- 运行环境：DSH 0.3.0-rc.2，Web GUI http://127.0.0.1:\<port\>

## 目标

让工作更专注：在 DSH Web GUI 输入框下方提供常驻番茄钟。

## 用户已确认的决策

1. 形态：轻量客户端组件——纯浏览器端，无宿主服务、无 Agent 工具、无宿主侧持久化。
2. 位置：`conversation.composer.dock` 插槽（输入框卡片下方的环境区；有会话打开时显示）。

## 架构

- Bundle：`@local/pomodoro-timer`（工作区 `pomodoro-timer/`），decoration 模板模式：
  - `index.js`：宿主侧空壳（`export function apply() {}`），仅为插件行与启用状态存在。
  - `client.js`：`window.__ModuleLoader__.load({ id: '@local/pomodoro-timer', factory })`，注入 `slots`、`locale`，注册到 dock 插槽。
  - `engines.dsh: ^0.3.0-rc.2`（以运行版本为下界，含预发布后缀）。
- 计时引擎（模块作用域，组件卸载后仍在后台运行）：
  - 状态机：focus → short，每完成 `longEvery`（默认 4）个专注后进入 long。
  - 基于时间戳计时（存 `endsAt`，tick 计算 `endsAt - Date.now()`）：后台标签页节流、系统休眠后仍准确；`visibilitychange` 立即校正。
  - 持久化：localStorage 单键 `@local/pomodoro-timer:v1`（settings + state，带版本号）。
  - 跨标签页：`storage` 事件同步；阶段完成判定采用 CAS（仅当存储中 `endsAt` 仍等于本端待完成的 `endsAt` 才计数），避免双开重复计数。
  - 页面关闭期间截止的阶段：重开时计入一次（静默，不响铃、不发通知）；`autoAdvance` 决定下一阶段是否自动开始。
- 设置（组件内行内展开，localStorage 持久化，修改立即生效）：
  - `focusMin` / `shortMin` / `longMin`（1–1440 分钟），`longEvery`（1–99）。
  - 开关：`autoAdvance`（默认开）、`sound`（默认开）、`notify`（默认关）。
  - 时长修改：暂停/待命时立即刷新当前阶段剩余时间；运行中不干扰当前 `endsAt`（对下一阶段生效）。
- 提醒：阶段结束 → 可选提示音（Web Audio 合成双音，无音频文件；AudioContext 在「开始」用户手势处创建/恢复）+ 可选系统通知（首次开启时请求权限；被拒绝时开关回退并提示）。
- 计数规则：仅自然完成的专注计入今日数并推进循环；跳过专注不计数、不推进循环；日期翻转（本地日界）清零今日数。
- 样式：仅用 `--dsw-alias-*` 主题 token（开关滑块白色为唯一字面量，置于彩色轨道上）；类名前缀 `pt-`；样式以 `data-plugin`/`data-path` 标记的 `<style>` 注入，由 `ctx.effect` 回收。
- 文案：zh/en 内联字典经 `ctx.locale.register('pomodoro', ...)` 注册，跟随宿主语言；非中文语言回退英文。
- 图标：原创番茄 SVG（36×36 viewBox，扁平填充，饱和度对齐已安装插件图标）。
- 展示元数据：`locale/en.json`、`locale/zh.json` 提供 `meta.title`/`meta.description`；无 `meta.detail`（详情回退到包 README）。

## 已知限制（轻量方案的取舍，用户已确认）

- 计时仅在页面打开期间运行；关闭页面即停（重开后按上述恢复规则处理）。
- 组件仅在有会话打开时显示；隐藏期间计时与通知在后台继续。
- 统计只有「今日完成数」，无历史趋势。

## 验证计划

1. 浏览器引擎语法检查 `client.js`（`new Function` 解析）。
2. `plugin_manager install_bundle` 安装，确认 `applied`。
3. `cordis_inspect` 确认 `conversation.composer.dock` 出现本插件注册项。
4. 浏览器实测：渲染、倒计时、开始/暂停/跳过/重置、设置持久化、阶段切换（临时调短时长）、系统通知与提示音、多标签页同步。
5. 插件管理页核对标题/描述/图标（中英）。测试后清理 localStorage 使数据归零。
