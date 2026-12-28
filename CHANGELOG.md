# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格。

## [4.4.0] - 2026-12-28

### 新增

- **月度报告**：「我的」页新增本月回顾面板，展示本月已读天数、读完期数、最长连续天数、阅读时长、常读主题、本月内容列表、收藏与笔记数量；支持一键复制 Markdown。
- 核心新增 `buildMonthlyReport(input, today)`、`buildMonthlyMarkdown(report)` 及其单元测试。

### 调整

- 版本号 4.3.0 → 4.4.0；Service Worker 缓存名 v8 → v9。

## [4.3.0] - 2026-12-28

### 新增

- **成就徽章**：「我的」页新增 12 枚成就（首次打卡、连续 3/7/30 天、累计 10/30/100 天、收藏 5/20 条、笔记 3/10 篇、一周满勤），未解锁显示 🔒 与进度条，已解锁高亮。
- 核心新增 `buildAchievements(input)` 及其单元测试。

### 调整

- 版本号 4.2.0 → 4.3.0；Service Worker 缓存名 v7 → v8。

## [4.2.0] - 2026-12-28

### 新增

- **每周阅读目标**：「我的」页新增目标面板，可选每周 3 / 5 / 7 天，实时显示本周已读天数、还差几天与进度条。
- 核心新增 `weekGoalProgress(readDates, today, target)` 及其单元测试。

### 调整

- 版本号 4.1.0 → 4.2.0；Service Worker 缓存名 v6 → v7。

## [4.1.0] - 2026-12-28

### 新增

- **语音朗读**：卡片工具区新增「🔊 朗读」按钮（浏览器支持 Web Speech 时显示），可朗读单张卡片（标题 / 原文 / 大白话 / 今日一用 / 想一想），再次点击或在切页、打开/关闭阅读弹层时自动停止。
- 核心新增 `speechText(entry, kind)` 及其单元测试。

### 调整

- 版本号 4.0.0 → 4.1.0；Service Worker 缓存名 v5 → v6。

## [4.0.0] - 2026-12-28

### 新增

- **间隔复习**：打卡后自动排期（1 / 3 / 7 / 16 / 35 / 70 天阶梯），今日页新增复习面板，可按「忘了 / 记得 / 很熟」调整下次复习日期；取消打卡会同时移出复习计划。
- 核心新增 `initialReview`、`rateReview`、`buildReviewQueue`、`reviewDueCount` 与对应单元测试。

### 调整

- 版本号 3.1.0 → 4.0.0；Service Worker 缓存名 v4 → v5。

## [3.1.1] - 2026-12-28

### 新增

- `generator/ensure_daily.py`：每日内容兜底编排——补齐最近 7 天缺口、保证 `data.json` 指向目标日期、live 生成失败自动回退精选库、线上 `data.json` 发布轮询校验（`--check` / `--verify-live` / `--github-output`）。
- 每日更新工作流改为每小时第 5、35 分钟各检查一次；缺失或最近 7 天有缺口才执行；生成后轮询线上发布结果，日期对齐且校验通过才算成功。
- 新增 `tests/test_ensure_daily.py`（缺口补齐、回退、对齐、轮询、CLI/输出），Python 测试共 18 项。

### 修复

- 修复 `node --test tests/frontend/` 在新版 Node（Windows/Node 24）下把目录当模块导致测试失败的问题，CI 与每日工作流改为显式测试文件 `tests/frontend/core.test.mjs`。
- 修复仅比对 `data.json` 日期导致“归档有缺口/内容损坏也算已完成”的漏洞。

## [3.1.0] - 2026-12-28

第 101 次迭代版本：把"能用的阅读页"升级为"想每天打开的阅读产品"。

### 新增

- **阅读体验**
  - 今日英雄区本周进度、卡片阅读时长、洞察块、收藏星标、复制带链接、分享长图。
  - 阅读弹层：顶部进度条、上一期/下一期、位置指示、"第 x / N 期"、A-/A+ 字号、复制链接。
  - 关键词搜索高亮，归档页按月分组、按状态筛选（未读/已收藏）、按时间排序、结果计数。
- **留存与数据**
  - 统计卡 6 项（连续阅读、最长连续、已读天数、收藏、笔记、阅读分钟）。
  - 8 周阅读热力图、本周进度条、周记 Markdown 复制、手账 Markdown 导出。
  - 备份导入校验 + 合并去重 + 新增统计；清除数据支持撤销快照；Toast 撤销（打卡/收藏/笔记）。
  - 首次使用欢迎卡、快捷键（`/` 搜索、`t/a/m` 切页、`←/→` 翻篇、`Esc` 关闭）。
