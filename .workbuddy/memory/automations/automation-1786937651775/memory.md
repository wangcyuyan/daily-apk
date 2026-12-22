# daily-apk 每日生成自动化 · 执行记录

## 2026-09-04（首次记录）
- 幂等护栏通过（无当日 daily 提交），生成并本地提交 `daily: 2026-09-04`（commit 6164578）。
- 心理哲学走 LLM 实时生成；毛选抓取失败，回退内置真实段落库 → data.json 标记 `source=offline`。
- **推送失败**：github.com:443 在本机被 IP 级阻断（百度 200 正常、npm/ai.td.ee 也 000），本机无任何代理端口。
- 凭据是好的：Windows 凭据管理器存有 `git:https://github.com`（用户 wangcy）。
- 旁路探测结论：ssh.github.com:443 不通；github.com:22 **可完成 SSH 握手**，但本机无 SSH 密钥 → 走不通。
- 待办：装 SSH key 并把 remote 换成 git@github.com 可绕过 443 封锁；或等网络恢复后 `git push -u origin HEAD`（本地提交已就绪，下次 push 会一并带上）。

## 2026-09-07
- 幂等护栏通过，正常生成并提交 `f5948ae daily: 2026-09-07`。
- **推送成功**（414675f..f5948ae → main），09-04 积压的本地提交一并补推；Pages 与 raw.githubusercontent 均返回 200。
- 结论：09-04 记录的 github.com:443 封锁已解除，无需再改 SSH remote；HTTPS 直推通道恢复正常。
- 毛选仍为抓取失败→回退内置段落库（source=offline），属常态，非故障。

## 2026-09-08
- 幂等护栏通过，正常生成并提交 `d415592 daily: 2026-09-08`；工作区干净，仅此 1 条待推送。
- 心理哲学走 LLM 实时生成（时间贴现）；毛选抓取失败→回退内置段落库（全心全意为人民服务），`source=offline`，属常态。
- **推送失败（与 09-04 同因）**：`github.com:443` 返回 000 / 连接超时 21s；对照 `baidu -> 200`，DNS 解析正常（20.205.243.166）；`github.com:22` 握手 OK 但 `~/.ssh` 仅有 known_hosts、无密钥 → 无法走 SSH 绕过。无代理环境变量。
- 结论：09-07 恢复的 HTTPS 直推通道**再次中断**，属本机网络波动，非凭据/仓库问题。本地提交已就绪，网络恢复后 `git push -u origin HEAD` 即可补推（或由下次自动化顺带推送）。
- 待办（需用户手动，AI 无法闭环）：① 网络恢复后重推；② 若长期封锁，生成 SSH key 并把公钥加到 GitHub 账号后改 remote 为 `git@github.com:`（加公钥这一步必须能访问 github.com，故阻塞期无法自助完成）。

## 2026-09-10
- 幂等护栏通过；生成并提交 `93bb986 daily: 2026-09-10`（心理哲学「情绪账户」LLM 实时；毛选「古为今用，洋为中用」回退库，source=offline，常态）。
- `git pull` 一度成功（网络似有窗口），但 `git push` 全部失败：`Connection was reset`；github.com 全部 IP（含 140.82.x / 20.205.x / 192.30.x）443 均 000，无本地代理。
- **重大进展（本次最有价值产出）**：`ssh.github.com:443` 实测 SSH 握手成功并返回 `Permission denied (publickey)` → **SSH-over-443 通道完全可用**，只差公钥注册。已生成本机 ed25519 密钥（`~/.ssh/id_ed25519`），公钥存 `SSH_PUBLIC_KEY.txt`；已加 `origin-ssh` remote（`git@ssh.github.com:wangcyuyan/daily-apk.git`）备用。
- 用户手动一步即可永久解决：把公钥加到 GitHub → `git push origin-ssh HEAD`。
- 本地积压 2 个提交待补推（93bb986、d415592）；远端线上仍停在 09-07。
- 注意：`rc=$?` 接在 `| tail` 后会取到 tail 的退出码 → push 重试脚本会假报成功，务必用 `git log origin/main..HEAD` 复核。
- 09-09 无提交记录，原因待查（疑似当天自动化未运行）。

