/* 每日一思 · 纯逻辑层（浏览器 window.DailyCore / Node require 均可使用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DailyCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KIND_LABEL = { psychology: '心理哲学', mao: '毛选精选' };

  function pad2(n) { return String(n).padStart(2, '0'); }

  function formatMMSS(seconds) {
    const n = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${pad2(Math.floor(n / 60))}:${pad2(n % 60)}`;
  }

  function addFocusRecord(records, date, seconds) {
    const src = records && typeof records === 'object' && !Array.isArray(records) ? records : {};
    const add = Math.max(0, Math.round(Number(seconds) || 0));
    const next = Object.assign({}, src);
    if (!validDate(date) || add <= 0) return next;
    next[date] = Math.max(0, Math.round(Number(src[date]) || 0)) + add;
    const keys = Object.keys(next).sort();
    if (keys.length > 180) keys.slice(0, keys.length - 180).forEach((k) => delete next[k]);
    return next;
  }

  function totalFocusSeconds(records) {
    const src = records && typeof records === 'object' && !Array.isArray(records) ? records : {};
    let total = 0;
    Object.entries(src).forEach(([date, secs]) => {
      const n = Math.round(Number(secs) || 0);
      if (validDate(date) && n > 0) total += n;
    });
    return total;
  }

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

  function countUnread(entries, readDates) {
    const set = new Set(Array.isArray(readDates) ? readDates : []);
    return (Array.isArray(entries) ? entries : [])
      .filter((entry) => entry && validDate(entry.date))
      .filter((entry) => !set.has(entry.date)).length;
  }

  function oldestUnread(entries, readDates) {
    const set = new Set(Array.isArray(readDates) ? readDates : []);
    const list = (Array.isArray(entries) ? entries : [])
      .filter((entry) => entry && validDate(entry.date) && !set.has(entry.date))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return list.length ? list[0].date : null;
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

  const STREAK_MILESTONES = [7, 30, 100, 365];

  function streakMilestone(days) {
    const n = Number(days) || 0;
    return STREAK_MILESTONES.includes(n) ? n : null;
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
    const parsed = parseQuery(query);
    const q = parsed.text.toLowerCase();
    const wanted = parsed.tags.map((t) => t.toLowerCase());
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
        const words = q ? q.split(/\s+/).filter(Boolean) : [];
        const matchesWords = words.every((w) => haystack.includes(w));
        const tagsAll = cards.flatMap((card) => (card.tags || []).map((t) => t.toLowerCase()));
        const matchesQueryTags = wanted.every((w) => tagsAll.includes(w));
        const matchesTag = !wantedTag || cards.some((card) => (card.tags || []).includes(wantedTag));
        return matchesWords && matchesQueryTags && matchesTag;
      });
  }

  function buildShareText(entry, kind, url) {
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
      url ? `阅读本期：${url}` : '',
      `—— ${entry.date} · 每日一思`,
    ].filter((line, i, arr) => line || (i > 0 && arr[i - 1])).join('\n').trim();
  }

  function sourceLabel(source) {
    if (source === 'online') return '实时生成';
    if (source === 'mixed') return '部分实时 · 部分精选';
    return '本地精选库';
  }

  // ---------- 搜索 / 高亮 ----------
  function escapeRegExp(value) {
    return String(value == null ? '' : value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function parseQuery(query) {
    const raw = String(query == null ? '' : query).trim();
    const tags = [];
    const words = [];
    const flags = { fav: false, unread: false, read: false, note: false };
    raw.split(/\s+/).filter(Boolean).forEach((token) => {
      const lower = token.toLowerCase();
      const flag = lower.startsWith('is:') ? lower.slice(3) : '';
      if (flag && Object.prototype.hasOwnProperty.call(flags, flag)) flags[flag] = true;
      else if (token.charAt(0) === '#' && token.length > 1) tags.push(token.slice(1));
      else words.push(token);
    });
    return { raw, text: words.join(' '), words, tags, flags };
  }

  // ---------- 搜索历史（v5.0.0） ----------
  function addSearchHistory(history, query, limit) {
    const max = Math.max(1, Math.min(20, Math.round(Number(limit) || 8)));
    const clean = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
    const q = clean(query);
    const items = (Array.isArray(history) ? history : []).map(clean).filter(Boolean);
    if (q) items.unshift(q);
    const seen = new Set();
    const out = [];
    items.forEach((item) => {
      const key = item.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      if (out.length < max) out.push(item);
    });
    return out;
  }

  function highlightSegments(text, query) {
    const source = String(text == null ? '' : text);
    const parsed = parseQuery(query);
    const terms = [...parsed.words, ...parsed.tags.map((t) => `#${t}`), ...parsed.tags]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (!terms.length || !source) return [{ text: source, hit: false }];
    const re = new RegExp(terms.map(escapeRegExp).join('|'), 'gi');
    const segments = [];
    let last = 0;
    let match;
    while ((match = re.exec(source)) !== null) {
      if (match.index > last) segments.push({ text: source.slice(last, match.index), hit: false });
      segments.push({ text: match[0], hit: true });
      last = match.index + match[0].length;
      if (match[0].length === 0) re.lastIndex += 1;
    }
    if (last < source.length) segments.push({ text: source.slice(last), hit: false });
    return segments.length ? segments : [{ text: source, hit: false }];
  }

  function entryFields(entry) {
    const cards = [entry.psychology, entry.mao];
    return [entry.date, ...cards.flatMap((card) => [
      card.title, card.content || '', card.excerpt || '', card.plain,
      card.action, card.question, card.source, ...(card.tags || []),
    ])].join(' ');
  }

  function searchEntries(entries, options) {
    const opts = options || {};
    const readSet = opts.readDates instanceof Set
      ? opts.readDates
      : new Set(Array.isArray(opts.readDates) ? opts.readDates : []);
    const favorites = opts.favorites && typeof opts.favorites === 'object' ? opts.favorites : {};
    const notes = opts.notes && typeof opts.notes === 'object' ? opts.notes : {};
    const status = ['all', 'unread', 'fav'].includes(opts.status) ? opts.status : 'all';
    const sort = opts.sort === 'old' ? 'old' : 'new';
    const flags = parseQuery(opts.query).flags;
    let list = filterEntries(entries, opts.query, opts.tag);
    if (opts.month) list = list.filter((entry) => entry.date.startsWith(`${opts.month}-`));
    if (status === 'unread') list = list.filter((entry) => !readSet.has(entry.date));
    if (status === 'fav') {
      list = list.filter((entry) => favorites[`${entry.date}:psychology`] || favorites[`${entry.date}:mao`]);
    }
    if (flags.fav) {
      list = list.filter((entry) => favorites[`${entry.date}:psychology`] || favorites[`${entry.date}:mao`]);
    }
    if (flags.unread) list = list.filter((entry) => !readSet.has(entry.date));
    if (flags.read) list = list.filter((entry) => readSet.has(entry.date));
    if (flags.note) {
      list = list.filter((entry) => typeof notes[entry.date] === 'string' && notes[entry.date].trim().length > 0);
    }
    if (sort === 'old') list = list.slice().reverse();
    return list;
  }

  function countTextChars(text) {
    return Array.from(String(text == null ? '' : text).replace(/\s+/g, '')).length;
  }

  function truncateText(text, max) {
    const value = String(text == null ? '' : text);
    const limit = Math.max(1, Number(max) || 60);
    return value.length > limit ? value.slice(0, limit - 1) + '…' : value;
  }

  // ---------- 统计 / 元信息 ----------
  function readingMinutes(entry) {
    const cards = entry ? [entry.psychology, entry.mao].filter(Boolean) : [];
    const text = cards.map((card) => [
      card.title, card.content || '', card.excerpt || '', card.plain,
      card.action, card.question, card.insight || '',
    ].join(' ')).join(' ');
    const chars = text.replace(/\s+/g, '').length;
    return Math.max(1, Math.round(chars / 300));
  }

  function readingLabel(entry) {
    return `约 ${readingMinutes(entry)} 分钟`;
  }

  function calcLongestStreak(readDates) {
    const dates = (Array.isArray(readDates) ? readDates : [])
      .filter(validDate)
      .filter((d, i, arr) => arr.indexOf(d) === i)
      .sort();
    let best = 0;
    let run = 0;
    let prev = '';
    dates.forEach((date) => {
      run = prev && addDays(prev, 1) === date ? run + 1 : 1;
      if (run > best) best = run;
      prev = date;
    });
    return best;
  }

  function calcLongestDoneStreak(doneMap) {
    const source = doneMap && typeof doneMap === 'object' && !Array.isArray(doneMap) ? doneMap : {};
    const dates = Object.keys(source)
      .filter((date) => source[date] && validDate(date))
      .sort();
    let best = 0;
    let run = 0;
    let prev = '';
    dates.forEach((date) => {
      run = prev && addDays(prev, 1) === date ? run + 1 : 1;
      if (run > best) best = run;
      prev = date;
    });
    return best;
  }

  function weekProgress(readDates, today) {
    const day = validDate(today) ? today : todayISO();
    const set = new Set(Array.isArray(readDates) ? readDates : []);
    const week = weekDates(day);
    return {
      daysRead: week.filter((d) => set.has(d)).length,
      total: 7,
      streak: calcStreak(readDates, day),
      longest: calcLongestStreak(readDates),
      todayRead: set.has(day),
    };
  }

  function weekGoalReached(progress, goal) {
    const target = Number(goal);
    const days = progress && Number(progress.daysRead);
    return Number.isFinite(target) && target >= 1 && target <= 7 && Number.isFinite(days) && days >= target;
  }

  function buildHeatmap(readDates, today, weeks = 8) {
    const day = validDate(today) ? today : todayISO();
    const set = new Set(Array.isArray(readDates) ? readDates : []);
    const week = weekDates(day);
    const end = week[6];
    const span = Math.max(1, Math.min(26, Math.round(Number(weeks) || 8)));
    const start = addDays(end, -(span * 7 - 1));
    const columns = [];
    for (let w = 0; w < span; w += 1) {
      const column = [];
      for (let d = 0; d < 7; d += 1) {
        const date = addDays(start, w * 7 + d);
        column.push({ date, read: set.has(date), future: date > day });
      }
      columns.push(column);
    }
    return { start, end, weeks: span, columns };
  }

  function entryNeighbors(entries, date) {
    const list = (Array.isArray(entries) ? entries : [])
      .filter((entry) => entry && validDate(entry.date))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
    const index = list.findIndex((entry) => entry.date === date);
    if (index < 0) return { prev: null, next: null, index: 0, total: list.length };
    return {
      prev: index > 0 ? list[index - 1].date : null,
      next: index < list.length - 1 ? list[index + 1].date : null,
      index: index + 1,
      total: list.length,
    };
  }

  function pickRandomEntry(entries, excludeDate, rand) {
    const list = (Array.isArray(entries) ? entries : []).filter((entry) => entry && validDate(entry.date));
    if (!list.length) return null;
    const pool = list.length > 1 && excludeDate ? list.filter((entry) => entry.date !== excludeDate) : list;
    const r = typeof rand === 'function' ? Number(rand()) : Math.random();
    const index = Math.min(pool.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * pool.length)));
    return pool[index];
  }

  // ---------- 路由（hash 深链接） ----------
  function parseRoute(hash) {
    const raw = String(hash == null ? '' : hash).replace(/^#/, '');
    const cut = raw.indexOf('?');
    const path = cut >= 0 ? raw.slice(0, cut) : raw;
    const params = {};
    if (cut >= 0) {
      raw.slice(cut + 1).split('&').filter(Boolean).forEach((pair) => {
        const eq = pair.indexOf('=');
        const key = eq >= 0 ? pair.slice(0, eq) : pair;
        const value = eq >= 0 ? pair.slice(eq + 1) : '';
        try { params[decodeURIComponent(key)] = decodeURIComponent(value); } catch (e) { params[key] = value; }
      });
    }
    if (path.indexOf('read=') === 0) {
      let date = path.slice(5);
      try { date = decodeURIComponent(date); } catch (e) { /* keep raw */ }
      return { name: 'read', date, params };
    }
    if (path === 'archive') return { name: 'archive', params };
    if (path === 'mine') return { name: 'mine', params };
    return { name: 'today', params };
  }

  function buildRoute(route) {
    const r = route && typeof route === 'object' ? route : { name: 'today' };
    if (r.name === 'read' && validDate(r.date)) return `#read=${r.date}`;
    if (r.name === 'archive' || r.name === 'mine') {
      const params = r.params || {};
      const qs = Object.keys(params)
        .filter((key) => params[key] != null && params[key] !== '' && params[key] !== 'all' && params[key] !== '全部' && key !== 'sort')
        .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key]))}`);
      if (r.name === 'archive' && params.sort === 'old') qs.push('sort=old');
      return `#${r.name}${qs.length ? '?' + qs.join('&') : ''}`;
    }
    return '#today';
  }

  // ---------- 备份 / 导出 ----------
  function normalizeReminder(value) {
    const src = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    const time = src && /^\d{2}:\d{2}$/.test(String(src.time || '')) ? String(src.time) : '08:00';
    return { enabled: !!(src && src.enabled), time };
  }

  function backupChecksum(payload) {
    const data = payload || {};
    const text = JSON.stringify([
      data.readDates || [], data.favorites || {}, data.notes || {}, data.review || {},
      data.goal, data.searchHistory || [], data.focus || {}, data.reminder || null,
      data.excerpts || [], data.done || {}, data.settings || null,
    ]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  function normalizeBackup(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, error: '备份文件不是有效的 JSON 对象' };
    if (payload.app !== 'daily-apk') return { ok: false, error: '不是每日一思的备份文件' };
    if (payload.checksum != null && String(payload.checksum) !== backupChecksum(payload)) {
      return { ok: false, error: '备份校验和不匹配，文件可能已损坏或被修改' };
    }
    const skipped = { reads: 0, favs: 0, notes: 0, review: 0, focus: 0, excerpts: 0, done: 0 };
    const readDates = [];
    const favorites = {};
    const notes = {};
    (Array.isArray(payload.readDates) ? payload.readDates : []).forEach((date) => {
      if (validDate(date)) { if (!readDates.includes(date)) readDates.push(date); }
      else skipped.reads += 1;
    });
    const rawFavs = payload.favorites && typeof payload.favorites === 'object' && !Array.isArray(payload.favorites) ? payload.favorites : {};
    Object.entries(rawFavs).forEach(([, fav]) => {
      if (fav && typeof fav === 'object' && validDate(fav.date) && ['psychology', 'mao'].includes(fav.kind) && typeof fav.title === 'string') {
        const key = `${fav.date}:${fav.kind}`;
        favorites[key] = { date: fav.date, kind: fav.kind, title: String(fav.title).slice(0, 120), savedAt: typeof fav.savedAt === 'string' ? fav.savedAt : '' };
      } else skipped.favs += 1;
    });
    const rawNotes = payload.notes && typeof payload.notes === 'object' && !Array.isArray(payload.notes) ? payload.notes : {};
    Object.entries(rawNotes).forEach(([, note]) => {
      if (note && typeof note === 'object' && validDate(note.date) && typeof note.text === 'string' && note.text.trim()) {
        notes[note.date] = { date: note.date, text: note.text.slice(0, 2000), updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : '' };
      } else skipped.notes += 1;
    });
    const review = {};
    const rawReview = payload.review && typeof payload.review === 'object' && !Array.isArray(payload.review) ? payload.review : {};
    Object.entries(rawReview).forEach(([, rec]) => {
      if (!rec || typeof rec !== 'object' || !validDate(rec.date)) { skipped.review += 1; return; }
      const step = Math.max(0, Math.min(5, Math.round(Number(rec.step) || 0)));
      const out = {
        date: rec.date,
        step,
        due: validDate(rec.due) ? rec.due : addDays(rec.date, 1),
        reviews: Math.max(0, Math.round(Number(rec.reviews) || 0)),
      };
      if (['again', 'good', 'easy'].includes(rec.lastRating)) out.lastRating = rec.lastRating;
      if (validDate(rec.lastReviewed)) out.lastReviewed = rec.lastReviewed;
      review[rec.date] = out;
    });
    const goalNum = Number(payload.goal);
    const goal = payload.goal != null && Number.isFinite(goalNum) && goalNum >= 1 && goalNum <= 7 ? Math.round(goalNum) : null;
    const searchHistory = addSearchHistory(payload.searchHistory, '', 8);
    const focus = {};
    const rawFocus = payload.focus && typeof payload.focus === 'object' && !Array.isArray(payload.focus) ? payload.focus : {};
    Object.entries(rawFocus).forEach(([date, secs]) => {
      const n = Math.round(Number(secs) || 0);
      if (validDate(date) && n > 0) focus[date] = n;
      else skipped.focus += 1;
    });
    const excerptInput = [];
    (Array.isArray(payload.excerpts) ? payload.excerpts : []).forEach((item) => {
      if (item && typeof item === 'object' && typeof item.text === 'string' && item.text.trim()) excerptInput.push(item);
      else skipped.excerpts += 1;
    });
    const excerpts = normalizeExcerpts(excerptInput);
    const done = {};
    const rawDone = payload.done && typeof payload.done === 'object' && !Array.isArray(payload.done) ? payload.done : {};
    Object.entries(rawDone).forEach(([date, flag]) => {
      if (validDate(date) && flag) done[date] = true;
      else skipped.done += 1;
    });
    const data = { readDates, favorites, notes, review, searchHistory, focus, excerpts, done };
    const settings = {};
    const rawSettings = payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings) ? payload.settings : null;
    if (rawSettings) {
      if (['auto', 'light', 'dark'].includes(rawSettings.theme)) settings.theme = rawSettings.theme;
      const fontNum = Number(rawSettings.font);
      if (Number.isInteger(fontNum) && fontNum >= 0 && fontNum <= 3) settings.font = fontNum;
      if (SKINS.includes(rawSettings.skin)) settings.skin = rawSettings.skin;
      if (rawSettings.fontFamily === 'serif' || rawSettings.fontFamily === 'sans') settings.fontFamily = rawSettings.fontFamily;
      const lh = Number(rawSettings.lineHeight);
      if ([1.65, 1.85, 2.15].includes(lh)) settings.lineHeight = lh;
      const sr = Number(rawSettings.speechRate);
      if ([0.8, 1, 1.2, 1.5].includes(sr)) settings.speechRate = sr;
    }
    if (Object.keys(settings).length) data.settings = settings;
    if (goal != null) data.goal = goal;
    if (payload.reminder && typeof payload.reminder === 'object' && !Array.isArray(payload.reminder)) data.reminder = normalizeReminder(payload.reminder);
    return { ok: true, data, skipped };
  }

  function mergeUserData(current, incoming) {
    const cur = current || {};
    const inc = incoming || {};
    const readSet = new Set(Array.isArray(cur.readDates) ? cur.readDates.filter(validDate) : []);
    const favorites = Object.assign({}, cur.favorites || {});
    const notes = Object.assign({}, cur.notes || {});
    const review = Object.assign({}, cur.review || {});
    const focus = Object.assign({}, cur.focus || {});
    const added = { reads: 0, favs: 0, notes: 0, review: 0, focus: 0, excerpts: 0, done: 0 };
    const updated = { notes: 0, review: 0, focus: 0 };
    (Array.isArray(inc.readDates) ? inc.readDates : []).forEach((date) => {
      if (validDate(date) && !readSet.has(date)) { readSet.add(date); added.reads += 1; }
    });
    Object.entries(inc.favorites || {}).forEach(([key, fav]) => {
      if (!fav || !validDate(fav.date) || !['psychology', 'mao'].includes(fav.kind)) return;
      const k = `${fav.date}:${fav.kind}`;
      if (!favorites[k]) added.favs += 1;
      else if (String(fav.savedAt || '') <= String(favorites[k].savedAt || '')) return;
      favorites[k] = { date: fav.date, kind: fav.kind, title: String(fav.title || ''), savedAt: fav.savedAt || '' };
    });
    Object.entries(inc.notes || {}).forEach(([, note]) => {
      if (!note || !validDate(note.date) || typeof note.text !== 'string' || !note.text.trim()) return;
      const next = { date: note.date, text: note.text.slice(0, 2000), updatedAt: note.updatedAt || '' };
      const prev = notes[note.date];
      if (!prev) added.notes += 1;
      else if (String(next.updatedAt || '') <= String(prev.updatedAt || '') || prev.text === next.text) return;
      else updated.notes += 1;
      notes[note.date] = next;
    });
    Object.entries(inc.review || {}).forEach(([, rec]) => {
      if (!rec || typeof rec !== 'object' || !validDate(rec.date)) return;
      const prev = review[rec.date];
      if (!prev) { review[rec.date] = rec; added.review += 1; return; }
      if ((Number(rec.reviews) || 0) > (Number(prev.reviews) || 0)) { review[rec.date] = rec; updated.review += 1; }
    });
    Object.entries(inc.focus || {}).forEach(([date, secs]) => {
      const n = Math.round(Number(secs) || 0);
      if (!validDate(date) || n <= 0) return;
      const prev = Math.round(Number(focus[date]) || 0);
      if (n > prev) {
        if (prev) updated.focus += 1; else added.focus += 1;
        focus[date] = n;
      }
    });
    const done = Object.assign({}, cur.done || {});
    Object.entries(inc.done || {}).forEach(([date, flag]) => {
      if (!validDate(date) || !flag) return;
      if (!done[date]) { done[date] = true; added.done += 1; }
    });
    const focusKeys = Object.keys(focus).sort();
    if (focusKeys.length > 180) focusKeys.slice(0, focusKeys.length - 180).forEach((k) => delete focus[k]);
    const incGoal = Number(inc.goal);
    const curGoal = Number(cur.goal);
    let goal;
    if (inc.goal != null && Number.isFinite(incGoal) && incGoal >= 1 && incGoal <= 7) goal = Math.round(incGoal);
    else if (cur.goal != null && Number.isFinite(curGoal) && curGoal >= 1 && curGoal <= 7) goal = Math.round(curGoal);
    const searchHistory = addSearchHistory([
      ...(Array.isArray(cur.searchHistory) ? cur.searchHistory : []),
      ...(Array.isArray(inc.searchHistory) ? inc.searchHistory : []),
    ], '', 8);
    const curExcerpts = normalizeExcerpts(cur.excerpts);
    const incExcerpts = normalizeExcerpts(inc.excerpts);
    const curExcerptKeys = new Set(curExcerpts.map((e) => e.text.toLowerCase()));
    const excerpts = normalizeExcerpts([...curExcerpts, ...incExcerpts]);
    incExcerpts.forEach((e) => { if (!curExcerptKeys.has(e.text.toLowerCase())) added.excerpts += 1; });
    const data = { readDates: Array.from(readSet).sort(), favorites, notes, review, searchHistory, focus, excerpts, done };
    const curSettings = cur.settings && typeof cur.settings === 'object' && !Array.isArray(cur.settings) ? cur.settings : {};
    const incSettings = inc.settings && typeof inc.settings === 'object' && !Array.isArray(inc.settings) ? inc.settings : {};
    const settings = Object.assign({}, curSettings, incSettings);
    if (Object.keys(settings).length) data.settings = settings;
    if (goal != null) data.goal = goal;
    if (inc.reminder && typeof inc.reminder === 'object' && !Array.isArray(inc.reminder)) data.reminder = normalizeReminder(inc.reminder);
    return {
      data,
      added,
      updated,
    };
  }

  function buildDayMarkdown(entry) {
    if (!entry || !validDate(entry.date)) return '';
    const lines = [`# 每日一思 · ${longDate(entry.date)}`, ''];
    ['psychology', 'mao'].forEach((kind) => {
      const card = entry[kind];
      if (!card) return;
      lines.push(`## ${KIND_LABEL[kind]}｜${card.title}`, '');
      if (card.source) lines.push(`*出处：${card.source}*`, '');
      const quote = kind === 'psychology' ? card.content : card.excerpt;
      if (quote) lines.push(`> ${quote}`, '');
      lines.push(`**大白话**：${card.plain}`, '');
      lines.push(`**今日一用**：${card.action}`, '');
      lines.push(`**想一想**：${card.question}`, '');
    });
    return lines.join('\n').trim() + '\n';
  }

  function buildMarkdownExport(payload, entries) {
    const data = payload || {};
    const byDate = new Map((Array.isArray(entries) ? entries : []).map((entry) => [entry.date, entry]));
    const lines = ['# 每日一思 · 阅读手账', '', `> 导出日期：${todayISO()}`, ''];
    const readDates = Array.isArray(data.readDates) ? data.readDates.filter(validDate).slice().sort().reverse() : [];
    lines.push(`已读天数：${readDates.length} 天 · 最长连续：${calcLongestStreak(readDates)} 天`, '');
    const favorites = data.favorites && typeof data.favorites === 'object' ? Object.values(data.favorites) : [];
    lines.push('## 收藏', '');
    if (!favorites.length) lines.push('（还没有收藏）', '');
    favorites
      .filter((fav) => fav && validDate(fav.date) && ['psychology', 'mao'].includes(fav.kind))
      .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')))
      .forEach((fav) => {
        const entry = byDate.get(fav.date);
        const card = entry && entry[fav.kind];
        lines.push(`### ${fav.date} · ${KIND_LABEL[fav.kind]} · ${(card && card.title) || fav.title || '收藏'}`, '');
        const quote = card ? (fav.kind === 'psychology' ? card.content : card.excerpt) : '';
        if (quote) lines.push(`> ${quote}`, '');
        if (card) {
          lines.push(`- 大白话：${card.plain}`);
          lines.push(`- 今日一用：${card.action}`);
          lines.push(`- 想一想：${card.question}`);
          lines.push('');
        }
      });
    const notes = Object.values(data.notes || {})
      .filter((note) => note && validDate(note.date) && String(note.text || '').trim())
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const excerptList = normalizeExcerpts(data.excerpts);
    lines.push('## 我的摘录', '');
    if (!excerptList.length) lines.push('（还没有摘录）', '');
    excerptList.forEach((ex) => {
      const meta = [ex.from, ex.ts ? ex.ts.slice(0, 10) : ''].filter(Boolean).join(' · ');
      lines.push(`> ${ex.text}`, '');
      if (meta) lines.push(`— ${meta}`, '');
    });
    lines.push('## 打卡记录', '');
    lines.push(readDates.length ? readDates.map((date) => `- ${date}`).join('\n') : '（还没有打卡）', '');
    lines.push('## 笔记', '');
    if (!notes.length) lines.push('（还没有笔记）');
    notes.forEach((note) => {
      lines.push(`### ${note.date} · ${weekdayCN(note.date)}`, '', note.text, '');
    });
    return lines.join('\n').trim() + '\n';
  }

  function buildWeeklyMarkdown(review) {
    if (!review) return '';
    const lines = [
      `# 本周回顾（${shortDate(review.weekStart)} — ${shortDate(review.weekEnd)}）`,
      '',
      `已读 ${review.daysRead} / 7 天 · 收藏 ${review.favoritesCount} 条 · 笔记 ${review.notes.length} 篇`,
      '',
    ];
    if (review.topTags && review.topTags.length) {
      lines.push(`常读主题：${review.topTags.map((t) => `${t.tag} ×${t.count}`).join('、')}`, '');
    }
    if (review.entries && review.entries.length) {
      lines.push('本周内容：', '');
      review.entries.forEach((entry) => {
        lines.push(`- ${shortDate(entry.date)} · ${entry.psychology.title} / ${entry.mao.title}`);
      });
      lines.push('');
    }
    (review.notes || []).forEach((note) => {
      lines.push(`> ${shortDate(note.date)}：${note.text}`);
    });
    return lines.join('\n').trim() + '\n';
  }

  // ---------- 间隔复习（v4.0.0） ----------
  const REVIEW_INTERVAL_DAYS = [1, 3, 7, 16, 35, 70];

  function initialReview(date, today) {
    const base = validDate(today) ? today : date;
    return { date, step: 0, due: addDays(base, 1), reviews: 0 };
  }

  function rateReview(record, rating, today) {
    const base = record && typeof record === 'object' && record.date
      ? record
      : { date: '', step: 0, due: '', reviews: 0 };
    const now = validDate(today) ? today : todayISO();
    const current = Math.max(0, Math.min(REVIEW_INTERVAL_DAYS.length - 1, Number(base.step) || 0));
    let next;
    if (rating === 'again') next = 0;
    else if (rating === 'easy') next = Math.min(current + 2, REVIEW_INTERVAL_DAYS.length - 1);
    else next = Math.min(current + 1, REVIEW_INTERVAL_DAYS.length - 1);
    return {
      ...base,
      date: base.date || '',
      step: next,
      due: addDays(now, REVIEW_INTERVAL_DAYS[next]),
      reviews: (Number(base.reviews) || 0) + 1,
      lastRating: rating === 'again' || rating === 'easy' ? rating : 'good',
      lastReviewed: now,
    };
  }

  function buildReviewQueue(entries, reviewState, today, limit) {
    const list = Array.isArray(entries) ? entries : [];
    const byDate = new Map();
    list.forEach((entry) => { if (entry && validDate(entry.date)) byDate.set(entry.date, entry); });
    const now = validDate(today) ? today : todayISO();
    const queue = [];
    Object.keys(reviewState || {}).forEach((date) => {
      const rec = reviewState[date];
      const entry = byDate.get(date);
      if (!rec || !entry || !validDate(rec.due)) return;
      if (rec.due <= now) queue.push({ date, record: rec, entry });
    });
    queue.sort((a, b) => a.record.due.localeCompare(b.record.due) || a.date.localeCompare(b.date));
    return typeof limit === 'number' && limit > 0 ? queue.slice(0, limit) : queue;
  }

  function reviewDueCount(reviewState, today) {
    const now = validDate(today) ? today : todayISO();
    let count = 0;
    Object.keys(reviewState || {}).forEach((date) => {
      const rec = reviewState[date];
      if (rec && validDate(rec.due) && rec.due <= now) count += 1;
    });
    return count;
  }

  // ---------- 语音朗读（v4.1.0） ----------
  function speechText(entry, kind) {
    if (!entry || typeof entry !== 'object') return '';
    const single = kind === 'psychology' || kind === 'mao';
    const kinds = single ? [kind] : ['psychology', 'mao'];
    const parts = [];
    if (!single) parts.push(longDate(entry.date));
    kinds.forEach((k) => {
      const card = entry[k];
      if (!card || typeof card !== 'object') return;
      parts.push(`${KIND_LABEL[k]}：${card.title || ''}`);
      const quote = k === 'psychology' ? card.content : card.excerpt;
      if (quote) parts.push(`原文：${quote}`);
      if (card.plain) parts.push(`大白话：${card.plain}`);
      if (card.action) parts.push(`今日一用：${card.action}`);
      if (card.question) parts.push(`想一想：${card.question}`);
    });
    return parts.filter(Boolean).join('\n');
  }

  // ---------- 每周目标（v4.2.0） ----------
  function weekGoalProgress(readDates, today, target) {
    const t = Math.max(1, Math.min(7, Math.round(Number(target) || 3)));
    const now = validDate(today) ? today : todayISO();
    const wp = weekProgress(readDates, now);
    const read = Math.max(0, Math.min(7, wp.daysRead || 0));
    const week = weekDates(now);
    const idx = week.indexOf(now);
    const daysLeft = idx >= 0 ? 7 - idx : 7;
    return {
      target: t,
      read,
      remaining: Math.max(0, t - read),
      ratio: Math.min(1, read / t),
      met: read >= t,
      daysLeft,
    };
  }

  // ---------- 月份分组阅读进度（v5.2.0） ----------
  function monthReadStats(entries, readDates) {
    const set = new Set(Array.isArray(readDates) ? readDates : []);
    const map = {};
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      if (!entry || !validDate(entry.date)) return;
      const month = entry.date.slice(0, 7);
      if (!map[month]) map[month] = { month, total: 0, read: 0 };
      map[month].total += 1;
      if (set.has(entry.date)) map[month].read += 1;
    });
    return Object.values(map)
      .map((m) => ({ month: m.month, total: m.total, read: m.read, rate: m.total ? Math.round((m.read / m.total) * 100) : 0 }))
      .sort((a, b) => b.month.localeCompare(a.month));
  }

  // ---------- 月份筛选（v5.6.0） ----------
  function availableMonths(entries) {
    const map = {};
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      if (!entry || !validDate(entry.date)) return;
      const month = entry.date.slice(0, 7);
      map[month] = (map[month] || 0) + 1;
    });
    return Object.keys(map).sort().reverse().map((month) => ({ month, count: map[month] }));
  }

  // ---------- 我的：收藏 / 笔记本地搜索（v5.4.0） ----------
  function savedMatches(query, fields) {
    const parsed = parseQuery(query);
    const terms = [...parsed.words, ...parsed.tags].map((t) => t.toLowerCase()).filter(Boolean);
    if (!terms.length) return true;
    const haystack = fields.join(' ').toLowerCase();
    return terms.every((t) => haystack.includes(t));
  }

  function filterFavorites(favorites, query) {
    return Object.values(favorites || {})
      .filter((fav) => fav && typeof fav === 'object' && validDate(fav.date) && ['psychology', 'mao'].includes(fav.kind))
      .filter((fav) => savedMatches(query, [fav.title || '', fav.date, KIND_LABEL[fav.kind] || fav.kind]))
      .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
  }

  function filterNotes(notes, query) {
    return Object.values(notes || {})
      .filter((note) => note && typeof note === 'object' && validDate(note.date) && String(note.text || '').trim())
      .filter((note) => savedMatches(query, [note.text || '', note.date]))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  // ---------- 阅读位置（v5.5.0） ----------
  function clampRatio(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(1, n);
  }

  // ---------- 成就徽章（v4.3.0） ----------
  function buildAchievements(input) {
    const data = input || {};
    const today = validDate(data.today) ? data.today : todayISO();
    const reads = Array.isArray(data.readDates) ? data.readDates.filter(validDate) : [];
    const favorites = data.favorites && typeof data.favorites === 'object' ? Object.keys(data.favorites).length : 0;
    const notesObj = data.notes && typeof data.notes === 'object' ? data.notes : {};
    const notes = Object.keys(notesObj).filter((k) => {
      const n = notesObj[k];
      return n && typeof n === 'object' && String(n.text || '').trim();
    }).length;
    const wp = weekProgress(reads, today);
    const longest = calcLongestStreak(reads);
    const doneObj = data.done && typeof data.done === 'object' && !Array.isArray(data.done) ? data.done : {};
    const doneDays = Object.keys(doneObj).filter((d) => doneObj[d] && validDate(d)).length;
    const excerptCount = normalizeExcerpts(data.excerpts).length;
    const focusMinutes = Math.round(totalFocusSeconds(data.focus) / 60);
    const defs = [
      { id: 'first-read', icon: '🌱', title: '第一次翻开', description: '完成第一次阅读打卡', progress: reads.length, target: 1 },
      { id: 'streak-3', icon: '🔥', title: '三日不断', description: '最长连续阅读 3 天', progress: longest, target: 3 },
      { id: 'streak-7', icon: '🔥', title: '一周不落', description: '最长连续阅读 7 天', progress: longest, target: 7 },
      { id: 'streak-30', icon: '🏔', title: '月度坚持', description: '最长连续阅读 30 天', progress: longest, target: 30 },
      { id: 'total-10', icon: '📖', title: '十篇读完', description: '累计阅读打卡 10 天', progress: reads.length, target: 10 },
      { id: 'total-30', icon: '📚', title: '三十篇读完', description: '累计阅读打卡 30 天', progress: reads.length, target: 30 },
      { id: 'total-100', icon: '🏆', title: '百篇读者', description: '累计阅读打卡 100 天', progress: reads.length, target: 100 },
      { id: 'favorite-5', icon: '⭐', title: '收藏入门', description: '收藏 5 条内容', progress: favorites, target: 5 },
      { id: 'favorite-20', icon: '🌟', title: '收藏达人', description: '收藏 20 条内容', progress: favorites, target: 20 },
      { id: 'note-3', icon: '✍️', title: '开始记录', description: '写下 3 篇笔记', progress: notes, target: 3 },
      { id: 'note-10', icon: '📝', title: '思有所得', description: '写下 10 篇笔记', progress: notes, target: 10 },
      { id: 'full-week', icon: '🗓', title: '周周满勤', description: '一周读满 7 天', progress: wp.daysRead, target: 7 },
      { id: 'done-10', icon: '✅', title: '知行合一', description: '完成 10 天今日一用', progress: doneDays, target: 10 },
      { id: 'excerpt-10', icon: '✂️', title: '摘录十句', description: '摘录 10 条喜欢的句子', progress: excerptCount, target: 10 },
      { id: 'focus-60', icon: '⏱', title: '专注一小时', description: '累计专注 60 分钟', progress: focusMinutes, target: 60 },
    ];
    return defs.map((d) => ({
      id: d.id, icon: d.icon, title: d.title, description: d.description,
      earned: d.progress >= d.target,
      progress: Math.min(d.progress, d.target),
      target: d.target,
    }));
  }

  // ---------- 月度报告（v4.4.0） ----------
  function buildMonthlyReport(input, todayArg) {
    const data = input || {};
    const today = validDate(data.today) ? data.today : (validDate(todayArg) ? todayArg : todayISO());
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(data.month || '')) ? data.month : today.slice(0, 7);
    const year = Number(month.slice(0, 4));
    const mon = Number(month.slice(5, 7));
    const daysInMonth = new Date(year, mon, 0).getDate();
    const archive = Array.isArray(data.archive) ? data.archive : [];
    const entries = archive
      .filter((entry) => entry && validDate(entry.date) && entry.date.slice(0, 7) === month)
      .sort((a, b) => b.date.localeCompare(a.date));
    const readInMonth = (Array.isArray(data.readDates) ? data.readDates : [])
      .filter((d) => validDate(d) && d.slice(0, 7) === month)
      .filter((d, i, arr) => arr.indexOf(d) === i)
      .sort();
    const readSet = new Set(readInMonth);
    const favorites = data.favorites && typeof data.favorites === 'object' ? data.favorites : {};
    const notes = data.notes && typeof data.notes === 'object' ? data.notes : {};
    const monthNotes = Object.values(notes)
      .filter((note) => note && validDate(note.date) && note.date.slice(0, 7) === month && String(note.text || '').trim())
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const tags = getAllTags(entries);
    const readEntries = entries.filter((entry) => readSet.has(entry.date));
    let minutes = 0;
    readEntries.forEach((entry) => { minutes += readingMinutes(entry); });
    return {
      month, year, mon, daysInMonth,
      monthStart: `${month}-01`,
      monthEnd: `${month}-${pad2(daysInMonth)}`,
      entries,
      readDates: readInMonth,
      readDays: readInMonth.length,
      readEntries: readEntries.length,
      totalEntries: entries.length,
      longestStreak: calcLongestStreak(readInMonth),
      favoritesCount: Object.keys(favorites).filter((k) => {
        const f = favorites[k];
        return f && validDate(f.date) && f.date.slice(0, 7) === month;
      }).length,
      notes: monthNotes,
      notesCount: monthNotes.length,
      tagCounts: tags,
      topTags: tags.slice(0, 3),
      minutes,
    };
  }

  function buildMonthlyMarkdown(report) {
    if (!report) return '';
    const lines = [
      `# 本月回顾（${report.year} 年 ${report.mon} 月）`,
      '',
      `已读 ${report.readDays} / ${report.daysInMonth} 天 · 读完 ${report.readEntries} / ${report.entries.length} 期 · 收藏 ${report.favoritesCount} 条 · 笔记 ${report.notesCount} 篇 · 约 ${report.minutes} 分钟`,
      '',
    ];
    if (report.topTags && report.topTags.length) {
      lines.push(`常读主题：${report.topTags.map((t) => `${t.tag} ×${t.count}`).join('、')}`, '');
    }
    if (report.entries && report.entries.length) {
      lines.push('本月内容：', '');
      report.entries.forEach((entry) => {
        lines.push(`- ${shortDate(entry.date)} · ${entry.psychology.title} / ${entry.mao.title}`);
      });
      lines.push('');
    }
    (report.notes || []).forEach((note) => {
      lines.push(`> ${shortDate(note.date)}：${note.text}`);
    });
    return lines.join('\n').trim() + '\n';
  }

  // ---------- 年度回顾（v10.0.0） ----------
  function buildYearReport(input, todayArg) {
    const data = input || {};
    const today = validDate(data.today) ? data.today : (validDate(todayArg) ? todayArg : todayISO());
    const year = /^\d{4}$/.test(String(data.year || '')) ? String(data.year) : today.slice(0, 4);
    const archive = Array.isArray(data.archive) ? data.archive : [];
    const entries = archive
      .filter((entry) => entry && validDate(entry.date) && entry.date.slice(0, 4) === year)
      .sort((a, b) => b.date.localeCompare(a.date));
    const readInYear = (Array.isArray(data.readDates) ? data.readDates : [])
      .filter((d) => validDate(d) && d.slice(0, 4) === year)
      .filter((d, i, arr) => arr.indexOf(d) === i)
      .sort();
    const readSet = new Set(readInYear);
    const favorites = data.favorites && typeof data.favorites === 'object' ? data.favorites : {};
    const notes = data.notes && typeof data.notes === 'object' ? data.notes : {};
    const focus = data.focus && typeof data.focus === 'object' ? data.focus : {};
    const done = data.done && typeof data.done === 'object' ? data.done : {};
    const excerpts = Array.isArray(data.excerpts) ? data.excerpts : [];
    const yearNotes = Object.values(notes)
      .filter((note) => note && validDate(note.date) && note.date.slice(0, 4) === year && String(note.text || '').trim())
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const readEntries = entries.filter((entry) => readSet.has(entry.date));
    let minutes = 0;
    readEntries.forEach((entry) => { minutes += readingMinutes(entry); });
    let focusSeconds = 0;
    Object.entries(focus).forEach(([date, secs]) => {
      if (validDate(date) && date.slice(0, 4) === year) focusSeconds += Math.max(0, Number(secs) || 0);
    });
    const months = [];
    let longestStreak = 0;
    for (let m = 1; m <= 12; m += 1) {
      const key = `${year}-${pad2(m)}`;
      const dates = readInYear.filter((d) => d.slice(0, 7) === key);
      months.push({ month: key, readDays: dates.length });
      longestStreak = Math.max(longestStreak, calcLongestStreak(dates));
    }
    const tags = getAllTags(entries);
    return {
      year,
      yearStart: `${year}-01-01`,
      yearEnd: `${year}-12-31`,
      entries,
      readDates: readInYear,
      readDays: readInYear.length,
      readEntries: readEntries.length,
      totalEntries: entries.length,
      longestStreak,
      favoritesCount: Object.keys(favorites).filter((k) => {
        const f = favorites[k];
        return f && validDate(f.date) && f.date.slice(0, 4) === year;
      }).length,
      notes: yearNotes,
      notesCount: yearNotes.length,
      excerptsCount: excerpts.filter((e) => String(e.ts || '').slice(0, 4) === year).length,
      doneCount: Object.keys(done).filter((d) => validDate(d) && d.slice(0, 4) === year && done[d]).length,
      focusMinutes: Math.round(focusSeconds / 60),
      tagCounts: tags,
      topTags: tags.slice(0, 5),
      months,
      minutes,
    };
  }

  function buildYearMarkdown(report) {
    if (!report) return '';
    const lines = [
      `# 年度回顾（${report.year} 年）`,
      '',
      `已读 ${report.readDays} 天 · 读完 ${report.readEntries} / ${report.totalEntries} 期 · 收藏 ${report.favoritesCount} 条 · 笔记 ${report.notesCount} 篇 · 摘录 ${report.excerptsCount} 条 · 专注 ${report.focusMinutes} 分钟 · 实践 ${report.doneCount} 天`,
      '',
    ];
    if (report.topTags && report.topTags.length) {
      lines.push(`常读主题：${report.topTags.map((t) => `${t.tag} ×${t.count}`).join('、')}`, '');
    }
    const activeMonths = (report.months || []).filter((m) => m.readDays > 0);
    if (activeMonths.length) {
      lines.push(`每月打卡：${report.months.map((m) => `${Number(m.month.slice(5))} 月 ${m.readDays} 天`).join(' · ')}`, '');
    }
    if (report.entries && report.entries.length) {
      lines.push('年度内容：', '');
      report.entries.forEach((entry) => {
        lines.push(`- ${shortDate(entry.date)} · ${entry.psychology.title} / ${entry.mao.title}`);
      });
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  // ---------- 每日提醒（v5.7.0） ----------
  function reminderDue(config, lastDate, today, hhmm) {
    if (!config || !config.enabled) return false;
    const time = /^\d{2}:\d{2}$/.test(String(config.time || '')) ? config.time : '08:00';
    if (!today || lastDate === today) return false;
    return String(hhmm || '') >= time;
  }

  // ---------- 我的摘录（v7.0.0） ----------
  const EXCERPT_MAX = 300;

  function normalizeExcerpts(value) {
    const list = Array.isArray(value) ? value : [];
    const out = [];
    const seen = new Set();
    list.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const text = String(item.text == null ? '' : item.text).replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!text) return;
      const key = text.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        text,
        from: String(item.from == null ? '' : item.from).replace(/\s+/g, ' ').trim().slice(0, 80),
        ts: String(item.ts == null ? '' : item.ts).slice(0, 40),
      });
    });
    out.sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
    return out.slice(0, EXCERPT_MAX);
  }

  function addExcerpt(excerpts, text, from, ts) {
    const list = normalizeExcerpts(excerpts);
    const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!clean) return { ok: false, error: '摘录内容不能为空', excerpts: list };
    if (list.some((e) => e.text.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '这条摘录已经在摘录本里了', excerpts: list };
    }
    if (list.length >= EXCERPT_MAX) {
      return { ok: false, error: `摘录本最多保存 ${EXCERPT_MAX} 条，请先删掉一些`, excerpts: list };
    }
    const next = normalizeExcerpts(list.concat([{
      text: clean,
      from: from == null ? '' : String(from),
      ts: ts == null ? '' : String(ts),
    }]));
    return { ok: true, excerpts: next };
  }

  function removeExcerpt(excerpts, index) {
    const list = normalizeExcerpts(excerpts);
    const i = Math.round(Number(index));
    if (!Number.isFinite(i) || i < 0 || i >= list.length) return list.slice();
    return list.slice(0, i).concat(list.slice(i + 1));
  }

  function filterExcerpts(excerpts, query) {
    const list = normalizeExcerpts(excerpts);
    const terms = String(query == null ? '' : query).trim().toLowerCase().split(/\s+/).filter(Boolean)
      .map((t) => (t.charAt(0) === '#' ? t.slice(1) : t))
      .filter(Boolean);
    if (!terms.length) return list;
    return list.filter((item) => {
      const hay = `${item.text} ${item.from}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }

  // ---------- 每日摘录（v7.6.0） ----------
  function pickExcerpt(excerpts, seed) {
    const list = (Array.isArray(excerpts) ? excerpts : []).filter((item) => item && typeof item.text === 'string' && item.text.trim());
    if (!list.length) return null;
    const key = String(seed == null ? '' : seed);
    let h = 2166136261;
    for (let i = 0; i < key.length; i += 1) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return list[Math.abs(h) % list.length];
  }

  // ---------- 打卡日历（v7.1.0） ----------
  function shiftMonth(year, monthIndex, delta) {
    const d = new Date(Date.UTC(Number(year) || 1970, (Number(monthIndex) || 0) + Math.round(Number(delta) || 0), 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  }

  function buildCalendar(readDates, year, monthIndex, today) {
    const y = Math.max(1970, Math.min(2100, Math.round(Number(year) || 1970)));
    const m = Math.max(0, Math.min(11, Math.round(Number(monthIndex) || 0)));
    const first = new Date(Date.UTC(y, m, 1));
    const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const startWeekday = (first.getUTCDay() + 6) % 7;
    const day = validDate(today) ? today : todayISO();
    const readSet = new Set(Array.isArray(readDates) ? readDates : []);
    const cells = [];
    const total = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
    for (let i = 0; i < total; i += 1) {
      const dayNum = i - startWeekday + 1;
      const d = new Date(Date.UTC(y, m, dayNum));
      const date = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
      const inMonth = dayNum >= 1 && dayNum <= daysInMonth;
      cells.push({
        date, day: inMonth ? dayNum : '', inMonth,
        isToday: date === day, isRead: readSet.has(date), isFuture: date > day,
      });
    }
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return {
      year: y, month: m, label: `${y} 年 ${m + 1} 月`, weeks,
      daysInMonth,
      readDays: cells.filter((c) => c.isRead).length,
    };
  }

  // ---------- 配色皮肤（v7.2.0） ----------
  const SKINS = ['paper', 'jade', 'amber', 'indigo', 'rose', 'slate'];

  function normalizeSkin(value) {
    return SKINS.includes(value) ? value : 'paper';
  }

  // ---------- 摘录本 Markdown 导出（v9.3.0） ----------
  function buildExcerptsMarkdown(excerpts) {
    const list = normalizeExcerpts(excerpts);
    const lines = ['# 我的摘录', '', `> 导出日期：${todayISO()}`, ''];
    if (!list.length) lines.push('（还没有摘录）', '');
    list.forEach((ex) => {
      lines.push(`> ${ex.text}`, '');
      const meta = [ex.from, ex.ts ? ex.ts.slice(0, 10) : ''].filter(Boolean).join(' · ');
      if (meta) lines.push(`— ${meta}`, '');
    });
    return lines.join('\n').trim() + '\n';
  }

  return {
    KIND_LABEL, pad2, isoDate, todayISO, parseISO, addDays, weekdayCN, shortDate, longDate,
    validDate, normalizeCard, normalizeEntry, normalizeEntries, calcStreak, weekDates,
    buildHeatmap, buildDayMarkdown, buildMarkdownExport, buildRoute, buildShareText, buildWeeklyMarkdown,
    buildWeeklyReview, calcLongestStreak, calcLongestDoneStreak, entryNeighbors, escapeRegExp, filterEntries,
    getAllTags, highlightSegments, mergeUserData, normalizeBackup, backupChecksum, parseQuery, parseRoute,
    pickRandomEntry, readingLabel, readingMinutes, searchEntries, sourceLabel, truncateText, countTextChars, oldestUnread,
    weekProgress, weekGoalReached, initialReview, rateReview, buildReviewQueue, reviewDueCount, speechText, streakMilestone,
    weekGoalProgress, buildAchievements, buildMonthlyReport, buildMonthlyMarkdown, buildYearReport, buildYearMarkdown, addSearchHistory, monthReadStats,
    filterFavorites, filterNotes, clampRatio, availableMonths, reminderDue, formatMMSS, addFocusRecord, totalFocusSeconds, countUnread, normalizeReminder,
    normalizeExcerpts, addExcerpt, removeExcerpt, filterExcerpts, pickExcerpt,
    shiftMonth, buildCalendar, normalizeSkin, buildExcerptsMarkdown,
  };
});
