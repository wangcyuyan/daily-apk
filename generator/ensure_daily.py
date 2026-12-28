#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每日内容兜底编排：补齐缺失日期 → 让 data.json 指向目标日期 → 校验 → 线上发布校验。

设计目标（保证「每天正确更新」）：
1. 今天的数据缺失或损坏 → 生成（live 失败自动回退 curated）。
2. 最近 N 天有漏掉的日子（Actions 延迟/宕机/手动改坏）→ 自动补生成，历史不断档。
3. data.json 与 archive 中目标日期不一致 → 以 archive 为准修复。
4. 写盘前全部校验通过；任何失败都以非零退出，写清原因。
5. `--verify-live` 轮询线上 data.json，确认目标日期已真正发布。

用法：
    python generator/ensure_daily.py --check --date 2026-12-28
    python generator/ensure_daily.py --date 2026-12-28 --mode curated
    python generator/ensure_daily.py --verify-live --date 2026-12-28
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
import time
import urllib.request

import generate_daily as gen
from validate_data import validate_archive, validate_entry

DEFAULT_LIVE_URL = "https://wangcyuyan.github.io/daily-apk/data.json"


def _read_json(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _archive_entries(archive_path):
    data = _read_json(archive_path)
    if not isinstance(data, dict):
        return []
    entries = data.get("entries")
    return entries if isinstance(entries, list) else []


def plan(date_str, *, output=None, archive_path=None, lookback=7, backfill=True):
    """计算目标日期需要做的工作，不写任何文件。

    返回 dict：date / missing（待补日期）/ refresh（data.json 是否需与 archive 对齐）/ needed。
    """
    output = output or gen.OUTPUT
    archive_path = archive_path or gen.ARCHIVE
    target = datetime.date.fromisoformat(date_str)

    existing = {}
    for entry in _archive_entries(archive_path):
        if isinstance(entry, dict) and not validate_entry(entry) and entry.get("date"):
            existing[entry["date"]] = entry

    if backfill and lookback > 1:
        start = target - datetime.timedelta(days=lookback - 1)
        window = [(start + datetime.timedelta(days=i)).isoformat() for i in range(lookback)]
    else:
        window = [date_str]

    missing = [day for day in window if day not in existing]
    desired = existing.get(date_str)
    current = _read_json(output)
    refresh = desired is not None and current != desired
    return {"date": date_str, "missing": missing, "refresh": refresh, "needed": bool(missing) or refresh}


def ensure(date_str, mode="live", *, output=None, archive_path=None, history_path=None,
           lookback=7, backfill=True, now=None, log=print):
    """补齐缺失日期并保证 data.json 显示目标日期内容；全部校验通过才返回。

    目标日期用传入的 mode（失败自动回退 curated）；补往期缺口一律用 curated（快、确定、不依赖外部服务）。
    """
    output = output or gen.OUTPUT
    archive_path = archive_path or gen.ARCHIVE
    history_path = history_path or gen.HISTORY
    now = now or datetime.datetime.now().replace(microsecond=0)

    todo = plan(date_str, output=output, archive_path=archive_path,
                lookback=lookback, backfill=backfill)
    scratch = os.path.join(os.path.dirname(os.path.abspath(output)), ".backfill-data.json")
    generated = []
    try:
        for day in todo["missing"]:
            day_mode = mode if day == date_str else "curated"
            out_for_day = output if day == date_str else scratch
            try:
                payload = gen.generate(day, day_mode, output=out_for_day, archive_path=archive_path,
                                       history_path=history_path, now=now)
                used = day_mode
            except Exception as first:  # noqa: BLE001 - live 失败回退 curated 是设计行为
                if day_mode == "curated":
                    raise
                log(f"[回退] {day} {day_mode} 生成失败（{first}）；改用 curated 重试")
                payload = gen.generate(day, "curated", output=out_for_day, archive_path=archive_path,
                                       history_path=history_path, now=now)
                used = "curated"
            generated.append({"date": day, "mode": used,
                              "psychology": payload["psychology"]["title"],
                              "mao": payload["mao"]["title"]})
            log(f"[补齐] {day}（{used}）{payload['psychology']['title']} / {payload['mao']['title']}")
    finally:
        if os.path.exists(scratch):
            try:
                os.remove(scratch)
            except OSError:
                pass

    entries = _archive_entries(archive_path)
    target = next((e for e in entries if isinstance(e, dict) and e.get("date") == date_str), None)
    if target is None:
        raise RuntimeError(f"归档中找不到目标日期 {date_str} 的内容")

    refreshed = False
    if _read_json(output) != target:
        gen._atomic_write_json(output, target)
        refreshed = True

    errors = list(validate_entry(_read_json(output))) + list(validate_archive(_read_json(archive_path) or {}))
    if errors:
        raise RuntimeError("校验失败：" + "；".join(errors))

    return {"date": date_str, "generated": generated, "refreshed": refreshed,
            "entries": len(entries), "missing": todo["missing"]}


def _fetch_json(url, timeout=15):
    req = urllib.request.Request(url, headers={
        "User-Agent": "daily-apk-verify/1.0",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache",
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def verify_live(expected_date, *, url=None, timeout=420, interval=10, fetch=None, log=print):
    """轮询线上 data.json，直到日期等于 expected_date 且通过校验；超时返回 False。"""
    url = url or DEFAULT_LIVE_URL
    fetch = fetch or _fetch_json
    deadline = time.monotonic() + max(0, timeout)
    attempt = 0
    last = "尚未获取到线上数据"
    while True:
        attempt += 1
        sep = "&" if "?" in url else "?"
        try:
            live = fetch(f"{url}{sep}t={int(time.time() * 1000)}")
            errors = validate_entry(live) if isinstance(live, dict) else ["线上数据不是对象"]
            if errors:
                last = "线上数据未通过校验：" + "；".join(errors[:3])
            elif live.get("date") != expected_date:
                last = f"线上日期仍为 {live.get('date')}，等待 {expected_date}"
            else:
                log(f"[线上] 已发布 {expected_date}（第 {attempt} 次检查）")
                return True
        except Exception as exc:  # noqa: BLE001 - 页面未部署完成/网络瞬断都继续轮询
            last = f"读取失败：{exc}"
        if time.monotonic() >= deadline:
            log(f"[线上] 校验超时 {timeout}s：{last}")
            return False
        log(f"[线上] {last}；{interval}s 后重试")
        time.sleep(interval)


def main(argv=None):
    parser = argparse.ArgumentParser(description="每日内容兜底：补齐缺失日期 + 校验发布")
    parser.add_argument("--date", help="目标日期 YYYY-MM-DD（默认北京时间今天）")
    parser.add_argument("--mode", choices=("live", "curated"),
                        help="目标日期生成模式（默认 GEN_MODE 或 live）")
    parser.add_argument("--lookback", type=int, default=7, help="缺失补齐窗口天数（默认 7）")
    parser.add_argument("--no-backfill", action="store_true", help="只保证目标日期，不补往期缺口")
    parser.add_argument("--check", action="store_true", help="只检查是否需要处理，不写文件")
    parser.add_argument("--verify-live", action="store_true", help="轮询线上 data.json 是否已发布目标日期")
    parser.add_argument("--live-url", help="线上 data.json 地址")
    parser.add_argument("--live-timeout", type=int, default=420, help="线上校验超时秒数（默认 420）")
    parser.add_argument("--live-interval", type=int, default=10, help="线上校验轮询间隔秒数（默认 10）")
    parser.add_argument("--github-output", help="把 needed/date/missing 写入该文件（$GITHUB_OUTPUT）")
    parser.add_argument("--output", help="data.json 路径（默认 docs/data.json）")
    parser.add_argument("--archive", help="archive.json 路径（默认 docs/archive.json）")
    parser.add_argument("--history", help="history.json 路径（默认 generator/history.json）")
    args = parser.parse_args(argv)

    date_str = args.date or gen.beijing_today().isoformat()
    try:
        datetime.date.fromisoformat(date_str)
    except ValueError:
        print(f"[ERROR] 日期格式错误（需要 YYYY-MM-DD）：{date_str}", file=sys.stderr)
        return 2

    if args.verify_live:
        ok = verify_live(date_str, url=args.live_url, timeout=args.live_timeout,
                         interval=args.live_interval)
        return 0 if ok else 1

    backfill = not args.no_backfill
    lookback = max(1, args.lookback)

    if args.check:
        info = plan(date_str, output=args.output, archive_path=args.archive,
                    lookback=lookback, backfill=backfill)
        print(f"[检查] 目标={date_str} 缺失={','.join(info['missing']) or '无'} "
              f"refresh={info['refresh']} needed={info['needed']}")
        if args.github_output:
            with open(args.github_output, "a", encoding="utf-8") as fh:
                fh.write(f"needed={'true' if info['needed'] else 'false'}\n")
                fh.write(f"date={date_str}\n")
                fh.write(f"missing={','.join(info['missing'])}\n")
                fh.write(f"refresh={'true' if info['refresh'] else 'false'}\n")
        return 0

    try:
        result = ensure(date_str, args.mode or gen.MODE, output=args.output,
                        archive_path=args.archive, history_path=args.history,
                        lookback=lookback, backfill=backfill)
    except Exception as exc:  # noqa: BLE001 - CLI 层汇总错误并非零退出
        print(f"[ERROR] 每日内容兜底失败：{exc}", file=sys.stderr)
        return 1
    print(f"[OK] 目标 {result['date']}：本次补齐 {len(result['generated'])} 天（"
          f"{','.join(g['date'] for g in result['generated']) or '无'}），"
          f"归档共 {result['entries']} 天，data.json 已对齐={result['refreshed']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
