# 任务进度（dsh-task-progress）/ Task progress

DeepSeek Harness (DSH) 客户端任务进度插件：在对话右侧的 Session 面板中显示当前会话的目标与任务清单，以及实时完成状态。A session-panel card showing the current goal and todo checklist with live completion status in DSH.

- 包名：`@local/task-progress`
- 插件版本：`1.2.0`
- 适配 DSH 版本：`^0.3.0-rc.2 || ^0.4.0-rc.2`（已在 DSH `0.4.0-rc.2` 验证）

## 功能说明 / Features

- **当前目标**：读取会话的 `goal` 投影，显示目标文本、阶段（进行中 / 已暂停 / 已阻塞 / 已完成）、已执行轮次，以及阻塞原因（若存在）。
- **任务清单**：读取会话的 `todos` 投影，逐项显示任务内容与状态（待开始 / 进行中 / 已完成）；进行中的任务有品牌色强调，已完成的任务显示删除线与成功色。
- **历史清单兜底**：宿主会在下一轮 `turn/start` 清空 `todos` 投影，因此会话切到下一轮后当前清单可能为空。插件宿主侧额外注册 `taskProgressArchive` 只读投影，从会话日志保留最近一次 `todo/write` 快照；当当前 `todos` 为 `null` 且归档非空时，以「上次任务清单」展示并附说明「当前轮次暂无任务清单，显示本会话最近一次记录」。若当前清单被显式写为空数组 `todos: []`，不会回退到旧归档。归档仅从会话日志派生，不单独落盘。
- **完成进度**：显示已完成数量 / 总数、四舍五入后的百分比和进度条；清单全部完成且目标已完成（或没有目标）时进度条切换为成功色，目标仍在进行中、暂停或阻塞时保留品牌色，避免与目标状态给出矛盾信号。进度条带 `progressbar` 语义与完成数量标签。
- **实时同步**：数据全部来自宿主会话投影 (`useProjection('goal')` / `useProjection('todos')`)，随会话事件更新、重放与恢复，不在浏览器保存副本，不轮询，不额外发起模型或网络请求。
- **全会话可见**：只要会话投影已加载，卡片就在每个会话中显示。没有目标、没有当前清单、也没有历史清单时显示「此会话暂无任务目标或任务清单」空态卡片（不可折叠、无进度条）；只有目标时显示“暂无任务清单”，只有历史清单时显示“上次任务清单”。仅当所有相关投影仍处于未加载状态时暂不渲染，避免切换会话时闪现空态。
- **卡片折叠**：卡片右上角的箭头按钮可折叠 / 展开；折叠后只保留目标阶段、目标文本摘要、完成数、百分比和迷你进度条（没有目标时显示“任务清单 + 完成摘要 + 迷你进度条”）。折叠状态保存在浏览器 `localStorage` 的 `@local/task-progress:collapsed`，刷新或重开后保持。
- **主题与语言**：样式仅使用 `--dsw-alias-*` 主题 token，适配浅色/深色主题及面板的浮层紧凑布局；界面文案随宿主语言在中文和英文间切换。

### 数据说明

- `todos` 投影由 `dsh-tool-todo` 提供，状态为 `pending` / `in_progress` / `completed`；宿主在下一轮 `turn/start` 时会清空它。插件不修改宿主投影，而是通过自身宿主入口注册 `taskProgressArchive` 投影（状态版本 `1`，不进入 Session 列表摘要）保留最近一次 `todo/write` 快照，用于旧会话的只读兜底。
- `goal` 投影由 `dsh-goal` 提供。此处显示持久化的目标阶段；宿主的进程内 `activation`（是否自动继续）不在此卡片中重复展示，仍可在输入框上方的目标条中查看和操作。
- 非数组的 `todos` 或未知状态项会被忽略，防止异常投影导致整个侧栏分区崩溃；`todos` 异常时按空处理并展示空态或已归档内容。

## 安装说明 / Installation

### 前置条件

- DSH 版本满足 `^0.3.0-rc.2 || ^0.4.0-rc.2`（桌面版或 Web 版均可）。
- 需要已启用提供 `todos` / `goal` 投影的宿主能力（标准预设默认提供）。

### 方式一：从克隆的子目录安装（推荐）

1. 将合集仓库克隆到本地：
   ```sh
   git clone https://github.com/liamliu1986/dsh-liam-plugins.git
   ```
2. 在 DSH 中打开 **设置 → 插件管理器**，选择「添加本地插件 / Add plugin」，目录选择克隆下来的 **插件子目录**：
   `<你克隆的位置>/dsh-liam-plugins/dsh-task-progress`
   - **注意**：必须选到含有 `package.json` 和 `cordis.patch.yml` 的 `dsh-task-progress` 这一层，**不要选仓库根目录**。
   - 也可以通过 Agent 执行：`plugin_manager` → `action: "install_bundle"`，`target` 填上述子目录的绝对路径。
3. 安装后插件会以 `link:` 本地链接方式登记并自动启用（包名 `@local/task-progress`）。
4. **验证是否生效**：打开任意有任务清单或目标的会话（Chat 视图），在对话右侧的 Session 面板中应看到 **「任务进度」** 分区卡片（位于番茄时钟之后、变更请求之前）。若右侧看不到面板，点击会话顶部标题栏右侧的 **Session 面板开关按钮** 展开即可。

### 更新方式

通过 `link:` 安装时，从仓库拉取最新代码后，客户端改动通常会触发热加载；若需重新装载，在插件管理器中开关一次 `@local/task-progress`，或调用 `plugin_manager` 的 `set_plugin`（`target: "include:task-progress"`, `enabled: true`）。

### 卸载方式

在 **设置 → 插件管理器** 中找到 `@local/task-progress` 移除即可；或调用 `plugin_manager` 的 `remove_bundle`（`target: "@local/task-progress"`）。插件不落盘任何私有数据，卸载后无需清理浏览器存储。

## 目录结构与测试

```text
dsh-task-progress/
├── index.js            # 宿主侧空壳入口（纯客户端插件）
├── client.js           # 浏览器端实现（目标与任务卡片 UI + 样式 + 字典）
├── cordis.patch.yml    # Cordis 补丁：插入插件行 task-progress
├── package.json        # 包与 DSH 元数据（exports、engines.dsh、dsh.client 等）
├── icon.svg            # 原创进度环 + 对勾图标
├── locale/             # 插件管理器展示元数据（zh.json / en.json）
└── test/task-progress.test.mjs # 行为回归测试（纯 Node 零依赖）
```

运行测试（无需安装任何 npm 依赖，Node.js ≥ 18）：

```sh
cd dsh-task-progress
npm test
# 或直接运行：
node --check client.js && node --check index.js && node test/task-progress.test.mjs
```
