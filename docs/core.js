/* 每日一思 · 纯逻辑层（浏览器 window.DailyCore / Node require 均可使用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DailyCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KIND_LABEL = { psychology: '心理哲学', mao: '毛选精选' };

  function pad2(n) { return String(n).padStart(2, '0'); }

  function isoDate(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function todayISO() { return isoDate(new Date()); }

  function parseISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(iso, delta) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + delta);
    return isoDate(d);
  }

  function weekdayCN(iso) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][parseISO(iso).getDay()];
  }

  function shortDate(iso) {
    const d = parseISO(iso);
    return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
  }

  function longDate(iso) {
    const d = parseISO(iso);
    return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${weekdayCN(iso)}`;
  }

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    return isoDate(parseISO(value)) === value;
  }

  function normalizeCard(card, kind) {
    if (!card || typeof card !== 'object') return null;
    const title = String(card.title || '').trim();
    const plain = String(card.plain || '').replace(/^\s*大白话[：:]\s*/, '').trim();
    if (!title || !plain) return null;
    const out = Object.assign({}, card);
    out.title = title;
    out.plain = plain;
    out.insight = String(card.insight || '').trim();
    out.source = String(card.source || '').trim();
    out.source_url = String(card.source_url || '').trim();
    out.action = String(card.action || '').trim() || out.insight ||
      (kind === 'psychology'
        ? `今天挑一件正在做的事，用「${title}」的角度观察一次自己的反应。`
        : `今天遇到一个小问题时，先按「${title}」的思路想一遍，再决定下一步。`);
    out.question = String(card.question || '').trim() ||
      (kind === 'psychology'
        ? `今天哪一刻，你看到了「${title}」的影子？`
        : `最近哪件事，可以用「${title}」换一种做法？`);
    out.tags = Array.isArray(card.tags) && card.tags.length
      ? card.tags.filter((t) => typeof t === 'string' && t.trim()).slice(0, 8)
      : [kind === 'psychology' ? '心理' : '毛选'];
    out.plain_ai = card.plain_ai === true;
    if (kind === 'psychology') out.content = String(card.content || '').trim();
    else out.excerpt = String(card.excerpt || '').trim();
    return out;
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const date = raw.date;
    if (!validDate(date)) return null;
    const psychology = normalizeCard(raw.psychology, 'psychology');
    const mao = normalizeCard(raw.mao, 'mao');
    if (!psychology || !mao) return null;
    return {
      schema_version: 2,
      date,
      generated_at: String(raw.generated_at || `${date}T00:00:00`),
      mode: raw.mode === 'curated' ? 'curated' : 'live',
      source: ['online', 'mixed', 'offline'].includes(raw.source) ? raw.source : 'offline',
      psychology,
      mao,
    };
  }

  function normalizeEntries(list) {
    const seen = new Map();
    (Array.isArray(list) ? list : []).forEach((item) => {
      const entry = normalizeEntry(item);
      if (entry) seen.set(entry.date, entry);
    });
    return Array.from(seen.values()).sort((a, b) => a.date.localeCompare(b.date));
  }

  function calcStreak(readDates, today) {
    const set = new Set(Array.isArray(readDates) ? readDates : []);
    let cursor = today;
    if (!set.has(cursor)) cursor = addDays(today, -1);
    let streak = 0;
    while (set.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function weekDates(today) {
    const dow = parseISO(today).getDay();
    const offsetToMonday = (dow + 6) % 7;
    const monday = addDays(today, -offsetToMonday);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }

  function buildWeeklyReview(input) {
    const data = input || {};
    const archive = Array.isArray(data.archive) ? data.archive : [];
    const today = validDate(data.today) ? data.today : todayISO();
    const week = weekDates(today);
    const weekSet = new Set(week);
    const readSet = new Set(Array.isArray(data.readDates) ? data.readDates : []);
    const favorites = data.favorites && typeof data.favorites === 'object' ? data.favorites : {};
    const notes = data.notes && typeof data.notes === 'object' ? data.notes : {};

    const entries = archive
      .filter((entry) => weekSet.has(entry.date))
      .sort((a, b) => b.date.localeCompare(a.date));
    const tagCounts = {};
    entries.forEach((entry) => {
      ['psychology', 'mao'].forEach((kind) => {
        (entry[kind].tags || []).forEach((tag) => {
          tagCounts[tag] = (tagCounts[tag] || 0) + 1;
        });
      });
    });
    const sortedTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
      .map(([tag, count]) => ({ tag, count }));
    const weekNotes = Object.values(notes)
      .filter((note) => note && weekSet.has(note.date) && String(note.text || '').trim())
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const daysRead = week.filter((d) => readSet.has(d)).length;
    return {
      weekStart: week[0],
      weekEnd: week[6],
      weekDates: week,
      entries,
      daysRead,
      tagCounts: sortedTags,
      topTags: sortedTags.slice(0, 3),
      notes: weekNotes,
      favoritesCount: Object.keys(favorites).length,
    };
  }

  function getAllTags(entries) {
    const counts = {};
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      ['psychology', 'mao'].forEach((kind) => {
        (entry[kind].tags || []).forEach((tag) => {
          counts[tag] = (counts[tag] || 0) + 1;
        });
      });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
      .map(([tag, count]) => ({ tag, count }));
  }

  function filterEntries(entries, query, tag) {
    const q = String(query || '').trim().toLowerCase();
    const wantedTag = tag && tag !== '全部' ? tag : '';
    return (Array.isArray(entries) ? entries : [])
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((entry) => {
        const cards = [entry.psychology, entry.mao];
        const haystack = [entry.date, ...cards.flatMap((card) => [
          card.title, card.content || '', card.excerpt || '', card.plain,
          card.action, card.question, card.source, ...(card.tags || []),
        ])].join(' ').toLowerCase();
        const matchesQuery = !q || haystack.includes(q);
        const matchesTag = !wantedTag || cards.some((card) => (card.tags || []).includes(wantedTag));
        return matchesQuery && matchesTag;
      });
  }

  function buildShareText(entry, kind) {
    const card = entry && entry[kind];
    if (!card) return '';
    const quote = kind === 'psychology' ? card.content : card.excerpt;
    return [
      `【每日一思 · ${KIND_LABEL[kind]}】${card.title}`,
      quote ? `「${quote}」` : '',
      '',
      `大白话：${card.plain}`,
      '',
      `今日一用：${card.action}`,
      `想一想：${card.question}`,
      card.source ? `出处：${card.source}` : '',
      `—— ${entry.date} · 每日一思`,
    ].filter((line, i, arr) => line || (i > 0 && arr[i - 1])).join('\n').trim();
  }

  function sourceLabel(source) {
    if (source === 'online') return '实时生成';
    if (source === 'mixed') return '部分实时 · 部分精选';
    return '本地精选库';
  }

  return {
    KIND_LABEL, pad2, isoDate, todayISO, parseISO, addDays, weekdayCN, shortDate, longDate,
    validDate, normalizeCard, normalizeEntry, normalizeEntries, calcStreak, weekDates,
    buildWeeklyReview, getAllTags, filterEntries, buildShareText, sourceLabel,
  };
});
