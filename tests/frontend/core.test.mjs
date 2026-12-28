import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../../docs/core.js');

function entry(date, over = {}) {
  return Core.normalizeEntry({
    date,
    generated_at: `${date}T07:30:00`,
    mode: 'curated',
    source: 'offline',
    psychology: {
      title: over.psyTitle || '心流',
      content: '全神贯注时忘记时间。',
      plain: '你有没有过一抬头发现两小时过去了的时刻，那就是心流。',
      action: over.action || '专注二十五分钟。',
      question: '今天什么时候最专注？',
      tags: over.psyTags || ['心理', '成长'],
      plain_ai: false,
      source: '积极心理学',
    },
    mao: {
      title: over.maoTitle || '实事求是',
      excerpt: '实事求是。',
      plain: '从真实情况出发找办法，不靠想象，也不照搬书本上的结论。',
      action: '先调查再下结论。',
      question: '最近哪件事需要先调查？',
      tags: over.maoTags || ['毛选', '实践'],
      plain_ai: false,
      source: '测试出处',
    },
  });
}

test('calcStreak counts consecutive days ending today or yesterday', () => {
  assert.equal(Core.calcStreak([], '2026-12-21'), 0);
  assert.equal(Core.calcStreak(['2026-12-21'], '2026-12-21'), 1);
  assert.equal(Core.calcStreak(['2026-12-19', '2026-12-20', '2026-12-21'], '2026-12-21'), 3);
  assert.equal(Core.calcStreak(['2026-12-19', '2026-12-20'], '2026-12-21'), 2);
  assert.equal(Core.calcStreak(['2026-12-18', '2026-12-20'], '2026-12-21'), 1);
  assert.equal(Core.calcStreak(['2026-12-19', '2026-12-21'], '2026-12-21'), 1);
});

test('weekDates returns Monday through Sunday', () => {
  assert.deepEqual(Core.weekDates('2026-12-21'), [
    '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
    '2026-12-25', '2026-12-26', '2026-12-27',
  ]);
  assert.equal(Core.weekDates('2026-12-27')[0], '2026-12-21');
  assert.equal(Core.weekDates('2026-12-27')[6], '2026-12-27');
});

test('normalizeEntry migrates old payload and fills action/question/tags', () => {
  const old = {
    date: '2026-10-23',
    generated_at: '2026-10-23T17:28:57',
    mode: 'live',
    source: 'offline',
    psychology: {
      title: '错失恐惧后倦怠',
      content: '因长期害怕错过信息而持续在线，最终感到麻木和厌烦。',
      plain: '你有过这种状态吗：手机一响就紧张，刷完又觉得累，还是不敢关通知。',
      insight: '关掉非必要通知两小时试试。',
      source: 'LLM 实时生成',
    },
    mao: {
      title: '外因是条件，内因是根据',
      excerpt: '外因是变化的条件，内因是变化的根据，外因通过内因而起作用。',
      plain: '环境只是条件，真正决定你变成什么样的是你自己，先把自己这块料炼硬。',
      source: '《矛盾论》（1937）',
      insight: '',
    },
    pools: { psychology: [], mao: [] },
  };
  const normalized = Core.normalizeEntry(old);
  assert.equal(normalized.schema_version, 2);
  assert.equal(normalized.psychology.action, '关掉非必要通知两小时试试。');
  assert.match(normalized.mao.action, /外因是条件/);
  assert.match(normalized.mao.question, /外因是条件/);
  assert.equal(normalized.psychology.plain_ai, false);
  assert.deepEqual(normalized.psychology.tags, ['心理']);
  assert.equal('pools' in normalized, false);
  assert.equal(Core.normalizeEntry({ date: 'bad' }), null);
});

test('normalizeEntries dedupes by date and sorts ascending', () => {
  const entries = Core.normalizeEntries([entry('2026-12-21'), entry('2026-12-19'), entry('2026-12-21', { psyTitle: '覆盖后' })]);
  assert.deepEqual(entries.map((e) => e.date), ['2026-12-19', '2026-12-21']);
  assert.equal(entries[1].psychology.title, '覆盖后');
});

test('filterEntries searches both cards and combines tag filter', () => {
  const entries = [
    entry('2026-12-20', { psyTitle: '损失厌恶', psyTags: ['心理', '决策'] }),
    entry('2026-12-21', { psyTitle: '心流', psyTags: ['心理', '成长'], maoTags: ['毛选', '学习'] }),
  ];
  assert.equal(Core.filterEntries(entries, '', '全部').length, 2);
  assert.equal(Core.filterEntries(entries, '', '全部')[0].date, '2026-12-21');
  assert.deepEqual(Core.filterEntries(entries, '', '决策').map((e) => e.date), ['2026-12-20']);
  assert.deepEqual(Core.filterEntries(entries, '', '学习').map((e) => e.date), ['2026-12-21']);
  assert.deepEqual(Core.filterEntries(entries, '损失厌恶', '').map((e) => e.date), ['2026-12-20']);
  assert.equal(Core.filterEntries(entries, '损失厌恶', '成长').length, 0);
  assert.equal(Core.filterEntries(entries, '不存在的词', '').length, 0);
});

test('getAllTags returns unique tags sorted by count', () => {
  const tags = Core.getAllTags([entry('2026-12-20'), entry('2026-12-21', { psyTags: ['心理', '决策'], maoTags: ['毛选', '实践'] })]);
  assert.equal(tags.length, 5);
  assert.deepEqual([...tags.map((x) => x.tag)].sort(), ['心理', '实践', '毛选', '成长', '决策'].sort());
  assert.equal(tags.find((x) => x.tag === '心理').count, 2);
  assert.equal(tags.find((x) => x.tag === '毛选').count, 2);
  assert.equal(tags.find((x) => x.tag === '决策').count, 1);
  // 计数降序：前三个并列 2 次，后两个并列 1 次（同计数内部顺序交给 ICU 排序，不写死）
  assert.deepEqual(tags.map((x) => x.count), [2, 2, 2, 1, 1]);
});

