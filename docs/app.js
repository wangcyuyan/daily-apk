/* 每日一思 · 前端应用（无第三方依赖，所有远端文本均用 textContent 渲染） */
(function () {
  'use strict';

  const Core = window.DailyCore;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const KEYS = {
    read: 'dfh:read',
    favorites: 'dfh:favorites',
    notes: 'dfh:notes',
    lastData: 'dfh:lastData',
    archive: 'dfh:archive',
    theme: 'dfh:theme',
    font: 'dfh:font',
  };
  const FONT_STEPS = [0.94, 1, 1.08, 1.16];
  const FONT_LABELS = ['小', '标准', '大', '特大'];
  const TABS = ['today', 'archive', 'mine'];
  const APP_VERSION = '2.0.0';
  const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
  let refreshBusy = false;
  let renderedKey = '';

  const state = {
    data: null,
    archive: [],
    dataOffline: false,
    archiveOffline: false,
    dataError: '',
    tab: 'today',
    tag: '全部',
    query: '',
    archiveLimit: 30,
    readerDate: null,
    readerReturnFocus: null,
    read: new Set(),
    favorites: {},
    notes: {},
    theme: 'light',
    font: 1,
    installPrompt: null,
    noteTimer: null,
  };

  // ---------- 存储 ----------
  function storageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  function storageRemove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  function loadPrefs() {
    const read = storageGet(KEYS.read, []);
    state.read = new Set(Array.isArray(read) ? read.filter(Core.validDate) : []);
    const favorites = storageGet(KEYS.favorites, {});
    state.favorites = favorites && typeof favorites === 'object' && !Array.isArray(favorites) ? favorites : {};
    const notes = storageGet(KEYS.notes, {});
    state.notes = notes && typeof notes === 'object' && !Array.isArray(notes) ? notes : {};

    const savedTheme = storageGet(KEYS.theme, null);
    state.theme = savedTheme === 'dark' || savedTheme === 'light'
      ? savedTheme
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const font = Number(storageGet(KEYS.font, 1));
    state.font = Number.isFinite(font) && font >= 0 && font <= 3 ? Math.round(font) : 1;
  }

  function saveUserData() {
    storageSet(KEYS.read, Array.from(state.read).sort());
    storageSet(KEYS.favorites, state.favorites);
    storageSet(KEYS.notes, state.notes);
  }

  function readDatesArray() { return Array.from(state.read); }

  // ---------- 外观 ----------
  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    const btn = $('#themeBtn');
    if (btn) {
      btn.textContent = state.theme === 'dark' ? '☀' : '☾';
      btn.title = state.theme === 'dark' ? '切换到浅色' : '切换到深色';
    }
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    storageSet(KEYS.theme, state.theme);
    applyTheme();
  }

  function applyFont() {
    document.documentElement.style.setProperty('--text-scale', String(FONT_STEPS[state.font]));
    const label = $('#fontValue');
    if (label) label.textContent = FONT_LABELS[state.font];
    $$('[data-font-delta]').forEach((btn) => {
      const delta = Number(btn.dataset.fontDelta);
      btn.disabled = (delta < 0 && state.font === 0) || (delta > 0 && state.font === FONT_STEPS.length - 1);
    });
  }

  function changeFont(delta) {
    state.font = Math.max(0, Math.min(FONT_STEPS.length - 1, state.font + delta));
    storageSet(KEYS.font, state.font);
    applyFont();
  }

  // ---------- 小工具 ----------
  function node(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  let toastTimer = null;
  function toast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function getEntry(date) {
    if (state.data && state.data.date === date) return state.data;
    return state.archive.find((entry) => entry.date === date) || null;
  }

  function favKey(date, kind) { return `${date}:${kind}`; }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through to legacy path */ }
    try {
      const area = node('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch (e) { return false; }
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ---------- 数据加载 ----------
  async function fetchJSON(url, timeout = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadContent() {
    const [dataResult, archiveResult] = await Promise.allSettled([
      fetchJSON('data.json'),
      fetchJSON('archive.json'),
    ]);

    // 今日数据：网络优先，失败回退 localStorage 最近一次成功副本
    state.dataOffline = false;
    state.dataError = '';
    if (dataResult.status === 'fulfilled') {
      const data = Core.normalizeEntry(dataResult.value);
      if (data) {
        state.data = data;
        storageSet(KEYS.lastData, data);
      } else {
        state.dataError = '数据格式不正确';
      }
    } else {
      state.dataError = (dataResult.reason && dataResult.reason.message) || '网络不可用';
    }
    if (!state.data) {
      const cached = Core.normalizeEntry(storageGet(KEYS.lastData, null));
      if (cached) {
        state.data = cached;
        state.dataOffline = true;
        state.dataError = '';
      }
    }

    // 往期归档：网络优先，失败回退缓存；没有缓存就用今日一条兜底
    state.archiveOffline = false;
    let archive = [];
    if (archiveResult.status === 'fulfilled') {
      const raw = archiveResult.value;
      archive = Core.normalizeEntries(raw && raw.entries);
    }
    if (archive.length) {
      storageSet(KEYS.archive, archive);
    } else {
      const cachedArchive = Core.normalizeEntries(storageGet(KEYS.archive, []));
      if (cachedArchive.length) {
        state.archiveOffline = true;
        archive = cachedArchive;
      }
    }
    if (state.data && !archive.some((entry) => entry.date === state.data.date)) {
      archive = Core.normalizeEntries([...archive, state.data]);
    }
    state.archive = archive;
  }

  function currentContentKey() {
    if (!state.data) return '';
    return [
      state.data.date,
      state.data.generated_at || '',
      state.data.source || '',
      state.data.psychology ? state.data.psychology.title : '',
      state.data.mao ? state.data.mao.title : '',
      state.archive.length,
    ].join('|');
  }

  function isEditing() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  // 实时更新：切回前台或定时轮询时重新拉取 data.json，内容有变化才重绘，输入中不打断
  async function refreshContent(force = false) {
    if (refreshBusy) return;
    if (!force && document.hidden) return;
    if (!force && isEditing()) return; // 正在输入（笔记/搜索）时先不打断，下一轮再刷新
    refreshBusy = true;
    try {
      await loadContent();
      const key = currentContentKey();
      if (!key || key === renderedKey) return;
      renderedKey = key;
      renderToday();
      renderArchive();
      if (state.tab === 'mine') renderMine();
      if (!force && state.data.date === Core.todayISO() && !state.dataOffline) {
        toast('今日内容已更新');
      }
    } finally {
      refreshBusy = false;
    }
  }

  // ---------- 今日视图 ----------
  function sourceMeta(data) {
    return `${Core.sourceLabel(data.source)} · AI 辅助解读 · 内容日期 ${data.date}`;
  }

  function statusMessage() {
    if (!state.data) return null;
    if (state.dataOffline) {
      return { kind: 'warn', text: `当前离线，正在显示上次成功同步的一期（${state.data.date}）。联网后刷新即可更新。` };
    }
    const today = Core.todayISO();
    if (state.data.date !== today) {
      return { kind: 'info', text: `今日内容尚未发布，当前展示最近一期（${state.data.date}）。` };
    }
    return null;
  }

  function makeButton(className, text, attrs) {
    const btn = node('button', className, text);
    btn.type = 'button';
    if (attrs) Object.entries(attrs).forEach(([k, v]) => btn.setAttribute(k, String(v)));
    return btn;
  }

  function renderCard(entry, kind) {
    const card = entry[kind];
    const label = Core.KIND_LABEL[kind];
    const key = favKey(entry.date, kind);
    const isFav = Boolean(state.favorites[key]);
    const article = node('article', `daily-card ${kind}`);
    article.dataset.kind = kind;
    article.dataset.date = entry.date;

    const meta = node('div', 'card-meta');
    meta.appendChild(node('span', `tag-badge ${kind}`, label));
    if (kind === 'psychology' && card.plain_ai) {
      meta.appendChild(node('span', 'ai-badge', 'AI 解读'));
    }
    if (kind === 'mao' && card.plain_ai) {
      meta.appendChild(node('span', 'ai-badge', 'AI 白话'));
    }
    article.appendChild(meta);

    article.appendChild(node('h2', 'card-title', card.title));

    const quoteText = kind === 'psychology' ? card.content : card.excerpt;
    if (quoteText) article.appendChild(node('blockquote', 'quote', quoteText));

    const plainBlock = node('div', 'plain-block');
    plainBlock.appendChild(node('span', 'section-kicker', '大白话'));
    plainBlock.appendChild(node('p', null, card.plain));
    article.appendChild(plainBlock);

    const practice = node('div', 'practice-grid');
    const actionBox = node('div', 'practice action');
    actionBox.appendChild(node('span', 'section-kicker', '今日一用'));
    actionBox.appendChild(node('p', null, card.action));
    const questionBox = node('div', 'practice question');
    questionBox.appendChild(node('span', 'section-kicker', '想一想'));
    questionBox.appendChild(node('p', null, card.question));
    practice.append(actionBox, questionBox);
    article.appendChild(practice);

    const source = node('div', 'card-source');
    source.appendChild(node('span', 'source-label', '出处：'));
    if (card.source_url) {
      const link = node('a', null, card.source || card.source_url);
      link.href = card.source_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      source.appendChild(link);
    } else {
      source.appendChild(node('span', null, card.source || '待考'));
    }
    article.appendChild(source);

    const tools = node('div', 'card-tools');
    const favBtn = makeButton(`tool-btn fav-btn${isFav ? ' active' : ''}`, isFav ? '★ 已收藏' : '☆ 收藏', {
      'data-fav-key': key, 'data-fav-kind': kind, 'data-date': entry.date, 'aria-pressed': isFav ? 'true' : 'false',
    });
    const copyBtn = makeButton('tool-btn', '⧉ 复制文字', { 'data-copy-kind': kind, 'data-date': entry.date, 'aria-label': `复制${label}文字` });
    const shareBtn = makeButton('tool-btn', '▣ 生成分享图', { 'data-share-kind': kind, 'data-date': entry.date, 'aria-label': `生成${label}分享卡片` });
    tools.append(favBtn, copyBtn, shareBtn);
    article.appendChild(tools);
    return article;
  }

  function renderToday() {
    const cardsEl = $('#todayCards');
    const actionsEl = $('#todayActions');
    const noteCard = $('#todayNoteCard');
    const banner = $('#statusBanner');
    const data = state.data;

    if (!data) {
      banner.hidden = true;
      actionsEl.hidden = true;
      noteCard.hidden = true;
      $('#todayDate').textContent = '毛选';
      $('#streakNum').textContent = '0';
      $('#todaySub').textContent = '每天两条，读一点，想一下，用一次。';
      cardsEl.replaceChildren();
      const empty = node('div', 'empty-state');
      empty.appendChild(node('div', 'empty-icon', '☁'));
      empty.appendChild(node('h2', null, '暂时没能取到内容'));
      empty.appendChild(node('p', null, state.dataError ? `原因：${state.dataError}。请检查网络后重试。` : '请检查网络后重试。'));
      const retry = makeButton('btn primary', '重新加载', { 'data-action': 'retry' });
      empty.appendChild(retry);
      cardsEl.appendChild(empty);
      return;
    }

    $('#todayDate').textContent = `${Core.longDate(data.date)} · 毛选`;
    $('#todaySub').textContent = `${Core.sourceLabel(data.source)}。读一点，想一下，用一次。`;
    $('#dataMeta').textContent = `本页数据：${sourceMeta(data)}。`;
    const streak = Core.calcStreak(readDatesArray(), Core.todayISO());
    $('#streakNum').textContent = String(streak);

    const status = statusMessage();
    if (status) {
      banner.hidden = false;
      banner.className = `status-banner ${status.kind}`;
      banner.textContent = status.text;
    } else {
      banner.hidden = true;
    }

    cardsEl.replaceChildren(renderCard(data, 'psychology'), renderCard(data, 'mao'));
    actionsEl.hidden = false;
    noteCard.hidden = false;
    updateTodayReadButton();

    const note = state.notes[data.date];
    const textarea = $('#todayNote');
    const nextValue = note && typeof note.text === 'string' ? note.text : '';
    if (document.activeElement !== textarea || textarea.value !== nextValue) {
      textarea.value = nextValue;
    }
    $('#noteStatus').textContent = nextValue ? '已保存在本机' : '仅保存在本机';
  }

  function updateTodayReadButton() {
    const data = state.data;
    const btn = $('#markReadBtn');
    const hint = $('#todayHint');
    if (!data || !btn) return;
    const isRead = state.read.has(data.date);
    btn.textContent = isRead ? '✓ 已读完（点击取消打卡）' : '✓ 今日读完，打卡';
    btn.classList.toggle('is-read', isRead);
    if (hint) hint.textContent = isRead ? `今天是连续阅读的第 ${Core.calcStreak(readDatesArray(), Core.todayISO())} 天。` : '读完两页，给今天留个记号。';
  }

  function updateReaderReadButton() {
    const btn = $('#readerReadBtn');
    if (!btn || !state.readerDate) return;
    const isRead = state.read.has(state.readerDate);
    btn.textContent = isRead ? '✓ 这天已读完（点击取消）' : '✓ 这天读完了';
    btn.classList.toggle('is-read', isRead);
  }

  function refreshFavoriteButtons() {
    $$('[data-fav-key]').forEach((btn) => {
      const key = btn.dataset.favKey;
      const active = Boolean(state.favorites[key]);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      const kind = btn.dataset.favKind;
      btn.textContent = active ? '★ 已收藏' : (kind === 'mao' ? '☆ 收藏' : '☆ 收藏');
    });
  }

  function toggleFavorite(date, kind) {
    const key = favKey(date, kind);
    if (state.favorites[key]) {
      delete state.favorites[key];
      toast('已取消收藏');
    } else {
      const entry = getEntry(date);
      if (!entry) { toast('暂时找不到这一条内容'); return; }
      state.favorites[key] = {
        date, kind, title: entry[kind].title, savedAt: new Date().toISOString(),
      };
      toast('已收藏，可在「我的」里回看');
    }
    storageSet(KEYS.favorites, state.favorites);
    refreshFavoriteButtons();
    if (state.tab === 'mine') renderMine();
  }

  function toggleRead(date) {
    if (!date) return;
    let marked;
    if (state.read.has(date)) {
      state.read.delete(date);
      marked = false;
      toast('已取消这天的打卡');
    } else {
      state.read.add(date);
      marked = true;
      toast(`已打卡，连续阅读 ${Core.calcStreak(readDatesArray(), Core.todayISO())} 天`);
    }
    storageSet(KEYS.read, readDatesArray().sort());
    if (state.data && state.data.date === date) {
      $('#streakNum').textContent = String(Core.calcStreak(readDatesArray(), Core.todayISO()));
      updateTodayReadButton();
    }
    updateReaderReadButton();
    if (state.tab === 'archive') renderArchive();
    if (state.tab === 'mine') renderMine();
    return marked;
  }

  function handleNoteInput(value) {
    const data = state.data;
    if (!data) return;
    const text = value.slice(0, 2000);
    if (text.trim()) {
      state.notes[data.date] = { date: data.date, text, updatedAt: new Date().toISOString() };
    } else {
      delete state.notes[data.date];
    }
    storageSet(KEYS.notes, state.notes);
    $('#noteStatus').textContent = text.trim() ? '已保存在本机' : '仅保存在本机';
  }

  // ---------- 往期视图 ----------
  function renderArchive() {
    const tagsEl = $('#tagChips');
    const listEl = $('#archiveList');
    const allTags = Core.getAllTags(state.archive);
    if (state.tag !== '全部' && !allTags.some((item) => item.tag === state.tag)) state.tag = '全部';

    tagsEl.replaceChildren();
    const allChip = makeButton(`chip${state.tag === '全部' ? ' active' : ''}`, `全部 ${state.archive.length}`, { 'data-tag': '全部', 'aria-pressed': state.tag === '全部' ? 'true' : 'false' });
    tagsEl.appendChild(allChip);
    allTags.forEach(({ tag, count }) => {
      const chip = makeButton(`chip${state.tag === tag ? ' active' : ''}`, `${tag} ${count}`, { 'data-tag': tag, 'aria-pressed': state.tag === tag ? 'true' : 'false' });
      tagsEl.appendChild(chip);
    });

    const readArchiveCount = state.archive.filter((entry) => state.read.has(entry.date)).length;
    $('#archiveSub').textContent = state.archive.length
      ? `已收录 ${state.archive.length} 期 · 你已读 ${readArchiveCount} 期。` + (state.archiveOffline ? '（离线缓存）' : '')
      : '把错过的那些天，找回来读。';

    const filtered = Core.filterEntries(state.archive, state.query, state.tag);
    listEl.replaceChildren();
    if (!filtered.length) {
      const empty = node('div', 'empty-state');
      empty.appendChild(node('div', 'empty-icon', state.archive.length ? '⌕' : '▤'));
      empty.appendChild(node('h2', null, state.archive.length ? '没有找到匹配的内容' : '往期正在路上'));
      empty.appendChild(node('p', null, state.archive.length ? '换个关键词，或者看看全部标签。' : '等明天再来看，这里会慢慢长出你的阅读轨迹。'));
      if (state.archive.length) empty.appendChild(makeButton('btn ghost', '清除筛选', { 'data-action': 'reset-filters' }));
      listEl.appendChild(empty);
      return;
    }
    filtered.slice(0, state.archiveLimit).forEach((entry) => listEl.appendChild(renderArchiveItem(entry)));
    if (filtered.length > state.archiveLimit) {
      const more = makeButton('btn ghost more-btn', `加载更多（还有 ${filtered.length - state.archiveLimit} 期）`, { 'data-action': 'more-archive' });
      listEl.appendChild(more);
    }
  }

  function renderArchiveItem(entry) {
    const item = node('article', 'archive-item');
    const isRead = state.read.has(entry.date);
    if (isRead) item.classList.add('is-read');

    const dateBox = node('div', 'archive-date');
    dateBox.appendChild(node('strong', null, Core.shortDate(entry.date)));
    dateBox.appendChild(node('span', null, `${Core.weekdayCN(entry.date)}${isRead ? ' · 已读' : ''}`));
    item.appendChild(dateBox);

    const body = node('div', 'archive-body');
    const titles = node('div', 'archive-titles');
    const psyTitle = node('span', 'archive-title');
    psyTitle.appendChild(node('i', 'dot psych'));
    psyTitle.appendChild(document.createTextNode(entry.psychology.title));
    const maoTitle = node('span', 'archive-title');
    maoTitle.appendChild(node('i', 'dot mao'));
    maoTitle.appendChild(document.createTextNode(entry.mao.title));
    titles.append(psyTitle, maoTitle);
    body.appendChild(titles);
    body.appendChild(node('p', 'archive-preview', entry.psychology.plain));
    const tags = node('div', 'archive-tags');
    Array.from(new Set([...entry.psychology.tags, ...entry.mao.tags])).slice(0, 4).forEach((tag) => {
      tags.appendChild(node('span', 'mini-tag', tag));
    });
    body.appendChild(tags);
    item.appendChild(body);

    const open = makeButton('btn ghost small open-btn', '阅读全文 →', { 'data-open-reader': entry.date, 'aria-label': `阅读 ${entry.date} 的两条内容` });
    item.appendChild(open);
    return item;
  }

  function resetArchiveFilters() {
    state.tag = '全部';
    state.query = '';
    state.archiveLimit = 30;
    const input = $('#searchInput');
    if (input) input.value = '';
    renderArchive();
  }

  // ---------- 阅读弹层 ----------
  function openReader(date) {
    const entry = getEntry(date);
    if (!entry) { toast('暂时找不到这一期内容'); return; }
    state.readerDate = date;
    state.readerReturnFocus = document.activeElement;
    $('#readerTitle').textContent = Core.longDate(date);
    $('#readerMeta').textContent = `${Core.sourceLabel(entry.source)} · 往期阅读`;
    $('#readerBody').replaceChildren(renderCard(entry, 'psychology'), renderCard(entry, 'mao'));
    updateReaderReadButton();
    const modal = $('#readerModal');
    modal.hidden = false;
    document.body.classList.add('modal-open');
    const close = $('#closeReaderBtn');
    if (close) close.focus();
  }

  function closeReader() {
    const modal = $('#readerModal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    state.readerDate = null;
    const target = state.readerReturnFocus;
    state.readerReturnFocus = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) target.focus();
  }

  // ---------- 我的视图 ----------
  function renderStats() {
    const grid = $('#statsGrid');
    const stats = [
      { label: '连续阅读', value: Core.calcStreak(readDatesArray(), Core.todayISO()), unit: '天' },
      { label: '已读天数', value: state.read.size, unit: '天' },
      { label: '收藏卡片', value: Object.keys(state.favorites).length, unit: '条' },
    ];
    grid.replaceChildren();
    stats.forEach((item) => {
      const box = node('div', 'stat-card');
      box.appendChild(node('strong', null, String(item.value)));
      box.appendChild(node('span', null, item.label));
      box.appendChild(node('small', null, item.unit));
      grid.appendChild(box);
    });
  }

  function renderWeekly(review) {
    const panel = $('#weeklyPanel');
    panel.replaceChildren();
    const head = node('div', 'panel-head');
    head.appendChild(node('h2', null, '本周回顾'));
    head.appendChild(node('span', 'panel-count', `${Core.shortDate(review.weekStart)} — ${Core.shortDate(review.weekEnd)}`));
    panel.appendChild(head);

    const strip = node('div', 'week-strip');
    const readSet = new Set(readDatesArray());
    const today = Core.todayISO();
    review.weekDates.forEach((date, index) => {
      const cell = node('div', `week-cell${readSet.has(date) ? ' read' : ''}${date === today ? ' today' : ''}`);
      cell.appendChild(node('span', 'week-cell-day', ['一', '二', '三', '四', '五', '六', '日'][index]));
      cell.appendChild(node('strong', null, String(Core.parseISO(date).getDate())));
      cell.appendChild(node('i', 'week-cell-dot'));
      strip.appendChild(cell);
    });
    panel.appendChild(strip);

    const summary = node('p', 'weekly-summary');
    summary.textContent = review.daysRead
      ? `本周已读 ${review.daysRead} / 7 天。` + (review.topTags.length ? `读到最多的主题是「${review.topTags.map((t) => t.tag).join('」「')}」。` : '')
      : '本周还没有打卡。读一页，给这周开个头。';
    panel.appendChild(summary);

    if (review.topTags.length) {
      const chips = node('div', 'archive-tags');
      review.topTags.forEach(({ tag, count }) => chips.appendChild(node('span', 'mini-tag', `${tag} ×${count}`)));
      panel.appendChild(chips);
    }

    if (review.entries.length) {
      const list = node('div', 'weekly-list');
      review.entries.forEach((entry) => {
        const row = makeButton('weekly-row', '', { 'data-open-reader': entry.date, 'aria-label': `打开 ${entry.date} 内容` });
        row.appendChild(node('span', `dot ${review.entries.length ? 'psych' : 'psych'}`, ''));
        row.appendChild(node('span', 'weekly-row-date', Core.shortDate(entry.date)));
        const titles = node('span', 'weekly-row-titles');
        titles.appendChild(node('strong', null, entry.psychology.title));
        titles.appendChild(node('small', null, entry.mao.title));
        row.appendChild(titles);
        row.appendChild(node('span', 'weekly-row-mark', readSet.has(entry.date) ? '✓' : '›'));
        list.appendChild(row);
      });
      panel.appendChild(list);
    } else {
      panel.appendChild(node('p', 'muted small', '本周的归档内容还没上线，先读读今天的两页吧。'));
    }

    if (review.notes.length) {
      const latest = review.notes[0];
      const noteBox = node('div', 'weekly-note');
      noteBox.appendChild(node('span', 'section-kicker', `本周笔记 · ${Core.shortDate(latest.date)}`));
      noteBox.appendChild(node('p', null, latest.text.length > 120 ? latest.text.slice(0, 120) + '……' : latest.text));
      panel.appendChild(noteBox);
    }
  }

  function renderFavorites() {
    const list = $('#favoritesList');
    const entries = Object.entries(state.favorites)
      .filter(([, fav]) => fav && typeof fav === 'object' && Core.validDate(fav.date) && ['psychology', 'mao'].includes(fav.kind))
      .sort((a, b) => String(b[1].savedAt || '').localeCompare(String(a[1].savedAt || '')));
    $('#favCount').textContent = entries.length ? `${entries.length} 条` : '';
    list.replaceChildren();
    if (!entries.length) {
      list.appendChild(node('p', 'empty-inline', '还没有收藏。读卡片时点一下“☆ 收藏”，喜欢的句子就会留在这里。'));
      return;
    }
    entries.forEach(([key, fav]) => {
      const row = node('div', 'saved-item');
      const main = node('div', 'saved-main');
      const meta = node('div', 'saved-meta');
      meta.appendChild(node('span', `tag-badge small ${fav.kind}`, Core.KIND_LABEL[fav.kind]));
      meta.appendChild(node('span', 'saved-date', fav.date));
      main.appendChild(meta);
      main.appendChild(node('strong', 'saved-title', fav.title || '已收藏'));
      row.appendChild(main);
      const actions = node('div', 'saved-actions');
      if (getEntry(fav.date)) actions.appendChild(makeButton('link-btn', '阅读', { 'data-open-reader': fav.date }));
      actions.appendChild(makeButton('link-btn danger-link', '移除', { 'data-remove-favorite': key }));
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  function renderNotes() {
    const list = $('#notesList');
    const entries = Object.values(state.notes)
      .filter((note) => note && Core.validDate(note.date) && String(note.text || '').trim())
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    $('#notesCount').textContent = entries.length ? `${entries.length} 篇` : '';
    list.replaceChildren();
    if (!entries.length) {
      list.appendChild(node('p', 'empty-inline', '还没有笔记。在今日页面的“今日随想”里写下一句话，就会出现在这里。'));
      return;
    }
    entries.forEach((note) => {
      const row = node('div', 'saved-item note-item');
      const main = node('div', 'saved-main');
      const meta = node('div', 'saved-meta');
      meta.appendChild(node('span', 'tag-badge small neutral', Core.longDate(note.date)));
      main.appendChild(meta);
      main.appendChild(node('p', 'note-text', note.text));
      row.appendChild(main);
      const actions = node('div', 'saved-actions');
      if (getEntry(note.date)) actions.appendChild(makeButton('link-btn', '查看当日', { 'data-open-reader': note.date }));
      actions.appendChild(makeButton('link-btn danger-link', '删除', { 'data-remove-note': note.date }));
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  function renderMine() {
    renderStats();
    renderWeekly(Core.buildWeeklyReview({
      archive: state.archive,
      today: Core.todayISO(),
      readDates: readDatesArray(),
      favorites: state.favorites,
      notes: state.notes,
    }));
    renderFavorites();
    renderNotes();
    const offline = $('#offlineInfo');
    if (offline) {
      offline.textContent = state.archive.length
        ? `已缓存 ${state.archive.length} 期归档` + (state.archiveOffline ? '（离线）' : '')
        : '尚未缓存';
    }
  }

  // ---------- 备份 / 导入 / 清理 ----------
  function exportBackup() {
    const payload = {
      app: 'daily-apk',
      schema_version: 2,
      exported_at: new Date().toISOString(),
      readDates: readDatesArray().sort(),
      favorites: state.favorites,
      notes: state.notes,
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daily-apk-backup-${Core.todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast('备份已导出');
    } catch (e) { toast('导出失败：' + (e.message || '浏览器不支持')); }
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!obj || obj.app !== 'daily-apk') throw new Error('不是每日一思的备份文件');
      let addedReads = 0, addedFavs = 0, addedNotes = 0;
      if (Array.isArray(obj.readDates)) {
        obj.readDates.forEach((date) => {
          if (Core.validDate(date) && !state.read.has(date)) { state.read.add(date); addedReads += 1; }
        });
      }
      if (obj.favorites && typeof obj.favorites === 'object') {
        Object.entries(obj.favorites).forEach(([key, fav]) => {
          if (fav && typeof fav === 'object' && Core.validDate(fav.date) && ['psychology', 'mao'].includes(fav.kind) && typeof fav.title === 'string') {
            state.favorites[key] = fav; addedFavs += 1;
          }
        });
      }
      if (obj.notes && typeof obj.notes === 'object') {
        Object.entries(obj.notes).forEach(([, note]) => {
          if (note && typeof note === 'object' && Core.validDate(note.date) && typeof note.text === 'string') {
            state.notes[note.date] = { date: note.date, text: note.text.slice(0, 2000), updatedAt: note.updatedAt || new Date().toISOString() };
            addedNotes += 1;
          }
        });
      }
      saveUserData();
      renderToday();
      renderArchive();
      renderMine();
      refreshFavoriteButtons();
      toast(`导入完成：合并了 ${addedReads} 条打卡、${addedFavs} 条收藏、${addedNotes} 篇笔记`);
    } catch (e) {
      toast('导入失败：' + (e.message || '文件格式不正确'));
    }
  }

  function clearLocalData() {
    if (!window.confirm('确定清除本机的打卡、收藏和笔记吗？此操作不可撤销（可先导出备份）。')) return;
    state.read = new Set();
    state.favorites = {};
    state.notes = {};
    storageRemove(KEYS.read);
    storageRemove(KEYS.favorites);
    storageRemove(KEYS.notes);
    renderToday();
    renderArchive();
    renderMine();
    toast('本机阅读数据已清除');
  }

  // ---------- 分享卡片（Canvas 导出 PNG） ----------
  function fitLines(ctx, text, maxWidth, maxLines) {
    const lines = [];
    String(text || '').split('\n').forEach((para) => {
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = ch;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
      else if (para === '') lines.push('');
    });
    let out = lines;
    if (maxLines && out.length > maxLines) {
      out = out.slice(0, maxLines);
      let last = out[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      out[maxLines - 1] = last + '…';
    }
    return out;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  async function shareCard(entry, kind) {
    try {
      const card = entry[kind];
      const label = Core.KIND_LABEL[kind];
      const accent = kind === 'psychology' ? '#1b7a66' : '#b23d2b';
      const accentSoft = kind === 'psychology' ? '#e2f1eb' : '#fbe7e0';
      const W = 1080, pad = 84, maxW = W - pad * 2;
      const serif = '"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif';
      const sans = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
      const measure = document.createElement('canvas').getContext('2d');

      measure.font = `bold 76px ${serif}`;
      const titleLines = fitLines(measure, card.title, maxW, 2);
      const quoteText = kind === 'psychology' ? (card.content || '') : (card.excerpt || '');
      measure.font = `40px ${serif}`;
      const quoteLines = quoteText ? fitLines(measure, `“${quoteText}”`, maxW - 48, 4) : [];
      measure.font = `38px ${sans}`;
      const plainLines = fitLines(measure, card.plain, maxW - 30, 9);
      measure.font = `36px ${sans}`;
      const actionLines = fitLines(measure, card.action, maxW - 36, 5);
      const questionLines = fitLines(measure, card.question, maxW - 16, 3);

      const H = Math.max(
        1180,
        120 + 80 + 84 + titleLines.length * 98 + 20
        + (quoteLines.length ? quoteLines.length * 60 + 38 : 0)
        + 54 + (plainLines.length * 62 + 34 + 20) + 52
        + (actionLines.length * 54 + 40 + 24) + 50 + 48
        + questionLines.length * 54 + 110
      );

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#fbf7ee');
      bg.addColorStop(1, '#efe6d5');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, 14);
      ctx.strokeStyle = 'rgba(31,28,24,.12)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, 26, 40, W - 52, H - 80, 32);
      ctx.stroke();

      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      let y = 116;
      ctx.fillStyle = '#2c2924';
      ctx.font = `bold 34px ${sans}`;
      ctx.fillText('每日一思', pad, y);
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText('DAILY THOUGHTS', pad + 172, y + 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${Core.shortDate(entry.date)} · ${Core.weekdayCN(entry.date)}`, W - pad, y + 5);
      ctx.textAlign = 'left';
      y += 78;

      ctx.font = `bold 30px ${sans}`;
      const bw = ctx.measureText(label).width + 44;
      roundRectPath(ctx, pad, y, bw, 54, 27);
      ctx.fillStyle = accentSoft;
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillText(label, pad + 22, y + 11);
      y += 86;

      ctx.fillStyle = '#221f1a';
      ctx.font = `bold 76px ${serif}`;
      titleLines.forEach((line) => { ctx.fillText(line, pad, y); y += 98; });
      y += 20;

      if (quoteLines.length) {
        ctx.fillStyle = accent;
        ctx.fillRect(pad, y + 6, 5, quoteLines.length * 60 - 10);
        ctx.fillStyle = '#4a4339';
        ctx.font = `40px ${serif}`;
        quoteLines.forEach((line) => { ctx.fillText(line, pad + 40, y); y += 60; });
        y += 38;
      }

      ctx.fillStyle = accent;
      ctx.font = `bold 30px ${sans}`;
      ctx.fillText('大白话', pad, y);
      y += 52;
      roundRectPath(ctx, pad - 8, y - 8, maxW + 16, plainLines.length * 62 + 34, 20);
      ctx.fillStyle = 'rgba(255,255,255,.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(31,28,24,.08)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#2f2b25';
      ctx.font = `38px ${sans}`;
      y += 10;
      plainLines.forEach((line) => { ctx.fillText(line, pad + 10, y); y += 62; });
      y += 34;

      ctx.fillStyle = accent;
      ctx.font = `bold 30px ${sans}`;
      ctx.fillText('今日一用', pad, y);
      y += 50;
      roundRectPath(ctx, pad - 8, y - 10, maxW + 16, actionLines.length * 54 + 40, 22);
      ctx.fillStyle = accentSoft;
      ctx.fill();
      ctx.fillStyle = '#2a2620';
      ctx.font = `36px ${sans}`;
      y += 8;
      actionLines.forEach((line) => { ctx.fillText(line, pad + 14, y); y += 54; });
      y += 44;

      ctx.fillStyle = '#6b6153';
      ctx.font = `bold 30px ${sans}`;
      ctx.fillText('想一想', pad, y);
      y += 46;
      ctx.fillStyle = '#3f3931';
      ctx.font = `36px ${sans}`;
      questionLines.forEach((line) => { ctx.fillText(line, pad, y); y += 54; });
      y += 28;

      ctx.strokeStyle = 'rgba(31,28,24,.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(W - pad, y);
      ctx.stroke();
      y += 22;
      ctx.fillStyle = '#887d6d';
      ctx.font = `28px ${sans}`;
      let footerSource = card.source ? `出处：${card.source}` : '';
      footerSource = fitLines(ctx, footerSource, maxW - 260, 1)[0] || '';
      ctx.fillText(footerSource, pad, y);
      ctx.textAlign = 'right';
      ctx.fillText('每天两页，慢慢读', W - pad, y);
      ctx.textAlign = 'left';

      await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob) { reject(new Error('浏览器无法生成图片')); return; }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `每日一思-${entry.date}-${label}.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
          resolve();
        }, 'image/png');
      });
      toast('分享卡片已生成，请查看下载');
    } catch (e) {
      toast('生成分享卡片失败：' + (e.message || '未知错误'));
    }
  }

  // ---------- 标签页 / 安装 ----------
  function switchTab(tab) {
    if (!TABS.includes(tab)) tab = 'today';
    state.tab = tab;
    TABS.forEach((name) => {
      const view = $(`#view-${name}`);
      if (view) view.hidden = name !== tab;
      const btn = $(`.tab[data-tab="${name}"]`);
      if (btn) {
        btn.classList.toggle('active', name === tab);
        if (name === tab) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
      }
    });
    if (tab === 'today') renderToday();
    if (tab === 'archive') renderArchive();
    if (tab === 'mine') renderMine();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function promptInstall() {
    if (!state.installPrompt) { toast('请使用浏览器菜单中的“安装应用”或“添加到主屏幕”'); return; }
    state.installPrompt.prompt();
    try { await state.installPrompt.userChoice; } catch (e) { /* ignore */ }
    state.installPrompt = null;
    const btn = $('#installBtn');
    if (btn) btn.hidden = true;
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 离线增强失败不影响阅读 */ });
    });
  }

  // ---------- 事件绑定 ----------
  function bindEvents() {
    $$('.tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    const brand = $('#brandLink');
    if (brand) brand.addEventListener('click', (e) => { e.preventDefault(); switchTab('today'); });
    const themeBtn = $('#themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
    const themeBtn2 = $('#themeBtn2');
    if (themeBtn2) themeBtn2.addEventListener('click', toggleTheme);
    const installBtn = $('#installBtn');
    if (installBtn) installBtn.addEventListener('click', promptInstall);
    const markReadBtn = $('#markReadBtn');
    if (markReadBtn) markReadBtn.addEventListener('click', () => { if (state.data) toggleRead(state.data.date); });
    const noteInput = $('#todayNote');
    if (noteInput) noteInput.addEventListener('input', () => handleNoteInput(noteInput.value));
    const searchInput = $('#searchInput');
    if (searchInput) searchInput.addEventListener('input', () => {
      state.query = searchInput.value;
      state.archiveLimit = 30;
      renderArchive();
    });
    const exportBtn = $('#exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);
    const importInput = $('#importInput');
    if (importInput) importInput.addEventListener('change', async () => {
      const file = importInput.files && importInput.files[0];
      await importBackup(file);
      importInput.value = '';
    });
    const clearBtn = $('#clearBtn');
    if (clearBtn) clearBtn.addEventListener('click', clearLocalData);
    $$('[data-font-delta]').forEach((btn) => btn.addEventListener('click', () => changeFont(Number(btn.dataset.fontDelta))));
    const closeReaderBtn = $('#closeReaderBtn');
    if (closeReaderBtn) closeReaderBtn.addEventListener('click', closeReader);
    const modal = $('#readerModal');
    if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) closeReader(); });
    const readerReadBtn = $('#readerReadBtn');
    if (readerReadBtn) readerReadBtn.addEventListener('click', () => { if (state.readerDate) toggleRead(state.readerDate); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#readerModal').hidden) closeReader(); });

    // 动态内容统一事件委托
    document.addEventListener('click', async (e) => {
      const target = e.target && e.target.closest ? e.target.closest('button, [data-open-reader], [data-tag]') : null;
      if (!target) return;

      if (target.dataset.favKey) {
        toggleFavorite(target.dataset.date, target.dataset.favKind);
        return;
      }
      if (target.dataset.copyKind) {
        const entry = getEntry(target.dataset.date);
        if (!entry) return;
        const ok = await copyText(Core.buildShareText(entry, target.dataset.copyKind));
        toast(ok ? '已复制到剪贴板' : '复制失败，请手动选择文字复制');
        return;
      }
      if (target.dataset.shareKind) {
        const entry = getEntry(target.dataset.date);
        if (entry) await shareCard(entry, target.dataset.shareKind);
        return;
      }
      if (target.dataset.openReader) {
        openReader(target.dataset.openReader);
        return;
      }
      if (target.dataset.tag) {
        state.tag = target.dataset.tag;
        state.archiveLimit = 30;
        renderArchive();
        return;
      }
      if (target.dataset.action === 'more-archive') {
        state.archiveLimit += 30;
        renderArchive();
        return;
      }
      if (target.dataset.action === 'reset-filters') {
        resetArchiveFilters();
        return;
      }
      if (target.dataset.action === 'retry') {
        target.disabled = true;
        target.textContent = '加载中…';
        await loadContent();
        renderToday();
        renderArchive();
        if (state.tab === 'mine') renderMine();
        return;
      }
      if (target.dataset.removeFavorite) {
        delete state.favorites[target.dataset.removeFavorite];
        storageSet(KEYS.favorites, state.favorites);
        refreshFavoriteButtons();
        renderMine();
        toast('已移除收藏');
        return;
      }
      if (target.dataset.removeNote) {
        delete state.notes[target.dataset.removeNote];
        storageSet(KEYS.notes, state.notes);
        if (state.data && state.data.date === target.dataset.removeNote) renderToday();
        renderMine();
        toast('笔记已删除');
      }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.installPrompt = e;
      const btn = $('#installBtn');
      if (btn) btn.hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      state.installPrompt = null;
      const btn = $('#installBtn');
      if (btn) btn.hidden = true;
      toast('已安装到桌面');
    });
    window.addEventListener('online', () => {
      toast('网络已恢复，正在刷新内容…');
      refreshContent(true);
    });
    window.addEventListener('offline', () => toast('网络已断开，仍可阅读已缓存内容'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshContent();
    });
    window.setInterval(() => {
      if (!document.hidden) refreshContent();
    }, REFRESH_INTERVAL_MS);
  }

  // ---------- 启动 ----------
  async function init() {
    loadPrefs();
    applyTheme();
    applyFont();
    bindEvents();
    registerServiceWorker();
    const hashTab = (location.hash || '').replace('#', '');
    state.tab = TABS.includes(hashTab) ? hashTab : 'today';
    await loadContent();
    renderToday();
    renderArchive();
    renderMine();
    switchTab(state.tab);
    renderedKey = currentContentKey();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
