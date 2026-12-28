#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每日一思的数据契约校验器（只依赖标准库）。

用法：
    python generator/validate_data.py docs/data.json
    python generator/validate_data.py docs/data.json --archive docs/archive.json
"""

from __future__ import annotations

import argparse
import datetime as _dt
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

SCHEMA_VERSION = 2
ALLOWED_MODES = {"live", "curated"}
ALLOWED_SOURCES = {"online", "mixed", "offline"}
BAD_MARKERS = ("加载失败", "undefined", "NaN", "<script", "javascript:")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _text(value, lo, hi):
    return isinstance(value, str) and lo <= len(value.strip()) <= hi


def _valid_date(value):
    if not isinstance(value, str) or not DATE_RE.match(value):
        return False
    try:
        _dt.date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _valid_timestamp(value):
    if not isinstance(value, str) or len(value.strip()) < 10:
        return False
    try:
        _dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return True
    except ValueError:
        return False


def _valid_url(value):
    if not value:
        return True
    try:
        parsed = urlparse(value)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except ValueError:
        return False


def _has_bad_marker(value):
    return any(marker in value for marker in BAD_MARKERS)


def validate_card(card, kind, where=""):
    """校验单张卡片；kind 为 psychology 或 mao。"""
    errors = []
    prefix = f"{where}.{kind}" if where else kind
    if not isinstance(card, dict):
        return [f"{prefix} 必须是对象"]

    if kind == "psychology":
        if not _text(card.get("title"), 2, 80):
            errors.append(f"{prefix}.title 长度应为 2~80")
        if not _text(card.get("content"), 8, 500):
            errors.append(f"{prefix}.content 长度应为 8~500")
        if card.get("plain_ai") is not True:
            # 精选库的 offline 卡片也允许，但字段必须是布尔值
            if not isinstance(card.get("plain_ai"), bool):
                errors.append(f"{prefix}.plain_ai 必须是布尔值")
    elif kind == "mao":
        if not _text(card.get("title"), 2, 80):
            errors.append(f"{prefix}.title 长度应为 2~80")
        if not _text(card.get("excerpt"), 4, 1200):
            errors.append(f"{prefix}.excerpt 长度应为 4~1200")
    else:
        return [f"{prefix}: 未知卡片类型"]

    for name, lo, hi in (("plain", 20, 3000), ("source", 2, 160), ("action", 4, 800), ("question", 4, 240)):
        if not _text(card.get(name), lo, hi):
            errors.append(f"{prefix}.{name} 长度应为 {lo}~{hi}")
    insight = card.get("insight", "")
    if not isinstance(insight, str) or len(insight) > 1600:
        errors.append(f"{prefix}.insight 必须是不超过 1600 字的字符串")
    if not _valid_url(card.get("source_url", "")):
        errors.append(f"{prefix}.source_url 必须是 http(s) 链接或空字符串")
    tags = card.get("tags")
    if not isinstance(tags, list) or not (1 <= len(tags) <= 8) or not all(_text(t, 1, 20) for t in tags):
        errors.append(f"{prefix}.tags 必须是 1~8 个非空短标签")
    if not isinstance(card.get("plain_ai"), bool):
        errors.append(f"{prefix}.plain_ai 必须是布尔值")

    for field in ("title", "content", "excerpt", "plain", "insight", "source", "action", "question"):
        value = card.get(field)
        if isinstance(value, str) and _has_bad_marker(value):
            errors.append(f"{prefix}.{field} 含有占位/脚本标记")
    return errors


def validate_entry(payload, where=""):
    """校验一份每日数据（也是 archive.json 的单个 entry）。"""
    errors = []
    prefix = where or "payload"
    if not isinstance(payload, dict):
        return [f"{prefix} 必须是对象"]
    if payload.get("schema_version") != SCHEMA_VERSION:
        errors.append(f"{prefix}.schema_version 必须为 {SCHEMA_VERSION}")
    if not _valid_date(payload.get("date")):
        errors.append(f"{prefix}.date 必须是合法的 YYYY-MM-DD 日期")
    if not _valid_timestamp(payload.get("generated_at")):
        errors.append(f"{prefix}.generated_at 必须是 ISO 时间")
    if payload.get("mode") not in ALLOWED_MODES:
        errors.append(f"{prefix}.mode 必须是 live 或 curated")
    if payload.get("source") not in ALLOWED_SOURCES:
        errors.append(f"{prefix}.source 必须是 online、mixed 或 offline")

    psy = payload.get("psychology")
    mao = payload.get("mao")
    errors.extend(validate_card(psy, "psychology", prefix))
    errors.extend(validate_card(mao, "mao", prefix))
    if isinstance(psy, dict) and isinstance(mao, dict):
        if psy.get("title") == mao.get("title"):
            errors.append(f"{prefix}: 两条栏目不能使用同一个标题")
        if "pools" in payload:
            errors.append(f"{prefix}: 对外数据不应再携带 pools 字段")
    return errors


validate_payload = validate_entry


def validate_archive(archive):
    errors = []
    if not isinstance(archive, dict):
        return ["archive 必须是对象"]
    if archive.get("schema_version") != SCHEMA_VERSION:
        errors.append(f"archive.schema_version 必须为 {SCHEMA_VERSION}")
    if not _valid_timestamp(archive.get("updated_at")):
        errors.append("archive.updated_at 必须是 ISO 时间")
    entries = archive.get("entries")
    if not isinstance(entries, list) or not entries:
        errors.append("archive.entries 必须是非空数组")
        return errors
    seen = set()
    dates = []
    for i, entry in enumerate(entries):
        errors.extend(validate_entry(entry, f"archive.entries[{i}]"))
        if isinstance(entry, dict):
            date = entry.get("date")
            if date in seen:
                errors.append(f"archive.entries[{i}] 日期重复: {date}")
            seen.add(date)
            if _valid_date(date):
                dates.append(date)
    if dates != sorted(dates):
        errors.append("archive.entries 必须按日期升序排列")
    if len(entries) > 400:
        errors.append("archive.entries 超过 400 条上限")
    return errors


def load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def main(argv=None):
    parser = argparse.ArgumentParser(description="校验每日一思 data.json / archive.json")
    parser.add_argument("data", help="data.json 路径")
    parser.add_argument("--archive", help="archive.json 路径（可选）")
    args = parser.parse_args(argv)

    errors = []
    try:
        payload = load_json(args.data)
    except (OSError, ValueError) as exc:
        print(f"[ERROR] 无法读取 {args.data}: {exc}")
        return 1
    errors.extend(validate_entry(payload))
    if args.archive:
        try:
            archive = load_json(args.archive)
        except (OSError, ValueError) as exc:
            errors.append(f"无法读取 {args.archive}: {exc}")
        else:
            errors.extend(validate_archive(archive))
    if errors:
        print(f"[ERROR] 校验失败，共 {len(errors)} 项：")
        for err in errors:
            print("  -", err)
        return 1
    print(f"[OK] 校验通过：{payload.get('date')}（{payload.get('source')}）")
    if args.archive:
        print(f"[OK] 归档校验通过：{len(archive.get('entries', []))} 天")
    return 0


if __name__ == "__main__":
    sys.exit(main())