test('buildWeeklyReview aggregates only this week', () => {
  const archive = Core.normalizeEntries([
    entry('2026-12-20', { action: '上周日动作' }),
    entry('2026-12-21', { psyTags: ['心理', '成长'] }),
    entry('2026-12-23', { psyTags: ['心理', '决策'] }),
  ]);
  const review = Core.buildWeeklyReview({
    archive,
    today: '2026-12-24',
    readDates: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-20'],
    favorites: { '2026-12-21:mao': { date: '2026-12-21', kind: 'mao', title: '实事求是' } },
    notes: {
      '2026-12-21': { date: '2026-12-21', text: '今天的笔记' },
      '2026-12-20': { date: '2026-12-20', text: '上周笔记' },
      '2026-12-23': { date: '2026-12-23', text: '   ' },
    },
  });
  assert.equal(review.weekStart, '2026-12-21');
  assert.equal(review.weekEnd, '2026-12-27');
  assert.deepEqual(review.entries.map((e) => e.date), ['2026-12-23', '2026-12-21']);
  assert.equal(review.daysRead, 3);
  assert.equal(review.favoritesCount, 1);
  assert.equal(review.notes.length, 1);
  assert.equal(review.topTags.length, 3);
  assert.equal(review.topTags[0].count, 2);
  assert.deepEqual([...review.topTags.map((x) => x.tag)].sort(), ['心理', '毛选', '实践'].sort());
});

test('buildShareText includes key sections', () => {
  const text = Core.buildShareText(entry('2026-12-21'), 'psychology');
  assert.match(text, /每日一思 · 心理哲学/);
  assert.match(text, /大白话/);
  assert.match(text, /今日一用/);
  assert.match(text, /想一想/);
  assert.equal(Core.buildShareText(null, 'mao'), '');
});

test('sourceLabel covers all sources', () => {
  assert.equal(Core.sourceLabel('online'), '实时生成');
  assert.equal(Core.sourceLabel('mixed'), '部分实时 · 部分精选');
  assert.equal(Core.sourceLabel('offline'), '本地精选库');
});

test('parseQuery splits words and #tags', () => {
  assert.deepEqual(Core.parseQuery('  #决策 心流  损失 '), {
    raw: '#决策 心流  损失', text: '心流 损失', words: ['心流', '损失'], tags: ['决策'],
    flags: { fav: false, unread: false, read: false, note: false },
  });
  assert.deepEqual(Core.parseQuery(''), {
    raw: '', text: '', words: [], tags: [],
    flags: { fav: false, unread: false, read: false, note: false },
  });
});

test('parseQuery and searchEntries support is: operators (v7.3.0)', () => {
  const parsed = Core.parseQuery('is:fav 心流 is:note');
  assert.deepEqual(parsed.words, ['心流']);
  assert.deepEqual(parsed.flags, { fav: true, unread: false, read: false, note: true });
  const entries = [
    entry('2026-12-20'),
    entry('2026-12-21', { psyTitle: '心流', psyTags: ['心理', '成长'] }),
  ];
  const readDates = new Set(['2026-12-20']);
  const favorites = { '2026-12-21:mao': 1 };
  const notes = { '2026-12-21': '写一段' };
  assert.deepEqual(Core.searchEntries(entries, { query: 'is:unread', readDates }).map((e) => e.date), ['2026-12-21']);
  assert.deepEqual(Core.searchEntries(entries, { query: 'is:read', readDates }).map((e) => e.date), ['2026-12-20']);
  assert.deepEqual(Core.searchEntries(entries, { query: 'is:fav', favorites }).map((e) => e.date), ['2026-12-21']);
  assert.deepEqual(Core.searchEntries(entries, { query: 'is:note', notes }).map((e) => e.date), ['2026-12-21']);
  assert.deepEqual(Core.searchEntries(entries, { query: 'is:unread 心流', readDates }).map((e) => e.date), ['2026-12-21']);
  assert.deepEqual(Core.searchEntries(entries, { query: 'is:fav is:note', favorites, notes }).map((e) => e.date), ['2026-12-21']);
});

test('filterEntries supports multi-word AND and #tag tokens', () => {
  const entries = [
    entry('2026-12-20', { psyTitle: '损失厌恶', psyTags: ['心理', '决策'] }),
    entry('2026-12-21', { psyTitle: '心流', psyTags: ['心理', '成长'] }),
  ];
  assert.deepEqual(Core.filterEntries(entries, '损失 决策', '').map((e) => e.date), ['2026-12-20']);
  assert.deepEqual(Core.filterEntries(entries, '损失 学习', '').map((e) => e.date), []);
  assert.deepEqual(Core.filterEntries(entries, '#决策', '').map((e) => e.date), ['2026-12-20']);
  assert.deepEqual(Core.filterEntries(entries, '#决策 损失', '').map((e) => e.date), ['2026-12-20']);
});

test('highlightSegments marks matched terms and stays safe', () => {
  const segs = Core.highlightSegments('今天的心流与决策', '心流 #决策');
  assert.deepEqual(segs.filter((s) => s.hit).map((s) => s.text), ['心流', '决策']);
  assert.equal(segs.map((s) => s.text).join(''), '今天的心流与决策');
  assert.deepEqual(Core.highlightSegments('a(b)', '(b)'), [
    { text: 'a', hit: false }, { text: '(b)', hit: true },
  ]);
  assert.deepEqual(Core.highlightSegments('原文', ''), [{ text: '原文', hit: false }]);
});

test('searchEntries applies month, status, favorites and sort', () => {
  const entries = [
    entry('2026-11-30', { psyTitle: '旧月' }),
    entry('2026-12-20', { psyTitle: '损失厌恶', psyTags: ['心理', '决策'] }),
    entry('2026-12-21', { psyTitle: '心流' }),
  ];
  assert.deepEqual(Core.searchEntries(entries, { month: '2026-12' }).map((e) => e.date), ['2026-12-21', '2026-12-20']);
  assert.deepEqual(Core.searchEntries(entries, { month: '2026-12', sort: 'old' }).map((e) => e.date), ['2026-12-20', '2026-12-21']);
  assert.deepEqual(Core.searchEntries(entries, { readDates: ['2026-12-20'], status: 'unread' }).map((e) => e.date), ['2026-12-21', '2026-11-30']);
  assert.deepEqual(
    Core.searchEntries(entries, { favorites: { '2026-12-21:mao': { date: '2026-12-21', kind: 'mao' } }, status: 'fav' }).map((e) => e.date),
    ['2026-12-21']
  );
  assert.equal(Core.searchEntries(entries, { query: '损失', tag: '决策' }).length, 1);
});

test('reading time, truncation and streaks', () => {
  const e = entry('2026-12-21');
  assert.ok(Core.readingMinutes(e) >= 1);
  assert.match(Core.readingLabel(e), /^约 \d+ 分钟$/);
  assert.equal(Core.truncateText('一二三四五六', 4), '一二三…');
  assert.equal(Core.truncateText('短', 4), '短');
  assert.equal(Core.calcLongestStreak(['2026-12-18', '2026-12-19', '2026-12-21', '2026-12-22', '2026-12-23']), 3);
  assert.equal(Core.calcLongestStreak([]), 0);
  assert.equal(Core.calcLongestStreak(['bad', '2026-12-21', '2026-12-21']), 1);
});

