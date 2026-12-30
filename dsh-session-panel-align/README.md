# Session 面板对齐（dsh-session-panel-align）/ Session panel alignment

DeepSeek Harness (DSH) 客户端外观插件：让对话右侧的 Session 面板在停靠状态下延伸到输入框底部，使面板下沿与输入框下沿对齐。A style-only DSH plugin that stretches the docked Session panel so its bottom edge aligns with the composer input card.

- 包名：`@local/session-panel-align`
- 插件版本：`1.0.0`
- 适配 DSH 版本：`^0.3.0-rc.2 || ^0.4.0-rc.2`（已在 DSH `0.4.0-rc.2` 验证）

## 功能说明 / Features

- **面板底边对齐**：在会话激活且 Session 面板处于停靠（docked）状态时，按视口高度为面板设置固定高度，使其下沿与输入框卡片下沿齐平；即使卡片全部折叠、内容较短，面板也会保持完整高度。
- **内容溢出仍可滚动**：面板自身保留滚动行为，任务进度、番茄钟、子智能体等分区超过高度时仍按宿主方式纵向滚动。
- **不干扰其他模式**：窄屏浮层（overlay）、嵌入（embedded）会话和新建会话的 hero 阶段继续使用宿主默认规则。
- **只注入样式**：不注册插槽、不读取会话数据、不发起模型或网络请求；停用或卸载后样式立即移除，恢复宿主默认外观。

### 对齐说明

- 面板顶部保留宿主原有的 `12px` 内缩。
- 输入框卡片底部距滚动区域底部约 `32px`（统计行与内边距，会随宿主的次级字号偏好变化），加上面板顶部 `12px` 内缩，因此面板高度为：`视口高度 − 44px − 宿主次级字号增量`，并在极矮窗口下保底 `160px`。
- 停靠面板存在时，插件会把 Session 面板所在的右侧栏层抬到输入框底座之上（`z-index: 10`），避免面板延伸后被输入框所在行的底部渐变背景遮挡；浮层和无面板状态不改变层级。
- 输入框多行增高时，卡片向上生长、底边位置不变，面板下沿仍保持对齐；输入框上方的队列/目标条位于输入框列内，不会被面板覆盖。

## 安装说明 / Installation

### 方式一：从克隆的子目录安装（推荐）

1. 将合集仓库克隆到本地：
   ```sh
   git clone https://github.com/liamliu1986/dsh-liam-plugins.git
   ```
2. 在 DSH 中打开 **设置 → 插件管理器**，选择「添加本地插件 / Add plugin」，目录选择：
   `<你克隆的位置>/dsh-liam-plugins/dsh-session-panel-align`
   - **注意**：必须选到含有 `package.json` 和 `cordis.patch.yml` 的 `dsh-session-panel-align` 这一层，**不要选仓库根目录**。
   - 也可以通过 Agent 执行：`plugin_manager` → `action: "install_bundle"`，`target` 填该子目录的绝对路径。
3. 安装后插件会以 `link:` 本地链接方式登记并自动启用（包名 `@local/session-panel-align`）。
4. **验证是否生效**：打开任意会话的 Chat 视图，确保右侧 Session 面板处于停靠状态；面板下沿应与输入框卡片下沿对齐，面板底部空白区域仍为面板背景。

### 更新与卸载

- 通过 `link:` 安装时，拉取最新代码后客户端样式通常会自动热加载；如需重新装载，在插件管理器中开关一次 `@local/session-panel-align`，或调用 `plugin_manager` 的 `set_plugin`（`target: "include:session-panel-align"`, `enabled: true`）。
- 在 **设置 → 插件管理器** 中移除 `@local/session-panel-align`，或调用 `plugin_manager` 的 `remove_bundle`（`target: "@local/session-panel-align"`）。插件不写入任何存储，卸载后无需清理。

## 目录结构与测试

```text
dsh-session-panel-align/
├── index.js            # 宿主侧空壳入口
├── client.js           # 浏览器端样式注入（仅一条 scoped CSS 规则）
├── cordis.patch.yml    # Cordis 补丁：插入插件行 session-panel-align
├── package.json        # 包与 DSH 元数据
├── icon.svg            # 原创「面板与输入框底边对齐」图标
├── locale/             # 插件管理器展示元数据（zh.json / en.json）
└── test/panel-align.test.mjs # 样式注入与清理契约测试（纯 Node 零依赖）
```

运行测试（Node.js ≥ 18，无需安装依赖）：

```sh
cd dsh-session-panel-align
npm test
```
