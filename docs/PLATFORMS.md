# 多平台接入说明

运营台的产品定位是「全平台运营」：账号、草稿、发布队列、计划任务、发布记录都按平台区分。小红书、微信公众号、抖音均已实现扫码登录、发布与**已发布内容回收**；抖音通过创作者中心作品管理页抓取（`features.fetch_published = true`）。抖音/公众号的登录、规格、失败分类与排查见 [DOUYIN_WECHAT.md](DOUYIN_WECHAT.md)。

## 1. 结构

```
desktop/src/platforms/
├── qrCapture.ts             # 隐藏窗口截二维码 / 轮询登录态（共用）
├── xiaohongshu/             # 完整实现：登录态、签名、发布、删除、已发布内容回收
│   ├── adapter.ts / publish.ts / sign.ts / session.ts / api.ts / qr.ts / deleteUi.ts
├── wechat/                  # 公众号：扫码登录、草稿、已发表列表回收
│   ├── client.ts / parser.ts / publish.ts / published.ts / qr.ts
├── douyin/                  # 扫码登录、视频/图文发布（作品列表回收未迁移）
│   ├── adapter.ts / qr.ts
├── wechat_channels/         # 微信视频号（隐藏窗口 CDP 发布）
└── bilibili/                # 哔哩哔哩图文/视频
```

业务骨架只依赖适配器接口（`desktop/src/core/platform.ts` 注册表），不直接 import 具体平台：

| 能力 | 共用骨架 | 平台差异来源 |
| --- | --- | --- |
| 账号 | `desktop/src/core/accounts.ts` | `checkSession()`、`login_hint`、平台默认限额 |
| 草稿 | `desktop/src/services/drafts.ts` | `ContentSpec`（标题/正文字数、素材数量、视频/图文） |
| 队列与重试 | `desktop/src/services/queue.ts` / `worker.ts` | `validate()`、`publish()`、错误分类 |
| 计划任务 | `desktop/src/services/schedulerEngine.ts` | `platform` 字段 + `ready` |
| 发布记录 | `desktop/src/services/worker.ts` | `records.platform` |
| 各平台内容管理 | `desktop/src/services/published.ts` | `fetchPublished()` |

## 2. 当前状态

| 平台 | key | 状态 | 内容类型 | 登录 | 发布 | 数据回收 |
| --- | --- | --- | --- | --- | --- | --- |
| 小红书 | `xiaohongshu` | 已接入 | 图文（1-18 图，标题 20，正文 1000）、视频 | Cookie / 扫码 | 已实现 | 创作平台作品列表 |
| 微信公众号 | `wechat_mp` | 已接入 | 长文（标题 64，正文 20000，封面 1 张） | 扫码（后台 Cookie + token） | 草稿 / 发表（默认不群发通知） | 已发表列表 |
| 抖音 | `douyin` | 已接入 | 短视频（应用内上传 ≤128MB、≤15 分钟；平台本身允许 4GB）、图文（2-35 图）；文案 ≤1000 字 | 扫码（storage_state） | 视频 / 图文 | 创作者中心作品管理页（列表接口 + DOM 解析） |

页面行为：

- 账号列表显示平台徽标；添加账号时按 `features.login_qr` 显示「扫码登录」，两个平台均不再接受粘贴 Cookie。
- 公众号/抖音扫码固定无头启动，不创建任何窗口，二维码只显示在运营台里；需要人工选择公众号/安全验证时只返回 `requires_window`，必须用户点击「打开验证窗口」（`POST /api/accounts/qr/{sid}/window`）才会启动可见浏览器。返回值带 `headless/mode/browser`（进程命令行与可见窗口数）用于自证。
- 创作页「发布到」可切换平台；切换后标题/正文字数、可见范围、素材数量提示随平台规格变化。
- 已有草稿切换到其它平台时，会走「复制为 X 平台草稿」，不改变原草稿；这样同一内容可以按不同平台规格分别维护。
- 内容库、发布队列、发布记录、计划任务都显示平台徽标，内容库支持按平台筛选。
- 公众号有两个动作：`action=draft` 只存草稿、不占额度；`action=publish` 走后台编辑器 UI 发表
  （建草稿 → 编辑器「发表」→ 确认弹窗 → 弹窗「发表」→ 已发表列表确认），占当日额度。
- **发表默认不群发通知（`notify=false`）**：只发布到公众号/内容列表，不推送给关注者，也不会触发微信扫码。
  只有显式打开群发通知（`notify=true`）才推送；此时平台通常要求管理员/运营者微信扫码，接口返回
  `waiting_verification` 并保持可见窗口，扫码后自动继续完成发表（`docs/API.md` 第 8 节有响应示例）。