test('weekProgress and buildHeatmap', () => {
  const progress = Core.weekProgress(['2026-12-21', '2026-12-22', '2026-12-28'], '2026-12-24');
  assert.equal(progress.daysRead, 2);
  assert.equal(progress.longest, 2);
  const heat = Core.buildHeatmap(['2026-12-21'], '2026-12-24', 2);
  assert.equal(heat.weeks, 2);
  assert.equal(heat.columns.length, 2);
  assert.equal(heat.columns[0][0].date, '2026-12-14');
  assert.equal(heat.end, '2026-12-27');
  const cells = heat.columns.flat();
  assert.equal(cells.find((c) => c.date === '2026-12-21').read, true);
  assert.equal(cells.find((c) => c.date === '2026-12-25').future, true);
});

test('entryNeighbors and pickRandomEntry', () => {
  const entries = [entry('2026-12-21'), entry('2026-12-19'), entry('2026-12-20')];
  assert.deepEqual(Core.entryNeighbors(entries, '2026-12-20'), { prev: '2026-12-19', next: '2026-12-21', index: 2, total: 3 });
  assert.deepEqual(Core.entryNeighbors(entries, '2026-12-19'), { prev: null, next: '2026-12-20', index: 1, total: 3 });
  assert.equal(Core.entryNeighbors(entries, '2026-12-25').prev, null);
  assert.equal(Core.pickRandomEntry([], null), null);
  assert.equal(Core.pickRandomEntry(entries, '2026-12-20', () => 0).date, '2026-12-21');
  assert.equal(Core.pickRandomEntry(entries, null, () => 0.99).date, '2026-12-20');
  assert.equal(Core.pickRandomEntry([entry('2026-12-21')], '2026-12-21', () => 0).date, '2026-12-21');
});

test('parseRoute and buildRoute round-trip', () => {
  assert.deepEqual(Core.parseRoute(''), { name: 'today', params: {} });
  assert.deepEqual(Core.parseRoute('#archive'), { name: 'archive', params: {} });
  assert.deepEqual(Core.parseRoute('#archive?q=%E5%BF%83%E6%B5%81&tag=%E5%86%B3%E7%AD%96&status=unread&sort=old'), {
    name: 'archive', params: { q: '心流', tag: '决策', status: 'unread', sort: 'old' },
  });
  assert.deepEqual(Core.parseRoute('#mine'), { name: 'mine', params: {} });
  assert.deepEqual(Core.parseRoute('#read=2026-12-21'), { name: 'read', date: '2026-12-21', params: {} });
  assert.equal(Core.buildRoute({ name: 'today' }), '#today');
  assert.equal(Core.buildRoute({ name: 'archive', params: { q: '心流', tag: '决策', status: 'unread', month: '2026-12', sort: 'old' } }), '#archive?q=%E5%BF%83%E6%B5%81&tag=%E5%86%B3%E7%AD%96&status=unread&month=2026-12&sort=old');
  assert.equal(Core.buildRoute({ name: 'archive', params: { tag: '全部' } }), '#archive');
  assert.equal(Core.buildRoute({ name: 'mine' }), '#mine');
  assert.equal(Core.buildRoute({ name: 'read', date: '2026-12-21' }), '#read=2026-12-21');
  assert.equal(Core.buildRoute({ name: 'read', date: 'bad' }), '#today');
});

