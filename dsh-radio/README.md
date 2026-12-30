# 广播电台（dsh-radio）/ Radio

DeepSeek Harness (DSH) 客户端插件：在对话输入框下方的 dock 区域放置一条 Hermes 风格的互联网广播播放条，提供盲文波形、电台选择、预置电台、Radio Browser 搜索、固定电台、音量与歌曲信息。A Hermes-style internet radio bar that lives below the DSH conversation composer.

- 包名：`@local/radio`
- 插件版本：`1.0.0`
- 适配 DSH 版本：`^0.3.0-rc.2 || ^0.4.0-rc.2`（当前安装为 `0.4.0-rc.2`）
- 挂载点：`conversation.composer.dock`（输入框卡片正下方）
- 运行时依赖：无（仅使用宿主提供的 React / ReactDOM 与浏览器原生 API）

> 本项目是非官方的社区插件，交互参考 Hermes Agent Desktop 的 Radio 内置插件，但代码、样式与图标均为独立实现。

## 功能说明 / Features

- **紧凑播放条**：在对话输入框下方的 dock 行中显示与 token / ContextMeter 统计信息同字号的胶囊形播放条（默认高 24px，电台名字号 12px、行高 20px、常规字重；触屏设备放大到 32px 高），作为该行的普通条目与轮次/用量等状态信息并列。包含盲文波形、当前电台名称、播放/暂停按钮与双箭头「下一电台」按钮。默认停在 **Mellow Mix**，初始为暂停状态；只有按下播放键才会建立连接和播放。
- **电台选择器**：点击电台名称打开浮层（通过 React Portal 挂到 `document.body`，不会被输入框合成层裁剪）。浮层自上而下为：标题与关闭按钮、搜索框、可滚动的电台列表、Signal 状态区、Transport 控制区和 Radio Browser 署名。
  - **Signal 区**：更大的盲文波形 + 真实采样驱动的动态显示；状态点与文字（直播 / 暂停 / 正在连接 / 连接失败）；歌曲信息或不可用提示；连接失败时显示错误说明与「重试」按钮。
  - **Transport 区**：播放/暂停、下一电台、静音切换、0–100 音量滑杆，以及打开当前电台官网的外链按钮。
  - **电台列表**：无搜索词时依次显示「当前电台」（若为未固定的自定义电台）、「已固定」、「精选电台」；每个电台行显示播放/当前状态图标、名称、风格/国家/编码信息，以及固定（置顶）按钮。选中电台后立即切换并在浮层内反馈播放状态，浮层保持打开。
