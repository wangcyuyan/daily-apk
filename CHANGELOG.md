# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格。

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
