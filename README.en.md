[简体中文](README.md) · [English](README.en.md)

<p align="center">
  <img src="build/icon.png" width="88" height="88" alt="EchoQ Ops" />
</p>

<h1 align="center">EchoQ Ops</h1>

<p align="center"><b>Automated image-and-text operations</b>: it finds topics, writes, illustrates, schedules, and publishes.</p>

<p align="center">An all-in-one operations workbench for Xiaohongshu operations, WeChat Official Account operations, and Douyin operations: one local pipeline covering topic research, drafting, illustration, scheduling, publishing, and metrics collection.</p>

<p align="center">
  <b>0.3.4</b> · Windows 10 / 11 (x64) · <a href="https://ops.echoq.cn/demo/">Interactive prototype</a> · <a href="https://github.com/xhmooc/echoq-ops/releases/tag/v0.3.4">Download 0.3.4</a>
</p>

> A local, Windows-based content operations workbench. Set up your accounts and cadence, and it runs the daily loop for you: find topics → write → illustrate → schedule → publish → collect metrics. Step in anytime to swap a topic, edit a draft, or replace an image. Accounts, drafts, images, and publish records stay on your machine; the app listens only on `127.0.0.1:8711`.

![EchoQ Ops overview](docs/media/hero.gif)

## Download and install