- 删除已发布内容：**只开放公众号**。后台无删除接口，走「发表记录 → 悬停文章 → ··· → 删除 → 确定」，
  平台可能要求扫码验证，此时返回 `waiting_verification` 并保持可见窗口；删完回查 `is_deleted=true` 才算成功。
  小红书/抖音等平台当前不提供删除，接口明确返回不支持。删除只移除历史消息与内容列表，
  已发送到用户微信的消息收不回。
- 能否直接发表取决于账号能力，但「未认证」**不再推断为不能发表**——后台仍有「发表」入口，提交时是否要扫码以平台实际提示为准。
  认证订阅号每日 1 篇，服务号按平台月度配额；能力由 `GET /api/accounts/{id}/capability` 探测。

## 3. 数据模型与迁移

新增/变更字段：

| 表 | 字段 | 默认值 |
| --- | --- | --- |
| `accounts` | `platform` | `xiaohongshu` |
| `drafts` | `platform` / `content_type` | `xiaohongshu` / `image_text` |
| `jobs` | `platform` | `xiaohongshu` |
| `records` | `platform` | `xiaohongshu` |
| `published_notes` | `platform` | `xiaohongshu`（按账号 + 远端笔记 ID 唯一） |
| `schedules` | `platform` | `xiaohongshu` |

迁移在 `desktop/src/core/db.ts` 的同一个事务里完成：

1. `_migrate_jobs_multi_account` 先升级旧版 jobs 唯一约束（一稿一号 → 一稿一账号），避免重建时丢列；
2. `_migrate_columns` 补 `platform` / `content_type`，并按 `media_type='video'` 回填视频草稿的 `content_type`；
3. 最后创建平台索引。

现有账号、草稿、任务、记录、计划全部自动归到小红书，无需人工处理；迁移失败整体回滚。

## 4. 接新平台清单

以「接入抖音」为例，按顺序做：

1. **建适配器**：在 `desktop/src/platforms/<平台>/adapter.ts` 填 `contentTypes`（标题/正文字数、图片数量、是否必须视频）、`visibilityOptions`、`defaultDailyLimit`、`defaultMinIntervalSec`、`topicStyle`、`features`、`dataSources`。
2. **登记注册表**：`desktop/src/core/platform.ts` 的注册表加入 key；`status` 改成 `ready`。
3. **登录**：在 `desktop/src/core/accounts.ts` 增加该平台的接入方法（Cookie 或扫码），落库时写 `platform`。
4. **登录态检查**：实现 `checkSession(account)`，返回 `{ok, message, nickname, red_id/user_id/system_user_id}`；健康巡检会自动路由。
5. **发布**：实现 `publish(account, payload) -> PublishOutcome`。payload 已包含 `title/desc/media_type/images/topics/type/platform/content_type`；需要的额外素材（抖音视频）在 `desktop/src/services/drafts.ts` 增加字段。
6. **发布前校验**：复用 `validate()`；平台特有规则（如视频时长、封面尺寸）在子类里追加，返回中文问题列表。
7. **内容回收**：实现 `fetchPublished(account, cursor, limit)`，返回 `{ok, message, items, nextCursor}`；item 统一字段见第 6 节。落库、同步频率与失败提示在 `desktop/src/services/published.ts` 统一处理。
8. **页面**：一般不用改骨架。平台选择、账号徽标、内容库筛选、计划任务平台都由注册表驱动；只有需要专属图标/文案/编辑器时才改 `platformBadge` 或对应页面的局部。
9. **冒烟检查**：在 `desktop/src/smoke.ts` 增加该平台的规格、发布拦截、内容归一化用例，保持全绿。
10. **文档**：更新本文件第 2 节的接入状态与已知缺口。

**不需要改的地方**：`core/db.ts` 的表结构（`platform` 字段已通用）、发布队列的入队/重试/限速、计划任务引擎、发布记录、导航与页面骨架。

## 5. 多平台后哪些旧假设不成立

