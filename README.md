[简体中文](README.md) · [English](README.en.md)

<p align="center">
  <img src="build/icon.png" width="88" height="88" alt="EchoQ Ops" />
</p>

<h1 align="center">应声运营 · EchoQ Ops</h1>

<p align="center"><b>全自动图文运营</b>：自己找选题、自己写、自己配图、自己排期、自己发。</p>

<p align="center">小红书运营、公众号运营、抖音运营一体化运营工作台：本地运行，一条链路跑完「选题 → 写稿 → 配图 → 排期 → 发布 → 运营数据回收」。</p>

<p align="center">
  <b>0.3.4</b> · Windows 10 / 11 (x64) · <a href="https://ops.echoq.cn/demo/">在线体验原型</a> · <a href="https://github.com/xhmooc/echoq-ops/releases/tag/v0.3.4">下载 0.3.4</a>
</p>

> 装在 Windows 上、跑在本机的图文运营工作台。配好账号和频率，它每天自动走完「选题 → 写稿 → 配图 → 排期 → 发布 → 数据回收」；也可以随时接手，换题、改稿、换图。账号、草稿、图片和发布记录都存在本机，服务只监听 `127.0.0.1:8711`。

![应声运营 · 全自动图文运营](docs/media/hero.gif)

## 下载与安装