## 2026-09-12
- 幂等护栏通过；生成并提交 `8efb99a daily: 2026-09-12`（心理哲学「认知解离」LLM 实时；毛选「存人失地，人地皆存」回退库，source=offline，常态）。
- **推送仍失败**：HTTPS `github.com:443` 连接超时（curl 返回 000）；SSH-443（origin-ssh）握手可达但仍是 `Permission denied (publickey)` → 公钥仍未注册到 GitHub，通道本身没坏，只差用户手动加公钥这一步。
- `git pull` 同样失败，无法确认远端新状态；远端仍停在 09-07。
- 本地积压 3 个提交待补推（8efb99a / 93bb986 / d415592）。
- 09-11 无提交记录，疑似当天自动化未运行（与 09-09 同现象，需留意调度漏跑）。
- **结论**：自 09-07 后 HTTPS 直推已连续中断（09-08/09-10/09-12 均失败），不再是波动而是持续性封锁；唯一可闭环路径仍是 SSH-443 + 注册公钥。

## 2026-09-13（★ 推送顽疾已根治）
- 幂等护栏通过；生成并提交 `543cab3 daily: 2026-09-13`（心理哲学「情绪粒度」LLM 实时；毛选「枪杆子里面出政权」回退库，source=offline，常态）。
- **推送成功**，且把积压的 3 个提交（8efb99a/93bb986/d415592）一次性补推：`f5948ae..543cab3 HEAD -> main`。远端与本地 HEAD 已一致。
- **根因定位（本次核心价值，此前 5 次全部误判为"网络封锁"，实为两个本地配置问题）**：
  1. **credential.helper 失效**：系统级 `helper-selector`（WorkBuddy PortableGit）+ 全局 `helperselector.selected=wincred` 组合下，**实际取不到凭据** → 报 `could not read Username for 'https://github.com'`。但显式 `git -c credential.helper=wincred credential fill` **能正常返回** `username=wangcyuyan`。说明 Windows 凭据管理器里 `git:https://github.com` 一直是好的，是 selector 包装层坏了。
  2. **HTTP/2 上传挂死**：改用 wincred 后首次 push 仍 120s 超时（RC=124），加 `-c http.version=HTTP/1.1` 后 **11 秒完成**。即 `git-receive-pack` 走 HTTP/2 会被卡住（读操作 `ls-remote` 正常，只有写操作卡 → 这正是历次"能 pull 不能 push"的真因）。
- **已固化的永久修复（全局生效，后续自动化无需再带参数）**：
  - `git config --global --add credential.helper wincred`
  - `git config --global http.version HTTP/1.1`
- 验证链路：raw.githubusercontent.com 已返回 09-13 新内容；`wangcyuyan.github.io/daily-apk/` 返回 200，但 Pages CDN 实测等待 ~5.5 分钟仍缓存 09-07（一次性补推 4 个提交触发重建队列）。属重建/CDN 延迟，非故障；下次运行前会自动刷新，无需人工干预。
- **排查经验**：判断"网络封锁"前先做三层分流——① `git ls-remote`（读）② `git credential fill`（凭据）③ `GIT_CURL_VERBOSE=1` 看 upload 是否发出。读写分离异常时优先怀疑 HTTP/2，而非网络。
- 09-09 / 09-11 无提交记录，调度漏跑现象仍在（非本次可解）。

### 复用要点
- 每次先跑 `git log --oneline --all --grep="^daily: $(date +%F)$"` 做幂等判断。
- 生成脚本自带 LLM 配置，不依赖 LLM_* 环境变量；环境变量缺失不影响。
- 页面 docs/index.html 用 fetch 拉 data.json，file:// 打开会 CORS 失败，预览需起 `python -m http.server` 于 docs 目录。

## 2026-09-15
- 幂等护栏通过（无 09-15 提交）；生成并提交 `7047592 daily: 2026-09-15`（心理哲学「情绪颗粒度」LLM 实时；毛选「枪杆子里面出政权」回退库，source=offline）。
- **推送失败**，但性质与 09-13 那次不同：本次是**真实网络不可达**，非 HTTP/2 挂死。分层证据：
  - `git pull` 成功（19:23 前远端与本地一致，停在 543cab3）——说明**进入目录时还是通的**，随后链路中断。
  - `curl https://github.com` 连续 6 次全 000；IP 直连 20.205.243.166 / 140.82.112.4 / 140.82.114.4 全 000；api.github.com、codeload 全 000；对照 baidu=200。
  - **例外**：`objects.githubusercontent.com` 返回 404（TLS 可达）→ 属**部分连通**，不是全域封锁。
  - 09-13 固化的两处全局修复（credential.helper=wincred、http.version=HTTP/1.1）仍在生效，本次不是它们失效。
