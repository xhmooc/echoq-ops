# 本地运行与配置

> 项目已迁移为 Electron + TypeScript 全栈（`desktop/`），旧版 Python 运营台已整体移除。本文档只覆盖现行 TS 链路。

## 1. 环境要求

| 依赖 | 版本 | 用途 | 是否必需 |
| --- | --- | --- | --- |
| Windows 10 / 11 | — | 当前发布与渲染链路按 Windows 验证 | 必需 |
| Node.js | 20+ | 构建与签名脚本（`npm run dev` / `npm run dist`） | 必需 |
| ffmpeg | 自动准备 | 动图 / 视频混音 | 打包时由 `scripts/ensure-ffmpeg.mjs` 内置，缺失时动图/视频入口提示 |

## 2. 从零安装

```powershell
cd d:\Projects\EchoQ-Ops\desktop
npm install
npm run dev
```

打包（安装版 + 便携版，输出到 `release\desktop\`）：

```powershell
cd d:\Projects\EchoQ-Ops\desktop
npm run dist
```

## 3. 配置项

以下环境变量可选，缺省全部使用默认值：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `OPS_DESKTOP_PORT` | `8711` | 本机 HTTP 端口，只监听 `127.0.0.1` |
| `OPS_DATA_DIR` | `%LOCALAPPDATA%\EchoQ-Ops\data` | 数据目录（数据库、配图、日志、备份） |
| `OPS_KEY_PATH` | `%LOCALAPPDATA%\EchoQ-Ops\secret.key` | 登录态加密密钥路径；默认在数据目录之外 |
| `OPS_USER_DIR` | `%LOCALAPPDATA%\EchoQ-Ops` | 上两项的父目录 |
| `OPS_CLOUD_BASE_URL` | `https://ops.echoq.cn` | EchoQ-Cloud 地址；本地联调才改成 `http://127.0.0.1:8787` |
| `OPS_LLM_MODEL` | `deepseek-chat` | 文案模型名（必须在云端白名单内） |
| `OPS_PUBLISHED_QUERY_LIMIT` | `2000` | 已发布列表合并查询上限 |
| `OPS_DRY_RUN` | 空 | `1` 时发布只写模拟记录，不真正发到平台 |
| `COOKIES` | 空 | 已有小红书登录 Cookie，可在「账号」页一键导入 |
| `OPS_DESKTOP_QUIET` | 空 | `1` 时关闭控制台日志输出 |
| `XHS_VENDOR_DIR` | 自动探测 | 覆盖小红书签名 vendor 目录；默认自动探测仓库 `vendor/` 或安装目录 `resources/vendor` |

可在线调整的参数在「设置」页或 `settings` 表：日限额、最小间隔、抖动、重试次数、后台任务开关、巡检间隔、默认配图风格等。

## 4. 日志与排障

- 日志文件：`%LOCALAPPDATA%\EchoQ-Ops\data\logs\`，按大小轮转，UTF-8。
- 接口 500 会返回一个 8 位错误编号，用编号在日志里搜索即可定位到完整堆栈。
- 安装版默认连正式云端 `https://ops.echoq.cn`；登录问题先确认安装包版本与网络。

## 5. 重置与迁移

- 重置全部数据：退出应用后删除 `%LOCALAPPDATA%\EchoQ-Ops\data`，重新启动会自动建库。
- 只重置账号：在账号页删除；已发布内容缓存会一并清理，发布记录保留作审计。
- 换机器：复制 `%LOCALAPPDATA%\EchoQ-Ops\data` 和 `secret.key` 到新机器同一路径；只复制 `ops.db` 会导致登录态无法解密。登录票据不会迁移，需要重新扫码登录。