从 [v0.3.4 Release](https://github.com/xhmooc/echoq-ops/releases/tag/v0.3.4) 下载安装版或免安装版，支持 Windows 10 / 11（x64）：

- 安装版：[EchoQ-Ops-Next-Setup-0.3.4.exe](https://dl.job.echoq.cn/echoq-ops-0.3.4-setup.exe)
- 免安装版：[EchoQ-Ops-Next-Portable-0.3.4.exe](https://dl.job.echoq.cn/echoq-ops-0.3.4-portable.exe)
- 校验值：同页 `SHA256SUMS-0.3.4.txt`

当前版本**不含自动更新**，升级请手动下载新版安装包覆盖安装（免安装版直接替换文件）。

全新机器首次启动会自动建库并生成 Cookie 加密密钥（`%LOCALAPPDATA%\EchoQ-Ops\secret.key`），不需要从旧版复制数据目录。若该文件损坏，程序会备份为 `secret.key.corrupt-<时间戳>` 后重建，已登录账号需要重新扫码。

## 三个平台现在能做什么

| 能力 | 小红书 | 微信公众号 | 抖音 |
| --- | --- | --- | --- |
| 登录 | 粘贴 Cookie / App 扫码 | 管理员微信扫码 | 抖音 App 扫码 |
| 内容类型 | 图文笔记 1-18 图；视频笔记 1 个视频 | 长文：标题 ≤64 字、正文 ≤20000 字、封面 1 张 | 视频 1 个（应用内上传 ≤128MB、≤15 分钟）；图文 2-35 图 |
| 发布 | 图文 / 视频 | 保存草稿 / 直接发表 | 视频 / 图文 |
| 已发布回收 | 创作平台作品列表 | 已发表列表 | 创作者中心作品管理页 |
| 可回读数据 | 阅读（小眼睛）、点赞、评论、收藏 | 阅读、点赞、在看（平台未返回的指标留空） | 播放、点赞、评论、分享、可见性、发布时间、封面 |
| 删除已发布 | 不支持 | 支持（删除前需扫码验证） | 不支持 |

- **小红书**：走创作服务平台真实链路，发布后从作品列表回收互动数据；标题上限 20 字，超出会在入队前被拦截并给出中文原因。
- **公众号**：走后台编辑器「发表」→ 确认弹窗提交，默认关闭群发通知；需要扫码时窗口自动弹出等待确认。群发接口未接入，「发表」与「群发」是两件事。已发表文章可删除，删除前需扫码验证。
- **抖音**：视频与图文均通过创作者中心发布，作品管理页回读标题、封面、发布时间、播放/点赞/评论/分享与可见性。发布依赖页面结构，平台改版时会明确提示「找不到上传入口/发布按钮」，不会假装成功。

> 0.3.4 稳定版只开放以上三个平台。视频号、B站、微信贴图属于 0.4.0 预览能力，不在本版界面出现。

## 全自动是怎么跑的

一次配置，之后按天自动循环：

```text
定时触发
  └─ 找选题：关键词 / 竞品账号 / 频道 / 热榜（小红书、抖音、知乎、百度、头条）
      └─ 评分排序，挑出当天要写的题
          └─ 写成稿：按账号语气风格生成标题 + 正文 + 话题
              └─ 配图：风格 × 版式 × 调色板自动选型，按平台出图
                  └─ 排期：按计划时间进发布队列
                      └─ 发布：多账号轮换、日限额、失败退避重试
                          └─ 回收：发布记录与互动数据回到本地
```

中间任何一步都可以停下来人工改：选题池里换题、创作台里改稿、配图区换风格或换构图。全自动只是默认姿势，不是黑盒。定时链路默认用真实模型成稿（失败自动回落离线模板），并在运行记录里标明这次用的是哪种。

| ① 找选题 | ② 写成稿 | ③ 配图 | ④ 手机预览 | ⑤ 发布回收 |
| --- | --- | --- | --- | --- |
| ![找选题](docs/media/step1-topic.gif) | ![写成稿](docs/media/step2-draft.gif) | ![配图](docs/media/step3-images.gif) | ![手机预览](docs/media/step4-preview.gif) | ![发布回收](docs/media/step5-publish.gif) |

## 核心能力

### 自动选题

关键词、竞品账号、频道、站内热榜四个入口；外部热榜覆盖抖音、知乎、百度、头条，小红书另走站内热榜。按互动、新鲜度、匹配度、新颖度四项打分排序，空池子会自动补题。

![选题池](docs/ui/topics.png)

### 自动成稿

按平台和账号生成标题、正文、话题；支持指定栏目与语气。登录云端账号且订阅可用时走真实模型，未登录或调用失败自动回落到本地离线模板（响应里的 `engine` 会标明 `offline`）。正文支持文本 / Markdown，公众号可套多套排版主题。

![创作台](docs/ui/studio.png)

### 自动配图

- **实用信息流**：6 套风格 × 4 种版式 × 3 套调色板 = 72 种组合，本机 HTML/CSS 渲染
- **手绘插画**：平涂向量、铅笔淡彩、马克漫画、水墨国风、剪纸节日，随机只来自种子，同草稿可逐像素复现
- **一次三端出图**：小红书 3:4、抖音 3:4（1080×1440）竖版、公众号横幅（2.35:1）与方图（1:1）
- **模板编辑器**：官方模板直接看真实出样图，双击转成可编辑版，保存为「我的模板」复用
- **定时任务配图**：默认每轮从可用模板池随机选一套，该轮所有草稿共用（同一篇多页保持一致）；也可切换为固定模板。运行记录里会写明本轮的 `card_template` 与每篇的文案来源（`llm` / `offline`）

几种出图样例（均由本机渲染）：

<table>
  <tr>
    <td align="center"><img src="docs/ui/cover-feed-short.jpg" width="230" alt="信息流卡片 · 短标题"><br><sub>信息流卡片 · 短标题</sub></td>
    <td align="center"><img src="docs/ui/cover-feed-long.jpg" width="230" alt="信息流卡片 · 长标题"><br><sub>信息流卡片 · 长标题</sub></td>
    <td align="center"><img src="docs/ui/cover-photo-cat.jpg" width="230" alt="图文卡片 · 手绘插画"><br><sub>图文卡片 · 手绘插画</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/cover-art.jpg" width="230" alt="艺术字封面"><br><sub>艺术字封面</sub></td>
    <td align="center"><img src="docs/ui/cover-paper.jpg" width="230" alt="手绘 · 纸张手写"><br><sub>手绘 · 纸张手写</sub></td>
    <td align="center"><img src="docs/ui/sketch.png" width="230" alt="手绘 · 水墨"><br><sub>手绘 · 水墨</sub></td>
  </tr>
</table>

### 自动排版与动效

5 种动效范式（错峰入场、逐字浮现、缓推镜头、手绘生长、贴纸弹跳），可调时长与画幅；图组最多 10 张轮播成带字幕、带配乐的竖版 MP4；安装包内置 ffmpeg 与 3 条免版权配乐，不需要另装依赖。

### 自动发布

任务进队列后幂等执行：多账号轮换、日限额与最小间隔、失败分类与退避重试、定时发布、一稿多号。账号登录失效会标记并换号，程序退出后未完成任务重新入队而不是丢单。发布失败会把截图 / DOM / 响应文本写到 `EVIDENCE_DIR`，可在账号诊断里回看。公众号可选择「保存草稿」或「直接发表」（能否直接发表取决于账号认证状态；群发接口不做）。素材上传单文件上限 128MB（流式落盘，不整包读进内存）。

### 自动回收

发布记录本地缓存，支持手动同步互动数据（小红书、公众号与抖音均已实现回读；抖音从创作者中心作品管理页抓取标题、封面、发布时间、播放/点赞/评论/分享与可见性）。失败现场、重试次数和原因保留在任务详情里，计划任务运行记录直接在页面上看。同步结果按天写入 `published_metrics_daily`，并计算 `health_state`（unknown / zero_views / normal）。数据概览按天、按平台统计发布量与趋势。

![数据概览](docs/ui/dashboard.png)

### 账号与通知

扫码登录 / Cookie 导入，凭据本机加密保存（首次启动自动生成 `secret.key`；密钥损坏会自动备份并重建，需重新登录账号）；支持手动巡检账号状态，遇风控自动冷却、恢复后渐进放量。待办、失败、掉线统一进通知中心。

## 适用场景

| 场景 | 用法 |
| --- | --- |
| 每天稳定更新 | 打开全自动，按计划自动出稿出图发布 |
| 只想要选题 | 选题池挖题，人工挑完再带入创作台 |
| 发布前看排版 | 右侧手机预览，边改边看，不用发出去再删 |
| 多账号矩阵 | 发布队列 + 账号轮换 + 日限额 |
| 手绘风内容 | 选一种媒材，换种子换构图 |
| 图文转视频 | 配图 + 字幕 + 配乐直接出竖版 MP4 |

## 快速开始

1. **下载安装**：从 [Releases](https://github.com/xhmooc/echoq-ops/releases/tag/v0.3.4) 下载安装版或免安装版，支持 Windows 10 / 11（x64）
2. **接入账号**：扫码登录或导入 Cookie，账号凭据加密保存在本机
3. **打开全自动**：选平台、设频率与发布时间，其余交给它跑

想先看界面，可以直接打开[在线体验原型](https://ops.echoq.cn/demo/)，不需要安装。

从源码运行（需要 Node.js 20+）：

```powershell
cd desktop
npm install
npm run dev
```

跑自动化测试（构建后执行 `node --test`）：

```powershell
cd desktop
npm test
```

项目已完成 Electron + TypeScript 全栈迁移，旧版 Python 运营台已整体移除，桌面端界面资源位于 `desktop/web/`。

## 这一版改了什么（0.3.4）

公众号发表收口与配图模板改版：

- **公众号发表默认不群发**：在公众号后台编辑器底部「发表」→ 确认弹窗里提交，默认关闭「群发通知」；需要群发时可在弹窗里手动开启，避免默认打扰粉丝
- **已发布文章删除（扫码验证）**：已发表列表支持删除，删除前需管理员 / 运营者微信扫码验证；扫码超时或关闭窗口会返回明确状态，不会静默失败
- **配图模板与多选样式重做**：模板卡片只保留缩略图、名称与关键标签；内容库、选题池、账号列表的勾选常显，选中态统一为高亮描边 + 角标，批量操作只在有选中项时出现

## 开发与打包

```powershell
cd desktop
npm install
npm run dist
```

产物输出到 `release\desktop\`：`EchoQ-Ops-Next-Setup-<version>.exe`（安装版）与 `EchoQ-Ops-Next-Portable-<version>.exe`（免安装版）。版本号只改 `desktop/package.json`。

## 项目结构

```text
EchoQ-Ops/
├─ desktop/             桌面端主线（Electron + TypeScript，端口 8711）
│  ├─ src/main/         Electron 生命周期、窗口与 IPC
│  ├─ src/server/       本机 HTTP 与路由
│  ├─ src/services/     选题 / 草稿 / 文案 / 队列 / 定时 / 回收
│  ├─ src/render/       模板、手绘、自定义模板、动效、ffmpeg
│  ├─ src/platforms/    小红书 / 公众号 / 抖音适配器（含 0.4.0 预览平台）
│  ├─ web/              桌面端界面（唯一前端资源）
│  └─ scripts/          ffmpeg 与内置配乐生成脚本
├─ vendor/xhs_utils/    小红书签名（上游 Spider_XHS，MIT）
├─ docs/                架构、接口、数据模型、运维、更新日志与路线图
├─ website/             官网静态页与在线体验原型
├─ promo-video/         宣传片工程与渲染脚本
├─ build/               图标等打包资源
└─ release/             打包产物（不入库）
```

## 文档

- [架构与数据流](docs/ARCHITECTURE.md)
- [本地运行与配置](docs/RUNBOOK.md)
- [接口文档](docs/API.md)
- [数据模型](docs/DATA_MODEL.md)
- [多平台接入说明](docs/PLATFORMS.md)
- [抖音 / 公众号细节](docs/DOUYIN_WECHAT.md)
- [CHANGELOG](docs/CHANGELOG.md)
- [后续路线图](docs/ROADMAP.md)

## 边界与合规

- 本项目是内部运营工具，不绕过验证码；发布频率、账号风控与使用后果由使用者承担
- 本机接口无 Token 鉴权，只校验 Host / Origin / Referer；只应监听 `127.0.0.1`，不要直接暴露到公网
- 0.3.4 稳定版只有小红书、公众号、抖音三个平台对外；视频号 / B站 / 微信贴图在 0.4.0 预览分支验证，不在本版界面出现
- 当前版本不含自动更新，也不包含云端服务端组件
- 上游 `vendor/xhs_utils/` 来自 [cv-cat/Spider_XHS](https://github.com/cv-cat/Spider_XHS)，遵循其 MIT 许可

## 遇到问题

先确认安装包版本与系统位数（Windows x64）。仍然解决不了，带上版本号、Windows 版本和报错原文[提 Issue](https://github.com/xhmooc/echoq-ops/issues/new)，截图里如果有账号信息记得打码。

反馈群：应声运营 1 群 **1136843749**。

## 许可证

本项目采用 [PolyForm Noncommercial License 1.0.0](LICENSE)：允许个人学习、研究与自用，不允许商业使用；商业授权请联系作者。服务端与云端组件不在本仓库，也不在授权范围内。

第三方组件见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