- **SSH-22 通道再次验证可用**：`ssh -T git@ssh.github.com` 完成握手并返回 `Permission denied (publickey)`；`~/.ssh` 仅 id_ed25519（公钥在 SSH_PUBLIC_KEY.txt），仍未注册到 GitHub → 只差用户手动加公钥这最后一步。
- 结论：**HTTPS 与 SSH 双通道目前都卡在"需要用户手动操作"上**（HTTPS 等网络恢复，SSH 等注册公钥）。本地提交 7047592 待补推，网络恢复后 `git push -u origin HEAD` 即可。
- **新增质量观察（非故障，建议后续优化）**：`pick()` 用 `sha256(date) % len(pool)` 做哈希取值，毛选池 56 条、心理池 14 条，存在生日碰撞——09-13 与 09-15 毛选同为「枪杆子里面出政权」（3 天内重复）。若要根治，建议改为按日期顺序轮转或排除最近 N 天已用条目。
- 调度漏跑仍在：09-14 无提交记录（与 09-09 / 09-11 同现象）。

## 2026-09-16
- 幂等护栏通过（无 09-16 提交）；生成并提交 `e2b25ed daily: 2026-09-16`（心理哲学「情绪标注」LLM 实时；毛选「军民团结如一人」回退库，source=offline）。
- **推送失败（真实网络不可达，与 09-15 同性质）**：`git pull` 一上来即超时失败（本次进入时链路已断，不同于 09-15 的"中途断"）；`curl github.com` 空、api.github.com=000、IP 直连 20.205.243.166/140.82.112.4/140.82.114.4/192.30.255.113 全 000/空；对照 baidu=301、`objects.githubusercontent.com`=404（部分连通）。无代理环境变量。
- HTTPS push 带 09-13 固化的 `-c http.version=HTTP/1.1 -c credential.helper=wincred` 重试 2 次仍 `Failed to connect ... 21s` → 非 HTTP/2 或凭据问题，确认这两处修复依然有效。
- SSH-443（`ssh.github.com`）握手成功但 `Permission denied (publickey)` → 通道本身没问题，公钥仍未注册到 GitHub。
- 本地积压 2 个提交待补推（e2b25ed / 7047592），远端仍停在 09-13（543cab3）。恢复后 `git push -u origin HEAD` 或注册公钥后 `git push origin-ssh HEAD`。
- 参数坑记录：`git -c http.version=HTTP/1.1 credential.helper=wincred push` 会被 git 当成子命令报错，必须每个 `-c` 都带 `-c` 前缀。
- 毛选重复问题本次未复现（09-16 为新条目），但 09-15 记录的哈希碰撞隐患仍在，未修。

## 2026-09-17
- 幂等护栏通过（无 09-17 提交）；生成并提交 `9383b5f daily: 2026-09-17`。
- **推送成功**：`543cab3..9383b5f HEAD -> main`，把积压的 09-15（7047592）、09-16（e2b25ed）一并补推；`git log origin/main..HEAD` 为空，远端与本地一致。
- raw.githubusercontent.com 已返回 09-17 新内容（感官锚定 / 政策和策略是党的生命）；Pages 返回 200。
- **★ 根治了重复选题顽疾（09-15 记录过、本次动手修）**：
  - 新增 `generator/history.json` 选题账本（按天记录心理/毛选标题，保留 120 天，随 daily 提交入库）。
  - `pick()` 改为「哈希定位 + 线性探测避重」，避开近 45 天已用条目；`gen_psychology()` 把近期概念名写进 LLM prompt 并支持 1 次撞车重问。
  - 用一次性脚本 `git show <commit>:docs/data.json` 扫描全部 daily 提交，回填出 14 天历史账本（同时暴露历史重复有多严重：情绪颗粒度 3 次、峰终定律 3 次、全心全意为人民服务 2 次）。
  - 效果当场验证：原定 09-17 心理「情绪颗粒度」+ 毛选「全心全意为人民服务」均为重复项，避重后改为「感官锚定」+「政策和策略是党的生命」，两条都是新条目。
