# dsh-liam-plugins

Liam 的 DeepSeek Harness (DSH) 插件合集仓库。每个插件作为独立的 bundle 放在仓库根目录的一个子文件夹中，可以单独安装或维护。

A collection of DeepSeek Harness plugins, one self-contained bundle per top-level directory.

## 插件列表 / Plugins

| 目录 / Directory | 名称 / Name | 说明 / Description | 兼容 DSH 版本 |
| --- | --- | --- | --- |
| [`dsh-pomodoro-timer/`](./dsh-pomodoro-timer) | 番茄时钟 | 对话右侧 Session 面板中的番茄钟卡片，带数字计时表盘、60/40/30/15 四档专注时长、周期休息、提示音与系统通知 | `^0.3.0-rc.2 \|\| ^0.4.0-rc.2` |

## 目录约定 / Conventions

- 每个插件目录命名格式为 `dsh-<插件英文短名>/`（英文小写、短横线分隔），包根目录自带 `package.json` 与 `cordis.patch.yml`。
- 每个插件目录内自带独立的 `README.md`、测试与必要的设计文档，互不共享运行时依赖。
- 后续新增插件直接在根目录新增对应 `dsh-xxx/` 子目录，并在上表登记。

## 安装插件 / Installing a plugin

1. 克隆本仓库：
   ```sh
   git clone https://github.com/liamliu1986/dsh-liam-plugins.git
   ```
2. 在 DSH 插件管理器中添加本地插件，选择对应插件的**子目录**（例如安装番茄钟选择 `dsh-liam-plugins/dsh-pomodoro-timer`，而不是仓库根目录）；或让 Agent 对该子目录调用 `plugin_manager` 的 `install_bundle`。

## 运行测试 / Running tests

各插件目录内有独立的测试脚本（详见各插件 README）。例如番茄钟（零 npm 依赖，Node.js ≥ 18）：

```sh
cd dsh-pomodoro-timer
npm test
```