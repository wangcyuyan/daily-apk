"""生成端离线回归测试：不联网、不需要 LLM 密钥。"""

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

import generate_daily as gen  # noqa: E402
from validate_data import validate_archive, validate_entry  # noqa: E402


@pytest.fixture
def work():
    """工作区内的临时目录：绕开部分 Windows 环境下 pytest tmp_path 的 ACL 限制。"""
    root = ROOT / "tests" / "_work" / uuid.uuid4().hex
    root.mkdir(parents=True, exist_ok=True)
    try:
        yield root
    finally:
        shutil.rmtree(root, ignore_errors=True)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def test_offline_generation_produces_valid_payload_and_archive(work):
    out = work / "docs" / "data.json"
    archive = work / "docs" / "archive.json"
    history = work / "generator" / "history.json"

    payload = gen.generate("2026-12-21", "curated", output=out, archive_path=archive,
                           history_path=history, now=dt.datetime(2026, 12, 21, 7, 30, 0))

    stored = read_json(out)
    assert stored == payload
    assert stored["schema_version"] == 2
    assert stored["date"] == "2026-12-21"
    assert stored["source"] == "offline"
    assert stored["mode"] == "curated"
    assert "pools" not in stored
    assert validate_entry(stored) == []
    for kind in ("psychology", "mao"):
        card = stored[kind]
        assert card["action"] and card["question"]
        assert card["tags"] and isinstance(card["plain_ai"], bool)
        assert card["plain"] and not card["plain"].startswith("大白话")
        assert len(card["plain"]) >= 20
    assert validate_archive(read_json(archive)) == []
    assert len(read_json(archive)["entries"]) == 1
    assert read_json(history)[0]["date"] == "2026-12-21"


def test_generation_is_deterministic_for_same_date(work):
    kwargs = dict(mode="curated", history_path=work / "history.json",
                  now=dt.datetime(2026, 12, 21, 7, 30, 0))
    first = gen.generate("2026-12-21", output=work / "a.json",
                         archive_path=work / "a-archive.json", **kwargs)
    second = gen.generate("2026-12-21", output=work / "b.json",
                          archive_path=work / "b-archive.json", **kwargs)
    assert first == second


def test_archive_upserts_and_migrates_existing_data(work):
    out = work / "docs" / "data.json"
    archive = work / "docs" / "archive.json"
    history = work / "generator" / "history.json"
    out.parent.mkdir(parents=True)
    # 模拟仓库里已有的旧版 data.json
    old = {
        "date": "2026-10-23",
        "generated_at": "2026-10-23T17:28:57",
        "mode": "live",
        "source": "offline",
        "psychology": {"title": "错失恐惧后倦怠", "content": "因长期害怕错过信息而持续在线，最终对一切推送都感到麻木和厌烦。",
                       "plain": "你有没有过这种状态：手机一响就紧张，刷朋友圈怕漏掉什么，结果刷了半天全是广告和别人的生活，越刷越累。",
                       "insight": "今天试试把手机所有非必要通知关掉两小时，主动告诉一两个朋友有事打电话。", "source": "LLM 实时生成"},
        "mao": {"title": "外因是条件，内因是根据", "excerpt": "外因是变化的条件，内因是变化的根据，外因通过内因而起作用。",
                "plain": "环境、机遇这些外部因素只是条件，真正决定你变成什么样的是你自己，先把自个儿这块料炼硬。",
                "source": "《矛盾论》（1937）", "insight": ""},
        "pools": {"psychology": [], "mao": []},
    }
    out.write_text(json.dumps(old, ensure_ascii=False), encoding="utf-8")

    gen.generate("2026-12-21", "curated", output=out, archive_path=archive, history_path=history)
    entries = read_json(archive)["entries"]
    assert [e["date"] for e in entries] == ["2026-10-23", "2026-12-21"]
    old_entry = entries[0]
    assert old_entry["schema_version"] == 2
    assert old_entry["psychology"]["action"].startswith("今天试试把手机")
    # 旧数据迁移不夸大 AI 标识
    assert old_entry["psychology"]["plain_ai"] is False
    assert validate_archive(read_json(archive)) == []

    # 同日重跑只替换、不重复
    gen.generate("2026-12-21", "curated", output=out, archive_path=archive, history_path=history)
    entries = read_json(archive)["entries"]
    assert [e["date"] for e in entries] == ["2026-10-23", "2026-12-21"]


def test_invalid_generated_payload_does_not_overwrite_existing_files(work, monkeypatch):
    out = work / "docs" / "data.json"
    archive = work / "docs" / "archive.json"
    history = work / "generator" / "history.json"
    old = gen.generate("2026-12-20", "curated", output=out, archive_path=archive, history_path=history)
    before_out = out.read_text(encoding="utf-8")
    before_archive = archive.read_text(encoding="utf-8")

    def broken_pick(pool, date_str, avoid=None):
        card = dict(pool[0])
        card["plain"] = ""
        return card

    monkeypatch.setattr(gen, "pick", broken_pick)
    with pytest.raises(ValueError, match="未通过校验"):
        gen.generate("2026-12-21", "curated", output=out, archive_path=archive, history_path=history)
    assert out.read_text(encoding="utf-8") == before_out
    assert archive.read_text(encoding="utf-8") == before_archive
    assert read_json(out) == old