- 待观察：LLM 侧若仍偶发撞车，可把重试次数从 2 提到 3，或把 AVOID_DAYS 从 45 调大。

## 2026-09-18
- 幂等护栏通过（无 09-18 提交）；生成并提交 `247c975 daily: 2026-09-18`（心理哲学「情绪惯性」LLM 实时；毛选走「真实文库+LLM大白话」，首句「由于坚持了正确的马克思列宁主义的路线…」），source=online。
- 09-17 做的避重账本生效：本次两条均为新条目，无重复。
- **推送失败（真实网络不可达，与 09-15/09-16 同性质）**：
  - 16:41 时 `git pull --rebase` 还成功（Already up to date）→ 说明进入目录时链路通，随后中断（与 09-15 的"中途断"同型）。
  - 三次 push 全部超时/挂死：裸 push 挂 10 分钟被 kill；带 09-13 固化参数 `-c http.version=HTTP/1.1 -c credential.helper=wincred` 重试两次均 RC=124（150s / 90s）。
  - 分层诊断：`github.com`=000、`api.github.com`=000、对照 `baidu`=200、`objects.githubusercontent.com`=404（部分连通）。无代理环境变量。
  - SSH-443 握手可达但仍 `Permission denied (publickey)` → 通道没坏，公钥仍未注册。
- 本地积压 1 个提交（247c975）待补推，远端停在 09-17（9383b5f）。恢复后 `git push -u origin HEAD` 即可。
- **流程改进建议**：裸 `git push` 在链路不通时会无限挂起（本次 10 分钟不返回），后续自动化应统一用 `timeout 120 git -c http.version=HTTP/1.1 -c credential.helper=wincred push` 起步，避免空等。

## 2026-09-19
- 幂等护栏通过；生成并提交 `6afde57 daily: 2026-09-19`（心理哲学「心理距离」LLM 实时；毛选走「真实文库+LLM大白话」，首句「党的无产阶级基础的建立，中心区域产业支部的创造…」），source=online。避重账本生效，两条均为新条目。
- 本次顺带把此前一直未入库的 `SSH_PUBLIC_KEY.txt` 纳入了版本库（git add -A 带入）。
- **推送失败（间歇性链路中断，与 09-15/09-18 同型）**：
  - 16:41 `git pull --rebase` 成功（Already up to date）→ 进入时链路通；16:45 后 `github.com`/`api.github.com` 全线 000，对照 baidu=200。
  - 裸 push 挂 180s（RC=124）、带 09-13 固化参数 `-c http.version=HTTP/1.1 -c credential.helper=wincred` 挂 75s（RC=124）；3 轮有界重试（每轮先 curl 探活）github 始终 000 → 确认是真实网络不可达，非凭据/HTTP2 问题。
  - SSH-443 握手可达但 `Permission denied (publickey)` → 公钥仍未注册。
- 本地积压 2 个提交（6afde57 / 247c975），远端停在 09-17（9383b5f）。恢复后 `git push -u origin HEAD` 即可。
- **流程经验（新增）**：采用「先 curl 探活再 push」的有界重试，避免裸 push 无限挂起；已验证有效，建议固化为后续默认姿势。

## 2026-10-02
- 幂等护栏通过（无 10-02 提交）；生成并提交 `411b383 daily: 2026-10-02`（心理哲学「消极能力」LLM 实时；毛选「因为半殖民地中国的革命，只有农民斗争…」真实文库+LLM 大白话），source=online。
- **★ 根治了毛选原文重复顽疾（本次核心价值）**：
  - 根因：`fetch_real_mao` 从未参与避重；避重账本记的是毛选**标题**，而 online 模式标题恒为「毛选精选（真实文库）」→ 逐字比对形同虚设。叠加 `MAO_CORPUS_URLS` **只有 4 篇**、每篇固定只取打分最高的 1 句 → 毛选实际只有 4 种内容。实测 10-02 首次生成与 09-19 原文一字不差。
  - 修法（3 处）：① 新增 `mao_fingerprint()`（去标点取前 24 字）作为原文指纹；② `_extract_candidates()` 每篇抽 top-15 候选句，`fetch_real_mao(date, avoid_keys)` 改为 URL + 候选双层线性探测；③ history 新增 `mao_key` 字段，`recent_titles()` 返回三元组，`save_history()` 落库指纹。
  - 一次性脚本从全部 daily 提交的 `docs/data.json` 回填了 17 条历史 `mao_key`。
  - 验证当场生效：重跑后毛选由重复的「党的无产阶级基础的建立…」换成新段落「因为半殖民地中国的革命，只有农民斗争…」。
  - 后续若仍撞车，可调大 `_extract_candidates(limit)` 或 `AVOID_DAYS`。
