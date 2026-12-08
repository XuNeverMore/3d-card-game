# 史卡 STAGECRAFT

> 把一段历史脚本拆成卡牌，在俯瞰的 3D 沙盘上排演，最后录成一条能直接发布的短片。

炉石式的卡牌叙事 + 沙盘俯瞰视角 + 可复用特效库 + AI 自动分镜。
卡牌和分镜都是纯 JSON，所以同一套牌组可以反复用于不同视频，也可以直接交给 agent 读写。

![卡面](docs/screenshots/cards-contact-sheet.png)

点卡面右下角的 ⓘ，镜头会把这张卡推到屏幕左半边，右侧展开完整简介（横屏 / 竖屏两套构图）：

![讲解 · 横屏](docs/screenshots/focus-landscape.png)
![讲解 · 竖屏](docs/screenshots/focus-portrait.png)

---

## 30 秒上手

```bash
npm install
npm run dev          # → http://localhost:3000
```

打开页面 → 选「赤壁」样例 → 空格播放 → 按 `P` 进入放映模式 → 导出里点「开始录制」，得到 WebM。

想用 AI 拆自己的脚本：右上角 **✦ AI 拆解**，粘贴脚本即可（没装 CLI 也能用，会走内置规则引擎）。

```bash
npm run build && npm start   # 生产模式（Next 单进程同时托管页面与 /api/*）
npm test                     # 49 条核心测试
```

## 它解决什么问题

历史短视频的瓶颈不是文案，而是**把文案变成画面**：

| 传统做法 | 史卡 |
|---|---|
| 找影视素材，版权风险 | 卡面程序化绘制，零素材依赖，风格统一 |
| 每期重新排版 | 人物/事件沉淀成卡，跨视频复用 |
| 纯口播 + 配图，15 秒被划走 | 3D 沙盘、镜头推进、下雨点火，有视觉记忆点 |
| 分镜靠手画 | 脚本 → agent → 卡牌 + 分镜，3 分钟出可播草稿 |

## 核心概念

```
Project = Deck（资产，可复用） + Script（编排，一次性）
                     │                    │
                卡牌 + 舞台默认值      8 种分镜（出牌/旁白/场景/特效/调度/走位/片头/片尾）
```

- **卡牌**：人物 / 事件 / 地点 / 势力 / 器物 / 概念。**卡面主体是一整张图**，带金色纹样的边框盖在图上，只写名字（与职位/年代），
  一句话与详细简介全部收进右下角的 **ⓘ**。信息密度降下来，一张牌才像一张牌。
- **讲解位（ⓘ）**：点卡面右下角的 ⓘ，镜头会把这张卡**运镜推到屏幕左半边**，右侧浮出完整简介 —— 这是本产品最核心的交互。
  播放到「讲解幕」时也是同一套运镜，所以手动看和成片里看到的是同一个画面。
- **舞台**：5 种排布 × 6 种机位 × 6 种地形 × 7 种天气 × 4 个时段 × 6 套配色 × 4 种画幅。
- **画幅**：16:9（B站/视频号）、9:16（抖音/快手）、4:5（小红书）、1:1。切画幅时机位、间距、面板位置全部自动重排。
- **特效库**：下雨、暴风雨、雾、雪、战场火焰、余烬、浓烟、沙尘、落叶、光尘、闪电、战旗，全部可复用，火焰还能指定烧在哪张卡上。

## 确定性：为什么画面可以"跳着看"

整个视频是一个纯函数：

```ts
FrameState = stateAt(project, t)
```

拖动进度条、倒放、逐帧导出、交给剪辑软件重放，看到的都是同一帧。所以：

- 浏览器里拖动时间轴不需要重新播放历史；
- 录制与预览完全一致；
- 单元测试可以直接断言"第 7.3 秒的画面"。

![分镜](docs/screenshots/storyboard.png)

竖屏（9:16）同样的内容，机位与面板自动重排：

![竖屏分镜](docs/screenshots/storyboard-portrait.png)

## 接入 Agent

`/api/agent/generate` 按顺序尝试，一路降级，任何一环缺失都不影响出片：