| 旧假设 | 多平台后的问题 | 当前处理 |
| --- | --- | --- |
| 一稿只能投一个账号 | 同一内容需要多账号分发 | 已支持一稿多号（`UNIQUE(draft_id, account_id)`，`enqueue_targets`） |
| 一稿可以投任意账号 | 小红书草稿不能投抖音账号 | 入队时校验草稿平台与账号平台一致，不一致直接报中文错误 |
| 一稿可以直接重发到另一个平台 | 标题/正文/素材规格不同（抖音要视频、公众号要长文） | 草稿带 `platform + content_type`；切换平台时复制为新草稿，原稿不变 |
| 日限额固定 3 篇、间隔 45 分钟 | 公众号存草稿不占额度、直接发表才占；抖音节奏不同 | 平台默认值写在适配器；账号级覆盖优先；小红书沿用全局设置 |
| 可见范围只有公开/仅自己可见 | 抖音还有好友可见等 | `visibility_options` 平台声明，页面动态渲染 |
| 话题一律 `#标签` | 公众号是「话题」而非 `#` | `topic_style` 声明（hashtag/topic/none） |
| 配图/模型计费与平台无关 | 视频生成、长文排版可能引入新成本 | 现有费用仍按生成次数计；新平台接入时在 `describe()` 增加 costs，页面在付费按钮旁展示 |
| 合规红线一套通用 | 公众号长文、抖音口播的合规边界不同 | 当前红线仍以小红书为主；接平台时在 `compliance_issues` 增加平台参数，按平台启用规则 |
| Cookie 是唯一登录态 | 公众号/抖音多为扫码 + 后台权限 | `features.login_cookie / login_qr` 声明；账号页按能力显示入口 |
| 素材只有图片上传 | 抖音视频需要视频文件 | 后端已支持视频流式上传（≤128MB）与发布校验；创作页的视频选择/封面抽帧交互仍待补（见缺口） |
| 阅读数 = 小眼睛 | 抖音是播放量、公众号是阅读数 | 统一字段 `views`，页面标注平台口径 |

## 6. 适配器接口约定

```ts
interface PlatformAdapter {
  key: string                     // 唯一 key，落在数据库 platform 字段
  name: string                    // 中文全名
  status: string                  // ready / planned
  contentTypes: ContentSpec[]
  visibilityOptions: VisibilityOption[]
  defaultDailyLimit: number
  defaultMinIntervalSec: number
  features: Record<string, boolean>  // login_cookie / login_qr / publish / mass_send / fetch_published / schedule
  dataSources: string[]

  describe()                                        // 页面与 /api/platforms 的唯一数据源
  validate(payload, contentType?) => string[]
  checkSession(account) => Promise<SessionInfo>
  publish(account, payload) => Promise<PublishOutcome>
  fetchPublished(account, cursor?, limit?) => Promise<PublishedPage>
}
```

`fetch_published` 的 item 统一字段：

```
remote_note_id, title, desc, cover, note_type(image|video),
visibility, views, likes, collects, comments, shares, published_at, url, raw
```

## 7. 已知缺口（明确未完成）

- 抖音/公众号的 **真实扫码与发布** 需要人工各验收一次；自动化测试不替代平台侧验收，步骤见 [DOUYIN_WECHAT.md](DOUYIN_WECHAT.md) 第 8 节。
- 公众号正文目前是纯文本转段落 HTML，不包含复杂排版、内嵌多图、视频/音频素材；封面只支持单图。
- 公众号：`draft` 只调草稿接口；`publish` 走后台编辑器 UI 发表（默认关闭群发通知，不推送、不扫码）。
  `/cgi-bin/masssend`（群发）仍然不调用——「发表」与「群发」是不同入口；需要推送时显式 `notify=true`。
- 「发出去了但结果未知」一律进 `pending_confirm`，不自动重试。
- 抖音发布依赖创作者中心页面结构；改版后会提示「找不到上传入口/发布按钮」，需要更新选择器。
- 抖音回读：`features.fetch_published=true`，从创作者中心「作品管理」页抓取（列表接口优先、DOM 解析兜底）。
  选择器失配时返回 `platform` 分类错误「作品列表结构无法识别，平台可能已改版」，不会返回空列表假装成功；
  真实抓取依赖登录态，需人工扫码验收一次。
- 视频上传通道：后端草稿的 `images[0]` 作为视频路径，创作页仍需补视频选择与封面抽帧交互。
- 公众号长文编辑器：创作页仍是短图文编辑器，长文排版需要单独编辑区。
- 跨平台数据对比：同一内容在不同平台的阅读/互动对比尚未做。
- 平台级代理与额度：代理仍按账号配置，未做平台级策略。

以上缺口在页面上不再表现成「假装成功」：平台变更会返回 `platform` 分类，内容超规格会在入队前给出中文原因，登录失效会把账号标记为 `expired` 并要求重新扫码。