test('normalizeBackup validates payload and reports skips', () => {
  assert.deepEqual(Core.normalizeBackup(null), { ok: false, error: '备份文件不是有效的 JSON 对象' });
  assert.deepEqual(Core.normalizeBackup({ app: 'other' }), { ok: false, error: '不是每日一思的备份文件' });
  const res = Core.normalizeBackup({
    app: 'daily-apk',
    readDates: ['2026-12-21', 'bad', '2026-12-21'],
    favorites: {
      ok: { date: '2026-12-21', kind: 'mao', title: '实事求是', savedAt: '2026-12-21T08:00:00' },
      bad: { date: 'x', kind: 'mao', title: 't' },
    },
    notes: {
      '2026-12-21': { date: '2026-12-21', text: '笔记', updatedAt: '2026-12-21T09:00:00' },
      bad: { date: '2026-12-21', text: '' },
    },
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.data.readDates, ['2026-12-21']);
  assert.deepEqual(Object.keys(res.data.favorites), ['2026-12-21:mao']);
  assert.deepEqual(Object.keys(res.data.notes), ['2026-12-21']);
  assert.deepEqual(res.skipped, { reads: 1, favs: 1, notes: 1, review: 0, focus: 0, excerpts: 0, done: 0 });
});

test('mergeUserData unions reads and keeps the newest note/favorite', () => {
  const current = {
    readDates: ['2026-12-20'],
    favorites: { '2026-12-20:mao': { date: '2026-12-20', kind: 'mao', title: '旧', savedAt: '2026-12-20T08:00:00' } },
    notes: { '2026-12-20': { date: '2026-12-20', text: '旧笔记', updatedAt: '2026-12-20T08:00:00' } },
  };
  const incoming = {
    readDates: ['2026-12-20', '2026-12-21'],
    favorites: {
      '2026-12-20:mao': { date: '2026-12-20', kind: 'mao', title: '新', savedAt: '2026-12-21T08:00:00' },
      '2026-12-21:psychology': { date: '2026-12-21', kind: 'psychology', title: '心流', savedAt: '2026-12-21T08:00:00' },
    },
    notes: {
      '2026-12-20': { date: '2026-12-20', text: '新笔记', updatedAt: '2026-12-21T08:00:00' },
      '2026-12-21': { date: '2026-12-21', text: '今天的', updatedAt: '2026-12-21T08:00:00' },
    },
  };
  const merged = Core.mergeUserData(current, incoming);
  assert.deepEqual(merged.data.readDates, ['2026-12-20', '2026-12-21']);
  assert.equal(merged.data.favorites['2026-12-20:mao'].title, '新');
  assert.equal(Object.keys(merged.data.favorites).length, 2);
  assert.equal(merged.data.notes['2026-12-20'].text, '新笔记');
  assert.equal(Object.keys(merged.data.notes).length, 2);
  assert.deepEqual(merged.added, { reads: 1, favs: 1, notes: 1, review: 0, focus: 0, excerpts: 0, done: 0 });
  assert.deepEqual(merged.updated, { notes: 1, review: 0, focus: 0 });
});

test('buildMarkdownExport and buildWeeklyMarkdown produce readable text', () => {
  const md = Core.buildMarkdownExport({
    readDates: ['2026-12-21', '2026-12-20'],
    favorites: { '2026-12-21:mao': { date: '2026-12-21', kind: 'mao', title: '实事求是', savedAt: '2026-12-21T08:00:00' } },
    notes: { '2026-12-21': { date: '2026-12-21', text: '今天有收获' } },
  }, [entry('2026-12-21')]);
  assert.match(md, /阅读手账/);
  assert.match(md, /已读天数：2 天 · 最长连续：2 天/);
  assert.match(md, /### 2026-12-21 · 毛选精选 · 实事求是/);
  assert.match(md, /今天有收获/);
  const weekly = Core.buildWeeklyMarkdown({
    weekStart: '2026-12-21', weekEnd: '2026-12-27', daysRead: 2, favoritesCount: 1,
    topTags: [{ tag: '心理', count: 2 }],
    entries: [entry('2026-12-21')],
    notes: [{ date: '2026-12-21', text: '笔记' }],
  });
  assert.match(weekly, /本周回顾/);
  assert.match(weekly, /已读 2 \/ 7 天 · 收藏 1 条 · 笔记 1 篇/);
  assert.match(weekly, /常读主题：心理 ×2/);
  assert.match(weekly, /> 12\.21：笔记/);
  assert.equal(Core.buildWeeklyMarkdown(null), '');
});

test('buildShareText appends an optional URL line', () => {
  const withUrl = Core.buildShareText(entry('2026-12-21'), 'mao', 'https://example.com/#read=2026-12-21');
  assert.match(withUrl, /阅读本期：https:\/\/example\.com\/#read=2026-12-21/);
  const without = Core.buildShareText(entry('2026-12-21'), 'mao');
  assert.doesNotMatch(without, /阅读本期/);
});

test('spaced review schedules and advances', () => {
  const first = Core.initialReview('2026-12-21', '2026-12-21');
  assert.deepEqual(first, { date: '2026-12-21', step: 0, due: '2026-12-22', reviews: 0 });
  const again = Core.rateReview({ date: '2026-12-21', step: 3, due: '2026-12-22', reviews: 2 }, 'again', '2026-12-22');
  assert.equal(again.step, 0);
  assert.equal(again.due, '2026-12-23');
  assert.equal(again.reviews, 3);
  const good = Core.rateReview(first, 'good', '2026-12-22');
  assert.equal(good.step, 1);
  assert.equal(good.due, '2026-12-25');
  const easy = Core.rateReview(first, 'easy', '2026-12-22');
  assert.equal(easy.step, 2);
  assert.equal(easy.due, '2026-12-29');
  assert.equal(Core.rateReview(null, 'good', '2026-12-22').step, 1);
});

test('review queue filters by due date and orders oldest first', () => {
  const entries = [entry('2026-12-20'), entry('2026-12-21'), entry('2026-12-22')];
  const review = {
    '2026-12-20': { date: '2026-12-20', step: 0, due: '2026-12-22', reviews: 0 },
    '2026-12-21': { date: '2026-12-21', step: 1, due: '2026-12-21', reviews: 1 },
    '2026-12-22': { date: '2026-12-22', step: 0, due: '2026-12-25', reviews: 0 },
    '2026-12-23': { date: '2026-12-23', step: 0, due: '2026-12-20', reviews: 0 },
  };
  const queue = Core.buildReviewQueue(entries, review, '2026-12-22');
  assert.equal(queue.length, 2);
  assert.equal(queue[0].date, '2026-12-21');
  assert.equal(queue[1].date, '2026-12-20');
  assert.equal(Core.buildReviewQueue(entries, review, '2026-12-22', 1).length, 1);
  assert.equal(Core.reviewDueCount(review, '2026-12-22'), 3);
  assert.equal(Core.reviewDueCount(null, '2026-12-22'), 0);
});

test('speechText includes both cards or one card', () => {
  const e = entry('2026-12-21', { psyTitle: '心流', maoTitle: '实事求是' });
  const all = Core.speechText(e);
  assert.match(all, /心理哲学：心流/);
  assert.match(all, /毛选精选：实事求是/);
  assert.match(all, /大白话：/);
  assert.match(all, /今日一用：/);
  const one = Core.speechText(e, 'mao');
  assert.match(one, /毛选精选：实事求是/);
  assert.doesNotMatch(one, /心理哲学：心流/);
  assert.equal(Core.speechText(null), '');
});

test('weekGoalProgress tracks weekly reading target', () => {
  const gp = Core.weekGoalProgress(['2026-12-21', '2026-12-22', '2026-12-16'], '2026-12-23', 3);
  assert.equal(gp.target, 3);
  assert.equal(gp.read, 2);
  assert.equal(gp.remaining, 1);
  assert.equal(gp.met, false);
  assert.ok(Math.abs(gp.ratio - 2 / 3) < 0.01);
  assert.equal(gp.daysLeft, 5);
  const met = Core.weekGoalProgress(['2026-12-21', '2026-12-22', '2026-12-23'], '2026-12-23', 1);
  assert.equal(met.met, true);
  assert.equal(met.ratio, 1);
  const clamp = Core.weekGoalProgress([], '2026-12-23', 99);
  assert.equal(clamp.target, 7);
});

test('buildAchievements derives badges from reading activity', () => {
  const readDates = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
  const notes = {
    '2026-12-21': { date: '2026-12-21', text: 'a' },
    '2026-12-22': { date: '2026-12-22', text: 'b' },
    '2026-12-23': { date: '2026-12-23', text: '' },
  };
  const favorites = { '2026-12-21:mao': {}, '2026-12-22:psychology': {} };
  const badges = Core.buildAchievements({ readDates, favorites, notes, today: '2026-12-27' });
  const map = Object.fromEntries(badges.map((b) => [b.id, b]));
  assert.equal(badges.length, 15);
  assert.equal(map['first-read'].earned, true);
  assert.equal(map['streak-7'].earned, true);
  assert.equal(map['full-week'].earned, true);
  assert.equal(map['total-10'].earned, false);
  assert.equal(map['total-10'].progress, 7);
  assert.equal(map['note-3'].progress, 2);
  assert.equal(map['favorite-5'].progress, 2);
  assert.equal(map['streak-30'].earned, false);
  assert.equal(Core.buildAchievements({}).length, 15);
  const more = Object.fromEntries(Core.buildAchievements({ done: { '2026-12-01': true, '2026-12-02': true }, excerpts: [{ text: 'a' }, { text: 'b' }], focus: { '2026-12-01': 600 } }).map((b) => [b.id, b]));
  assert.equal(more['done-10'].progress, 2);
  assert.equal(more['excerpt-10'].progress, 2);
  assert.equal(more['focus-60'].progress, 10);
});

test('buildMonthlyReport and buildMonthlyMarkdown summarize a month', () => {
  const archive = [
    { date: '2026-12-01', psychology: { title: 'A', tags: ['认知', '决策'] }, mao: { title: 'B', tags: ['实践'] } },
    { date: '2026-12-21', psychology: { title: 'C', tags: ['认知'] }, mao: { title: 'D', tags: ['实践', '群众'] } },
    { date: '2026-11-30', psychology: { title: 'E', tags: ['历史'] }, mao: { title: 'F', tags: ['历史'] } },
  ];
  const readDates = ['2026-12-01', '2026-12-21', '2026-12-22', '2026-11-30'];
  const favorites = {
    '2026-12-01:mao': { date: '2026-12-01', kind: 'mao' },
    '2026-11-30:mao': { date: '2026-11-30', kind: 'mao' },
  };
  const notes = {
    '2026-12-21': { date: '2026-12-21', text: 'x' },
    '2026-12-22': { date: '2026-12-22', text: ' ' },
    '2026-11-30': { date: '2026-11-30', text: 'y' },
  };
  const report = Core.buildMonthlyReport({ archive, readDates, favorites, notes, today: '2026-12-28' });
  assert.equal(report.month, '2026-12');
  assert.equal(report.daysInMonth, 31);
  assert.equal(report.entries.length, 2);
  assert.equal(report.readDays, 3);
  assert.equal(report.readEntries, 2);
  assert.equal(report.longestStreak, 2);
  assert.equal(report.favoritesCount, 1);
  assert.equal(report.notesCount, 1);
  assert.equal(report.minutes, 2);
  assert.equal(report.topTags.length, 3);
  const md = Core.buildMonthlyMarkdown(report);
  assert.match(md, /# 本月回顾（2026 年 12 月）/);
  assert.match(md, /- 12\.21 · C \/ D/);
  assert.match(md, /> 12\.21：x/);
  const empty = Core.buildMonthlyReport({}, '2026-12-28');
  assert.equal(empty.entries.length, 0);
  assert.equal(empty.daysInMonth, 31);
});

test('addSearchHistory keeps recent unique queries', () => {
  let h = Core.addSearchHistory([], '  认知  ', 3);
  assert.deepEqual(h, ['认知']);
  h = Core.addSearchHistory(h, '心流', 3);
  assert.deepEqual(h, ['心流', '认知']);
  h = Core.addSearchHistory(h, '认知', 3);
  assert.deepEqual(h, ['认知', '心流']);
  h = Core.addSearchHistory(h, '毛选 实践', 3);
  assert.deepEqual(h, ['毛选 实践', '认知', '心流']);
  h = Core.addSearchHistory(h, '新词', 3);
  assert.deepEqual(h, ['新词', '毛选 实践', '认知']);
  assert.deepEqual(Core.addSearchHistory([], '   ', 3), []);
  assert.deepEqual(Core.addSearchHistory(null, 'a', 0), ['a']);
});

test('monthReadStats aggregates reading progress by month', () => {
  const entries = [
    { date: '2026-12-01' }, { date: '2026-12-21' }, { date: '2026-11-30' }, { date: 'bad' }, null,
  ];
  const stats = Core.monthReadStats(entries, ['2026-12-01', '2026-11-30', '2026-10-05']);
  assert.deepEqual(stats, [
    { month: '2026-12', total: 2, read: 1, rate: 50 },
    { month: '2026-11', total: 1, read: 1, rate: 100 },
  ]);
  assert.deepEqual(Core.monthReadStats([], []), []);
});

test('normalizeBackup and mergeUserData support review, goal and search history', () => {
  const backup = {
    app: 'daily-apk', schema_version: 3,
    readDates: ['2026-12-21'],
    favorites: {}, notes: {},
    review: {
      '2026-12-21': { date: '2026-12-21', step: 2, due: '2026-12-24', reviews: 3, lastRating: 'good', lastReviewed: '2026-12-21' },
      'bad': { date: 'bad' },
    },
    goal: 5,
    searchHistory: ['认知', '心流', '认知', ''],
  };
  const parsed = Core.normalizeBackup(backup);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.review['2026-12-21'].step, 2);
  assert.equal(parsed.data.goal, 5);
  assert.deepEqual(parsed.data.searchHistory, ['认知', '心流']);
  assert.equal(parsed.skipped.review, 1);
  const merged = Core.mergeUserData(
    {
      readDates: [], favorites: {}, notes: {},
      review: { '2026-12-21': { date: '2026-12-21', step: 1, due: '2026-12-22', reviews: 1 } },
      goal: 3, searchHistory: ['旧词'],
    },
    parsed.data
  );
  assert.equal(merged.data.review['2026-12-21'].reviews, 3);
  assert.equal(merged.added.review, 0);
  assert.equal(merged.updated.review, 1);
  assert.equal(merged.data.goal, 5);
  assert.deepEqual(merged.data.searchHistory, ['旧词', '认知', '心流']);
});

test('filterFavorites and filterNotes search saved items locally', () => {
  const favorites = {
    '2026-12-21:mao': { date: '2026-12-21', kind: 'mao', title: '实事求是', savedAt: '2026-12-21T08:00:00' },
    '2026-12-20:psychology': { date: '2026-12-20', kind: 'psychology', title: '心流', savedAt: '2026-12-20T08:00:00' },
    bad: { date: 'x', kind: 'mao', title: '坏' },
  };
  assert.equal(Core.filterFavorites(favorites, '').length, 2);
  assert.equal(Core.filterFavorites(favorites, '实事求是')[0].date, '2026-12-21');
  assert.equal(Core.filterFavorites(favorites, '心流 2026-12').length, 1);
  assert.equal(Core.filterFavorites(favorites, '不存在').length, 0);
  const notes = {
    '2026-12-21': { date: '2026-12-21', text: '今天的收获' },
    '2026-12-20': { date: '2026-12-20', text: '心流体验' },
    bad: { date: 'x', text: '坏' },
  };
  assert.equal(Core.filterNotes(notes, '').length, 2);
  assert.equal(Core.filterNotes(notes, '心流')[0].date, '2026-12-20');
  assert.equal(Core.filterNotes(notes, '心流 12-20').length, 1);
  assert.equal(Core.filterNotes(notes, '不存在').length, 0);
});

test('clampRatio normalizes reader progress', () => {
  assert.equal(Core.clampRatio(-1), 0);
  assert.equal(Core.clampRatio('abc'), 0);
  assert.equal(Core.clampRatio(0.42), 0.42);
  assert.equal(Core.clampRatio(1.7), 1);
});

test('availableMonths lists months newest first with counts', () => {
  const months = Core.availableMonths([
    entry('2026-12-21'), entry('2026-12-20'), entry('2026-11-05'), { date: 'bad' },
  ]);
  assert.deepEqual(months, [{ month: '2026-12', count: 2 }, { month: '2026-11', count: 1 }]);
  assert.deepEqual(Core.availableMonths([]), []);
});

test('reminderDue fires once per day after the chosen time', () => {
  const cfg = { enabled: true, time: '08:00' };
  assert.equal(Core.reminderDue(cfg, '', '2026-12-28', '07:59'), false);
  assert.equal(Core.reminderDue(cfg, '', '2026-12-28', '08:00'), true);
  assert.equal(Core.reminderDue(cfg, '2026-12-28', '2026-12-28', '09:00'), false);
  assert.equal(Core.reminderDue({ enabled: false, time: '08:00' }, '', '2026-12-28', '09:00'), false);
  assert.equal(Core.reminderDue({ enabled: true, time: 'bad' }, '', '2026-12-28', '08:00'), true);
  assert.equal(Core.reminderDue(null, '', '2026-12-28', '09:00'), false);
});

test('formatMMSS formats remaining seconds', () => {
  assert.equal(Core.formatMMSS(0), '00:00');
  assert.equal(Core.formatMMSS(59), '00:59');
  assert.equal(Core.formatMMSS(180), '03:00');
  assert.equal(Core.formatMMSS(61.9), '01:01');
  assert.equal(Core.formatMMSS(-5), '00:00');
  assert.equal(Core.formatMMSS('abc'), '00:00');
});

test('addFocusRecord accumulates seconds and ignores bad input', () => {
  let focus = Core.addFocusRecord({}, '2026-12-28', 120);
  assert.equal(focus['2026-12-28'], 120);
  focus = Core.addFocusRecord(focus, '2026-12-28', 60.4);
  assert.equal(focus['2026-12-28'], 180);
  assert.deepEqual(Core.addFocusRecord(focus, 'bad', 60), focus);
  assert.deepEqual(Core.addFocusRecord(focus, '2026-12-29', 0), focus);
  const many = {};
  for (let i = 0; i < 200; i += 1) many[`2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`] = 60;
  assert.ok(Object.keys(Core.addFocusRecord(many, '2026-12-30', 30)).length <= 180);
});

test('backup v4 round-trips focus records and reminder settings', () => {
  const parsed = Core.normalizeBackup({
    app: 'daily-apk', schema_version: 4,
    readDates: ['2026-12-28'], favorites: {}, notes: {}, review: {},
    focus: { '2026-12-28': 180, 'bad': 20, '2026-12-27': 0 },
    reminder: { enabled: true, time: '07:30' },
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.focus['2026-12-28'], 180);
  assert.equal(parsed.skipped.focus, 2);
  assert.deepEqual(parsed.data.reminder, { enabled: true, time: '07:30' });
  const merged = Core.mergeUserData(
    { readDates: [], favorites: {}, notes: {}, review: {}, focus: { '2026-12-28': 60 }, reminder: { enabled: false, time: '09:00' } },
    parsed.data
  );
  assert.equal(merged.data.focus['2026-12-28'], 180);
  assert.equal(merged.updated.focus, 1);
  assert.equal(merged.added.focus, 0);
  assert.equal(merged.data.reminder.enabled, true);
  assert.deepEqual(Core.normalizeReminder({ enabled: 1, time: 'xx' }), { enabled: true, time: '08:00' });
  assert.deepEqual(Core.normalizeReminder(null), { enabled: false, time: '08:00' });
});

test('excerpts normalize, add, dedupe, filter and remove (v7.0.0)', () => {
  let list = Core.normalizeExcerpts([
    { text: '  A  ', from: ' 书 ', ts: '2026-12-01T00:00:00Z' },
    null, { text: '' }, { text: 'a' },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].text, 'A');
  assert.equal(list[0].from, '书');
  let res = Core.addExcerpt([], '  一句好话  ', '某本书', '2026-12-28T10:00:00Z');
  assert.equal(res.ok, true);
  assert.equal(res.excerpts.length, 1);
  res = Core.addExcerpt(res.excerpts, '一句好话', '', '2026-12-28T11:00:00Z');
  assert.equal(res.ok, false);
  res = Core.addExcerpt(res.excerpts, '   ', '', '');
  assert.equal(res.ok, false);
  let two = Core.addExcerpt(res.excerpts, '第二句', '', '2026-12-28T12:00:00Z').excerpts;
  assert.equal(two.length, 2);
  assert.equal(two[0].text, '第二句');
  assert.equal(Core.filterExcerpts(two, '第二').length, 1);
  assert.equal(Core.filterExcerpts(two, '某本书 一句').length, 1);
  assert.equal(Core.filterExcerpts(two, '').length, 2);
  two = Core.removeExcerpt(two, 0);
  assert.equal(two.length, 1);
  assert.equal(two[0].text, '一句好话');
  assert.equal(Core.removeExcerpt(two, 99).length, 1);
  assert.equal(Core.removeExcerpt(two, -1).length, 1);
});

test('backup v5 round-trips excerpts and old backups still parse', () => {
  const parsed = Core.normalizeBackup({
    app: 'daily-apk', schema_version: 5, readDates: ['2026-12-28'],
    excerpts: [
      { text: '一句好话', from: '某本书', ts: '2026-12-28T10:00:00Z' },
      { text: '', from: 'x' }, null,
    ],
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.excerpts.length, 1);
  assert.equal(parsed.skipped.excerpts, 2);
  const merged = Core.mergeUserData({ excerpts: [{ text: '旧句', from: '', ts: '2026-12-01T00:00:00Z' }] }, parsed.data);
  assert.equal(merged.data.excerpts.length, 2);
  assert.equal(merged.added.excerpts, 1);
  const again = Core.mergeUserData(merged.data, parsed.data);
  assert.equal(again.added.excerpts, 0);
  assert.equal(again.data.excerpts.length, 2);
  const md = Core.buildMarkdownExport({ readDates: [], favorites: {}, notes: {}, excerpts: parsed.data.excerpts }, []);
  assert.ok(md.includes('## 我的摘录'));
  assert.ok(md.includes('一句好话'));
  const legacy = Core.normalizeBackup({ app: 'daily-apk', schema_version: 2, readDates: ['2026-12-20'] });
  assert.equal(legacy.ok, true);
  assert.deepEqual(legacy.data.excerpts, []);
});

test('buildCalendar builds a Monday-first month grid with read marks (v7.1.0)', () => {
  const cal = Core.buildCalendar(['2026-01-02', '2026-01-15'], 2026, 0, '2026-01-10');
  assert.equal(cal.year, 2026);
  assert.equal(cal.month, 0);
  assert.equal(cal.label, '2026 年 1 月');
  assert.equal(cal.daysInMonth, 31);
  assert.equal(cal.readDays, 2);
  assert.equal(cal.weeks.length, 5);
  assert.equal(cal.weeks[0][0].date, '2025-12-29');
  assert.equal(cal.weeks[0][0].inMonth, false);
  const cells = cal.weeks.flat();
  assert.equal(cells.find((c) => c.date === '2026-01-02').isRead, true);
  const today = cells.find((c) => c.date === '2026-01-10');
  assert.equal(today.isToday, true);
  assert.equal(today.isRead, false);
  assert.equal(cells.find((c) => c.date === '2026-01-11').isFuture, true);
  assert.equal(cells.find((c) => c.date === '2026-01-09').isFuture, false);
  const feb = Core.buildCalendar([], 2026, 1, '2026-01-10');
  assert.equal(feb.daysInMonth, 28);
  assert.equal(feb.weeks[0][6].date, '2026-02-01');
  assert.equal(feb.readDays, 0);
  assert.deepEqual(Core.shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
  assert.deepEqual(Core.shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(Core.shiftMonth(2026, 5, 0), { year: 2026, month: 5 });
});

test('normalizeSkin accepts only known skins (v7.2.0)', () => {
  assert.equal(Core.normalizeSkin('jade'), 'jade');
  assert.equal(Core.normalizeSkin('amber'), 'amber');
  assert.equal(Core.normalizeSkin('indigo'), 'indigo');
  assert.equal(Core.normalizeSkin('paper'), 'paper');
  assert.equal(Core.normalizeSkin('rose'), 'rose');
  assert.equal(Core.normalizeSkin('slate'), 'slate');
  assert.equal(Core.normalizeSkin('neon'), 'paper');
  assert.equal(Core.normalizeSkin(null), 'paper');
  assert.equal(Core.normalizeSkin(undefined), 'paper');
  assert.equal(Core.normalizeSkin(42), 'paper');
});

test('normalizeBackup and mergeUserData carry appearance settings (v7.4.0)', () => {
  const parsed = Core.normalizeBackup({
    app: 'daily-apk',
    settings: { theme: 'dark', font: 2, skin: 'jade' },
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data.settings, { theme: 'dark', font: 2, skin: 'jade' });
  const bad = Core.normalizeBackup({
    app: 'daily-apk',
    settings: { theme: 'neon', font: 9, skin: 'x' },
  });
  assert.equal(bad.ok, true);
  assert.equal(bad.data.settings, undefined);
  const merged = Core.mergeUserData(
    { settings: { theme: 'light', font: 1 } },
    { settings: { theme: 'dark', skin: 'amber' } },
  );
  assert.deepEqual(merged.data.settings, { theme: 'dark', font: 1, skin: 'amber' });
});

test('normalizeBackup carries fontFamily setting (v9.0.0)', () => {
  const parsed = Core.normalizeBackup({
    app: 'daily-apk',
    settings: { theme: 'light', font: 1, skin: 'jade', fontFamily: 'sans' },
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data.settings, { theme: 'light', font: 1, skin: 'jade', fontFamily: 'sans' });
  const bad = Core.normalizeBackup({ app: 'daily-apk', settings: { fontFamily: 'comic' } });
  assert.equal(bad.ok, true);
  assert.equal(bad.data.settings, undefined);
});

test('pickExcerpt picks stably by seed and ignores empty lists (v7.6.0)', () => {
  assert.equal(Core.pickExcerpt([], '2026-12-28'), null);
  assert.equal(Core.pickExcerpt(null, 'x'), null);
  assert.equal(Core.pickExcerpt([{ text: '   ' }, { text: '' }], 'x'), null);
  const list = [{ text: 'A' }, { text: 'B' }, { text: 'C' }];
  const first = Core.pickExcerpt(list, '2026-12-28#0');
  assert.ok(list.includes(first));
  assert.equal(Core.pickExcerpt(list, '2026-12-28#0'), first);
  const seen = new Set(Array.from({ length: 30 }, (_, i) => Core.pickExcerpt(list, `seed-${i}`).text));
  assert.ok(seen.size > 1);
});

test('buildDayMarkdown renders both cards for one day (v7.7.0)', () => {
  const e = entry('2026-12-28');
  const md = Core.buildDayMarkdown(e);
  assert.match(md, /^# 每日一思 · 2026 年 12 月 28 日/);
  assert.match(md, /## 心理哲学｜心流/);
  assert.match(md, /## 毛选精选｜实事求是/);
  assert.match(md, /> 全神贯注时忘记时间。/);
  assert.match(md, /> 实事求是。/);
  assert.match(md, /\*\*大白话\*\*：/);
  assert.match(md, /\*\*今日一用\*\*：/);
  assert.match(md, /\*\*想一想\*\*：/);
  assert.equal(Core.buildDayMarkdown(null), '');
  assert.equal(Core.buildDayMarkdown({ date: 'bad' }), '');
});

test('countTextChars ignores whitespace and counts unicode chars (v8.8.0)', () => {
  assert.equal(Core.countTextChars(' 你好 世界 '), 4);
  assert.equal(Core.countTextChars('a b\nc'), 3);
  assert.equal(Core.countTextChars(''), 0);
  assert.equal(Core.countTextChars(null), 0);
});

test('countUnread counts archive entries without a read mark (v8.6.0)', () => {
  const list = [entry('2026-12-28'), entry('2026-12-27'), entry('bad')];
  assert.equal(Core.countUnread(list, ['2026-12-28']), 1);
  assert.equal(Core.countUnread(list, []), 2);
  assert.equal(Core.countUnread([], ['2026-12-28']), 0);
  assert.equal(Core.countUnread(null, null), 0);
});

test('totalFocusSeconds sums valid focus records only (v8.5.0)', () => {
  assert.equal(Core.totalFocusSeconds({ '2026-12-28': 180, '2026-12-27': 90, bad: 50, '2026-12-26': 0, '2026-12-25': '60' }), 330);
  assert.equal(Core.totalFocusSeconds({}), 0);
  assert.equal(Core.totalFocusSeconds(null), 0);
});

test('normalizeBackup and mergeUserData carry done marks (v9.9.0)', () => {
  const parsed = Core.normalizeBackup({
    app: 'daily-apk', schema_version: 8,
    done: { '2026-12-28': true, '2026-12-27': false, bad: true },
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data.done, { '2026-12-28': true });
  assert.equal(parsed.skipped.done, 2);
  const merged = Core.mergeUserData({ done: { '2026-12-27': true } }, { done: { '2026-12-28': true, '2026-12-27': true } });
  assert.deepEqual(merged.data.done, { '2026-12-27': true, '2026-12-28': true });
  assert.equal(merged.added.done, 1);
});

test('weekGoalReached checks weekly goal target (v9.6.0)', () => {
  assert.equal(Core.weekGoalReached({ daysRead: 3 }, 3), true);
  assert.equal(Core.weekGoalReached({ daysRead: 2 }, 3), false);
  assert.equal(Core.weekGoalReached({ daysRead: 5 }, 3), true);
  assert.equal(Core.weekGoalReached({ daysRead: 7 }, 7), true);
  assert.equal(Core.weekGoalReached({ daysRead: 7 }, 8), false);
  assert.equal(Core.weekGoalReached(null, 3), false);
  assert.equal(Core.weekGoalReached({ daysRead: 3 }, 0), false);
});

test('oldestUnread finds earliest unread archive date (v9.5.0)', () => {
  const list = [entry('2026-12-28'), entry('2026-12-26'), entry('2026-12-27'), entry('bad'), null];
  assert.equal(Core.oldestUnread(list, ['2026-12-26']), '2026-12-27');
  assert.equal(Core.oldestUnread(list, []), '2026-12-26');
  assert.equal(Core.oldestUnread(list, ['2026-12-26', '2026-12-27', '2026-12-28']), null);
  assert.equal(Core.oldestUnread([], []), null);
  assert.equal(Core.oldestUnread(null, null), null);
});

test('streakMilestone flags 7/30/100/365 only (v9.4.0)', () => {
  assert.equal(Core.streakMilestone(7), 7);
  assert.equal(Core.streakMilestone(30), 30);
  assert.equal(Core.streakMilestone(100), 100);
  assert.equal(Core.streakMilestone(365), 365);
  assert.equal(Core.streakMilestone(8), null);
  assert.equal(Core.streakMilestone(0), null);
  assert.equal(Core.streakMilestone('30'), 30);
  assert.equal(Core.streakMilestone(null), null);
});

test('backupChecksum round-trips and normalizeBackup rejects tampering (v10.3.0)', () => {
  const payload = {
    app: 'daily-apk', schema_version: 8,
    readDates: ['2026-12-28'], favorites: {}, notes: { '2026-12-28': { date: '2026-12-28', text: '原文' } },
    review: {}, goal: 3, searchHistory: [], focus: { '2026-12-28': 60 }, reminder: { enabled: false, time: '08:00' },
    excerpts: [{ text: 'a', from: '', ts: '' }], done: { '2026-12-28': true },
    settings: { theme: 'auto', font: 1, skin: 'paper', fontFamily: 'serif' },
  };
  payload.checksum = Core.backupChecksum(payload);
  assert.equal(Core.normalizeBackup(payload).ok, true);
  payload.notes['2026-12-28'].text = '被改了';
  const res = Core.normalizeBackup(payload);
  assert.equal(res.ok, false);
  assert.match(res.error, /校验和不匹配/);
  const legacy = JSON.parse(JSON.stringify(payload));
  delete legacy.checksum;
  legacy.notes['2026-12-28'].text = '原文';
  assert.equal(Core.normalizeBackup(legacy).ok, true);
});

test('buildYearReport aggregates yearly stats and markdown (v10.0.0)', () => {
  const archive = [entry('2026-12-27'), entry('2026-12-28'), entry('2025-12-31')];
  const report = Core.buildYearReport({
    year: '2026',
    today: '2026-12-28',
    archive,
    readDates: ['2026-12-27', '2026-12-28', '2025-12-31', 'bad'],
    favorites: {
      '2026-12-27:psychology': { date: '2026-12-27', kind: 'psychology', title: '心流' },
      '2025-12-31:psychology': { date: '2025-12-31', kind: 'psychology', title: '旧' },
    },
    notes: {
      '2026-12-27': { date: '2026-12-27', text: '今天有收获' },
      '2025-12-31': { date: '2025-12-31', text: '去年的' },
    },
    focus: { '2026-12-28': 120, '2025-12-31': 600 },
    done: { '2026-12-28': true, '2025-12-31': true },
    excerpts: [{ text: '知行合一', ts: '2026-12-20' }, { text: '旧摘录', ts: '2025-01-01' }],
  });
  assert.equal(report.year, '2026');
  assert.equal(report.totalEntries, 2);
  assert.equal(report.readDays, 2);
  assert.equal(report.readEntries, 2);
  assert.equal(report.longestStreak, 2);
  assert.equal(report.favoritesCount, 1);
  assert.equal(report.notesCount, 1);
  assert.equal(report.excerptsCount, 1);
  assert.equal(report.doneCount, 1);
  assert.equal(report.focusMinutes, 2);
  assert.equal(report.months[11].readDays, 2);
  const md = Core.buildYearMarkdown(report);
  assert.match(md, /^# 年度回顾（2026 年）/);
  assert.match(md, /已读 2 天/);
  assert.match(md, /12 月 2 天/);
});

test('buildExcerptsMarkdown renders excerpts with metadata (v9.3.0)', () => {
  const md = Core.buildExcerptsMarkdown([
    { text: '知行合一', from: '传习录', ts: '2026-12-28T08:00:00.000Z' },
    { text: '实事求是', from: '', ts: '' },
    { text: '', from: '空的' },
  ]);
  assert.match(md, /^# 我的摘录/);
  assert.match(md, /> 知行合一/);
  assert.match(md, /— 传习录 · 2026-12-28/);
  assert.match(md, /> 实事求是/);
  assert.doesNotMatch(md, /空的/);
  assert.equal(Core.buildExcerptsMarkdown([]).includes('（还没有摘录）'), true);
  assert.equal(Core.buildExcerptsMarkdown(null).includes('（还没有摘录）'), true);
});

test('normalizeBackup carries lineHeight and speechRate settings (v12.4.0)', () => {
  const parsed = Core.normalizeBackup({
    app: 'daily-apk',
    settings: { lineHeight: 2.15, speechRate: 1.2 },
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.settings.lineHeight, 2.15);
  assert.equal(parsed.data.settings.speechRate, 1.2);
  const bad = Core.normalizeBackup({
    app: 'daily-apk',
    settings: { lineHeight: 3, speechRate: 5 },
  });
  assert.equal(bad.ok, true);
  assert.equal(bad.data.settings, undefined);
});

test('calcLongestDoneStreak counts consecutive done days only for truthy dates (v14.3.0)', () => {
  assert.equal(Core.calcLongestDoneStreak(null), 0);
  assert.equal(Core.calcLongestDoneStreak({}), 0);
  assert.equal(Core.calcLongestDoneStreak({ '2026-12-01': true, '2026-12-02': true, '2026-12-03': true, '2026-12-05': true, '2026-12-06': false, bad: true }), 3);
  assert.equal(Core.calcLongestDoneStreak({ '2026-12-01': true, '2026-12-03': true }), 1);
});
