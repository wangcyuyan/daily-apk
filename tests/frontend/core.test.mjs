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