def test_online_psychology_falls_back_without_llm_key(work, monkeypatch):
    monkeypatch.setattr(gen, "LLM_API_KEY", "")
    monkeypatch.setattr(gen, "fetch_real_mao", lambda *a, **k: None)
    out = work / "data.json"
    archive = work / "archive.json"
    history = work / "history.json"
    payload = gen.generate("2026-12-21", "live", output=out, archive_path=archive, history_path=history)
    assert payload["source"] == "offline"
    assert payload["mode"] == "live"
    assert validate_entry(payload) == []


def test_online_psychology_with_fake_llm_and_partial_source(work, monkeypatch):
    def fake_call(system, user):
        return ("概念名：测试概念\n一句话解释：这是一句用于测试的一句话解释。\n"
                "大白话：这是用于测试的大白话解释，长度足够通过校验，并且能展示今日一用和思考题。\n"
                "今日一用：今天做一件五分钟的小事并记录感受。\n思考题：今天你在哪一刻注意到了它？\n出处：测试")

    monkeypatch.setattr(gen, "LLM_API_KEY", "test-key")
    monkeypatch.setattr(gen, "call_llm", fake_call)
    monkeypatch.setattr(gen, "fetch_real_mao", lambda *a, **k: None)
    payload = gen.generate("2026-12-21", "live", output=work / "data.json",
                           archive_path=work / "archive.json", history_path=work / "history.json")
    assert payload["source"] == "mixed"
    assert payload["psychology"]["plain_ai"] is True
    assert payload["psychology"]["action"] == "今天做一件五分钟的小事并记录感受。"
    assert payload["psychology"]["question"] == "今天你在哪一刻注意到了它？"
    assert payload["mao"]["plain_ai"] is False
    assert validate_entry(payload) == []


def test_recent_titles_avoids_repeats_within_window():
    history = [{"date": "2026-12-20", "psychology": "心流（Flow）", "mao": "实践出真知"}]
    psy, mao, _ = gen.recent_titles(history, "2026-12-21")
    assert gen.norm_title("心流（Flow）") in psy
    assert "实践出真知" in mao
    card = gen.pick(gen.PSYCHOLOGY_POOL, "2026-12-21", psy)
    assert card["title"] != "心流（Flow）"


def test_recent_titles_window_is_180_days_bidirectional():
    history = [
        {"date": "2026-06-24", "psychology": "甲", "mao": "A"},   # 180 天前 -> 在窗口内
        {"date": "2026-06-23", "psychology": "乙", "mao": "B"},   # 181 天前 -> 窗口外
        {"date": "2026-12-21", "psychology": "丙", "mao": "C"},   # 同日 -> 窗口外
        {"date": "2027-06-19", "psychology": "丁", "mao": "D"},   # 180 天后 -> 窗口内
        {"date": "2027-06-20", "psychology": "戊", "mao": "E"},   # 181 天后 -> 窗口外
    ]
    psy, mao, _ = gen.recent_titles(history, "2026-12-21")
    assert {"甲", "丁"} <= psy and not ({"乙", "丙", "戊"} & psy)
    assert {"a", "d"} <= mao and not ({"b", "c", "e"} & mao)


def test_archive_titles_are_used_for_dedupe(work):
    out, archive, history = work / "data.json", work / "archive.json", work / "history.json"
    first = gen.generate("2026-12-20", "curated", output=out, archive_path=archive,
                         history_path=history, now=dt.datetime(2026, 12, 20, 7, 0, 0))
    history.write_text("[]", encoding="utf-8")  # 即使账本丢了，归档也必须挡住重复
    second = gen.generate("2026-12-21", "curated", output=out, archive_path=archive,
                          history_path=history, now=dt.datetime(2026, 12, 21, 7, 0, 0))
    assert second["psychology"]["title"] != first["psychology"]["title"]
    assert second["mao"]["title"] != first["mao"]["title"]
    assert second["mao"]["excerpt"] != first["mao"]["excerpt"]


def test_pick_raises_when_pool_exhausted():
    pool = [{"title": "甲"}, {"title": "乙"}]
    with pytest.raises(RuntimeError):
        gen.pick(pool, "2026-12-21", {"甲", "乙"})


