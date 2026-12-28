# 每日一思 · 迭代记录（101 项）

> 版本：v3.1.0 ｜ 日期：2026-12-28
> 每一项都对应当前仓库中的真实改动，并经过单元测试 / 数据校验 / 无头浏览器冒烟验证。

## 一、核心纯函数（1–17）

1. 筛选逻辑重构：多关键词 AND 匹配 + `#标签` 语法（`filterEntries` / `parseQuery`）
2. 新增全文检索 `searchEntries`（关键词 / 标签 / 已读状态 / 收藏状态 / 月份 / 排序）
3. 新增搜索命中高亮 `highlightSegments` + `escapeRegExp`（防注入）
4. 新增阅读时长估算 `readingMinutes` + `readingLabel`
5. 新增最长连续阅读 `calcLongestStreak`
6. 新增本周进度聚合 `weekProgress`（已读天数 / 今日是否已读 / 最长连续）
7. 新增阅读热力图 `buildHeatmap`（8 周 56 格）
8. 新增上一篇 / 下一篇 `entryNeighbors`
9. 新增随机一期 `pickRandomEntry`
10. 新增路由解析 `parseRoute` / `buildRoute`（hash 路由）
11. 新增备份规范化 `normalizeBackup`（容错、跳过非法项）
12. 新增备份合并 `mergeUserData`（去重合并、统计新增）
13. 新增 Markdown 导出 `buildMarkdownExport`
14. 新增周记 Markdown `buildWeeklyMarkdown`
15. 分享文案支持可选链接 `buildShareText(entry, kind, url)`
16. 新增长文本截断 `truncateText`
17. 核心测试 9 → 21 项，覆盖全部新增函数

## 二、页面与交互（18–75）

18. 版本号 3.1.0 展示在“我的”页
19. 欢迎卡首次使用引导，关闭后记住（`dfh:welcome`）
20. 今日英雄区新增本周进度 meta（第 x/7 天 · 预计阅读 m 分钟）
21. 卡片新增阅读时长徽标
22. 卡片新增“洞察”块（`insight`）
23. 卡片标题旁新增收藏星标按钮（含无障碍标签）
24. 卡片复制按钮升级：默认复制完整文案 + 链接
25. 新增分享长图按钮（保留 Canvas 1080 分享卡）
26. 今日页新增“随机一期”按钮
27. 今日页新增“立即检查更新”按钮
28. Toast 支持更长停留 + 可选“撤销”操作按钮
29. 打卡 / 取消打卡支持撤销
30. 收藏 / 取消收藏支持撤销
31. 笔记删除支持撤销
32. 今日笔记改为 300ms 防抖自动保存
33. 笔记状态显示“正在保存…”→“已保存 HH:MM”
34. 笔记支持 Ctrl/Cmd+Enter 立即保存
35. 笔记在失焦与页面卸载前自动落盘
36. 新增“清空今日笔记”按钮（带撤销）
37. 搜索框新增“清除”按钮
38. 归档页新增状态筛选：全部 / 未读 / 已收藏
39. 归档页新增排序切换：最新在前 ↓ / 最旧在前 ↑
40. 归档列表新增搜索结果计数
41. 归档列表新增按月分组标题
42. 归档列表搜索关键词高亮 `<mark class="hl">`
43. 归档及阅读弹层卡片同步高亮
44. 搜索输入 150ms 防抖 + URL 同步
45. 搜索框回车立即执行
46. 重置筛选同时重置状态与排序
47. 阅读弹层新增顶部阅读进度条（随滚动填充）
48. 阅读弹层新增上一期 / 下一期按钮
49. 阅读弹层新增位置指示“第 x / N 期”
50. 阅读弹层支持键盘 ← / → 翻篇
51. 阅读弹层支持 Esc 关闭
52. 阅读弹层支持点击遮罩关闭
53. 阅读弹层新增 A- / A+ 字号调整
54. 阅读弹层新增“复制链接”按钮（`#read=YYYY-MM-DD`）
55. 阅读弹层关闭后焦点归还、路由还原
56. 浏览器前进 / 后退与 hash 路由联动（`#today` / `#archive` / `#mine` / `#read=`）
57. 分享链接可直接打开指定日期阅读
58. App 内跳转（切页 / 翻篇）不再产生多余历史记录
59. 快捷键：`/` 聚焦搜索、`t` / `a` / `m` 切换页签
60. 路由变化时同步更新 `aria-current` 与页面标题
61. “我的”页统计卡 3 → 6 项（连续阅读、最长连续、已读天数、收藏、笔记、累计阅读分钟）
62. 统计卡新增本周进度条（`week-progress`）
63. 新增 8 周阅读热力图（含图例与 tooltip）
64. 新增“复制周记”按钮（Markdown）
65. 收藏列表新增每项“分享图”按钮
66. 笔记列表新增每项删除（带撤销）
67. 新增 Markdown 手账导出
68. 备份导入：2MB 上限 + 结构校验 + 跳过非法项并提示
69. 备份导入：合并去重，显示新增 / 更新数量
70. 清除本地数据改为快照撤销（不再只靠 confirm）
71. 离线信息更精确：缓存期数 + 最后更新时间
72. 无数据 / 加载失败空态（重试按钮）
73. 网络离线横幅 + 在线恢复提示
74. 主题切换按钮同步文案（深色 / 浅色）
75. 首次访问 `#read=日期` 直达阅读器

