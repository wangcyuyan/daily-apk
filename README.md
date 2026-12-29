# 每日一思 · Daily Focus

> 每天两页：一页心理学，一页毛选。装在手机里、挂在浏览器里，也可以离线读。

[![在线体验](https://img.shields.io/badge/demo-GitHub%20Pages-1b7a66?style=flat-square)](https://wangcyuyan.github.io/daily-apk/)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Node](https://img.shields.io/badge/Node-20%2B-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![PWA](https://img.shields.io/badge/PWA-offline%20ready-5A0FC8?style=flat-square)](https://wangcyuyan.github.io/daily-apk/)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

**在线体验**：<https://wangcyuyan.github.io/daily-apk/>（手机浏览器可“添加到主屏幕”，像 App 一样使用）

## 这是什么

「每日一思」是一个**壳与内容分离**的每日阅读项目：内容每天在云端生成并提交，页面和 APK 壳只负责展示。它把一条“每天上网搜集、生成不同内容”的自动化流程，做成了可以真正常驻使用的小产品。

- **两个固定栏目**：`psychology`（心理哲学）+ `mao`（毛选精选），每条都有原文、大白话解释、今日一用和想一想。
- **内容每天变化**：以日期为种子选题，前后各 180 天自动避重（历史账本 + 归档双向查重）；同一天重跑结果稳定。
- **双模式**：有 LLM 密钥时实时生成，没有密钥或断网时自动回退内置真实段落库，不空屏、不瞎编。
- **零依赖生成器**：只用 Python 标准库，Fork 后加几个 Secret 就能跑。
- **真正的阅读伴侣**：打卡、连续天数、周回顾、收藏、笔记、搜索、标签筛选、分享长图、备份导入导出。
- **离线可用 PWA**：Service Worker 预缓存页面与数据，断网时仍能看今日内容和往期。

## 功能一览

| 模块 | 能力 |
| --- | --- |
| 今日 | 两张主题卡片（心理 / 毛选）；本周进度、阅读时长、洞察块；日/夜模式、三档字号 |
| 打卡 | 一键“读完”（可撤销），显示连续天数与本周进度 |
| 每日一问 | 防抖自动保存在本地，支持 Ctrl/Cmd+Enter、清空（可撤销） |
| 往期 | 按月分组、全文检索 + 关键词高亮、状态筛选（未读/已收藏）、时间排序、上一条 / 下一条阅读 |
| 阅读弹层 | 进度条、上一期 / 下一期、位置指示、A-/A+ 字号、复制分享链接 |
| 我的 | 6 项统计、8 周热力图、周回顾（可复制 Markdown）、收藏、笔记、手账导出 |
| 分享 | Canvas 1080 长图；复制带链接的文案；任何日期都能生成 `#read=日期` 分享链接 |
| 数据 | localStorage 本地保存；JSON 备份导出/导入（校验 + 合并去重）；Markdown 手账导出 |
| 离线 | PWA manifest、Service Worker v4（数据请求 4s 超时回退）、离线横幅、手动检查更新 |
| 无障碍 | 键盘快捷键（`/` 搜索、`t/a/m` 切页、`←/→` 翻篇、`Esc` 关闭）、`aria-live` 播报、焦点归还 |

> 所有个人数据（打卡、收藏、笔记）只保存在当前浏览器/设备的 `localStorage`，不会上传到任何服务器。

## 架构

```text
┌──────────────────────────┐      ┌──────────────────────────┐
│ 生成端 (Python 标准库)    │      │ GitHub Actions (cron)     │
│ generator/generate_daily │─────▶│ 每小时检查，缺当天内容就生成 │
│  · 心理哲学 / 毛选        │      │ pytest + 数据校验 + commit │
│  · LLM 实时 / 精选库回退  │      └────────────┬─────────────┘
└──────────────────────────┘                   │ push
                                               ▼
┌──────────────────────────┐      ┌──────────────────────────┐
│ 阅读端                    │◀─────│ GitHub Pages (/docs)      │
│ · 浏览器 PWA              │ HTTPS│ index.html / app.js       │
│ · Android WebView APK 壳  │      │ core.js / styles.css      │
│ · 本地存储 / 离线缓存     │      │ data.json / archive.json  │
└──────────────────────────┘      └──────────────────────────┘
```

核心思想：**APK / PWA 只是壳，每天要变的内容放在远端**。装一次，内容永远最新，无需重新打包。

> 迭代记录见 [docs/ITERATIONS.md](docs/ITERATIONS.md)：从 v4.0.0 到 v15.4.0 共 101 个大版本（2026-12-28）。

## 快速开始

### 1. 本地生成内容（无需安装依赖）

```bash
# 仅用内置精选库离线生成（推荐先跑这个）
python generator/generate_daily.py --offline

# 生成并校验
python generator/validate_data.py docs/data.json --archive docs/archive.json

# 本地预览：打开 http://127.0.0.1:8765/
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

需要 Python 3.10+。生成器只使用标准库；`--offline` 与 `--mode curated` 等价。

### 2. 实时生成（可选）

实时模式使用任意 **OpenAI 兼容**的 Chat Completions 接口：

```bash
export LLM_API_KEY="sk-..."                     # 必需
export LLM_BASE_URL="https://api.openai.com/v1" # 可选，默认 OpenAI
export LLM_MODEL="gpt-4o-mini"                  # 可选
python generator/generate_daily.py              # 默认 live；失败自动回退精选库
```

也可以在 `generator/.env` 中写上述变量（已加入 `.gitignore`，也可参考 `generator/.env.example`）。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `LLM_API_KEY` | 空 | 为空时不会请求网络，直接回退精选库 |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | 兼容接口地址，不要带 `/chat/completions` |
| `LLM_MODEL` | `gpt-4o-mini` | 模型名 |
| `GEN_MODE` | `live` | `live` 实时优先 / `curated` 仅精选库；命令行 `--offline` 等价 `curated` |

**内容原则**：毛选原文只来自内置真实段落库或真实文库（`marxists.org`），LLM 只负责写大白话解读，绝不生成或改写原文；抓取或解读失败时整体回退内置库。

### 3. 运行测试

```bash
# Python：生成器 + 校验器 + 归档
python -m pip install pytest
python -m pytest -q

# 前端纯逻辑（无浏览器依赖）
node --test tests/frontend/core.test.mjs

# 语法与数据检查
node --check docs/core.js && node --check docs/app.js && node --check docs/sw.js
python generator/validate_data.py docs/data.json --archive docs/archive.json
```

## 自动化部署

### GitHub Pages

1. 推送仓库到 GitHub。
2. **Settings → Pages → Source** 选择 `Deploy from a branch`，分支 `main`，目录 `/docs`。
3. 访问 `https://<用户名>.github.io/<仓库名>/`。首次部署可能需要 1–2 分钟。

### 每日自动更新

`.github/workflows/update-daily.yml` 已配置：

- **定时**：每小时第 5、35 分钟各检查一次（`cron: "5,35 * * * *"`）；当天的 `docs/data.json` 缺失/不一致，或最近 7 天归档有缺口时才执行，当天内容齐备时十几秒内跳过。两次执行互为兜底。
- **缺口补齐**：`generator/ensure_daily.py` 自动生成最近 7 天内缺失的日期（补往期用精选库，确定且不依赖外部服务）；今天的内容按所选模式生成，live 失败自动回退精选库，不会空档。
- **记录对齐**：补完后强制让 `docs/data.json` 等于归档中目标日期的内容；最后重新校验 `data.json` 与 `archive.json`，不通过就以非零退出、不提交。
- **手动**：Actions → **Update daily content** → Run workflow，可选择：
  - `mode=auto`：有 `LLM_API_KEY` 就实时生成，没有则自动回退；
  - `mode=curated`：只用内置精选库；
  - `date`：可选补跑指定日期 `YYYY-MM-DD`。
- **实时刷新**：页面打开时每 5 分钟、以及切回前台/网络恢复时自动拉取最新的 `data.json` 和 `archive.json`，内容有变化才重绘；正在输入笔记时不打断。
- **测试前置**：每次生成前先跑 `pytest` 与前端核心测试，生成后再跑数据校验；校验失败不会覆盖线上旧数据。
- **发布验证**：推送后轮询线上 `https://<用户名>.github.io/<仓库名>/data.json`（最长 420 秒），日期等于目标日期且通过校验才判定工作流成功。
- **推送兜底**：提交前先 `fetch` + `rebase`，内容文件冲突时以本次生成结果为准；`push` 失败自动重试 3 次。
- **日期保护**：手动补跑会校验日期格式（`YYYY-MM-DD`）。
- **权限**：工作流自带 `contents: write`，使用仓库默认 `GITHUB_TOKEN` 提交，无需额外配置 PAT。
- **可选 Secrets**：`LLM_API_KEY`；可选 Variables：`LLM_BASE_URL`、`LLM_MODEL`。

> 想完全零成本，不配任何 Secret 即可：每天自动用内置真实段落库生成并发布。

### 打包 Android APK（可选）

`apk-shell/` 是一个极薄的 Android WebView 壳，页面本身无需改：

```powershell
# Windows 一键构建（需要本机已安装 JDK 17+ 与 Android SDK）
.\build-apk.ps1
```

也可以直接用 Android Studio 打开 `apk-shell/`，将 `app/src/main/java/.../MainActivity.java` 里的 `REMOTE_URL` 改成自己的 Pages 地址，再执行 **Build → Build APK(s)**。

APK 内置**应用内自更新**：启动时会检查 GitHub Release 最新版本，发现新版后下载 APK 并调起系统安装（Android 8.0+ 首次需允许“安装未知应用”）。

> 如果只是日常使用，直接访问 Pages 并“添加到主屏幕”即可获得几乎相同的体验，无需安装 APK。

## 数据文件

| 文件 | 用途 |
| --- | --- |
| `docs/data.json` | 今日内容（`schema_version: 2`：`date`、`generated_at`、`mode`、`source`、`psychology`、`mao`） |
| `docs/archive.json` | 往期归档（`schema_version: 2`：`updated_at`、`entries[]`，按日期升序最多保留 120 天） |
| `generator/history.json` | 避重账本（按日期 upsert，覆盖 180 天窗口，保留 400 条） |

每张卡片包含：`title`、`content`/`excerpt`、`plain`、`insight`、`action`、`question`、`source`、`source_url`、`tags`、`plain_ai`。所有读写均为**先校验、后原子替换**，失败不会破坏旧文件。

## 目录结构

```text
daily-apk/
├── .github/workflows/
│   ├── ci.yml                  # Python + 前端逻辑测试 + 数据校验
│   └── update-daily.yml        # 每日定时生成 / 手动补跑
├── docs/                       # GitHub Pages 根目录（PWA）
│   ├── index.html              # 页面骨架
│   ├── styles.css              # 纸感主题 + 响应式
│   ├── core.js                 # 纯函数：日期/统计/搜索/分享文案
│   ├── app.js                  # 状态管理 + 渲染 + 交互 + 导入导出
│   ├── sw.js / manifest.json   # 离线与可安装
│   ├── robots.txt / sitemap.xml# 搜索引擎收录
│   ├── ITERATIONS.md           # 101 项迭代记录
│   ├── data.json               # 今日内容
│   ├── archive.json            # 往期归档
│   └── icon-192.png / icon-512.png
├── generator/
│   ├── generate_daily.py       # 每日内容生成器
│   ├── validate_data.py        # 数据 / 归档校验器
│   ├── data.json               # 历史种子数据（首次迁移用）
│   ├── .env.example            # 环境变量示例（LLM 配置）
│   └── history.json            # 避重账本
├── tests/
│   ├── test_generator.py       # Python 生成器/校验/归档测试
│   └── frontend/core.test.mjs  # 前端核心逻辑测试
├── apk-shell/                  # Android WebView 工程
├── build-apk.ps1 / .bat        # Windows 打包脚本
├── CHANGELOG.md
└── LICENSE
```

## 设计说明

- **为什么整页 + 同域 JSON？** `index.html` 与 `data.json` 同域，没有 CORS 问题；APK 只需要 `loadUrl` 一个页面。
- **为什么离线优先？** Service Worker 预缓存壳与图标；`data.json` / `archive.json` 采用网络优先、失败回退缓存（忽略 `?t=` 查询串）；页面导航断网时回退到缓存的 `index.html`。
- **为什么同日重跑稳定？** 避重窗口是「目标日期前后各 180 天（同日除外）」；同日旧记录不参与自身避重，按日期种子选取仍是原本那条；补录往期时也会避开已有或未来日期，不会撞题。
- **XSS 防护**：渲染用户可控输入（笔记、来源标题等）时统一转义 HTML；搜索高亮也先转义再做标签包裹。
- **无追踪**：没有统计脚本、没有外部字体、没有后端接口。

## 免责声明

本项目用于个人阅读与学习记录。心理学内容属于科普，不构成医疗或心理治疗建议；毛选引文与解释仅供学习参考，请以权威出版物为准。实时模式由第三方 LLM 生成的文字可能存在偏差，开启前请自行评估并遵守所在地区法律法规。

## License

[MIT](LICENSE) © 2026 wangcyuyan