Get the installer or portable build from the [v0.3.4 release](https://github.com/xhmooc/echoq-ops/releases/tag/v0.3.4). Windows 10 / 11 (x64):

- Installer: [EchoQ-Ops-Next-Setup-0.3.4.exe](https://dl.job.echoq.cn/echoq-ops-0.3.4-setup.exe)
- Portable: [EchoQ-Ops-Next-Portable-0.3.4.exe](https://dl.job.echoq.cn/echoq-ops-0.3.4-portable.exe)
- Checksums: `SHA256SUMS-0.3.4.txt` on the same release page

This version does **not** include auto-update. To upgrade, download the new build and install over the old one (or replace the portable files).

On a fresh machine the app creates its database and cookie encryption key automatically (`%LOCALAPPDATA%\EchoQ-Ops\secret.key`); you no longer need to copy a data directory from an older version. If the key file is corrupted, it is backed up as `secret.key.corrupt-<timestamp>` and rebuilt, and signed-in accounts must scan again.

## What each platform can do today

| Capability | Xiaohongshu | WeChat Official Accounts | Douyin |
| --- | --- | --- | --- |
| Sign-in | Cookie import / App QR | Admin WeChat QR | Douyin App QR |
| Content types | Image-text note, 1-18 images; video note, 1 video | Long article: title ≤64 chars, body ≤20,000 chars, 1 cover | One video (in-app upload ≤128MB, ≤15 min); image-text with 2-35 images |
| Publishing | Image-text / video | Save as draft / publish directly | Video / image-text |
| Published-item sync | Creator platform work list | Published-articles list | Creator Center work manager |
| Metrics read back | Views, likes, comments, saves | Views, likes, "Wow" (fields the platform omits stay empty) | Plays, likes, comments, shares, visibility, publish time, cover |
| Delete published | Not supported | Supported (QR verification first) | Not supported |

- **Xiaohongshu**: publishes through the real creator-platform flow and syncs engagement from the work list. The 20-character title cap is enforced before a job is queued, with a clear Chinese reason.
- **WeChat Official Accounts**: publishes through the backend editor's "Publish" → confirmation dialog, with group notification off by default; when a QR scan is required, the verification window opens automatically. The mass-send API is not used — "publish" and "mass send" are different actions. Published articles can be deleted, with QR verification first.
- **Douyin**: video and image-text are both published through the Creator Center, and the work manager provides title, cover, publish time, plays, likes, comments, shares, and visibility. Publishing depends on page structure; when the platform changes, the app reports "cannot find the upload entry / publish button" instead of pretending to succeed.

> The 0.3.4 stable release exposes only these three platforms. WeChat Channels, Bilibili, and WeChat image messages are 0.4.0 preview capabilities and do not appear in this version's UI.

## How the automation runs

Configure once, then it loops daily:

```text
Scheduled trigger
  └─ Find topics: keywords / competitor accounts / channels / hot lists (Xiaohongshu, Douyin, Zhihu, Baidu, Toutiao)
      └─ Score and rank, pick today's topics
          └─ Write: title + body + topics in the account's voice
              └─ Illustrate: style × layout × palette, rendered per platform
                  └─ Schedule: enqueue at the planned time
                      └─ Publish: account rotation, daily limits, backoff retry
                          └─ Collect: publish records and engagement return to local storage
```

Every step can be paused for manual edits: swap a topic in the topic pool, edit in the studio, or change style/composition in the illustration panel. Full automation is the default posture, not a black box. Scheduled runs use a real model by default (falling back to offline templates on failure) and record which engine was used.

| 1 Find topics | 2 Write | 3 Illustrate | 4 Phone preview | 5 Publish & collect |
| --- | --- | --- | --- | --- |
| ![Find topics](docs/media/step1-topic.gif) | ![Write](docs/media/step2-draft.gif) | ![Illustrate](docs/media/step3-images.gif) | ![Phone preview](docs/media/step4-preview.gif) | ![Publish](docs/media/step5-publish.gif) |

## Core capabilities

### Topic discovery

Four entry points: keywords, competitor accounts, channels, and hot lists. External hot lists cover Douyin, Zhihu, Baidu, and Toutiao, while Xiaohongshu uses its own on-site trends. Topics are scored by engagement, freshness, relevance, and novelty; an empty pool is refilled automatically.

![Topic pool](docs/ui/topics.png)

### Drafting

Generates title, body, and topics per platform and account, with selectable columns and tone. When a cloud account is signed in and the subscription is active, a real model writes the copy; otherwise, or on failure, it falls back to local offline templates (the response's `engine` field is `offline`). Body text supports plain text / Markdown, and WeChat drafts can apply multiple layout themes.

![Studio](docs/ui/studio.png)

### Illustration

- **Practical feed cards**: 6 styles × 4 layouts × 3 palettes = 72 combinations, rendered locally with HTML/CSS
- **Hand-drawn illustrations**: flat vector, pencil wash, marker comic, sumi-e ink, and paper-cut festival — randomness comes only from a seed, so the same draft renders pixel-identically
- **Three platforms in one run**: Xiaohongshu 3:4, Douyin 3:4 (1080×1440) portrait, WeChat banner (2.35:1) and square (1:1)
- **Template editor**: preview real output from official templates, double-click to convert into an editable copy, and save it as "My template" for reuse
- **Scheduled-run illustration**: each run picks one template from the available pool at random and shares it across that run's drafts (so multiple pages of one post stay consistent); a fixed template can also be selected. Each run record names the `card_template` and the copy source per draft (`llm` / `offline`)

Sample outputs, all rendered locally:

<table>
  <tr>
    <td align="center"><img src="docs/ui/cover-feed-short.jpg" width="230" alt="Feed card · short title"><br><sub>Feed card · short title</sub></td>
    <td align="center"><img src="docs/ui/cover-feed-long.jpg" width="230" alt="Feed card · long title"><br><sub>Feed card · long title</sub></td>
    <td align="center"><img src="docs/ui/cover-photo-cat.jpg" width="230" alt="Illustrated card · hand-drawn"><br><sub>Illustrated card · hand-drawn</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/cover-art.jpg" width="230" alt="Art-lettering cover"><br><sub>Art-lettering cover</sub></td>
    <td align="center"><img src="docs/ui/cover-paper.jpg" width="230" alt="Hand-drawn · note paper"><br><sub>Hand-drawn · note paper</sub></td>
    <td align="center"><img src="docs/ui/sketch.png" width="230" alt="Hand-drawn · sumi-e ink"><br><sub>Hand-drawn · sumi-e ink</sub></td>
  </tr>
</table>

### Layout and motion

5 motion presets (staggered entrance, type-in, slow push-in, sketch growth, sticker bounce) with adjustable duration and canvas. Up to 10 images can be turned into a portrait MP4 with subtitles and background music. ffmpeg and 3 royalty-free tracks are bundled, so no extra dependency is needed.

### Publishing

Jobs execute idempotently from a queue: account rotation, daily limits and minimum intervals, failure classification with backoff, scheduled publishing, and one draft to multiple accounts. Expired logins are flagged and swapped automatically; unfinished jobs are re-queued after the app exits instead of being dropped. Failed publishes write screenshots / DOM / response text to `EVIDENCE_DIR`, viewable in account diagnostics. WeChat can "save as draft" or "publish directly" (whether direct publishing works depends on account verification; the mass-send API is not used). Uploads are streamed to disk with a 128MB per-file cap instead of being read fully into memory.

### Metrics collection

Publish records are cached locally and engagement can be synced manually. Xiaohongshu, WeChat, and Douyin all support read-back; Douyin scrapes title, cover, publish time, plays, likes, comments, shares, and visibility from the Creator Center work manager. Failure context, retry counts, and reasons stay on each job, and scheduled-run history is visible in the UI. Daily metrics are written to `published_metrics_daily` with a computed `health_state` (unknown / zero_views / normal). The dashboard aggregates publish volume and trends by day and platform.

![Dashboard](docs/ui/dashboard.png)

### Accounts and notifications

Sign in by QR code or import cookies; credentials are encrypted locally (a `secret.key` is generated on first launch; if it is corrupted, it is backed up and rebuilt, requiring accounts to sign in again). Account health can be checked manually, with automatic cooldown on risk control and a gradual ramp-up after recovery. Todos, failures, and expired logins all land in the notification center.

## Typical use

| Scenario | How |
| --- | --- |
| Daily consistent publishing | Turn on full automation; drafts, images, and posts run on schedule |
| Topics only | Mine in the topic pool, pick manually, then carry into the studio |
| Check layout before publishing | Phone preview on the right, updated while you edit |
| Multiple accounts | Publish queue + account rotation + daily limits |
| Hand-drawn style content | Pick a medium, change the seed and composition |
| Image set to video | Images + subtitles + music → portrait MP4 |

## Quick start

1. **Download and install**: get the installer or portable build from [Releases](https://github.com/xhmooc/echoq-ops/releases/tag/v0.3.4). Windows 10 / 11 (x64)
2. **Connect accounts**: sign in by QR or import cookies; credentials are encrypted on your machine
3. **Turn on automation**: pick platforms, frequency, and publish times; let it run

Want a look first? Open the [interactive prototype](https://ops.echoq.cn/demo/) — no install needed.

Run from source (Node.js 20+):

```powershell
cd desktop
npm install
npm run dev
```

Run the automated tests (build first, then `node --test`):

```powershell
cd desktop
npm test
```

The project has completed its Electron + TypeScript migration; the old Python operations console has been removed, and desktop UI assets live in `desktop/web/`.

## What's new in 0.3.4

WeChat publishing polish and a redesigned image-template picker:

- **Publishing no longer notifies followers by default**: submit through the WeChat backend editor's "Publish" → confirmation dialog with group notification off; turn it on manually in the dialog when needed
- **Delete published articles with QR verification**: remove a published article from the published list; an admin/operator QR scan is required, and timeouts or closed windows return an explicit status instead of failing silently
- **Redesigned template cards and multi-select styling**: template cards keep only the thumbnail, name, and key tags; library, topic, and account checkboxes are always visible, with a highlighted outline + corner badge for selection and batch actions appearing only when something is selected

## Development and packaging

```powershell
cd desktop
npm install
npm run dist
```

Output goes to `release\desktop\`: `EchoQ-Ops-Next-Setup-<version>.exe` (installer) and `EchoQ-Ops-Next-Portable-<version>.exe` (portable). Change the version only in `desktop/package.json`.

## Project layout

```text
EchoQ-Ops/
├─ desktop/             desktop app (Electron + TypeScript, port 8711)
│  ├─ src/main/         Electron lifecycle, windows, and IPC
│  ├─ src/server/       local HTTP server and routes
│  ├─ src/services/     topics / drafts / copy / queue / scheduler / metrics
│  ├─ src/render/       templates, hand-drawn, custom templates, motion, ffmpeg
│  ├─ src/platforms/    Xiaohongshu / WeChat / Douyin adapters (plus 0.4.0 preview platforms)
│  ├─ web/              desktop UI (the only frontend asset set)
│  └─ scripts/          ffmpeg and bundled BGM generation scripts
├─ vendor/xhs_utils/    Xiaohongshu signing (upstream Spider_XHS, MIT)
├─ docs/                architecture, API, data model, runbook, changelog, roadmap
├─ website/             marketing site and interactive prototype
├─ promo-video/         promo project and render scripts
├─ build/               icons and packaging resources
└─ release/             build artifacts (not committed)
```

## Documentation

- [Architecture and data flow](docs/ARCHITECTURE.md)
- [Local runbook and configuration](docs/RUNBOOK.md)
- [HTTP API](docs/API.md)
- [Data model](docs/DATA_MODEL.md)
- [Multi-platform integration](docs/PLATFORMS.md)
- [Douyin / WeChat details](docs/DOUYIN_WECHAT.md)
- [Changelog](docs/CHANGELOG.md)
- [Roadmap](docs/ROADMAP.md)

## Boundaries and compliance

- This is an internal operations tool and does not bypass CAPTCHAs; publishing frequency, account risk control, and the consequences of use are the user's responsibility
- The local API has no token auth and validates only Host / Origin / Referer; listen on `127.0.0.1` only and never expose it to the public internet
- The 0.3.4 stable release exposes only Xiaohongshu, WeChat Official Accounts, and Douyin; WeChat Channels, Bilibili, and WeChat image messages are verified on the 0.4.0 preview branch and are not shown in this version
- This version has no auto-update and does not include the cloud/server components
- `vendor/xhs_utils/` comes from [cv-cat/Spider_XHS](https://github.com/cv-cat/Spider_XHS) under the MIT license

## Troubleshooting

First check the installer version and system architecture (Windows x64). If that does not help, [open an issue](https://github.com/xhmooc/echoq-ops/issues/new) with the version, Windows version, and the exact error text — mask any account details in screenshots.

Feedback group: EchoQ Ops Group 1, **1136843749**.

## License

This project uses the [PolyForm Noncommercial License 1.0.0](LICENSE): personal learning, research, and self-use are allowed; commercial use is not. For commercial licensing, contact the author. Server and cloud components are not part of this repository and are not covered by this license.

Third-party components are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