```
codex CLI → claude CLI → 自定义 CLI(AGENT_BIN) → OpenAI 兼容 HTTP → 内置规则拆解器
```

配置方式见 [`.env.example`](.env.example)。输出的 JSON 无论来自哪个引擎，都要过同一套 `zod` 校验：

- 缺字段自动补，时长夹到 0.3~60 秒；
- 引用了不存在的卡牌 → 自动降级成一条字幕，而不是整片崩溃；
- 提示词规则可以在 UI 里看、也可以改，改完随请求下发。

## 导出

| 方式 | 产物 | 用途 |
|---|---|---|
| 实时录制 | WebM（24/30/60fps 可选） | 直接上传视频号 / 抖音 / B站 |
| 剪辑清单 | 文本 / JSON / CSV / SRT | 交给剪辑师，或按时间码逐帧渲染 |
| 项目 JSON | 全量数据 | 备份、进 Git、给 agent 复用 |

## 录出来到底是什么样

`canvas.captureStream()` 只能抓 3D 画布，字幕和标题卡录不进去——所以录制时会把
3D 画面与文字**重新合成到一张画布**再抓流，保证"预览看到的 = 成片"。

![录制帧](docs/screenshots/recording-frames.png)

<sub>（图为离线合成验证：片头标题卡 / 讲解面板 / 字幕，三条信息都在画面里）</sub>

## 工具脚本

```bash
npm run render:cards -- preview                  # 把样例牌组的卡面渲染成 PNG + 拼版图
npm run render:storyboard -- out 16 zhenghe      # 分镜图（样例：chibi / zhenghe，步长 16 秒）
npm run render:storyboard -- out 16 chibi 9:16   # 竖屏分镜
npm run render:composite -- out chibi 9:16       # 录制合成帧（标题卡/面板/字幕）
npm run render:focus -- out 16:9                 # 「点 ⓘ 之后」的构图预览（不用开浏览器）
npm run render:stage -- out                      # 舞台/地形预览：自然光 + 低多边形山脉/河流 + 荧光边
```

场景与道具的样子（低多边形沙盘、自然光、卡牌荧光边）也可以离线检查——

![舞台 · 平原](docs/screenshots/stage-plain.png)
![舞台 · 山岭](docs/screenshots/stage-ridge.png)
![舞台 · 江岸](docs/screenshots/stage-river.png)

改相机 / 布局 / 特效之后，先看分镜图，再开浏览器——一条命令就能判断构图对不对。

## 目录

```
app/             Next.js App Router：layout / page / api/**/route.ts（原 Express 路由）
src/cards/       卡面绘制（图为主体 + 边框盖在上面 + ⓘ 入口），浏览器与服务端共用
src/core/        纯逻辑：数据模型、校验、布局、时间轴编译、剪辑清单
src/three/       渲染：卡面贴图、卡牌网格、地形、特效、运镜、简介面板
src/ui/          界面：牌组列表、检查器、时间轴、牌库、AI、导出
lib/             服务端：牌库/项目存储、agent 桥、内置样例、PNG 卡面渲染
scripts/         工具：卡面 PNG 批量渲染、分镜预览图
docs/            需求文档、技术实现文档
tests/           核心测试
```

## 文档

- [需求文档 PRD](docs/需求文档.md)
- [技术实现文档](docs/技术实现文档.md)

## 快捷键

| 键 | 作用 |
|---|---|
| `空格` | 播放 / 暂停 |
| `←` `→` | ±1 秒（`Shift` 为 ±5 秒） |
| `P` | 放映模式 |
| `F` | 全屏 |
| `Ctrl/⌘ + K` | 牌库 |
| `Ctrl/⌘ + G` | AI 拆解 |
| `Ctrl/⌘ + S` | 保存 |
| `1` `2` `3` | 卡牌 / 舞台 / 剧本 |

## 环境

Node 18+，现代浏览器（需要 WebGL2）。服务端中文字体由 `@fontsource/noto-*-sc` 的
`chinese-simplified` 分片自动转换注册（内置 WOFF→TTF 转换，无需系统字体）。
