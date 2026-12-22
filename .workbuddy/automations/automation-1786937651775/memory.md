# 每日心理哲学+毛选 卡片 (daily-apk) — 执行记录

## 最近一次执行
- 日期：2026-08-24
- 结果：✅ 成功
- 生成内容：心理哲学《情绪颗粒度》（LLM 实时生成）/ 毛选《没有调查，就没有发言权》（真实段落库，出自《反对本本主义》1930）
- source：offline（MODE=live 启动，心理哲学走 LLM 成功，但**毛选在线抓取失败**触发回退段落库 → 整体标记 offline）
- 提交：414675f "daily: 2026-08-24"（仅 docs/data.json，1 file changed, 12 insertions/12 deletions）
- 推送：成功（5ac4789..414675f -> main），已 set-upstream 跟踪 origin/main
- Pages：https://wangcyuyan.github.io/daily-apk/
- 备注：幂等护栏生效（今日无 daily 提交）；工作区本次干净，pull --rebase 正常执行且 Already up to date；上次执行为 08-21，08-22/08-23 无提交记录（机器未开或任务未触发），非报错。

## 注意事项
- **数据结构**：docs/data.json 顶层键为 `date / generated_at / mode / source / psychology / mao / pools`。毛选字段名是 **`mao`**（不是 `maoxuan`）；条目子键为 title / excerpt / plain / source / insight。校验内容时按此取值。
- **source 语义**：只要两条中任一条走了回退段落库，顶层 source 就是 offline。offline ≠ 失败，内置库是真实文库摘录，内容仍准确。近期毛选抓取失败率偏高，若持续 offline 可检查脚本内毛选抓取源是否失效。
- LLM 凭据由 generator/.env 提供（环境变量 LLM_API_KEY/BASE_URL/MODEL 本机仍缺失），脚本自动读取，故可走 live。
- **路径坑**：Git Bash 下 `C:\...` 反斜杠路径会被压掉导致命令找不到，托管 Python 必须写 `/c/Users/lenovo/.workbuddy/binaries/python/versions/3.13.12/python.exe`。
- 若工作区存在未暂存改动（如 apk-shell / build-apk.ps1 的 APK 构建工作），pull --rebase 会被阻断；本地领先 origin 时可跳过 pull，切勿动这些改动。
- 首次启用 Pages：仓库 Settings → Pages → Source 选 main 分支、目录 /docs。
- 强制重跑当天：先删掉该 daily 提交或改日期，否则幂等护栏会直接跳过。