## 三、PWA 与页面基础（76–91）

76. Service Worker 升级 v4：数据请求 4s 超时 + 离线回退
77. SW 安装失败容忍（`allSettled`），单个资源失败不阻断更新
78. SW 静态资源缓存优先 + 后台刷新
79. SW 导航请求网络优先 + 离线回退 `index.html`
80. SW 客户端消息 `SKIP_WAITING`（新版本即时切换）
81. SW 缓存版本 v3 → v4，自动清理旧缓存
82. manifest 名称 / 描述更新为“每日一思 · 心理哲学与毛选”
83. manifest 增加 `display_override` / `prefer_related_applications`
84. manifest 增加“今日两页”快捷方式
85. `index.html` 增加 `theme-color`（浅色 / 深色）与 `color-scheme`
86. `index.html` 增加 Open Graph / Twitter 卡片 meta
87. `index.html` 增加 JSON-LD `WebApplication` 结构化数据
88. 新增 `robots.txt`
89. 新增 `sitemap.xml`
90. 页面标题 / 描述 / 关键词优化（SEO）
91. 无障碍增强：`aria-live` 播报、`sr-only`、按钮 `aria-label`、焦点管理

## 四、CI 与内容生成（92–101）

92. CI 运行 Python 全量测试（11 项）
93. CI 运行前端逻辑测试（21 项）
94. CI 增加 JS 语法检查（core / app / sw）
95. CI 增加 manifest JSON 校验
96. 每日工作流增加日期格式校验
97. 每日工作流测试阶段改为全量 pytest + 前端测试
98. 每日工作流推送前 fetch + rebase，冲突时以新生成数据为准
99. 每日工作流推送失败自动重试 3 次
100. 生成器支持 `--version` / `--dry-run` / `--stdout`（日志走 stderr，stdout 纯 JSON）
101. 生成器与校验器加固：心理池 14 → 22 条、归档日期必须升序且 ≤400 天、测试 8 → 11 项

## 验证方式

## 五、v4.x 大版本迭代表