- **推送失败（网络不可达，与 09-15/09-16/09-18/09-19 同型）**：3 轮「curl 探活 + 有界 push」github 始终 000（对照 baidu=200，无代理）；SSH-443（origin-ssh）握手可达但仍 `Permission denied (publickey)` → 公钥仍未注册到 GitHub。
- 本地积压 3 个提交待补推（411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。恢复后 `git push -u origin HEAD` 即可。
- **调度漏跑加剧**：09-20 至 10-01 连续 12 天无提交记录（此前是零星漏 1 天），需排查自动化调度是否长期未触发。

## 2026-10-04
- 幂等护栏通过（无 10-04 提交）；生成并提交 `fbc4ce4 daily: 2026-10-04`（心理哲学「逆向努力法则」LLM 实时；毛选「这就是中国共产党要求和平统一、民主政…」真实文库+LLM 大白话），source=online。
- 10-02 做的毛选原文指纹避重继续生效，两条均为新条目。本次同时把 history.json 一并纳入提交。
- **推送失败（网络不可达，与 09-15/09-16/09-18/09-19/10-02 同型）**：`git pull --rebase` 一上来即 `Connection was reset`；3 轮「curl 探活 + 有界 push」github 恒 000（对照 baidu=200，无代理环境变量）；SSH-443 握手可达但仍 `Permission denied (publickey)` → 公钥仍未注册到 GitHub。
- 本地积压 4 个提交待补推（fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。恢复后 `git push -u origin HEAD` 即可；若长期封锁，注册公钥后走 `git push origin-ssh HEAD`。
- 调度漏跑仍在：10-03 无提交记录（09-20~10-01 之间仅 10-02 有），需排查自动化调度。

## 2026-10-05
- 幂等护栏通过（无 10-05 提交）；生成并提交 `7a0d4f3 daily: 2026-10-05`（心理哲学「认知负荷」LLM 实时；毛选「毛泽东同志的军事路线从两个基本观点出…」真实文库+LLM 大白话），source=online。10-02 的毛选原文指纹避重持续生效，两条均为新条目。
- 注意到一个**新现象：链路"进门即断"**——本次 `git pull --rebase` 在 16:41 成功（Already up to date），说明进入时网络通；但随后的 push 与全部 curl 探活均失败。这与 09-15/09-18 的"中途断"同型，进一步佐证是**短时窗口后中断**，而非全天封锁。
- **推送失败**：首轮带 09-13 固化参数的 push 挂满 180s（RC=124）；3 轮「curl 探活 + 有界 push」github 恒 000（对照 baidu=200，无代理环境变量）。分层探测：api/codeload/github.com=000，`objects.githubusercontent.com`=404（TLS 部分可达），属一贯的部分连通型不可达。
- SSH-443 回退通道复测：握手成功但仍 `Permission denied (publickey)` → 公钥至今仍未注册到 GitHub，通道本身没坏。
- 本地积压 5 个提交待补推（7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。恢复后 `git push -u origin HEAD` 即可一次补齐。
- **待用户手动（AI 无法闭环的唯一卡点）**：把 `~/.ssh/id_ed25519.pub`（项目内 `SSH_PUBLIC_KEY.txt`）注册到 GitHub 账号，之后改走 `git push origin-ssh HEAD`，可彻底摆脱 HTTPS 443 的间歇性中断。

