# dsh-liam-plugins

Liam 的 DeepSeek Harness (DSH) 插件合集仓库。每个插件作为独立的 bundle 存放在仓库根目录的一个子文件夹中，可单独安装、单独维护。

A collection of DeepSeek Harness plugins, one self-contained bundle per top-level directory.

## 插件一览 / Plugins

| 插件名 | 适配 DSH 版本 | 插件版本 | 安装链接 |
| --- | --- | --- | --- |
| [邮件简报（dsh-mailbrief）](./dsh-mailbrief) | `^0.4.0-rc.2` | `1.8.1` | [点击前往安装页](https://github.com/liamliu1986/dsh-liam-plugins/tree/main/dsh-mailbrief) |
| [TODO 看板（dsh-todo-board）](./dsh-todo-board) | `^0.4.0-rc.2` | `1.2.0` | [点击前往安装页](https://github.com/liamliu1986/dsh-liam-plugins/tree/main/dsh-todo-board) |
| [番茄时钟（dsh-pomodoro-timer）](./dsh-pomodoro-timer) | `^0.3.0-rc.2 \|\| ^0.4.0-rc.2` | `1.3.0` | [点击前往安装页](https://github.com/liamliu1986/dsh-liam-plugins/tree/main/dsh-pomodoro-timer) |
| [广播电台（dsh-radio）](./dsh-radio) | `^0.3.0-rc.2 \|\| ^0.4.0-rc.2` | `1.0.0` | [点击前往安装页](https://github.com/liamliu1986/dsh-liam-plugins/tree/main/dsh-radio) |
| [任务进度（dsh-task-progress）](./dsh-task-progress) | `^0.3.0-rc.2 \|\| ^0.4.0-rc.2` | `1.2.0` | [点击前往安装页](https://github.com/liamliu1986/dsh-liam-plugins/tree/main/dsh-task-progress) |
| [Session 面板对齐（dsh-session-panel-align）](./dsh-session-panel-align) | `^0.3.0-rc.2 \|\| ^0.4.0-rc.2` | `1.0.0` | [点击前往安装页](https://github.com/liamliu1986/dsh-liam-plugins/tree/main/dsh-session-panel-align) |

> 维护约定：新增或升级插件时，同步更新上表中的「适配 DSH 版本」与「插件版本」，使其与各插件子目录下 `package.json` 的 `engines.dsh` 和 `version` 保持一致。各插件的功能详情与完整安装步骤见对应插件的 `README.md`。

## 目录约定 / Conventions

- 每个插件目录命名格式为 `dsh-<插件英文短名>/`（英文小写、短横线分隔），目录内自带 `package.json` 与 `cordis.patch.yml`。
- 每个插件目录内自带独立的 `README.md`（功能说明 + 安装说明）、测试与必要的设计文档，互不共享运行时依赖。
- 后续新增插件直接在根目录新增对应 `dsh-xxx/` 子目录，并在上方表格登记。

## 通用安装方式 / Installation

本合集每个插件都是独立的本地 bundle 目录，通过 DSH 插件管理器按子目录安装：

1. 克隆本仓库：
   ```sh
   git clone https://github.com/liamliu1986/dsh-liam-plugins.git
   ```
2. 在 DSH 中打开 **设置 → 插件管理器**，添加本地插件，选择对应插件的**子目录**（即 `package.json` 所在目录，例如 `<本地路径>/dsh-liam-plugins/dsh-pomodoro-timer`，**不是仓库根目录**）；或让 Agent 对该子目录调用 `plugin_manager` 的 `install_bundle`。
3. 各插件具体的安装与验证步骤见上表「安装链接」打开的插件 README。

## 运行测试 / Running tests

各插件目录内有独立的测试脚本（详见各插件 README，均为零 npm 依赖，Node.js ≥ 18）。例如：

```sh
cd dsh-pomodoro-timer && npm test
cd dsh-radio && npm test
cd dsh-task-progress && npm test
cd dsh-session-panel-align && npm test
cd dsh-mailbrief && npm test
cd dsh-todo-board && npm test
```