- **中文电台分组**：无搜索词时，「已固定」下方优先显示「中文电台」分组（默认 8 个：北京文艺广播 FM87.6、安徽小说评书广播、891线上音乐台、北京音乐广播 FM97.4、潍坊音乐文旅广播、广西文艺广播 FM950、两广之声音乐台、CAPITAL 958），再往下是原有 12 个国际音乐台。可直接输入「相声」「评书」「音乐」「中国」等关键词在本地筛出对应中文预置台。
- **下一电台**：按「已固定 → 精选电台 →（选择器打开时的）当前搜索结果 → 当前电台」去重排序，循环切换并开始播放；关闭选择器会清空搜索结果，因此播放条上的下一电台只在固定电台、精选电台与当前电台之间循环。直播电台无法跳过单首歌曲，此按钮只切换电台。
- **搜索**：
  - 在浮层搜索框输入时先实时过滤本地已收录电台（固定电台、当前自定义电台、预置电台），匹配名称、国家、语言和标签。
  - 输入至少 2 个字符且停止输入 350 ms 后（中文等输入法在组合完成后才开始计时），向 [Radio Browser](https://www.radio-browser.info/) 搜索在线电台：`name=<关键词>&limit=60&hidebroken=true&order=votes&reverse=true&is_https=true`。**在线搜索按电台名称匹配**；`jazz`、`lofi`、`news` 等常见名称词效果最好。请求端先限定 HTTPS，客户端再过滤一次，避免按热度排序的前几条 HTTP 流挤占可用名额。
  - 服务端结果在客户端过滤：只接受 HTTPS、非 HLS（`hls` 标志、`codec=HLS`、`.m3u8` 均会被排除）、非 `.m3u/.pls` 播放列表的直链；要求存在 `stationuuid` 与名称；按 URL 去重，并排除已固定或已预置的电台。
  - 相同查询在内存中缓存 5 分钟；请求逐个尝试 `de1`、`fi1`、`all` 三个 Radio Browser 镜像，单个镜像 6 秒超时、整次搜索最多约 10 秒；修改查询或关闭选择器会立即中止未完成请求。
  - 搜索失败时显示错误与「重试搜索」；预置电台、固定电台和本地筛选仍可正常使用。
- **固定与持久化**：固定/取消固定可作用于预置电台或 Radio Browser 结果；当前电台、固定电台列表和音量保存到浏览器 `localStorage` 的 `@local/radio:v1`。保存的预置电台在加载时会用内置定义刷新；不会保存播放状态，因此刷新、重新打开或切换会话都不会自动播放。静音状态不持久化。
- **歌曲信息**：仅在电台实际播放后，从以下支持浏览器跨域的接口获取，并每 25 秒刷新一次；正在连接或暂停时不请求：
  - Nightride FM（Chillsynth / Nightride / Darksynth / Spacesynth）：`https://stream.nightride.fm/status-json.xsl`，按 `listenurl` 的文件名匹配当前流；
  - EVE Radio：`https://media01.gamingnow.net:8010/status-json.xsl`，匹配 `/erweb.mp3`；
  - SomaFM（Groove Salad / Drone Zone / Deep Space One）：`https://somafm.com/songs/<station>.json`。
  - Radio Paradise 的 now-playing 接口不返回 CORS 头，浏览器无法直接读取，因此这四个预置台只显示「直播中 · 无法获取该电台的歌曲信息」，不会请求该接口。
  - 其他 Radio Browser 电台没有可用的通用歌曲信息接口，同样显示该提示。
- **播放与波形**：
  - 每个预置流与其他流一样先以 `crossOrigin="anonymous"` + Web Audio `AnalyserNode` 方式播放，从真实频谱计算 20 个频段的幅度并编码成盲文点阵：每个盲文单元左列表示当前帧、右列表示上一帧，形成两条历史轨迹（小播放条取前 12 个频段，浮层取全部 20 个）。
  - 若浏览器无法建立分析图、电台拒绝 CORS、加载报错或在超时内仍无法开始播放，会**自动改用不带 `crossOrigin` 的普通播放**，此时显示活动指示点，不绘制虚构波形。超时默认为 8 秒；部分大陆台的首连较慢（实测约 5–9 秒），在预置中单独放宽到 12–15 秒。所有 20 个预置台均支持 CORS，因此正常情况下显示真实波形。
  - 普通播放模式首次连接 8 秒仍未开始播放会直接报错；已播放过的流在断流或卡顿时自动重连一次（900 ms 后），连续失败则显示「连接失败」并可重试。CORS 播放失败时直接回退至普通模式，不再额外等待。
  - 点击本插件的暂停按钮会释放流并关闭音频分析图；再次播放会重新连接直播边缘而不是恢复旧缓冲。系统媒体键/外部暂停只进入暂停状态并保留当前连接，之后可由系统继续播放；也可以点击本插件的播放按钮重新建立直播连接。
  - 使用单一模块级 `Audio` 元素，因此切换会话不会中断广播；插件停用/卸载/重载时释放音频元素、计时器、AudioContext 和请求。
- **主题、语言与无障碍**：
  - 文案通过 DSH 的 locale 服务注册中/英文，并跟随宿主当前语言实时切换；其他语言回退到英文。
  - 所有界面颜色均使用 `--dsw-alias-*` 主题 token，适配浅色/深色主题。
  - 按钮提供 `aria-label` / `title`；当前电台与播放状态、搜索结果数量/空结果/失败通过 `aria-live` 播报；开关类按钮使用 `aria-pressed`；打开选择器后焦点自动进入搜索框；Esc 关闭浮层并把焦点还给电台按钮，点击外部关闭浮层；固定/取消固定后焦点留在对应的图钉按钮（若该行被移出列表则回到搜索框）；中文输入法组合期间不会触发搜索或误关浮层；提供清晰的 `:focus-visible` 样式。
  - 尊重 `prefers-reduced-motion`，停用旋转、脉冲与均衡器动画。
  - 宽度小于 640 px 或播放条上方空间不足时，浮层切换为底部面板布局；窄屏下精简状态文字并截断过长电台名；触屏设备放大按钮触控区域并适配底部安全区。

### 预置电台

共 20 条预置，流地址均在 2026-12-30 验证为 HTTPS、非 HLS，浏览器可直接播放。中文预置还在本机 Chromium 中逐个实测：CORS 请求成功、音频进入 `playing` 状态并采样到真实频谱。蜻蜓 FM 的 CDN 首连时间波动较大（同一地址约 1–9 秒），因此中文预置在 `PRESETS` 中通过 `connectTimeoutMs` 把连接超时单独放宽到 12–15 秒。

#### 中文电台（选择器优先分组）

| 电台显示名 | 类型 / 来源 | 流地址 | 规格 / 超时 | Chromium 首连实测 |
| --- | --- | --- | --- | --- |
| 北京文艺广播 FM87.6 | 北京广播电视台频率 · 蜻蜓FM CDN 转播；相声、评书、曲艺 | `https://lhttp.qtfm.cn/live/333/64k.mp3` | MP3 64 kbps · 15 s | 约 8.2 s（另有多次 3–5 s） |
| 安徽小说评书广播 | 安徽广播电视台频率 · 蜻蜓FM CDN 转播；评书、小说连播 | `https://lhttp.qtfm.cn/live/1951/64k.mp3` | MP3 64 kbps · 15 s | 约 1.1 s |
| 891线上音乐台 | 独立网络电台（山东，个人 ICP 备案）；华语流行、网络热歌 | `https://live.fm891.net/192k.aac` | AAC+ 192 kbps · 12 s | 约 0.9 s（多次稳定） |
| 北京音乐广播 FM97.4 | 北京广播电视台频率 · 蜻蜓FM CDN 转播；流行音乐 | `https://lhttp.qtfm.cn/live/332/64k.mp3` | MP3 64 kbps · 15 s | 约 6.8 s |
| 潍坊音乐文旅广播 | 地方音乐文旅频率 · 蜻蜓FM CDN 转播 | `https://lhttp.qtfm.cn/live/15318631/64k.mp3` | MP3 64 kbps · 15 s | 约 4.1 s |
| 广西文艺广播 FM950 | 地方文艺广播频率 · 蜻蜓FM CDN 转播；文艺、音乐 | `https://lhttp.qtfm.cn/live/4875/64k.mp3` | MP3 64 kbps · 15 s | 约 6.8 s |
| 两广之声音乐台 | 蜻蜓FM 粤语怀旧音乐台 | `https://lhttp-hw.qtfm.cn/live/20500149/64k.mp3` | MP3 64 kbps · 15 s | 约 7.1 s |
| CAPITAL 958 | 新加坡 Mediacorp 官方中文台（melisten）；华语流行与资讯 | `https://playerservices.streamtheworld.com/api/livestream-redirect/CAPITAL958FM_PREM.aac` | AAC+ · 15 s | 约 8.1 s |

**中文台说明：**

- 大陆中文台的流地址多为**蜻蜓FM CDN 的公开转播直链**（`lhttp*.qtfm.cn`），并非广播机构自有域名；连接速度受 CDN 与本地网络影响，可能出现首连较慢或偶发超时，稍后重试或切换同组电台即可。
- 上海经典音乐广播、湖北经典音乐广播、山东文艺广播、怀集音乐之声、太原音乐广播、江苏经典流行音乐广播等也曾在接口探测中返回过音频字节，但在真实 Chromium 复测中超时或不稳定，因此暂未列为预置。
- 天津相声广播、中央广播电视总台（中国之声 / 音乐之声等）及多数省市台仅提供 HLS（`.m3u8`）或需鉴权的官方流，当前浏览器播放器不内置 HLS 解码，无法直接播放。第三方「德云社相声合集」虽可通过公开代理播放，但属于非官方粉丝转播、版权与来源不明确，未作为预置收录（仍可能出现在 Radio Browser 搜索中）。
- 891线上音乐台为个人运营的网络电台（鲁ICP备2022011703号-2），并非持牌广播电台，音乐授权情况未核实；CAPITAL 958 为新加坡官方中文台，归入「中文电台」但并非中国大陆电台。预置仅供个人在线收听，内容版权归各广播机构所有。

#### 国际 / 英文音乐电台

| 电台显示名 | 广播方 | 流地址 | 规格 | 歌曲信息 |
| --- | --- | --- | --- | --- |
| Mellow Mix（默认） | Radio Paradise | `https://stream.radioparadise.com/mellow-128` | AAC 128 kbps | 无（接口不支持 CORS） |
| Chillsynth | Nightride FM | `https://stream.nightride.fm/chillsynth.mp3` | MP3 320 kbps | 支持 |
| Nightride | Nightride FM | `https://stream.nightride.fm/nightride.mp3` | MP3 320 kbps | 支持 |
| Darksynth | Nightride FM | `https://stream.nightride.fm/darksynth.mp3` | MP3 320 kbps | 支持 |
| Spacesynth | Nightride FM | `https://stream.nightride.fm/spacesynth.mp3` | MP3 320 kbps | 支持 |
| Main Mix | Radio Paradise | `https://stream.radioparadise.com/aac-128` | AAC 128 kbps | 无 |
| EVE Radio | GamingNow | `https://media01.gamingnow.net:8010/erweb.mp3` | MP3 256 kbps | 支持 |
| Groove Salad | SomaFM | `https://ice1.somafm.com/groovesalad-128-mp3` | MP3 128 kbps | 支持 |
| Drone Zone | SomaFM | `https://ice1.somafm.com/dronezone-128-mp3` | MP3 128 kbps | 支持 |
| Deep Space One | SomaFM | `https://ice1.somafm.com/deepspaceone-128-mp3` | MP3 128 kbps | 支持 |
| Rock Mix | Radio Paradise | `https://stream.radioparadise.com/rock-128` | AAC 128 kbps | 无 |
| Global Mix | Radio Paradise | `https://stream.radioparadise.com/global-128` | AAC 128 kbps | 无 |

前七个名称沿用 Hermes Radio 的预置列表；其余五个来自同一批已探测广播方。上述国际流 TTFB 约 0.6–1.4 秒；中国大陆网络下的实际播放情况取决于本地网络与广播方策略，未做移动网络实测。

### 数据与隐私

- 音频流由浏览器**直接连接各广播方或其公开 CDN/转播源**（如蜻蜓 FM CDN），不经过 DSH Host 或本插件服务器。
- 搜索框内容仅在达到 2 个字符、完成输入法组合并停止输入 350 ms 后发送给 Radio Browser；未输入、组合输入中或已关闭选择器时不发送搜索请求。选中电台、固定电台和音量保存在本机浏览器存储中。
- 歌曲信息仅访问上表列出的广播方状态接口；插件不加载第三方图标/封面，不包含账号、API Key、分析埋点、录音或转播功能。
- 「访问电台网站」和 Radio Browser 署名链接会在新标签页打开外部网站（`noopener noreferrer`）。

### 已知限制

- 页面或 DSH 窗口关闭后播放停止，本插件不提供后台音频服务；隐藏标签页可能被浏览器节流，歌曲信息刷新可能延后，但音频通常继续。
- 多窗口/多标签页之间尚未实现互斥播放协调；每个窗口各自维护播放器。
- 在线搜索和歌曲信息需要访问第三方服务；服务不可达时只影响对应功能，不影响预置电台播放。
- 部分大陆电台的公开直链依赖蜻蜓 FM 的 CDN 中继（`lhttp*.qtfm.cn`），首次连接可能需要 5–9 秒，且少数时段会超时或重连；遇到这种情况换台或稍后重试即可。
- 天津相声广播、中央广播电视总台（中国之声 / 音乐之声等）及多数省市台只提供 HLS（`.m3u8`）或需鉴权的官方直播流，当前播放器不内置 HLS 解码能力，因此未收录。第三方「德云社相声合集」等非官方转播源因版权与来源不明确，也未作为预置内置（仍可能出现在 Radio Browser 在线搜索结果中）。
- 不搜索 HLS、HTTP（非 TLS）或 `.m3u/.pls` 播放列表源；不支持自定义 MRL/手动添加任意 URL，新增自定义电台请通过 Radio Browser 搜索后固定。
- 电台流地址、CORS 策略与元数据接口由各广播方控制，可能随时变化；如果某个预置台失效，在 `client.js` 的 `PRESETS` 中更新对应地址即可。
- 歌词、节目单、录制、回放和单曲跳过不在功能范围内。

## 安装说明 / Installation

### 前置条件

- DSH 版本满足 `^0.3.0-rc.2 || ^0.4.0-rc.2`（桌面版或 Web 版）。
- 本插件位于合集仓库 [dsh-liam-plugins](https://github.com/liamliu1986/dsh-liam-plugins) 的 `dsh-radio` 子目录。

### 方式一：从本地子目录安装（推荐）

1. 克隆合集仓库到本地：
   ```sh
   git clone https://github.com/liamliu1986/dsh-liam-plugins.git
   ```
2. 在 DSH 中打开 **设置 → 插件管理器**，选择「添加本地插件 / Add plugin」，目录选择：
   `<你克隆的位置>/dsh-liam-plugins/dsh-radio`
   - 注意选到含 `package.json` 与 `cordis.patch.yml` 的 `dsh-radio` 这一层，而不是仓库根目录。
   - 也可以让 Agent 调用 `plugin_manager` → `action: "install_bundle"`，`target` 填该子目录绝对路径。
3. 安装完成后会以本地链接方式登记并自动启用，包名为 `@local/radio`。
4. 打开任意一个会话，在对话输入框下方（统计信息所在行）应看到胶囊形广播条。若页面尚未刷新，重新加载页面或新开一个会话即可。

### 更新与卸载

- 本地安装以链接方式引用源码目录。更新源码后拉取/保存文件，然后在插件管理器里关闭再开启 `@local/radio`（或让 Agent 对 `plugin_manager` 调用 `set_plugin`，`target: "include:radio"`, `enabled: true`）。
- 卸载：在插件管理器中移除 `@local/radio`，或让 Agent 调用 `plugin_manager` → `remove_bundle`（`target: "@local/radio"`）。卸载不会自动删除浏览器 `localStorage` 里的 `@local/radio:v1`。

## 使用说明

1. 点击播放条右侧的 **▶**：连接当前电台（默认 Mellow Mix）并开始播放；连接中按钮显示旋转指示，再点一次可取消。
2. 点击 **电台名称**：打开选择器；搜索框自动获得焦点。列表中选择任意电台即切换播放；点击右侧图钉可固定/取消固定。
3. 搜索：输入 2 个及以上字符，等待约 0.35 秒后出现 Radio Browser 结果；点击结果即可播放，也可固定到列表顶部。
4. 播放条上的 **⏭ / 双箭头按钮**：切换并播放下一电台（不是快进）。
5. 浮层底部可查看大波形、播放状态、歌曲信息，并进行播放/暂停、下一电台、静音、音量调整和打开电台官网；Esc 或点击浮层外关闭。

## 目录结构与测试

```text
dsh-radio/
├── index.js             # 宿主侧空壳入口（纯客户端插件）
├── client.js            # 浏览器端实现：播放引擎、搜索、元数据、React UI、样式、中英字典
├── cordis.patch.yml     # Cordis 补丁：插入插件行 radio
├── package.json         # 包与 DSH 元数据（exports、engines.dsh、dsh.client 等）
├── icon.svg             # 原创广播电波 + 音符图标（36×36）
├── locale/              # 插件市场展示元数据（zh.json / en.json）
├── README.md            # 功能、安装与使用说明（也作为插件详情页内容）
└── test/radio.test.mjs  # 10 组场景的回归测试（纯 Node 零依赖，200+ 条断言）
```

运行测试（Node.js ≥ 18，无需安装任何 npm 依赖）：

```sh
cd dsh-radio
npm test
# 等价于：
node --check client.js && node --check index.js && node test/radio.test.mjs
```

测试覆盖：20 个预置（含 8 个中文台与单独连接超时）、URL/电台清洗、Radio Browser 结果过滤与去重、持久化数据归一化、盲文编码、本地搜索、电台轮换、歌曲信息解析、槽位注册与本地化、CORS 优先播放与普通模式回退、断流重连、固定/音量、搜索缓存与错误状态、歌曲信息轮询清理。