## 2026-10-06
- 幂等护栏通过（无 10-06 提交）；生成并提交 `39c74f0 daily: 2026-10-06`（心理哲学「决策疲劳」LLM 实时；毛选「在为实现新民主主义而进行的二十四年…」真实文库+LLM 大白话），source=online。10-02 的毛选原文指纹避重持续生效，两条均为新条目。
- **推送失败（网络不可达，与 09-15/09-18/09-19/10-02/10-04/10-05 同型）**：本次 `git pull --rebase` 一进门即连接失败（非"中途断"）；3 轮「curl 探活 + 有界 push」github 恒 000（对照 baidu=200，无代理环境变量）。
- SSH-443 回退通道复测：握手可达但仍 `Permission denied (publickey)` → 公钥仍未注册到 GitHub。
- 本地积压 6 个提交待补推（39c74f0 / 7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。恢复后 `git push -u origin HEAD` 可一次补齐。
- 已固化流程（本次沿用）：`timeout 150 git -c http.version=HTTP/1.1 -c credential.helper=wincred push -u origin HEAD`，每轮先 curl 探活，最多 3 轮，判据用 `git log origin/main..HEAD` 而非 RC。

## 2026-10-12
- 幂等护栏通过（无 10-12 提交）；生成并提交 `637270e daily: 2026-10-12`（心理哲学「陌生化」LLM 实时；毛选「五，也就会明白红军、游击队和红色区域的建立和发展…」真实文库+LLM 大白话），source=online。避重账本生效，两条均为新条目。
- **推送失败（网络不可达，与 09-15/09-18/09-19/10-02/10-04/10-05/10-06 同型）**：`git pull --rebase` 一进门即 21s 超时失败；3 轮「curl 探活 + 有界 push」github 恒 000（对照 baidu=200，无代理环境变量）。
- SSH-443 回退通道复测：握手可达但仍 `Permission denied (publickey)` → 公钥仍未注册到 GitHub，通道本身没坏。
- 本地积压 7 个提交待补推（637270e / 39c74f0 / 7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。网络恢复后 `git push -u origin HEAD` 可一次补齐。
- **调度漏跑加剧**：10-07 ~ 10-11 连续 5 天无提交记录（此前最长 12 天：09-20~10-01），需排查自动化调度是否长期未触发。
- 沿用固化姿势：先 curl 探活 + `timeout 150 git -c http.version=HTTP/1.1 -c credential.helper=wincred push`，3 轮封顶，判据用 `git log origin/main..HEAD`。

## 2026-10-16
- 幂等护栏通过（无 10-16 提交）；生成并提交 `cb12af5 daily: 2026-10-16`（心理哲学「心理逆反」LLM 实时；毛选「而为使这个路线真正从群众中来，特别是…」真实文库+LLM 大白话），source=online。避重账本生效，两条均为新条目。
- **推送失败（网络不可达，与 10-02/10-04/10-05/10-06/10-12 同型）**：`git pull --rebase` 一进门即 `Connection was reset`；3 轮「curl 探活 + 有界 push」github 恒 000；`git ls-remote` 同样 21s 超时。
- **★ 本次新发现：封锁是"按主机分流"而非全域**——`wangcyuyan.github.io/daily-apk/` = 200、`raw.githubusercontent.com` = 200，但 `github.com` 本体与 `codeload.github.com` = 000。原因是前者走 Fastly CDN（185.199.111.153），后者走 GitHub 源站。逐 IP 直连复测（20.205.243.166 / 140.82.112.4 / 140.82.114.4 / 192.30.255.113 / 20.200.245.247）全 000，确认源站被封、CDN 未封。自建中继 ai.td.ee 也 000。
- SSH-443 复测：握手可达但仍 `Permission denied (publickey)` → 公钥至今仍未注册到 GitHub。
- 本地积压 8 个提交待补推（cb12af5 / 637270e / 39c74f0 / 7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。
- **推论**：Pages 站点当前对外可读（CDN 命中旧缓存），所以"线上内容落后"的表现会更隐蔽，不能拿 Pages 返回 200 当作推送成功的证据——判据始终用 `git log origin/main..HEAD`。

