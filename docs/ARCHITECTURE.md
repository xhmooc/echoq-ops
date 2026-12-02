# 项目总览与架构

## 1. 这是什么

EchoQ-Ops 是本仓库里的「全平台内容运营台」：在原有小红书采集 / 发布能力之上，提供一条完整的内容生产链路——找选题、写草稿、生成配图、入队发布、定时执行、回收已发布内容。

产品定位是**全平台运营**，不是「小红书补丁」：

- 小红书是第一个完整适配器；
- 公众号 / 微信贴图、抖音、微信视频号、哔哩哔哩均已接入平台注册表，接新平台是「填实现」，不是改骨架。

运行形态：Electron + TypeScript 全栈（`desktop/`）。业务跑在主进程内，本机 HTTP 服务 + SQLite（WAL）只监听 `127.0.0.1:8711`；旧版 Python 运营台已整体移除。

## 2. 数据流

```
选题池 topics
   │  挖掘（关键词 / 竞品 / 热榜 / 题库，多来源 topicSources）
   ▼
草稿 drafts（platform + content_type）
   │  create_from_topic / create_manual
   ├──► 文案：LLM（云端中转）→ 失败回落离线模板
   ├──► 合规：compliance_issues（标题/正文红线）
   └──► 配图：
          ├─ 免费模板 render/cards.ts + templates.ts → 数据目录 assets/
          │    画布按平台：公众号 1080×460（2.35:1 宽幅封面），其余 1080×1440
          │    出图前按实际画布做文字块碰撞/越界检查
          ├─ 手绘 / 自定义模板 render/sketch.ts、custom.ts → 无头 Chromium 截图
          └─ 动效 render/motion.ts + ffmpeg.ts → GIF / MP4
   ▼
发布队列 jobs（draft_id + account_id 活跃态唯一）
   │  enqueue：校验平台就绪、账号同平台、草稿状态
   ▼
发布 worker（services/worker.ts）
   │  pick_account：日限额 + 最小间隔 + 抖动 + 轮换
   │  adapter.publish()：平台实现
   ▼
发布记录 records（执行审计）
   │  成功写 remote_note_id
   ▼
已发布内容 published_notes（平台作品列表缓存）
   │  定期 / 手动同步
   └─► /api/published：账号、平台、时间筛选，分页
```

## 3. 模块边界

| 目录 / 文件 | 职责 | 不应该做的事 |
| --- | --- | --- |
| `src/core/config.ts` | 路径、端口、环境变量 | 不写业务逻辑 |
| `src/core/db.ts` | 表结构、迁移、事务、预编译语句缓存 | 不放业务判断 |
| `src/core/fernet.ts` | 登录态加密 | 不接触网络 |
| `src/core/accounts.ts` | 账号 CRUD、巡检、限速、轮换 | 不生成内容 |
| `src/core/settings.ts` | 设置读写 | 不写业务逻辑 |
| `src/core/contentText.ts` | 文案规范化与合规检查 | 不发布 |
| `src/platforms/` | 平台适配器：内容规格、登录态、发布、回收 | 不直接操作 HTTP 路由 |
| `src/services/topics.ts` / `topicSources.ts` | 挖掘、评分、去重、入池 | 不发笔记 |
| `src/services/copy.ts` | 文案生成（云端中转 + 离线兜底） | 不落库 |
| `src/services/drafts.ts` | 草稿 CRUD、平台规格归一 | 不发布 |
| `src/services/queue.ts` / `worker.ts` | 队列、重试、错误分类、发布执行 | 不决定选题 |
| `src/services/published.ts` | 已发布内容同步与查询 | 不写发布记录 |
| `src/services/schedulerEngine.ts` / `schedules.ts` | 定时任务、触发计算、运行记录、链路执行 | 不绕开队列直接发 |
| `src/services/cloud.ts` | EchoQ-Cloud 账号与中转 Key | 不写业务规则 |
| `src/render/` | 模板、手绘、自定义模板、动效、ffmpeg、配乐 | 不管理草稿状态 |
| `src/server/http.ts` / `routes.ts` | 本机 HTTP、统一响应、路由与参数解析 | 不写业务规则 |
| `src/main/` | Electron 生命周期、窗口与 IPC | 不承载业务逻辑 |
| `smoke.ts` / `smoke-sketch.ts` | 离线冒烟检查 | 不依赖真实账号 |

依赖方向：`server → services → (core / platforms / render) → vendor/xhs_utils`。反向依赖只允许通过参数注入。

## 4. 后台任务

| 任务 | 周期 | 负责 | 说明 |
| --- | --- | --- | --- |
| 发布 worker | 20 秒（可设置） | 发布队列、Cookie 巡检 | 防重入锁，避免重复执行 |
| 定时调度 | 30 秒 | 定时任务（挖题 / 写稿 / 链路） | 可长时间运行 |
| 已发布同步 | 30 分钟检查一次，账号到期轮换 | 已发布内容同步，每次一个账号 | 平台网络慢，独立执行 |

任务拆开的目的：一条链路在挖题 / 配图时，发布队列、Cookie 巡检和内容回收仍然照常。

## 5. 平台适配器

```ts
interface PlatformAdapter {
  key / name / status / contentTypes / visibilityOptions
  defaultDailyLimit / defaultMinIntervalSec
  describe()            // /api/platforms 的唯一数据源
  validate(payload)     // 标题/正文/素材规格
  checkSession(account)
  publish(account, payload) -> PublishOutcome
  fetchPublished(account, cursor, limit) -> { ok, items, nextCursor }
  noteUrl(remoteNoteId)
}
```

详细的「接新平台清单」与假设评估见 [PLATFORMS.md](PLATFORMS.md)。

## 6. 数据目录

```
%LOCALAPPDATA%\EchoQ-Ops\data\
├── ops.db               # SQLite（WAL）
├── assets/draft-<id>/   # 配图
├── designs/             # 免费模板产物
├── uploads/             # 用户上传素材
├── backups/             # 备份
├── logs/                # 按大小轮转
├── tmp/                 # 渲染中间文件
└── evidence/            # 发布失败现场截图与 DOM 快照
```

源码与安装版读写同一个目录。

登录态加密密钥**不在**数据目录：默认 `%LOCALAPPDATA%\EchoQ-Ops\secret.key`，可用
`OPS_KEY_PATH` 覆盖。因此备份 / 同步数据目录不会连密钥一起泄露。

## 7. 错误边界

- 路由层：`TimeoutError → 504`，参数错误 → 400/404；未预期异常返回错误编号，异常类名与路径只进日志。
- 发布层：内容错误直接失败；账号失效标记并换号；网络 / 风控指数退避；全失败或等待重试不会显示成功。
- 同步层：失败写入账号 `published_sync_error`，已缓存内容不受影响。
- 稳定性：未捕获异常与未处理 Promise 拒绝记录日志后主动退出，禁止带伤运行；所有 HTTP 请求带超时。