def test_duplicate_errors_catch_existing_archive_titles():
    payload = {
        "psychology": {"title": "心流（Flow）"},
        "mao": {"title": "愚公移山", "excerpt": "愚公移山，人定胜天，这句话说得很实在。"},
    }
    a_psy, a_mao, a_keys = gen.archive_titles([{**payload, "date": "2026-12-20"}], "2026-12-21")
    errs = gen._duplicate_errors(payload, a_psy, a_mao, a_keys)
    assert any("心理标题" in e for e in errs)
    assert any("毛选标题" in e for e in errs)
    assert any("毛选原文" in e for e in errs)


def test_validator_rejects_duplicate_titles_within_180_days(work):
    payload = gen.generate("2026-12-21", "curated", output=work / "d.json",
                           archive_path=work / "a.json", history_path=work / "h.json")
    p2 = json.loads(json.dumps(payload, ensure_ascii=False))
    p2["date"] = "2026-12-22"
    archive = {"schema_version": 2, "updated_at": payload["generated_at"],
               "entries": [payload, p2]}
    errors = validate_archive(archive)
    assert any("重复" in e and "2026-12-21" in e and "2026-12-22" in e for e in errors)


def test_validator_allows_same_title_after_180_days(work):
    payload = gen.generate("2026-12-21", "curated", output=work / "d.json",
                           archive_path=work / "a.json", history_path=work / "h.json")
    old = json.loads(json.dumps(payload, ensure_ascii=False))
    old["date"] = "2026-01-01"
    archive = {"schema_version": 2, "updated_at": payload["generated_at"],
               "entries": [old, payload]}
    errors = validate_archive(archive)
    assert not any("重复" in e for e in errors)


def test_validator_rejects_bad_payload(work):
    assert validate_entry({})
    payload = gen.generate("2026-12-21", "curated", output=work / "data.json",
                           archive_path=work / "archive.json", history_path=work / "history.json")
    bad = json.loads(json.dumps(payload, ensure_ascii=False))
    bad["schema_version"] = 1
    assert any("schema_version" in e for e in validate_entry(bad))
    bad = json.loads(json.dumps(payload, ensure_ascii=False))
    bad["psychology"]["plain"] = "加载失败"
    assert validate_entry(bad)
    bad = json.loads(json.dumps(payload, ensure_ascii=False))
    del bad["mao"]["action"]
    assert any("action" in e for e in validate_entry(bad))


def test_dry_run_and_stdout_do_not_write_files(work, capsys):
    out, archive, history = work / "data.json", work / "archive.json", work / "history.json"
    now = dt.datetime(2026, 12, 21, 7, 30, 0)
    payload = gen.generate("2026-12-21", "curated", output=out, archive_path=archive,
                           history_path=history, dry_run=True, now=now)
    assert not out.exists() and not archive.exists() and not history.exists()
    assert "dry-run" in capsys.readouterr().out
    assert payload["date"] == "2026-12-21"

    printed = gen.generate("2026-12-21", "curated", output=out, archive_path=archive,
                           history_path=history, stdout_mode=True, now=now)
    assert json.loads(capsys.readouterr().out) == printed
    assert not out.exists() and not archive.exists() and not history.exists()


def test_validator_rejects_unsorted_archive(work):
    payload = gen.generate("2026-12-21", "curated", output=work / "data.json",
                           archive_path=work / "archive.json", history_path=work / "history.json")
    archive = {
        "schema_version": 2,
        "updated_at": payload["generated_at"],
        "entries": [dict(payload, date="2026-12-22"), dict(payload, date="2026-12-20")],
    }
    errors = validate_archive(archive)
    assert any("升序" in e for e in errors)


def test_psychology_pool_has_unique_titles_and_valid_cards():
    titles = [item["title"] for item in gen.PSYCHOLOGY_POOL]
    assert len(titles) >= 181
    assert len(titles) == len(set(titles))
    for item in gen.PSYCHOLOGY_POOL:
        assert len(item["content"].strip()) >= 8
        assert len(item["plain"].strip()) >= 20


def test_pools_cover_full_180_day_no_repeat_window():
    from validate_data import validate_card

    assert gen.AVOID_DAYS == 180
    psy_titles = {gen.norm_title(item["title"]) for item in gen.PSYCHOLOGY_POOL}
    mao_titles = {gen.norm_title(item["title"]) for item in gen.MAO_POOL}
    mao_fps = {gen.mao_fingerprint(item["excerpt"]) for item in gen.MAO_POOL}
    assert len(psy_titles) >= gen.AVOID_DAYS + 1
    assert len(mao_titles) >= gen.AVOID_DAYS + 1
    assert None not in mao_fps and len(mao_fps) >= gen.AVOID_DAYS + 1
    assert len(gen.MAO_POOL) == len(mao_titles)
    for item in gen.PSYCHOLOGY_POOL:
        assert validate_card(gen.enrich_card(item, "psychology", "offline"), "psychology") == []
    for item in gen.MAO_POOL:
        assert validate_card(gen.enrich_card(item, "mao", "offline"), "mao") == []