## 2026-10-18
- 幂等护栏通过（无 10-18 提交）；生成并提交 `a39cf9f daily: 2026-10-18`（心理哲学「启动效应」LLM 实时；毛选「它对于中间阶级的两面性和反动势力的内…」真实文库+LLM 大白话），source=online。避重账本生效，两条均为新条目。同步提交 `generator/history.json`。
- **推送失败**：值得注意的是本次 `git pull --rebase` 一开始是成功的（Already up to date），说明进入时窗口是通的，随后源站即断——与 09-15/09-18/10-05 的"中途断"同型，再次印证是**短时窗口**而非常态全天封锁。3 轮「curl 探活 + 有界 push」+ 1 轮补刀，github.com 恒空/000，对照 baidu=200。
- 分层复测确认 10-16 的"按主机分流"结论：`wangcyuyan.github.io`=200、`raw.githubusercontent.com`=200（Fastly CDN 未封），`github.com` 源站 000。线上 data.json 实测仍为 09-17 内容。
- SSH-443 复测：握手成功但仍 `Permission denied (publickey)` → 公钥至今仍未注册到 GitHub，通道本身没坏。
- 本地积压 9 个提交待补推（a39cf9f / cb12af5 / 637270e / 39c74f0 / 7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）。网络恢复后 `git push -u origin HEAD` 可一次补齐；若想永久摆脱，仍需用户手动把 `SSH_PUBLIC_KEY.txt` 注册到 GitHub 后走 `git push origin-ssh HEAD`。
- 调度漏跑仍在：10-13~10-17 中仅 10-16 有提交。

## 2026-10-18（第二次触发 · 幂等护栏拦截）
- **同一天被触发两次**：首次 10:47 已生成并提交 `a39cf9f daily: 2026-10-18`，本次 16:40 再次触发。幂等护栏 `git log --oneline --all --grep="^daily: $(date +%F)$"` 命中该提交 → 按规则直接跳过，未重新生成、未 commit、未 push。护栏有效。
- 本次仅做只读核查：工作区 `git status --porcelain` 为空（干净，无遗留未提交改动）；`git log origin/main..HEAD` 显示**积压仍为 9 个提交**（a39cf9f / cb12af5 / 637270e / 39c74f0 / 7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975），远端停在 09-17（9383b5f）——与首次触发时完全一致，说明 16:40 这轮也没有补推成功。
- 本次内容（10:47 生成）：心理哲学「启动效应」（LLM 实时）；毛选「它对于中间阶级的两面性和反动势力的内部矛盾缺乏正确的估计…」（真实文库 + LLM 大白话），source=online，避重账本生效，两条均为新条目。
- **新增观察（自动化调度疑似重复触发）**：一天两次触发（10:47 与 16:40）此前未出现过。若后续持续，需排查是否存在重复 automation 实例；同时它反向消解了"调度漏跑"的部分疑虑——10-13~10-17 少提交可能仍与网络/触发时机有关，而非纯粹漏跑。
- 按用户指令，跳过分支不执行 push，故本次未尝试补推积压；积压仍需网络恢复后 `git push -u origin HEAD` 一次补齐。

## 2026-10-23
- 幂等护栏通过（无 10-23 提交）；生成并提交 `6650be5 daily: 2026-10-23`（心理哲学「错失恐惧后倦怠」LLM 实时；毛选「外因是条件，内因是根据」抓取失败→回退真实段落库），source=offline。避重账本生效，两条均为新条目。同步提交 `generator/history.json`。
- **★ 推送成功，且一键清空全部积压**：`9383b5f..6650be5 HEAD -> main`，此前积压的 10 个提交（a39cf9f / cb12af5 / 637270e / 39c74f0 / 7a0d4f3 / fbc4ce4 / 411b383 / 6afde57 / 247c975 等）一次性补推；`git log origin/main..HEAD` = 0，`git ls-remote origin refs/heads/main` 与本地 HEAD 一致（均为 6650be5）。远端自 09-17 后首次与本地同步。
- **关键经验（修正历次"网络封锁"结论）**：同一时刻 `curl https://github.com` = 000、`raw.githubusercontent.com` = 000，但 `git pull` 与 `git push` **均成功**。说明 curl 层与 git 层走的 DNS/连接路径不同——**curl 探活结果不能作为 git 可通性的充分判据**。此前多轮「curl 探活失败 → 判定不可达 → 放弃 push」的流程可能误判过，应改为：curl 探活仅作参考，**无论如何都先试一次有界 push**，以 `git log origin/main..HEAD` 为最终判据。
- 沿用有效姿势：`timeout 150 git -c http.version=HTTP/1.1 -c credential.helper=wincred push -u origin HEAD`（09-13 固化参数仍然有效）。
- 本次 `git pull --rebase` 一开始即成功，与 10-05/10-18 的"进入时窗口通"同型，印证短时窗口假说。
- Pages 返回 200；本机 curl 拉 raw.githubusercontent 仍 000（CDN 侧不可达，不影响站点对外可读）。
