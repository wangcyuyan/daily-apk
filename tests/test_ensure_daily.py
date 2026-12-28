"""ensure_daily 离线回归：补齐缺口、live 回退 curated、data.json 对齐、线上校验轮询。"""

from __future__ import annotations

import datetime as dt
import json
import shutil
import sys
import uuid
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
GENERATOR_DIR = ROOT / "generator"
if str(GENERATOR_DIR) not in sys.path:
    sys.path.insert(0, str(GENERATOR_DIR))

import ensure_daily as ensure  # noqa: E402
import generate_daily as gen  # noqa: E402
from validate_data import validate_archive, validate_entry  # noqa: E402


@pytest.fixture
def work():
    root = ROOT / "tests" / "_work" / uuid.uuid4().hex
    root.mkdir(parents=True, exist_ok=True)
    try:
        yield root
    finally:
        shutil.rmtree(root, ignore_errors=True)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def seed(work, dates, *, mode="curated"):
    out = work / "docs" / "data.json"
    archive = work / "docs" / "archive.json"
    history = work / "generator" / "history.json"
    now = dt.datetime(2026, 12, 28, 9, 0, 0)
    for date_str in dates:
        gen.generate(date_str, mode, output=out, archive_path=archive, history_path=history, now=now)
    return out, archive, history


def test_ensure_backfills_recent_gap_and_aligns_data_json(work):
    out, archive, history = seed(work, ["2026-12-26", "2026-12-28"])
    # 模拟 data.json 停留在旧的一天
    old = read_json(archive)["entries"][0]
    out.write_text(json.dumps(old, ensure_ascii=False), encoding="utf-8")

    info = ensure.plan("2026-12-28", output=out, archive_path=archive, lookback=3)
    assert info["missing"] == ["2026-12-27"]
    assert info["refresh"] is True
    assert info["needed"] is True

    result = ensure.ensure("2026-12-28", "curated", output=out, archive_path=archive,
                           history_path=history, lookback=3, now=dt.datetime(2026, 12, 28, 9, 30, 0))
    assert [g["date"] for g in result["generated"]] == ["2026-12-27"]
    entries = read_json(archive)["entries"]
    assert [e["date"] for e in entries] == ["2026-12-26", "2026-12-27", "2026-12-28"]
    assert read_json(out)["date"] == "2026-12-28"
    assert result["refreshed"] is True
    assert result["entries"] == 3
    assert validate_entry(read_json(out)) == []
    assert validate_archive(read_json(archive)) == []
    hist_dates = [h["date"] for h in read_json(history)]
    assert hist_dates == ["2026-12-26", "2026-12-27", "2026-12-28"]


def test_plan_reports_nothing_to_do_when_complete(work):
    out, archive, _ = seed(work, ["2026-12-26", "2026-12-27", "2026-12-28"])
    info = ensure.plan("2026-12-28", output=out, archive_path=archive, lookback=3)
    assert info == {"date": "2026-12-28", "missing": [], "refresh": False, "needed": False}


def test_live_generation_failure_falls_back_to_curated(work, monkeypatch):
    out, archive, history = seed(work, ["2026-12-27"])
    calls = []
    real_generate = gen.generate

    def flaky(date_str, mode=None, **kwargs):
        calls.append((date_str, mode))
        if date_str == "2026-12-28" and mode != "curated":
            raise RuntimeError("LLM 服务不可用")
        return real_generate(date_str, mode, **kwargs)

    monkeypatch.setattr(gen, "generate", flaky)
    logs = []
    result = ensure.ensure("2026-12-28", "live", output=out, archive_path=archive,
                           history_path=history, lookback=2,
                           now=dt.datetime(2026, 12, 28, 10, 0, 0), log=logs.append)
    assert ("2026-12-28", "live") in calls
    assert ("2026-12-28", "curated") in calls
    assert result["generated"][0]["mode"] == "curated"
    stored = read_json(out)
    assert stored["date"] == "2026-12-28"
    assert stored["mode"] == "curated"
    assert any("回退" in line for line in logs)


def test_verify_live_polls_until_expected_date(work):
    payload = gen.generate("2026-12-28", "curated", output=work / "data.json",
                           archive_path=work / "arc.json", history_path=work / "hist.json")
    seen = []

    def fake_fetch(url):
        seen.append(url)
        if len(seen) < 3:
            return {"date": "2026-12-27"}
        return payload

    logs = []
    ok = ensure.verify_live("2026-12-28", url="https://example.test/data.json", timeout=5,
                            interval=0, fetch=fake_fetch, log=logs.append)
    assert ok is True
    assert len(seen) == 3
    assert "t=" in seen[0]
    assert any("已发布" in line for line in logs)


def test_verify_live_returns_false_on_timeout():
    calls = []

    def stale(url):
        calls.append(url)
        return {"date": "2026-12-27"}

    ok = ensure.verify_live("2026-12-28", url="https://example.test/data.json", timeout=0,
                            interval=0, fetch=stale, log=lambda *_: None)
    assert ok is False
    assert len(calls) == 1


def test_cli_check_writes_github_output(work):
    out, archive, history = seed(work, ["2026-12-27"])
    gh = work / "gh_output.txt"
    rc = ensure.main(["--check", "--date", "2026-12-28", "--lookback", "2",
                      "--output", str(out), "--archive", str(archive), "--history", str(history),
                      "--github-output", str(gh)])
    assert rc == 0
    text = gh.read_text(encoding="utf-8")
    assert "needed=true" in text
    assert "missing=2026-12-28" in text
    assert "date=2026-12-28" in text


def test_cli_ensure_returns_zero_and_aligns(work):
    out, archive, history = seed(work, ["2026-12-27"])
    rc = ensure.main(["--date", "2026-12-28", "--mode", "curated", "--lookback", "2",
                      "--output", str(out), "--archive", str(archive), "--history", str(history)])
    assert rc == 0
    assert read_json(out)["date"] == "2026-12-28"
    assert [e["date"] for e in read_json(archive)["entries"]] == ["2026-12-27", "2026-12-28"]