- **PWA / SEO / 无障碍**
  - Service Worker v4：数据请求 4s 超时、静态资源后台刷新、`SKIP_WAITING` 即时切换、安装失败容忍。
  - manifest 更名"每日一思 · 心理哲学与毛选"，新增快捷方式与 `display_override`。
  - Open Graph / Twitter / JSON-LD、`robots.txt`、`sitemap.xml`、`sr-only` 与 `aria-live` 播报。
- **工程化**
  - 核心纯函数 21 项测试；生成器支持 `--version` / `--dry-run` / `--stdout`。
  - 生成器新增 8 条心理哲学条目；校验器要求归档日期升序且 ≤400 天。
  - CI 增加 JS 语法检查与 manifest 校验；每日工作流增加日期校验、全量测试、rebase 冲突处理与推送重试。

### 修复

- 修复阅读弹层滚动容器取值导致的进度条不更新问题。
- 修复 hash 路由返回时被 `closeReader` 覆盖的问题。
- 修复 `--stdout` 输出被日志污染的问题（日志改走 stderr）。
- 修复归档列表读取与月份分组边界问题。

详见 `docs/ITERATIONS.md`（101 项可追踪改动清单）。

## [2.0.0] - 2026-12-21

从“最小可运行 Demo”升级为可日常使用的每日阅读 PWA。

### 新增

- **数据层**
  - `generator/validate_data.py`：零依赖数据 / 归档 / 卡片校验器，支持命令行与导入调用。
  - 今日内容新增 `schema_version: 2`、`action`、`question`、`tags`、`source_url`、`plain_ai` 等字段（旧数据自动归一化）。
  - 往期归档 `docs/archive.json`：自动迁移旧 `data.json`，按日期保留最多 120 天。
  - 历史避重账本 `generator/history.json`：45 天避重，按天 upsert，保留 120 天。
  - 生成 / 归档写入改为**先校验、后原子替换**（临时文件 + `os.replace`），校验失败不会覆盖旧数据。
- **生成器**
  - 支持环境变量 / `.env` / 命令行参数注入路径、日期、模式，便于 CI 和测试。
  - 实时模式新增完整网络异常回退；抓取或解读失败时回退内置真实段落库。
  - 心理哲学与毛选卡片均补齐 `action`、`question`、`tags`、`source_url`。
- **PWA 阅读端（重写）**
  - 全新纸感 UI + 日/夜主题 + 三档字号 + 移动端底部导航。
  - 今日双卡片、一键打卡、连续天数、本周进度、每日一问。
  - 往期列表：全文搜索、标签筛选、空态、上一条/下一条阅读弹层。
  - 我的：统计卡片、7 天周回顾、收藏列表、笔记列表、导出/导入 JSON 备份、清空本地数据。
  - 纯原生 Canvas 分享长图（720×1000 PNG）。
  - 离线 PWA：Service Worker 预缓存 + 网络优先数据 + 离线横幅 + 手动重试。
  - 全部动态文本按 HTML 转义，防止本地笔记 / 来源标题注入。
- **工程化**
  - CI：Python 生成器测试 + 数据校验 + Node 前端逻辑测试。
  - 每日自动更新工作流：北京时间 07:30 定时、支持手动补跑/指定日期/指定模式、先测后发。
  - 新增 `LICENSE`（MIT）、`CHANGELOG.md`、完整中文 `README.md`。
  - 测试覆盖：生成器 8 项 + 前端核心逻辑 9 项。

### 变更

- 阅读端从单文件 `docs/index.html` 拆分为 `index.html` / `styles.css` / `core.js` / `app.js` / `sw.js`。
- `manifest.json` 升级为 v2：补充 `id`、`scope`、`lang`、`theme_color`、`shortcuts` 等字段。

### 修复

- 修复同一天重复生成时，旧记录被计入避重导致内容漂移的问题：`recent_titles` 仅统计 `[date - 45 天, date)`。
- 修复 Windows GBK 控制台输出校验结果时 `UnicodeEncodeError` 的问题（改用 ASCII 标记）。
- 修复测试在受限 ACL 环境下使用 `tmp_path` 失败的问题（改用仓库内自清理临时目录）。
- 修复 Service Worker 对带 `?t=` 查询串的数据请求缓存键不一致的问题。

### 移除

- 移除仓库根目录误提交的 `SSH_PUBLIC_KEY.txt`。