| 版本 | 主题 | 交付 |
| --- | --- | --- |
| v4.0.0 | 间隔复习 | `initialReview` / `rateReview` / `buildReviewQueue` / `reviewDueCount`；今日页复习面板与三档反馈按钮 |
| v4.1.0 | 语音朗读 | `speechText`；卡片「🔊 朗读」按钮，Web Speech 支持时可用，切换页面/阅读弹层自动停止 |
| v4.2.0 | 每周目标 | `weekGoalProgress`；我的页目标面板（3/5/7 天）与进度条 |
| v4.3.0 | 成就徽章 | `buildAchievements`；我的页 12 枚徽章与点亮进度 |
| v4.4.0 | 月度报告 | `buildMonthlyReport` / `buildMonthlyMarkdown`；我的页本月回顾面板与复制 Markdown |
| v5.0.0 | 搜索历史 | `addSearchHistory`；往期搜索框下方最近 8 条关键词，可点击重搜与一键清除 |
| v5.1.0 | 主题跟随系统 | 三态主题（跟随系统 / 浅色 / 深色）循环切换与 `prefers-color-scheme` 实时响应 |
| v5.2.0 | 月份分组进度 | `monthReadStats`；往期列表月份标题显示「已读 x / y」 |
| v5.3.0 | 备份 v3 | 备份/导入覆盖复习、每周目标、搜索历史，旧备份兼容 |
| v5.4.0 | 我的搜索 | 收藏与笔记按关键词本地过滤，计数「匹配 / 总数」 |
| v5.5.0 | 续读位置 | 阅读弹层按日期记住滚动位置，再次打开自动回到上次处 |
| v5.6.0 | 月份筛选 | 往期页月份 chips 过滤，与关键词/标签/状态/排序组合，路由同步 `month` 参数 |
| v5.7.0 | 每日提醒 | `reminderDue`；我的页设置每日提醒时间，Notification 当天到点只提醒一次 |
| v5.8.0 | 专注计时 | `formatMMSS`；阅读弹层「专注 3 分钟」倒计时，结束/关闭自动停止 |
| v5.9.0 | 专注记录 | `addFocusRecord`；专注秒数按日累计，「我的」统计显示今日专注分钟 |
| v6.0.0 | 备份 v4 | `normalizeReminder`；导出/导入覆盖专注记录与每日提醒设置，旧备份兼容 |
| v6.1.0 | APK 自更新 | 启动时检查 GitHub Release 最新版本，下载 APK 并调起系统安装器，含未知来源授权引导 |
| v7.0.0 | 我的摘录 | `normalizeExcerpts` / `addExcerpt` / `removeExcerpt` / `filterExcerpts`；我的页摘录本面板 + 备份 v5 + Markdown 手账章节 |
| v7.1.0 | 打卡日历 | `buildCalendar` / `shiftMonth`；我的页按月打卡日历，已读高亮，可翻月与点日期阅读 |
| v7.2.0 | 配色皮肤 | 宣纸 / 青瓷 / 暖阳 / 靛蓝四套皮肤，`normalizeSkin` 持久化，首屏无闪烁 |
| v7.3.0 | 搜索操作符 | `is:fav / is:unread / is:read / is:note` 与关键词、标签、月份叠加过滤 |
| v7.4.0 | 备份 v6 | 备份携带主题 / 字号 / 皮肤设置，导入后自动应用；兼容旧备份 |
| v7.5.0 | 摘录存图 | 每条摘录可生成 1080px 暖纸风 PNG 卡片并下载分享 |
| v7.6.0 | 今日摘录 | `pickExcerpt`；今日页从摘录本按日期挑一条展示，可点「换一条」 |
| v7.7.0 | 复制今日 | `buildDayMarkdown`；今日页一键复制当天两条内容为 Markdown 手账片段 |
| v7.8.0 | 卡片存摘录 | 每张内容卡片新增「✂ 存摘录」，一键把原文与出处存入摘录本并去重 |
| v7.9.0 | 今日摘录增强 | 今日摘录卡片新增「复制」「存图」按钮 |
| v8.0.0 | 周回顾存图 | `shareWeeklyCard`；我的页本周回顾一键生成 1080px PNG 分享图 |
| v8.1.0 | 阅读器快捷键 | 阅读弹层内按 + / - 调整字号，与按钮状态同步 |
| v8.2.0 | 导入前确认 | 导入备份前展示条目摘要并确认，避免误操作 |
| v8.3.0 | 阅读进度 | 阅读弹层显示「篇数 / 总数 · 进度%」，随滚动更新 |
| v8.4.0 | 正文字体 | 阅读设置可切换宋体 / 黑体，选择持久保存 |
| v8.5.0 | 累计专注 | 我的统计新增累计专注分钟数卡片 |
| v8.6.0 | 待读提醒 | 今日页信息栏显示累计待读期数，仅在有未读时出现 |
| v8.7.0 | 继续上次阅读 | 今日页出现「继续上次阅读」按钮，回到上次打开的期数 |
| v8.8.0 | 笔记字数 | 今日随想保存状态显示已写字数（不含空白） |
| v9.0.0 | 备份字体 | 备份 schema 7 包含正文字体设置，导入时恢复 |

```bash
python -m pytest -q                       # 18 passed
node --test tests/frontend/core.test.mjs  # 45 passed
python generator/validate_data.py docs/data.json --archive docs/archive.json
node --check docs/core.js docs/app.js docs/sw.js
```

无头浏览器冒烟：加载首页后两张今日卡片正常渲染、无未捕获 JS 错误。
