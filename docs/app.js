/* 每日一思 · 前端应用 v3（无第三方依赖，所有远端文本均用 textContent 渲染） */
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
    welcome: 'dfh:welcome',
    review: 'dfh:review',
    goal: 'dfh:goal',
    history: 'dfh:searchHistory',
    readerPos: 'dfh:readerPos',
    reminder: 'dfh:reminder',
    reminderLast: 'dfh:reminderLast',
    focus: 'dfh:focus',
    focusMinutes: 'dfh:focusMinutes',
    excerpts: 'dfh:excerpts',
    skin: 'dfh:skin',
    fontFamily: 'dfh:fontFamily',
    lineHeight: 'dfh:lineHeight',
    lastRead: 'dfh:lastRead',
    speechRate: 'dfh:speechRate',
    lastBackup: 'dfh:lastBackup',
    milestones: 'dfh:milestones',
    goalCelebrated: 'dfh:goalCelebrated',
    done: 'dfh:done',
  };
  const FONT_STEPS = [0.94, 1, 1.08, 1.16];
  const FONT_LABELS = ['小', '标准', '大', '特大'];
  const THEME_LABELS = { auto: '跟随系统', light: '浅色', dark: '深色' };
  const SKIN_LABELS = { paper: '宣纸', jade: '青瓷', amber: '暖阳', indigo: '靛蓝', rose: '胭脂', slate: '墨灰' };
  const LINE_HEIGHTS = [1.65, 1.85, 2.15];
  const TABS = ['today', 'archive', 'mine'];
  const APP_VERSION = '15.6.0';
  const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
  const NOTE_MAX = 2000;
  const FOCUS_MINUTES = [1, 3, 5, 10];
  const SPEECH_RATES = [0.8, 1, 1.2, 1.5];
  let refreshBusy = false;
  let renderedKey = '';
  let toastTimer = null;
  let searchTimer = null;
  let weeklyReview = null;
  let monthlyReport = null;
  let yearlyReport = null;
  let speechBusy = false;
  let readerPosTimer = null;

  const state = {
    data: null,
    archive: [],
    dataOffline: false,
    archiveOffline: false,
    dataError: '',
    tab: 'today',
    tag: '全部',
    query: '',
    mineQuery: '',
    archiveLimit: 30,
    statusFilter: 'all',
    sort: 'new',
    month: '',
    readerDate: null,
    readerReturnFocus: null,
    readerReturnRoute: '#today',
    readerScrollY: 0,
    pendingReaderDate: null,
    read: new Set(),
    recall: new Set(),
    favorites: {},
    notes: {},
    review: {},
    goal: 3,
    searchHistory: [],
    readerPositions: {},
    readerNavBase: '',
    lastRead: null,
    milestones: [],
    goalCelebrated: '',
    done: {},
    reminder: { enabled: false, time: '08:00' },
    reminderLast: '',
    theme: 'light',
    font: 1,
    skin: 'paper',
    fontFamily: 'serif',
    lineHeight: 1.85,
    speechRate: 1,
    installPrompt: null,
    noteTimer: null,
    focusUntil: 0,
    focusMinutes: 3,
    focusTimer: null,
    focusStart: 0,
    focus: {},
    excerpts: [],
    excerptSpotlightSeed: 0,
    excerptEditIndex: null,
    excerptSort: 'new',
    todayExcerptItem: null,
    calendarMonth: '',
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
    const review = storageGet(KEYS.review, {});
    state.review = review && typeof review === 'object' && !Array.isArray(review) ? review : {};
    const goal = Number(storageGet(KEYS.goal, 3));
    state.goal = Number.isFinite(goal) && goal >= 1 && goal <= 7 ? Math.round(goal) : 3;
    state.searchHistory = Core.addSearchHistory(storageGet(KEYS.history, []), '', 8);
    const positions = storageGet(KEYS.readerPos, {});
    state.readerPositions = positions && typeof positions === 'object' && !Array.isArray(positions) ? positions : {};
    const lastRaw = storageGet(KEYS.lastRead, null);
    state.lastRead = lastRaw && Core.validDate(lastRaw.date) ? { date: lastRaw.date, ts: String(lastRaw.ts || '') } : null;
    const reminder = storageGet(KEYS.reminder, null);
    state.reminder = Core.normalizeReminder(reminder);
    state.reminderLast = String(storageGet(KEYS.reminderLast, '') || '');
    const focus = storageGet(KEYS.focus, {});
    state.focus = focus && typeof focus === 'object' && !Array.isArray(focus) ? focus : {};
    const focusMinutes = Number(storageGet(KEYS.focusMinutes, 3));
    state.focusMinutes = FOCUS_MINUTES.includes(focusMinutes) ? focusMinutes : 3;
    state.excerpts = Core.normalizeExcerpts(storageGet(KEYS.excerpts, []));
    const milestones = storageGet(KEYS.milestones, []);
    state.milestones = Array.isArray(milestones) ? milestones.filter((n) => Number.isFinite(Number(n))).map(Number) : [];
    state.goalCelebrated = String(storageGet(KEYS.goalCelebrated, '') || '');
    const done = storageGet(KEYS.done, {});
    state.done = done && typeof done === 'object' && !Array.isArray(done) ? done : {};

    const savedTheme = storageGet(KEYS.theme, null);
    state.theme = ['auto', 'light', 'dark'].includes(savedTheme) ? savedTheme : 'auto';
    const font = Number(storageGet(KEYS.font, 1));
    state.font = Number.isFinite(font) && font >= 0 && font <= 3 ? Math.round(font) : 1;
    state.skin = Core.normalizeSkin(storageGet(KEYS.skin, null));
    state.fontFamily = storageGet(KEYS.fontFamily, null) === 'sans' ? 'sans' : 'serif';
    const lineHeight = Number(storageGet(KEYS.lineHeight, 1.85));
    state.lineHeight = LINE_HEIGHTS.includes(lineHeight) ? lineHeight : 1.85;
    const speechRate = Number(storageGet(KEYS.speechRate, 1));
    state.speechRate = SPEECH_RATES.includes(speechRate) ? speechRate : 1;
  }

  function saveUserData() {
    storageSet(KEYS.read, Array.from(state.read).sort());
    storageSet(KEYS.favorites, state.favorites);
    storageSet(KEYS.notes, state.notes);
    storageSet(KEYS.review, state.review);
    storageSet(KEYS.excerpts, state.excerpts);
    storageSet(KEYS.done, state.done);
  }

  function readDatesArray() { return Array.from(state.read).sort(); }

  function snapshotUserData() {
    return {
      read: readDatesArray(),
      favorites: JSON.parse(JSON.stringify(state.favorites)),
      notes: JSON.parse(JSON.stringify(state.notes)),
      review: JSON.parse(JSON.stringify(state.review)),
      excerpts: JSON.parse(JSON.stringify(state.excerpts)),
    };
  }

  function restoreUserData(snap) {
    state.read = new Set(snap.read || []);
    state.favorites = snap.favorites || {};
    state.notes = snap.notes || {};
    state.review = snap.review || {};
    state.excerpts = Array.isArray(snap.excerpts) ? snap.excerpts : [];
    saveUserData();
  }

  // ---------- 外观 ----------
  function effectiveTheme() {
    if (state.theme === 'auto') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return state.theme === 'dark' ? 'dark' : 'light';
  }

  function applyTheme() {
    const theme = effectiveTheme();
    document.documentElement.dataset.theme = theme;
    const btn = $('#themeBtn');
    if (btn) {
      btn.textContent = state.theme === 'auto' ? '◐' : (theme === 'dark' ? '☀' : '☾');
      btn.title = `主题：${THEME_LABELS[state.theme]}（点击切换）`;
      btn.setAttribute('aria-pressed', state.theme === 'auto' ? 'false' : (theme === 'dark' ? 'true' : 'false'));
    }
    const btn2 = $('#themeBtn2');
    if (btn2) btn2.textContent = `主题：${THEME_LABELS[state.theme]}`;
    const meta = $('#metaTheme');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#14181b' : '#f5f1e8');
  }

  function cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
    storageSet(KEYS.theme, state.theme);
    applyTheme();
    toast(`主题：${THEME_LABELS[state.theme]}`);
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

  function applySkin() {
    const skin = Core.normalizeSkin(state.skin);
    document.documentElement.dataset.skin = skin;
    $$('[data-skin-pick]').forEach((btn) => {
      const active = btn.dataset.skinPick === skin;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function pickSkin(skin) {
    state.skin = Core.normalizeSkin(skin);
    storageSet(KEYS.skin, state.skin);
    applySkin();
    toast(`配色：${SKIN_LABELS[state.skin] || state.skin}`);
  }

  function applyFontFamily() {
    const family = state.fontFamily === 'sans' ? 'sans' : 'serif';
    document.documentElement.dataset.fontFamily = family;
    $$('button[data-font-family]').forEach((btn) => {
      const active = btn.dataset.fontFamily === family;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function pickFontFamily(value) {
    state.fontFamily = value === 'sans' ? 'sans' : 'serif';
    storageSet(KEYS.fontFamily, state.fontFamily);
    applyFontFamily();
    toast(`字体：${state.fontFamily === 'sans' ? '黑体' : '宋体'}`);
  }

  function applyLineHeight() {
    document.documentElement.style.setProperty('--reading-lh', String(state.lineHeight));
    $$('[data-line-height]').forEach((btn) => {
      const active = Math.abs(Number(btn.dataset.lineHeight) - state.lineHeight) < 0.001;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function pickLineHeight(value) {
    const next = Number(value);
    if (!LINE_HEIGHTS.includes(next)) return;
    state.lineHeight = next;
    storageSet(KEYS.lineHeight, next);
    applyLineHeight();
    toast(`行距：${next === 1.65 ? '紧凑' : next === 2.15 ? '宽松' : '标准'}`);
  }

  function applySpeechRate() {
    $$('[data-speech-rate]').forEach((btn) => {
      const active = Math.abs(Number(btn.dataset.speechRate) - state.speechRate) < 0.001;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function resetPrefs() {
    state.theme = 'auto';
    state.font = 1;
    state.skin = 'paper';
    state.fontFamily = 'serif';
    state.lineHeight = 1.85;
    state.speechRate = 1;
    storageRemove(KEYS.theme);
    storageRemove(KEYS.font);
    storageRemove(KEYS.skin);
    storageRemove(KEYS.fontFamily);
    storageRemove(KEYS.lineHeight);
    storageRemove(KEYS.speechRate);
    applyTheme();
    applyFont();
    applySkin();
    applyFontFamily();
    applyLineHeight();
    applySpeechRate();
    toast('外观设置已恢复默认');
  }

  function pickSpeechRate(value) {
    const next = Number(value);
    if (!SPEECH_RATES.includes(next)) return;
    state.speechRate = next;
    storageSet(KEYS.speechRate, next);
    applySpeechRate();
    toast(`朗读语速：${next}×`);
  }

  // ---------- 小工具 ----------
  function node(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function makeButton(className, text, attrs) {
    const btn = node('button', className, text);
    btn.type = 'button';
    if (attrs) Object.entries(attrs).forEach(([k, v]) => btn.setAttribute(k, String(v)));
    return btn;
  }

  function announce(message) {
    const el = $('#srAnnounce');
    if (!el) return;
    el.textContent = '';
    window.setTimeout(() => { el.textContent = message; }, 30);
  }

  function toast(message, options) {
    const el = $('#toast');
    if (!el) return;
    const opts = options || {};
    el.replaceChildren();
    el.appendChild(node('span', 'toast-text', message));
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      const btn = makeButton('toast-action', opts.actionLabel);
      btn.addEventListener('click', () => {
        el.classList.remove('show');
        clearTimeout(toastTimer);
        opts.onAction();
      });
      el.appendChild(btn);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove('show'), opts.duration || 3000);
    announce(message);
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

  function pad2(n) { return String(n).padStart(2, '0'); }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function shareUrlFor(date) {
    return `${location.origin}${location.pathname}#read=${date}`;
  }

  function appendHighlighted(parent, tag, className, text, query) {
    const el = node(tag, className || null);
    const source = String(text == null ? '' : text);
    if (!query) {
      el.textContent = source;
    } else {
      Core.highlightSegments(source, query).forEach((seg) => {
        if (seg.hit) el.appendChild(node('mark', 'hl', seg.text));
        else el.appendChild(document.createTextNode(seg.text));
      });
    }
    parent.appendChild(el);
    return el;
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
    const [dataRes, archiveRes] = await Promise.allSettled([fetchJSON('data.json'), fetchJSON('archive.json')]);
    let data = null;
    let archive = [];
    let dataOffline = false;
    let archiveOffline = false;
    let dataError = '';

    if (dataRes.status === 'fulfilled') {
      data = Core.normalizeEntry(dataRes.value);
      if (!data) { dataError = '每日数据格式不正确'; dataRes.status = 'rejected'; }
    }
    if (!data) {
      dataOffline = true;
      if (dataRes.status === 'rejected' && dataRes.reason) {
        dataError = dataRes.reason.message || String(dataRes.reason);
      }
      data = Core.normalizeEntry(storageGet(KEYS.lastData, null));
      if (!data) dataError = dataError || '暂无缓存内容';
    }

    if (archiveRes.status === 'fulfilled') {
      const payload = archiveRes.value;
      archive = Core.normalizeEntries(payload && Array.isArray(payload.entries) ? payload.entries : []);
    }
    if (archiveRes.status === 'rejected' || !archive.length) {
      const cached = Core.normalizeEntries(storageGet(KEYS.archive, []));
      if (cached.length) { archive = cached; archiveOffline = true; }
      else if (archiveRes.status === 'rejected') archiveOffline = true;
    }

    state.data = data;
    state.archive = Core.normalizeEntries([...archive, ...(data ? [data] : [])]);
    state.dataOffline = dataOffline;
    state.archiveOffline = archiveOffline;
    state.dataError = data ? '' : dataError;

    if (data && !dataOffline) storageSet(KEYS.lastData, data);
    if (state.archive.length && !archiveOffline) storageSet(KEYS.archive, state.archive);
  }

  function currentContentKey() {
    if (!state.data) return '';
    return `${state.data.date}@${state.data.generated_at}`;
  }

  function isEditing() {
    const el = document.activeElement;
    if (!el) return false;
    if (el.id === 'todayNote') return true;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
  }

  async function refreshContent(force) {
    if (refreshBusy || document.hidden || isEditing()) return false;
    refreshBusy = true;
    try {
      await loadContent();
      const key = currentContentKey();
      if (key !== renderedKey || force) {
        const changed = key !== renderedKey;
        renderedKey = key;
        renderAll();
        if (changed) toast('今日内容已更新');
      }
      return true;
    } catch (e) {
      return false;
    } finally {
      refreshBusy = false;
    }
  }

  // ---------- 状态提示 ----------
  function sourceMeta(data) {
    const parts = [`来源：${Core.sourceLabel(data.source)}`];
    if (data.generated_at) parts.push(`生成于 ${formatDateTime(data.generated_at)}`);
    if (data.mode === 'curated') parts.push('内置精选');
    return parts.join(' · ');
  }

  function statusMessage() {
    if (!state.data) return null;
    if (state.dataOffline) {
      return { kind: 'warn', text: `当前离线，正在显示上次成功同步的一期（${state.data.date}）。联网后会自动刷新。` };
    }
    const today = Core.todayISO();
    if (state.data.date !== today) {
      return { kind: 'info', text: `今日内容尚未发布，当前展示最近一期（${state.data.date}）。` };
    }
    return null;
  }

  // ---------- 卡片 ----------
  function renderCard(entry, kind, options) {
    const opts = options || {};
    const card = entry[kind];
    const label = Core.KIND_LABEL[kind];
    const key = favKey(entry.date, kind);
    const isFav = Boolean(state.favorites[key]);
    const article = node('article', `daily-card ${kind}`);
    article.dataset.kind = kind;
    article.dataset.date = entry.date;
    const recallKey = `${entry.date}|${kind}`;
    if (state.recall.has(recallKey)) article.classList.add('recall');

    const meta = node('div', 'card-meta');
    meta.appendChild(node('span', `tag-badge ${kind}`, label));
    if (card.plain_ai) meta.appendChild(node('span', 'ai-badge', kind === 'mao' ? 'AI 白话' : 'AI 解读'));
    if (opts.highlight) meta.appendChild(node('span', 'reading-mini', Core.readingLabel(entry)));
    article.appendChild(meta);

    appendHighlighted(article, 'h2', 'card-title', card.title, opts.highlight || '');

    const quoteText = kind === 'psychology' ? card.content : card.excerpt;
    if (quoteText) appendHighlighted(article, 'blockquote', 'quote', quoteText, opts.highlight || '');

    const plainBlock = node('div', 'plain-block');
    plainBlock.appendChild(node('span', 'section-kicker', '大白话'));
    appendHighlighted(plainBlock, 'p', null, card.plain, opts.highlight || '');
    article.appendChild(plainBlock);

    if (card.insight) {
      const insightBlock = node('div', 'plain-block insight-block');
      insightBlock.appendChild(node('span', 'section-kicker', '多看一眼'));
      appendHighlighted(insightBlock, 'p', null, card.insight, opts.highlight || '');
      article.appendChild(insightBlock);
    }

    const practice = node('div', 'practice-grid');
    const actionBox = node('div', 'practice action');
    actionBox.appendChild(node('span', 'section-kicker', '今日一用'));
    appendHighlighted(actionBox, 'p', null, card.action, opts.highlight || '');
    if (entry.date === Core.todayISO()) {
      const done = Boolean(state.done[entry.date]);
      actionBox.appendChild(makeButton(`tool-btn done-btn${done ? ' active' : ''}`, done ? '✓ 今日一用已完成' : '○ 我做到了', {
        'data-mark-done': entry.date, 'aria-pressed': done ? 'true' : 'false',
      }));
    }
    const questionBox = node('div', 'practice question');
    questionBox.appendChild(node('span', 'section-kicker', '想一想'));
    appendHighlighted(questionBox, 'p', null, card.question, opts.highlight || '');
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

    const tagList = Array.isArray(card.tags) ? card.tags.filter(Boolean) : [];
    if (tagList.length) {
      const tagRow = node('div', 'card-tag-row');
      tagList.forEach((tag) => tagRow.appendChild(node('span', 'mini-tag ghost', `#${tag}`)));
      article.appendChild(tagRow);
    }

    const tools = node('div', 'card-tools');
    const favBtn = makeButton(`tool-btn fav-btn${isFav ? ' active' : ''}`, isFav ? '★ 已收藏' : '☆ 收藏', {
      'data-fav-key': key, 'data-fav-kind': kind, 'data-date': entry.date, 'data-fav-title': card.title,
      'aria-pressed': isFav ? 'true' : 'false',
    });
    const copyBtn = makeButton('tool-btn', '⧉ 复制文字', { 'data-copy-kind': kind, 'data-date': entry.date, 'aria-label': `复制${label}文字` });
    const shareBtn = makeButton('tool-btn', '▣ 生成分享图', { 'data-share-kind': kind, 'data-date': entry.date, 'aria-label': `生成${label}分享卡片` });
    const excerptBtn = makeButton('tool-btn', '✂ 存摘录', { 'data-save-excerpt-kind': kind, 'data-date': entry.date, 'aria-label': `把${label}原文存入摘录本` });
    const recallOn = state.recall.has(recallKey);
    const recallBtn = makeButton('tool-btn', recallOn ? '👁 显示内容' : '👁 遮住回忆', {
      'data-recall-key': recallKey, 'aria-pressed': recallOn ? 'true' : 'false', 'aria-label': '遮住卡片内容，先自己回想一下',
    });
    const linkBtn = makeButton('tool-btn', '🔗 复制链接', { 'data-copy-link': entry.date, 'aria-label': `复制${label}本期链接` });
    tools.append(favBtn, copyBtn, linkBtn, shareBtn, excerptBtn, recallBtn);
    if (typeof navigator.share === 'function') {
      tools.append(makeButton('tool-btn', '↗ 分享', {
        'data-share-text-kind': kind, 'data-date': entry.date, 'aria-label': `系统分享${label}`,
      }));
    }
    if (canSpeak()) {
      tools.append(makeButton('tool-btn', '🔊 朗读', {
        'data-speak-kind': kind, 'data-date': entry.date,
        'aria-label': `朗读${label}`, 'aria-pressed': 'false',
      }));
    }
    article.appendChild(tools);
    return article;
  }

  // ---------- 今日 ----------
  function renderToday() {
    const cardsEl = $('#todayCards');
    const actionsEl = $('#todayActions');
    const noteCard = $('#todayNoteCard');
    const banner = $('#statusBanner');
    const data = state.data;
    const today = Core.todayISO();
    const progress = Core.weekProgress(readDatesArray(), today);
    renderTodayExcerpt();

    if (!data) {
      banner.hidden = true;
      actionsEl.hidden = true;
      noteCard.hidden = true;
      const reviewPanel = $('#reviewPanel');
      if (reviewPanel) reviewPanel.hidden = true;
      $('#todayDate').textContent = '每日一思';
      $('#streakNum').textContent = '0';
      $('#todaySub').textContent = '每天两条，读一点，想一下，用一次。';
      $('#todayMeta').textContent = '';
      cardsEl.replaceChildren();
      const empty = node('div', 'empty-state');
      empty.appendChild(node('div', 'empty-icon', '☁'));
      empty.appendChild(node('h2', null, '暂时没能取到内容'));
      empty.appendChild(node('p', null, state.dataError ? `原因：${state.dataError}。请检查网络后重试。` : '请检查网络后重试。'));
      empty.appendChild(makeButton('btn primary', '重新加载', { 'data-action': 'retry' }));
      cardsEl.appendChild(empty);
      return;
    }

    $('#todayDate').textContent = `${Core.longDate(data.date)} ·\u00a0今日`;
    $('#todaySub').textContent = `${Core.sourceLabel(data.source)}。读一点，想一下，用一次。`;
    const unread = Core.countUnread(state.archive, readDatesArray());
    const metaEl = $('#todayMeta');
    if (metaEl) {
      const parts = [
        `本周已读\u00a0${progress.daysRead}/7`,
        `最长连续\u00a0${progress.longest}\u00a0天`,
        `预计\u00a0${Core.readingMinutes(data)}\u00a0分钟`,
      ];
      if (unread) parts.push(`待读\u00a0${unread}\u00a0期`);
      metaEl.replaceChildren();
      parts.forEach((part, i) => metaEl.appendChild(node('span', 'meta-piece', i < parts.length - 1 ? `${part}\u00a0·` : part)));
    }
    const heroGoal = $('#todayGoalBar');
    if (heroGoal) {
      const goalInfo = Core.weekGoalProgress(readDatesArray(), today, state.goal);
      const pct = Math.round(goalInfo.ratio * 100);
      heroGoal.style.width = `${pct}%`;
      const barWrap = heroGoal.parentElement;
      if (barWrap) barWrap.setAttribute('aria-valuenow', String(pct));
    }
    $('#dataMeta').textContent = `本页数据：${sourceMeta(data)}。`;
    $('#streakNum').textContent = String(progress.streak);

    const status = statusMessage();
    if (status) {
      banner.hidden = false;
      banner.className = `status-banner ${status.kind}`;
      banner.textContent = status.text;
    } else {
      banner.hidden = true;
    }

    cardsEl.replaceChildren(renderCard(data, 'psychology'), renderCard(data, 'mao'));
    const resumeBtn = $('#resumeBtn');
    if (resumeBtn) {
      const last = state.lastRead;
      const show = !!(last && last.date && last.date !== data.date && state.archive.some((entry) => entry.date === last.date));
      resumeBtn.hidden = !show;
      if (show) resumeBtn.textContent = `继续上次阅读 · ${Core.shortDate(last.date)}`;
    }
    const unreadBtn = $('#unreadBtn');
    if (unreadBtn) {
      const unreadDate = Core.oldestUnread(state.archive, readDatesArray());
      unreadBtn.hidden = !unreadDate;
      if (unreadDate) unreadBtn.textContent = `读一期未读 · ${Core.shortDate(unreadDate)}`;
    }
    actionsEl.hidden = false;
    noteCard.hidden = false;
    updateTodayReadButton();

    const note = state.notes[data.date];
    const textarea = $('#todayNote');
    const nextValue = note && typeof note.text === 'string' ? note.text : '';
    if (document.activeElement !== textarea || textarea.value !== nextValue) {
      textarea.value = nextValue;
    }
    $('#noteStatus').textContent = note && note.text ? `已保存 ${formatTime(note.updatedAt)} · ${Core.countTextChars(note.text)} 字` : '仅保存在本机';
    renderReview();
    updateTodaySelectionBtn();
  }

  function renderTodayExcerpt() {
    const card = $('#todayExcerptCard');
    if (!card) return;
    const list = state.excerpts || [];
    if (!list.length || !state.data) { card.hidden = true; state.todayExcerptItem = null; return; }
    const picked = Core.pickExcerpt(list, `${Core.todayISO()}#${state.excerptSpotlightSeed}`);
    if (!picked) { card.hidden = true; state.todayExcerptItem = null; return; }
    state.todayExcerptItem = picked;
    card.hidden = false;
    const textEl = $('#todayExcerptText');
    const fromEl = $('#todayExcerptFrom');
    if (textEl) textEl.textContent = picked.text;
    if (fromEl) fromEl.textContent = picked.from ? `—— ${picked.from}` : '来自我的摘录本';
    const linkEl = $('#todayExcerptLink');
    if (linkEl) {
      const hasDate = Boolean(picked.date);
      linkEl.hidden = !hasDate;
      if (hasDate) {
        linkEl.dataset.openReader = picked.date;
        linkEl.textContent = `原文 · ${Core.shortDate(picked.date)}`;
      } else {
        delete linkEl.dataset.openReader;
      }
    }
  }

  function renderReview() {
    const panel = $('#reviewPanel');
    const list = $('#reviewList');
    const count = $('#reviewCount');
    if (!panel || !list) return;
    const today = Core.todayISO();
    const totalDue = Core.reviewDueCount(state.review, today);
    const due = Core.buildReviewQueue(state.archive, state.review, today, 3);
    const scheduled = Object.keys(state.review).length;
    panel.hidden = false;
    if (count) count.textContent = `待复习 ${totalDue} · 已排期 ${scheduled}`;
    list.replaceChildren();
    if (!totalDue) {
      list.appendChild(node('p', 'review-empty', scheduled
        ? '今天的复习已完成。明天再来，或者先读一篇新的。'
        : '读完一篇并打卡后，会自动排进 1 天后的第一次复习。'));
      return;
    }
    due.forEach(({ date, entry }) => {
      const item = node('div', 'review-item');
      const info = node('button', 'review-open');
      info.type = 'button';
      info.dataset.openReader = date;
      info.appendChild(node('span', 'review-date', Core.shortDate(date)));
      info.appendChild(node('span', 'review-title', `${entry.psychology.title} / ${entry.mao.title}`));
      item.appendChild(info);
      const actions = node('div', 'review-actions');
      [['again', '忘了'], ['good', '记得'], ['easy', '很熟']].forEach(([rating, label]) => {
        actions.appendChild(makeButton('review-rate', label, {
          'data-review-rate': rating,
          'data-review-date': date,
          'aria-label': `${label}：${entry.psychology.title}`,
        }));
      });
      item.appendChild(actions);
      list.appendChild(item);
    });
  }

  function updateTodayReadButton() {
    const data = state.data;
    const btn = $('#markReadBtn');
    const hint = $('#todayHint');
    if (!data || !btn) return;
    const isRead = state.read.has(data.date);
    btn.textContent = isRead ? '✓ 已读完（点击取消打卡）' : '✓ 今日读完，打卡';
    btn.classList.toggle('is-read', isRead);
    btn.setAttribute('aria-pressed', isRead ? 'true' : 'false');
    if (hint) {
      hint.textContent = isRead
        ? `今天是连续阅读的第 ${Core.calcStreak(readDatesArray(), Core.todayISO())} 天。`
        : '读完两页，给今天留个记号。';
    }
  }

  function updateReaderReadButton() {
    const btn = $('#readerReadBtn');
    if (!btn || !state.readerDate) return;
    const isRead = state.read.has(state.readerDate);
    btn.textContent = isRead ? '✓ 这天已读完（点击取消）' : '✓ 这天读完了';
    btn.classList.toggle('is-read', isRead);
    btn.setAttribute('aria-pressed', isRead ? 'true' : 'false');
  }

  function refreshFavoriteButtons() {
    $$('[data-fav-key]').forEach((btn) => {
      const key = btn.dataset.favKey;
      const active = Boolean(state.favorites[key]);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = active ? '★ 已收藏' : '☆ 收藏';
    });
  }

  function toggleFavorite(date, kind, titleHint) {
    const key = favKey(date, kind);
    if (state.favorites[key]) {
      const removed = state.favorites[key];
      delete state.favorites[key];
      saveUserData();
      afterUserDataChange();
      toast('已取消收藏', {
        actionLabel: '撤销',
        onAction: () => {
          state.favorites[key] = removed;
          saveUserData();
          afterUserDataChange();
          toast('已恢复收藏');
        },
      });
      return;
    }
    const entry = getEntry(date);
    if (!entry) { toast('暂时找不到这一条内容'); return; }
    state.favorites[key] = {
      date, kind, title: entry[kind].title || titleHint || '', savedAt: new Date().toISOString(),
    };
    saveUserData();
    afterUserDataChange();
    toast('已收藏，可在「我的」里回看');
  }

  function toggleRead(date) {
    if (!date) return;
    const wasRead = state.read.has(date);
    if (wasRead) {
      state.read.delete(date);
      delete state.review[date];
    } else {
      state.read.add(date);
      if (!state.review[date]) state.review[date] = Core.initialReview(date, Core.todayISO());
    }
    saveUserData();
    afterUserDataChange();
    if (wasRead) {
      toast('已取消这天的打卡');
      return;
    }
    const streak = Core.calcStreak(readDatesArray(), Core.todayISO());
    const milestone = Core.streakMilestone(streak);
    if (milestone && !state.milestones.includes(milestone)) {
      state.milestones.push(milestone);
      storageSet(KEYS.milestones, state.milestones);
      toast(`🎉 连续阅读 ${streak} 天，达成 ${milestone} 天里程碑！`);
      return;
    }
    const week = Core.weekProgress(readDatesArray(), Core.todayISO());
    const weekKey = Core.weekDates(Core.todayISO())[0] || '';
    if (Core.weekGoalReached(week, state.goal) && state.goalCelebrated !== weekKey) {
      state.goalCelebrated = weekKey;
      storageSet(KEYS.goalCelebrated, weekKey);
      toast(`🎯 本周目标达成：已读 ${week.daysRead} / 7 天！`);
      return;
    }
    toast(`已打卡，连续阅读 ${streak} 天`);
  }

  // ---------- 语音朗读（v4.1.0） ----------
  function canSpeak() {
    return typeof window !== 'undefined'
      && 'speechSynthesis' in window
      && typeof window.SpeechSynthesisUtterance !== 'undefined';
  }

  function syncSpeakButtons(date, kind) {
    $$('[data-speak-kind]').forEach((btn) => {
      const active = speechBusy && btn.dataset.date === date && (kind === 'all' || btn.dataset.speakKind === kind);
      btn.classList.toggle('is-speaking', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = active ? '⏹ 停止朗读' : '🔊 朗读';
    });
  }

  function stopSpeech(silent) {
    if (canSpeak()) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
    speechBusy = false;
    $$('[data-speak-kind]').forEach((btn) => {
      btn.classList.remove('is-speaking');
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = '🔊 朗读';
    });
    if (!silent && canSpeak()) announce('已停止朗读');
  }

  function speakEntry(date, kind) {
    if (!canSpeak()) { toast('当前浏览器不支持语音朗读'); return; }
    const entry = getEntry(date);
    if (!entry) return;
    if (speechBusy) { stopSpeech(); return; }
    const synth = window.speechSynthesis;
    const text = Core.speechText(entry, kind);
    if (!text) { toast('没有可朗读的内容'); return; }
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = state.speechRate;
    try {
      const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
      const voice = voices.find((v) => /^zh[-_]CN/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang));
      if (voice) utterance.voice = voice;
    } catch (e) { /* ignore */ }
    const finish = () => {
      speechBusy = false;
      syncSpeakButtons(date, kind);
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    speechBusy = true;
    try { synth.speak(utterance); } catch (e) {
      speechBusy = false;
      toast('朗读启动失败');
      return;
    }
    syncSpeakButtons(date, kind);
    toast('开始朗读，再点一次停止');
  }

  function afterUserDataChange() {
    refreshFavoriteButtons();
    if (state.tab === 'today') renderToday();
    else if (state.tab === 'archive') renderArchive();
    else if (state.tab === 'mine') renderMine();
    if (state.readerDate) {
      updateReaderReadButton();
      updateReaderNav();
    }
  }

  function flushNote() {
    if (state.noteTimer) {
      clearTimeout(state.noteTimer);
      state.noteTimer = null;
      const textarea = $('#todayNote');
      if (textarea) handleNoteInput(textarea.value, true);
    }
  }

  function handleNoteInput(value, immediate) {
    const data = state.data;
    if (!data) return;
    const text = value.slice(0, NOTE_MAX);
    const apply = () => {
      if (text.trim()) {
        state.notes[data.date] = { date: data.date, text, updatedAt: new Date().toISOString() };
      } else {
        delete state.notes[data.date];
      }
      storageSet(KEYS.notes, state.notes);
      const status = $('#noteStatus');
      if (status) status.textContent = text.trim() ? `已保存 ${formatTime(new Date().toISOString())} · ${Core.countTextChars(text)} 字` : '仅保存在本机';
    };
    if (state.noteTimer) { clearTimeout(state.noteTimer); state.noteTimer = null; }
    if (immediate) { apply(); return; }
    const status = $('#noteStatus');
    if (status) status.textContent = '正在保存…';
    state.noteTimer = window.setTimeout(() => { state.noteTimer = null; apply(); }, 300);
  }

  function clearTodayNote() {
    const data = state.data;
    if (!data) return;
    const prev = state.notes[data.date];
    if (!prev) { toast('今天还没有写笔记'); return; }
    delete state.notes[data.date];
    storageSet(KEYS.notes, state.notes);
    const textarea = $('#todayNote');
    if (textarea) textarea.value = '';
    $('#noteStatus').textContent = '仅保存在本机';
    toast('笔记已清空', {
      actionLabel: '撤销',
      onAction: () => {
        state.notes[data.date] = prev;
        storageSet(KEYS.notes, state.notes);
        const ta = $('#todayNote');
        if (ta) ta.value = prev.text || '';
        const status = $('#noteStatus');
        if (status) status.textContent = `已保存 ${formatTime(prev.updatedAt)}`;
        if (state.tab === 'mine') renderMine();
      },
    });
    if (state.tab === 'mine') renderMine();
  }

  // ---------- 往期视图 ----------
  function renderArchive() {
    const tagsEl = $('#tagChips');
    renderSearchHistory();
    const statusEl = $('#statusChips');
    const listEl = $('#archiveList');
    const allTags = Core.getAllTags(state.archive);
    if (state.tag !== '全部' && !allTags.some((item) => item.tag === state.tag)) state.tag = '全部';
    const months = Core.availableMonths(state.archive);
    if (state.month && !months.some((item) => item.month === state.month)) state.month = '';

    const readDates = readDatesArray();
    const unreadCount = state.archive.filter((entry) => !state.read.has(entry.date)).length;
    const favCount = state.archive.filter((entry) => state.favorites[favKey(entry.date, 'psychology')] || state.favorites[favKey(entry.date, 'mao')]).length;

    if (statusEl) {
      statusEl.replaceChildren();
      const statuses = [
        { key: 'all', label: `全部 ${state.archive.length}` },
        { key: 'unread', label: `未读 ${unreadCount}` },
        { key: 'fav', label: `已收藏 ${favCount}` },
      ];
      statuses.forEach(({ key, label }) => {
        const active = state.statusFilter === key;
        statusEl.appendChild(makeButton(`chip${active ? ' active' : ''}`, label, {
          'data-status': key, 'aria-pressed': active ? 'true' : 'false',
        }));
      });
    }

    const sortBtn = $('#sortBtn');
    if (sortBtn) sortBtn.textContent = state.sort === 'old' ? '最旧在前 ↑' : '最新在前 ↓';

    tagsEl.replaceChildren();
    const allActive = state.tag === '全部';
    tagsEl.appendChild(makeButton(`chip${allActive ? ' active' : ''}`, `全部标签 ${state.archive.length}`, {
      'data-tag': '全部', 'aria-pressed': allActive ? 'true' : 'false',
    }));
    allTags.forEach(({ tag, count }) => {
      const active = state.tag === tag;
      tagsEl.appendChild(makeButton(`chip${active ? ' active' : ''}`, `${tag} ${count}`, {
        'data-tag': tag, 'aria-pressed': active ? 'true' : 'false',
      }));
    });

    const monthsEl = $('#monthChips');
    if (monthsEl) {
      monthsEl.replaceChildren();
      const allMonthsActive = !state.month;
      monthsEl.appendChild(makeButton(`chip${allMonthsActive ? ' active' : ''}`, '全部月份', {
        'data-month': 'all', 'aria-pressed': allMonthsActive ? 'true' : 'false',
      }));
      months.forEach(({ month, count }) => {
        const active = state.month === month;
        monthsEl.appendChild(makeButton(`chip${active ? ' active' : ''}`, `${month.slice(2)} ${count}`, {
          'data-month': month, 'aria-pressed': active ? 'true' : 'false',
        }));
      });
    }

    const readArchiveCount = state.archive.filter((entry) => state.read.has(entry.date)).length;
    $('#archiveSub').textContent = state.archive.length
      ? `已收录 ${state.archive.length} 期 · 你已读 ${readArchiveCount} 期。` + (state.archiveOffline ? '（离线缓存）' : '')
      : '把错过的那些天，找回来读。';

    const filtered = Core.searchEntries(state.archive, {
      query: state.query, tag: state.tag, status: state.statusFilter, sort: state.sort, month: state.month,
      readDates, favorites: state.favorites, notes: state.notes,
    });
    const countEl = $('#archiveCount');
    if (countEl) {
      const filtering = state.query || state.tag !== '全部' || state.statusFilter !== 'all' || state.month;
      countEl.textContent = filtering
        ? `筛选出 ${filtered.length} 期` + (state.sort === 'old' ? '（由旧到新）' : '')
        : `共 ${filtered.length} 期` + (state.sort === 'old' ? '（由旧到新）' : '');
    }

    const filterSummary = $('#filterSummary');
    if (filterSummary) {
      const bits = [];
      if (state.statusFilter === 'unread') bits.push('只看未读');
      else if (state.statusFilter === 'fav') bits.push('只看已收藏');
      if (state.tag && state.tag !== '全部') bits.push(`#${state.tag}`);
      if (state.month) bits.push(state.month);
      if (state.sort === 'old') bits.push('由旧到新');
      filterSummary.textContent = bits.length ? `筛选与排序（${bits.join(' · ')}）` : '筛选与排序';
    }

    listEl.replaceChildren();
    if (!filtered.length) {
      const empty = node('div', 'empty-state');
      empty.appendChild(node('div', 'empty-icon', state.archive.length ? '⌕' : '▤'));
      empty.appendChild(node('h2', null, state.archive.length ? '没有找到匹配的内容' : '往期正在路上'));
      empty.appendChild(node('p', null, state.archive.length
        ? '换个关键词，或者看看全部标签。支持多个词（空格分开）和 #标签。'
        : '等明天再来看，这里会慢慢长出你的阅读轨迹。'));
      if (state.archive.length) empty.appendChild(makeButton('btn ghost', '清除筛选', { 'data-action': 'reset-filters' }));
      listEl.appendChild(empty);
      return;
    }

    let lastMonth = '';
    const monthStats = new Map(Core.monthReadStats(state.archive, readDates).map((m) => [m.month, m]));
    filtered.slice(0, state.archiveLimit).forEach((entry) => {
      const month = entry.date.slice(0, 7);
      if (month !== lastMonth) {
        lastMonth = month;
        const [y, m] = month.split('-');
        const ms = monthStats.get(month);
        listEl.appendChild(node('h2', 'month-heading', `${y} 年 ${Number(m)} 月` + (ms ? ` · 已读 ${ms.read} / ${ms.total}` : '')));
      }
      listEl.appendChild(renderArchiveItem(entry, state.query));
    });
    if (filtered.length > state.archiveLimit) {
      const more = makeButton('btn ghost more-btn', `加载更多（还有 ${filtered.length - state.archiveLimit} 期）`, { 'data-action': 'more-archive' });
      listEl.appendChild(more);
    }
  }

  function renderArchiveItem(entry, query) {
    const item = node('article', 'archive-item');
    const isRead = state.read.has(entry.date);
    if (isRead) item.classList.add('is-read');
    const isFav = Boolean(state.favorites[favKey(entry.date, 'psychology')] || state.favorites[favKey(entry.date, 'mao')]);
    const noteRec = state.notes[entry.date];
    const hasNote = Boolean(noteRec && String(noteRec.text || '').trim());

    const dateBox = node('div', 'archive-date');
    dateBox.appendChild(node('strong', null, Core.shortDate(entry.date)));
    dateBox.appendChild(node('span', null, `${Core.weekdayCN(entry.date)}${isRead ? ' · 已读' : ''}${isFav ? ' · ★' : ''}${hasNote ? ' · 📝' : ''}`));
    item.appendChild(dateBox);

    const body = node('div', 'archive-body');
    const titles = node('div', 'archive-titles');
    const psyTitle = node('span', 'archive-title');
    psyTitle.appendChild(node('i', 'dot psych'));
    psyTitle.appendChild(appendHighlighted(node('span'), 'span', null, entry.psychology.title, query || ''));
    const maoTitle = node('span', 'archive-title');
    maoTitle.appendChild(node('i', 'dot mao'));
    maoTitle.appendChild(appendHighlighted(node('span'), 'span', null, entry.mao.title, query || ''));
    titles.append(psyTitle, maoTitle);
    body.appendChild(titles);
    const preview = node('p', 'archive-preview');
    appendHighlighted(preview, 'span', null, Core.truncateText(entry.psychology.plain, 84), query || '');
    body.appendChild(preview);
    const tags = node('div', 'archive-tags');
    Array.from(new Set([...entry.psychology.tags, ...entry.mao.tags])).slice(0, 4).forEach((tag) => {
      tags.appendChild(node('span', 'mini-tag', tag));
    });
    tags.appendChild(node('span', 'mini-tag ghost', Core.readingLabel(entry)));
    body.appendChild(tags);
    item.appendChild(body);

    const open = makeButton('btn ghost small open-btn', '阅读全文 →', { 'data-open-reader': entry.date, 'aria-label': `阅读 ${entry.date} 的两条内容` });
    item.appendChild(open);
    return item;
  }

  function resetArchiveFilters() {
    state.tag = '全部';
    state.query = '';
    state.month = '';
    state.statusFilter = 'all';
    state.sort = 'new';
    state.archiveLimit = 30;
    const input = $('#searchInput');
    if (input) input.value = '';
    const clear = $('#searchClearBtn');
    if (clear) clear.hidden = true;
    renderArchive();
    replaceRoute();
  }

  function setArchiveQueryFromInput() {
    const input = $('#searchInput');
    if (input) state.query = input.value;
    const clear = $('#searchClearBtn');
    if (clear) clear.hidden = !(state.query && state.query.length);
    state.archiveLimit = 30;
    if (searchTimer) clearTimeout(searchTimer);
    if (state.query.trim()) {
      searchTimer = window.setTimeout(() => { searchTimer = null; rememberSearch(state.query); }, 900);
    } else {
      searchTimer = null;
    }
    renderArchive();
  }

  function rememberSearch(raw) {
    const next = Core.addSearchHistory(state.searchHistory, raw, 8);
    if (next.length === state.searchHistory.length && next.every((v, i) => v === state.searchHistory[i])) return;
    state.searchHistory = next;
    storageSet(KEYS.history, state.searchHistory);
    renderSearchHistory();
  }

  function renderSearchHistory() {
    const box = $('#searchHistory');
    if (!box) return;
    const items = state.searchHistory || [];
    box.replaceChildren();
    box.hidden = !items.length;
    if (!items.length) return;
    box.appendChild(node('span', 'history-label', '最近搜索'));
    items.forEach((q, i) => {
      const wrap = node('span', 'history-item');
      wrap.appendChild(makeButton('chip history-chip', q, { 'data-history': q, 'aria-label': `搜索 ${q}` }));
      wrap.appendChild(makeButton('history-del', '×', { 'data-history-remove': String(i), 'aria-label': `删除搜索记录 ${q}` }));
      box.appendChild(wrap);
    });
    box.appendChild(makeButton('link-btn', '清除', { 'data-action': 'clear-history' }));
  }

  // ---------- 阅读弹层 ----------
  function renderReaderNote() {
    const ta = $('#readerNote');
    const status = $('#readerNoteStatus');
    if (!ta) return;
    const date = state.readerDate;
    const note = date ? state.notes[date] : null;
    ta.value = note ? note.text : '';
    if (status) status.textContent = note ? `已保存 ${formatDateTime(note.updatedAt)} · ${Core.countTextChars(note.text)} 字` : '仅保存在本机';
  }

  function handleReaderNoteInput(value) {
    const date = state.readerDate;
    if (!date) return;
    const text = value.slice(0, NOTE_MAX);
    if (text.trim()) state.notes[date] = { date, text, updatedAt: new Date().toISOString() };
    else delete state.notes[date];
    storageSet(KEYS.notes, state.notes);
    const status = $('#readerNoteStatus');
    if (status) status.textContent = text.trim() ? `已保存 ${formatTime(new Date().toISOString())} · ${Core.countTextChars(text)} 字` : '仅保存在本机';
    if (state.data && state.data.date === date) {
      const todayTa = $('#todayNote');
      if (todayTa && document.activeElement !== todayTa && todayTa.value !== text) todayTa.value = text;
    }
  }

  function openReader(date, options) {
    stopSpeech(true);
    const opts = options || {};
    const entry = getEntry(date);
    if (!entry) { toast('暂时找不到这一期内容'); return; }
    if (state.readerDate && state.readerDate !== date) saveReaderPosition();
    const wasOpen = Boolean(state.readerDate);
    if (!wasOpen) {
      state.readerReturnFocus = document.activeElement;
      state.readerReturnRoute = opts.keepReturn === false ? '#today' : currentRouteString();
      state.readerScrollY = window.scrollY || window.pageYOffset || 0;
    }
    state.readerDate = date;
    state.lastRead = { date, ts: new Date().toISOString() };
    storageSet(KEYS.lastRead, state.lastRead);
    $('#readerTitle').textContent = Core.longDate(date);
    const neighbor = Core.entryNeighbors(state.archive, date);
    $('#readerMeta').textContent = `${Core.sourceLabel(entry.source)} · ${Core.readingLabel(entry)} · ${neighbor.index || 1}/${neighbor.total || 1}`;
    $('#readerBody').replaceChildren(
      renderCard(entry, 'psychology', { highlight: state.query }),
      renderCard(entry, 'mao', { highlight: state.query })
    );
    updateReaderReadButton();
    updateReaderNav();
    renderFocusButton();
    updateReaderSelectionBtn();
    renderReaderNote();
    const modal = $('#readerModal');
    modal.hidden = false;
    document.body.classList.add('modal-open');
    const savedRatio = Core.clampRatio(state.readerPositions[date]);
    requestAnimationFrame(() => {
      const max = modal.scrollHeight - modal.clientHeight;
      modal.scrollTop = max > 0 ? savedRatio * max : 0;
      setReaderProgress(savedRatio);
    });
    if (opts.pushRoute !== false) {
      try { history.pushState(null, '', `#read=${date}`); } catch (e) { /* ignore */ }
    } else if (wasOpen) {
      try { history.replaceState(null, '', `#read=${date}`); } catch (e) { /* ignore */ }
    }
    const close = $('#closeReaderBtn');
    if (close) close.focus();
  }

  function updateReaderNav() {
    const prevBtn = $('#readerPrevBtn');
    const nextBtn = $('#readerNextBtn');
    const pos = $('#readerPos');
    if (!state.readerDate) return;
    const neighbor = Core.entryNeighbors(state.archive, state.readerDate);
    if (prevBtn) prevBtn.disabled = !neighbor.prev;
    if (nextBtn) nextBtn.disabled = !neighbor.next;
    state.readerNavBase = `${neighbor.index} / ${neighbor.total}`;
    if (pos) pos.textContent = state.readerNavBase;
  }

  function setReaderProgress(ratio) {
    const bar = $('#readerProgress');
    if (!bar) return;
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    bar.style.width = `${pct}%`;
    bar.parentElement.setAttribute('aria-label', `阅读进度 ${pct}%`);
    const pos = $('#readerPos');
    if (pos && state.readerNavBase) pos.textContent = `${state.readerNavBase} · ${pct}%`;
  }

  function hideReader() {
    stopSpeech(true);
    stopFocus(true);
    const modal = $('#readerModal');
    if (!modal || modal.hidden) return;
    saveReaderPosition();
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    state.readerDate = null;
    const selBtn = $('#readerExcerptSelBtn');
    if (selBtn) selBtn.hidden = true;
  }

  function selectionExcerptInfo(container, fallbackDate) {
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed) return null;
    const text = String(sel.toString() || '').replace(/\s+/g, ' ').trim();
    if (!text || !container) return null;
    let node = sel.anchorNode;
    if (node && node.nodeType === 3) node = node.parentNode;
    if (!node || !container.contains(node)) return null;
    const cardEl = node.nodeType === 1 && node.closest ? node.closest('.daily-card') : null;
    return {
      text: text.slice(0, 500),
      date: (cardEl && cardEl.dataset.date) || fallbackDate || '',
      kind: (cardEl && cardEl.dataset.kind) || '',
    };
  }

  function readerSelection() {
    return selectionExcerptInfo($('#readerBody'), state.readerDate || '');
  }

  function todaySelection() {
    return selectionExcerptInfo($('#todayCards'), (state.data && state.data.date) || '');
  }

  function updateReaderSelectionBtn() {
    const btn = $('#readerExcerptSelBtn');
    if (!btn) return;
    const modal = $('#readerModal');
    if (!modal || modal.hidden) { btn.hidden = true; return; }
    btn.hidden = !readerSelection();
  }

  function updateTodaySelectionBtn() {
    const btn = $('#todayExcerptSelBtn');
    if (!btn) return;
    if (state.tab !== 'today' || !state.data) { btn.hidden = true; return; }
    btn.hidden = !todaySelection();
  }

  function saveSelectedExcerpt() {
    const info = readerSelection() || todaySelection();
    if (!info) { toast('先在正文里选中一段文字'); return; }
    const entry = info.date ? getEntry(info.date) : null;
    const card = entry && info.kind ? entry[info.kind] : null;
    const from = [card && card.title, card && card.source].filter(Boolean).join(' · ') || '每日一思';
    const res = Core.addExcerpt(state.excerpts, info.text, from, info.date || Core.todayISO());
    if (!res.ok) { toast(res.error || '摘录失败'); return; }
    state.excerpts = res.excerpts;
    storageSet(KEYS.excerpts, state.excerpts);
    renderExcerpts();
    updateMineSearchUi();
    try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ }
    updateReaderSelectionBtn();
    updateTodaySelectionBtn();
    toast('已存入摘录本');
  }

  function saveReaderPosition() {
    const modal = $('#readerModal');
    if (!modal || modal.hidden || !state.readerDate) return;
    const max = modal.scrollHeight - modal.clientHeight;
    const ratio = Core.clampRatio(max > 0 ? modal.scrollTop / max : 0);
    const next = Object.assign({}, state.readerPositions);
    next[state.readerDate] = Math.round(ratio * 1000) / 1000;
    const keys = Object.keys(next);
    if (keys.length > 120) keys.slice(0, keys.length - 120).forEach((k) => delete next[k]);
    state.readerPositions = next;
    storageSet(KEYS.readerPos, state.readerPositions);
  }

  function closeReader() {
    const modal = $('#readerModal');
    if (!modal || modal.hidden) return;
    hideReader();
    if (location.hash.indexOf('#read=') === 0) {
      try { history.replaceState(null, '', state.readerReturnRoute || '#today'); } catch (e) { /* ignore */ }
    }
    const target = state.readerReturnFocus;
    state.readerReturnFocus = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) target.focus();
    if (state.readerScrollY) {
      try { window.scrollTo(0, state.readerScrollY); } catch (e) { /* ignore */ }
      state.readerScrollY = 0;
    }
  }

  // ---------- 专注计时（v5.8.0） ----------
  function focusRemaining() {
    return state.focusUntil ? Math.max(0, Math.ceil((state.focusUntil - Date.now()) / 1000)) : 0;
  }

  function renderFocusButton() {
    const btn = $('#readerFocusBtn');
    const label = $('#readerFocus');
    const select = $('#readerFocusMinutes');
    const running = state.focusUntil > 0;
    if (btn) btn.textContent = running ? '⏹ 结束专注' : `⏱ 专注 ${state.focusMinutes} 分钟`;
    if (label) {
      label.textContent = running ? `专注中 ${Core.formatMMSS(focusRemaining())}` : '';
      label.hidden = !running;
    }
    if (select) select.value = String(state.focusMinutes);
  }

  function stopFocusTimer() {
    if (state.focusTimer) { clearInterval(state.focusTimer); state.focusTimer = null; }
  }

  function recordFocus(seconds) {
    const secs = Math.max(0, Math.round(Number(seconds) || 0));
    if (secs < 5) return;
    state.focus = Core.addFocusRecord(state.focus, Core.todayISO(), secs);
    storageSet(KEYS.focus, state.focus);
    if (state.tab === 'mine') renderStats();
  }

  function stopFocus(silent, completed) {
    const running = state.focusUntil > 0;
    if (running) {
      const elapsed = completed ? state.focusMinutes * 60 : Math.round((Date.now() - state.focusStart) / 1000);
      recordFocus(elapsed);
    }
    state.focusUntil = 0;
    state.focusStart = 0;
    stopFocusTimer();
    renderFocusButton();
    if (!silent && running) toast('已结束专注');
  }

  function startFocus() {
    state.focusUntil = Date.now() + state.focusMinutes * 60 * 1000;
    state.focusStart = Date.now();
    stopFocusTimer();
    state.focusTimer = setInterval(() => {
      const remaining = Math.ceil((state.focusUntil - Date.now()) / 1000);
      if (!state.readerDate || remaining <= 0) {
        const finished = remaining <= 0;
        stopFocus(true, finished);
        if (finished && state.readerDate) {
          toast('专注完成，今天读得更扎实了');
          if (typeof navigator.vibrate === 'function') { try { navigator.vibrate(120); } catch (err) { /* 忽略 */ } }
        }
        return;
      }
      renderFocusButton();
    }, 500);
    renderFocusButton();
    toast(`开始 ${state.focusMinutes} 分钟专注阅读`);
  }

  function toggleFocus() {
    if (state.focusUntil > 0) stopFocus(false);
    else startFocus();
  }

  // ---------- 我的视图 ----------
  function renderStats() {
    const grid = $('#statsGrid');
    const readDates = readDatesArray();
    const today = Core.todayISO();
    let minutes = 0;
    let readEntriesCount = 0;
    const readSet = new Set(readDates);
    state.archive.forEach((entry) => {
      if (readSet.has(entry.date)) { minutes += Core.readingMinutes(entry); readEntriesCount += 1; }
    });
    const notesCount = Object.values(state.notes).filter((note) => note && Core.validDate(note.date) && String(note.text || '').trim()).length;
    const weekFocusSeconds = Core.weekDates(today).reduce((sum, d) => sum + (Number(state.focus[d]) || 0), 0);
    const stats = [
      { label: '连续阅读', value: Core.calcStreak(readDates, today), unit: '天' },
      { label: '最长连续', value: Core.calcLongestStreak(readDates), unit: '天' },
      { label: '已读天数', value: state.read.size, unit: '天' },
      { label: '收藏卡片', value: Object.keys(state.favorites).length, unit: '条' },
      { label: '笔记', value: notesCount, unit: '篇' },
      { label: '阅读时长', value: minutes, unit: '分钟' },
      { label: '平均每期', value: readEntriesCount ? Math.round(minutes / readEntriesCount) : 0, unit: '分钟' },
      { label: '今日专注', value: Math.round((state.focus[today] || 0) / 60), unit: '分钟' },
      { label: '本周专注', value: Math.round(weekFocusSeconds / 60), unit: '分钟' },
      { label: '累计专注', value: Math.round(Core.totalFocusSeconds(state.focus) / 60), unit: '分钟' },
      { label: '一用打卡', value: Object.values(state.done || {}).filter(Boolean).length, unit: '天' },
      { label: '最长一用', value: Core.calcLongestDoneStreak(state.done), unit: '天' },
      { label: '摘录', value: (state.excerpts || []).length, unit: '条' },
    ];
    grid.replaceChildren();
    stats.forEach((item) => {
      const box = node('div', 'stat-card');
      box.appendChild(node('strong', null, String(item.value)));
      box.appendChild(node('span', null, item.label));
      box.appendChild(node('small', null, item.unit));
      grid.appendChild(box);
    });
    const meta = $('#statsMeta');
    if (meta) meta.textContent = `已读 ${state.read.size} 天 · ${minutes} 分钟`;
  }

  function renderHeatmap() {
    const grid = $('#heatmapGrid');
    const count = $('#heatmapCount');
    if (!grid) return;
    const today = Core.todayISO();
    const map = Core.buildHeatmap(readDatesArray(), today, 8);
    grid.replaceChildren();
    let readCount = 0;
    let pastCount = 0;
    map.columns.forEach((column) => {
      const col = node('div', 'heat-col');
      column.forEach((cell) => {
        const cls = `heat-cell${cell.read ? ' read' : ''}${cell.future ? ' future' : ''}${cell.date === today ? ' today' : ''}`;
        const el = node('i', cls);
        const entry = getEntry(cell.date);
        if (entry && !cell.future) {
          el.dataset.openReader = cell.date;
          el.setAttribute('role', 'button');
          el.title = `${cell.date} · ${cell.read ? '已读' : '未读'} · 点击阅读`;
        } else {
          el.title = `${cell.date} · ${cell.future ? '还没到' : (cell.read ? '已读' : '未读')}`;
        }
        col.appendChild(el);
        if (!cell.future) { pastCount += 1; if (cell.read) readCount += 1; }
      });
      grid.appendChild(col);
    });
    if (count) count.textContent = `最近 8 周已读 ${readCount} 天 / ${pastCount} 天`;
  }

  function renderWeekly(review) {
    weeklyReview = review;
    const panel = $('#weeklyPanel');
    const host = $('#weeklyBody');
    if (!panel || !host) return;
    host.replaceChildren();
    const meta = $('#weeklyMeta');
    if (meta) meta.textContent = `已读 ${review.daysRead} / 7 天`;
    const tools = node('div', 'panel-tools');
    tools.appendChild(node('span', 'panel-count', `${Core.shortDate(review.weekStart)} — ${Core.shortDate(review.weekEnd)}`));
    tools.appendChild(makeButton('link-btn', '复制', { 'data-action': 'copy-weekly', 'aria-label': '复制本周回顾 Markdown' }));
    tools.appendChild(makeButton('link-btn', '存图', { 'data-action': 'share-weekly', 'aria-label': '生成本周回顾分享图' }));
    host.appendChild(tools);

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
    host.appendChild(strip);

    const progress = node('div', 'week-progress');
    const bar = node('i');
    bar.style.width = `${Math.round((review.daysRead / 7) * 100)}%`;
    progress.appendChild(bar);
    host.appendChild(progress);

    const summary = node('p', 'weekly-summary');
    const lastWeekDates = Core.weekDates(Core.addDays(review.weekStart, -7));
    const lastWeekRead = lastWeekDates.filter((d) => readSet.has(d)).length;
    const delta = review.daysRead - lastWeekRead;
    const trend = delta > 0 ? `比上周多读 ${delta} 天` : (delta < 0 ? `比上周少读 ${Math.abs(delta)} 天` : `与上周持平（${lastWeekRead} 天）`);
    const weekDone = review.weekDates.filter((d) => Boolean(state.done[d])).length;
    summary.textContent = (review.daysRead
      ? `本周已读 ${review.daysRead} / 7 天。` + (review.topTags.length ? `读到最多的主题是「${review.topTags.map((t) => t.tag).join('」「')}」。` : '')
      : '本周还没有打卡。读一页，给这周开个头。') + `上周 ${lastWeekRead} 天，${trend}。` + (weekDone ? `本周完成「今日一用」${weekDone} 天。` : '');
    host.appendChild(summary);

    if (review.topTags.length) {
      const chips = node('div', 'archive-tags');
      review.topTags.forEach(({ tag, count }) => chips.appendChild(node('span', 'mini-tag', `${tag} ×${count}`)));
      host.appendChild(chips);
    }

    if (review.entries.length) {
      const list = node('div', 'weekly-list');
      review.entries.forEach((entry) => {
        const row = makeButton('weekly-row', '', { 'data-open-reader': entry.date, 'aria-label': `打开 ${entry.date} 内容` });
        row.appendChild(node('span', 'dot psych', ''));
        row.appendChild(node('span', 'weekly-row-date', Core.shortDate(entry.date)));
        const titles = node('span', 'weekly-row-titles');
        titles.appendChild(node('strong', null, entry.psychology.title));
        titles.appendChild(node('small', null, entry.mao.title));
        row.appendChild(titles);
        row.appendChild(node('span', 'weekly-row-mark', readSet.has(entry.date) ? '✓' : '›'));
        list.appendChild(row);
      });
      host.appendChild(list);
    } else {
      host.appendChild(node('p', 'muted small', '本周的归档内容还没上线，先读读今天的两页吧。'));
    }

    if (review.notes.length) {
      const latest = review.notes[0];
      const noteBox = node('div', 'weekly-note');
      noteBox.appendChild(node('span', 'section-kicker', `本周笔记 · ${Core.shortDate(latest.date)}`));
      noteBox.appendChild(node('p', null, latest.text.length > 120 ? latest.text.slice(0, 120) + '……' : latest.text));
      host.appendChild(noteBox);
    }
  }

  function renderFavorites() {
    const list = $('#favoritesList');
    const entries = Core.filterFavorites(state.favorites, state.mineQuery);
    const total = Core.filterFavorites(state.favorites, '').length;
    $('#favCount').textContent = entries.length ? (total !== entries.length ? `${entries.length} / ${total} 条` : `${total} 条`) : '';
    list.replaceChildren();
    if (!entries.length) {
      list.appendChild(node('p', 'empty-inline', total
        ? '没有找到匹配的收藏，换个关键词试试。'
        : '还没有收藏。读卡片时点一下“☆ 收藏”，喜欢的句子就会留在这里。'));
      return;
    }
    entries.forEach((fav) => {
      const key = favKey(fav.date, fav.kind);
      const row = node('div', 'saved-item');
      const main = node('div', 'saved-main');
      const meta = node('div', 'saved-meta');
      meta.appendChild(node('span', `tag-badge small ${fav.kind}`, Core.KIND_LABEL[fav.kind]));
      meta.appendChild(node('span', 'saved-date', fav.date));
      main.appendChild(meta);
      appendHighlighted(main, 'strong', 'saved-title', fav.title || '已收藏', state.mineQuery || '');
      row.appendChild(main);
      const actions = node('div', 'saved-actions');
      if (getEntry(fav.date)) {
        actions.appendChild(makeButton('link-btn', '阅读', { 'data-open-reader': fav.date }));
        actions.appendChild(makeButton('link-btn', '分享图', { 'data-share-kind': fav.kind, 'data-date': fav.date, 'aria-label': `生成 ${fav.date} 分享图` }));
      }
      actions.appendChild(makeButton('link-btn danger-link', '移除', { 'data-remove-favorite': key }));
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  function renderNotes() {
    const list = $('#notesList');
    const entries = Core.filterNotes(state.notes, state.mineQuery);
    const total = Core.filterNotes(state.notes, '').length;
    $('#notesCount').textContent = entries.length ? (total !== entries.length ? `${entries.length} / ${total} 篇` : `${total} 篇`) : '';
    list.replaceChildren();
    if (!entries.length) {
      list.appendChild(node('p', 'empty-inline', total
        ? '没有找到匹配的笔记，换个关键词试试。'
        : '还没有笔记。在今日页面的“今日随想”里写下一句话，就会出现在这里。'));
      return;
    }
    entries.forEach((note) => {
      const row = node('div', 'saved-item note-item');
      const main = node('div', 'saved-main');
      const meta = node('div', 'saved-meta');
      meta.appendChild(node('span', 'tag-badge small neutral', Core.longDate(note.date)));
      main.appendChild(meta);
      appendHighlighted(main, 'p', 'note-text', note.text, state.mineQuery || '');
      row.appendChild(main);
      const actions = node('div', 'saved-actions');
      if (getEntry(note.date)) actions.appendChild(makeButton('link-btn', '查看当日', { 'data-open-reader': note.date }));
      actions.appendChild(makeButton('link-btn', '复制', { 'data-copy-note': note.date, 'aria-label': `复制 ${note.date} 的笔记` }));
      actions.appendChild(makeButton('link-btn danger-link', '删除', { 'data-remove-note': note.date }));
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  function renderMonthly() {
    const panel = $('#monthlyPanel');
    const host = $('#monthlyBody');
    if (!panel || !host) return;
    const report = Core.buildMonthlyReport({
      archive: state.archive,
      readDates: readDatesArray(),
      favorites: state.favorites,
      notes: state.notes,
      today: Core.todayISO(),
    });
    monthlyReport = report;
    if (host) host.replaceChildren();
    const meta = $('#monthlyMeta');
    if (meta) meta.textContent = `已读 ${report.readDays} / ${report.daysInMonth} 天`;
    const tools = node('div', 'panel-tools');
    tools.appendChild(node('span', 'panel-count', `${report.month} · ${report.daysInMonth} 天`));
    tools.appendChild(makeButton('link-btn', '复制', { 'data-action': 'copy-monthly', 'aria-label': '复制本月回顾 Markdown' }));
    tools.appendChild(makeButton('link-btn', '存图', { 'data-action': 'share-monthly', 'aria-label': '生成本月回顾分享图' }));
    host.appendChild(tools);

    const progress = node('div', 'week-progress');
    const bar = node('i');
    bar.style.width = `${Math.round((report.readDays / report.daysInMonth) * 100)}%`;
    progress.appendChild(bar);
    host.appendChild(progress);

    const summary = node('p', 'weekly-summary');
    summary.textContent = report.readDays
      ? `本月已读 ${report.readDays} / ${report.daysInMonth} 天，读完 ${report.readEntries} / ${report.entries.length} 期，最长连续 ${report.longestStreak} 天，约 ${report.minutes} 分钟。`
      : '本月还没有打卡。从今天开始，给这个月留下第一页。';
    host.appendChild(summary);

    if (report.topTags.length) {
      const chips = node('div', 'archive-tags');
      report.topTags.forEach(({ tag, count }) => chips.appendChild(node('span', 'mini-tag', `${tag} ×${count}`)));
      host.appendChild(chips);
    }

    if (report.entries.length) {
      const list = node('div', 'weekly-list');
      const readSet = new Set(report.readDates);
      report.entries.forEach((entry) => {
        const row = makeButton('weekly-row', '', { 'data-open-reader': entry.date, 'aria-label': `打开 ${entry.date} 内容` });
        row.appendChild(node('span', 'dot psych', ''));
        row.appendChild(node('span', 'weekly-row-date', Core.shortDate(entry.date)));
        const titles = node('span', 'weekly-row-titles');
        titles.appendChild(node('strong', null, entry.psychology.title));
        titles.appendChild(node('small', null, entry.mao.title));
        row.appendChild(titles);
        row.appendChild(node('span', 'weekly-row-mark', readSet.has(entry.date) ? '✓' : '›'));
        list.appendChild(row);
      });
      host.appendChild(list);
    } else {
      host.appendChild(node('p', 'muted small', '本月还没有归档内容。'));
    }

    const extra = node('p', 'muted small');
    extra.textContent = `本月收藏 ${report.favoritesCount} 条 · 笔记 ${report.notesCount} 篇`;
    host.appendChild(extra);
  }

  function renderYearly() {
    const panel = $('#yearlyPanel');
    const host = $('#yearlyBody');
    if (!panel || !host) return;
    const report = Core.buildYearReport({
      archive: state.archive,
      readDates: readDatesArray(),
      favorites: state.favorites,
      notes: state.notes,
      focus: state.focus,
      done: state.done,
      excerpts: state.excerpts,
      today: Core.todayISO(),
    });
    yearlyReport = report;
    if (host) host.replaceChildren();
    const meta = $('#yearlyMeta');
    if (meta) meta.textContent = `已读 ${report.readDays} 天`;
    const tools = node('div', 'panel-tools');
    tools.appendChild(node('span', 'panel-count', `${report.year} 年`));
    tools.appendChild(makeButton('link-btn', '复制', { 'data-action': 'copy-yearly', 'aria-label': '复制年度回顾 Markdown' }));
    tools.appendChild(makeButton('link-btn', '存图', { 'data-action': 'share-yearly', 'aria-label': '生成年度回顾分享图' }));
    host.appendChild(tools);
    const summary = node('p', 'weekly-summary');
    summary.textContent = report.readDays
      ? `${report.year} 年已读 ${report.readDays} 天，读完 ${report.readEntries} / ${report.totalEntries} 期，收藏 ${report.favoritesCount} 条，笔记 ${report.notesCount} 篇，专注 ${report.focusMinutes} 分钟。`
      : `${report.year} 年还没有打卡。新的年度，从第一页开始。`;
    host.appendChild(summary);
    const bars = node('div', 'year-months');
    report.months.forEach((m) => {
      const col = node('div', 'year-month');
      const bar = node('i');
      bar.style.height = `${m.readDays > 0 ? Math.max(8, Math.round((m.readDays / 31) * 100)) : 0}%`;
      col.appendChild(bar);
      col.appendChild(node('span', 'year-month-label', `${Number(m.month.slice(5))}月`));
      col.title = `${m.month}：${m.readDays} 天`;
      bars.appendChild(col);
    });
    host.appendChild(bars);
    if (report.topTags.length) {
      const chips = node('div', 'archive-tags');
      report.topTags.forEach(({ tag, count }) => chips.appendChild(node('span', 'mini-tag', `${tag} ×${count}`)));
      host.appendChild(chips);
    }
  }

  function renderMine() {
    renderStats();
    renderHeatmap();
    renderCalendar();
    renderWeekly(Core.buildWeeklyReview({
      archive: state.archive,
      today: Core.todayISO(),
      readDates: readDatesArray(),
      favorites: state.favorites,
      notes: state.notes,
    }));
    renderGoal();
    renderBadges();
    renderMonthly();
    renderYearly();
    renderFavorites();
    renderNotes();
    renderExcerpts();
    updateMineSearchUi();
    renderReminder();
    renderLastBackup();
    renderStorageUsage();
    const offline = $('#offlineInfo');
    if (offline) {
      offline.textContent = state.archive.length
        ? `已缓存 ${state.archive.length} 期归档` + (state.archiveOffline ? '（离线）' : '')
        : '尚未缓存';
    }
  }

  function renderLastBackup() {
    const el = $('#lastBackupInfo');
    if (!el) return;
    const meta = $('#lastBackupMeta');
    const iso = storageGet(KEYS.lastBackup, '');
    if (!iso) {
      el.textContent = '还没导出过备份。建议定期导出，换设备时可一键导入。';
      if (meta) meta.textContent = '未备份';
      return;
    }
    let overdue = false;
    try {
      const ts = new Date(iso).getTime();
      overdue = Number.isFinite(ts) && (Date.now() - ts) > 30 * 86400000;
    } catch (e) { /* ignore */ }
    el.textContent = `上次备份：${formatDateTime(iso)}${overdue ? '（已超过 30 天，建议再导出一次）' : ''} · 建议定期导出，换设备时可一键导入`;
    if (meta) meta.textContent = overdue ? '已备份（超过 30 天）' : '已备份';
  }

  function renderStorageUsage() {
    const el = $('#storageUsage');
    if (!el) return;
    let bytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith('dfh:')) continue;
        const value = localStorage.getItem(key) || '';
        bytes += (key.length + value.length) * 2;
      }
    } catch (e) { /* ignore */ }
    el.textContent = bytes ? `${(bytes / 1024).toFixed(1)} KB（约）` : '0 KB';
  }

  function updateMineSearchUi() {
    const clear = $('#mineSearchClearBtn');
    if (clear) clear.hidden = !state.mineQuery;
    const count = $('#mineSearchCount');
    if (count) {
      count.textContent = state.mineQuery
        ? `匹配 ${Core.filterFavorites(state.favorites, state.mineQuery).length} 条收藏 · ${Core.filterNotes(state.notes, state.mineQuery).length} 篇笔记 · ${Core.filterExcerpts(state.excerpts, state.mineQuery).length} 条摘录`
        : '';
    }
  }

  // ---------- 打卡日历（v7.1.0） ----------
  function currentMonthStr() {
    return Core.todayISO().slice(0, 7);
  }

  function renderCalendar() {
    const grid = $('#calendarGrid');
    const label = $('#calendarLabel');
    if (!grid || !label) return;
    const base = /^\d{4}-\d{2}$/.test(state.calendarMonth) ? state.calendarMonth : currentMonthStr();
    const [y, m] = base.split('-').map(Number);
    const cal = Core.buildCalendar(readDatesArray(), y, m - 1, Core.todayISO());
    state.calendarMonth = `${cal.year}-${Core.pad2(cal.month + 1)}`;
    label.textContent = cal.label;
    const count = $('#calendarCount');
    let doneDays = 0;
    cal.weeks.forEach((week) => week.forEach((cell) => { if (cell.inMonth && state.done[cell.date]) doneDays += 1; }));
    if (count) count.textContent = `本月已读 ${cal.readDays} 天${doneDays ? ` · 一用 ${doneDays} 天` : ''}`;
    grid.replaceChildren();
    ['一', '二', '三', '四', '五', '六', '日'].forEach((d) => grid.appendChild(node('span', 'cal-weekday', d)));
    cal.weeks.forEach((week) => week.forEach((cell) => {
      if (!cell.inMonth) { grid.appendChild(node('span', 'cal-cell out')); return; }
      const entry = getEntry(cell.date);
      const isDone = Boolean(state.done[cell.date]);
      const cls = `cal-cell${cell.isRead ? ' read' : ''}${cell.isToday ? ' today' : ''}${cell.isFuture ? ' future' : ''}${isDone ? ' done' : ''}`;
      const el = entry
        ? makeButton(cls, String(cell.day), {
          'data-open-reader': cell.date,
          'aria-label': `${cell.date}${cell.isRead ? '，已读' : '，未读'}${isDone ? '，今日一用已完成' : ''}，点击阅读`,
        })
        : node('span', cls, String(cell.day));
      grid.appendChild(el);
    }));
  }

  function shiftCalendar(delta) {
    const base = /^\d{4}-\d{2}$/.test(state.calendarMonth) ? state.calendarMonth : currentMonthStr();
    const [y, m] = base.split('-').map(Number);
    const next = Core.shiftMonth(y, m - 1, delta);
    state.calendarMonth = `${next.year}-${Core.pad2(next.month + 1)}`;
    renderCalendar();
  }

  // ---------- 我的摘录（v7.0.0） ----------
  function renderExcerpts() {
    renderTodayExcerpt();
    const list = $('#excerptsList');
    const count = $('#excerptsCount');
    if (!list || !count) return;
    const filteredExcerpts = state.mineQuery ? Core.filterExcerpts(state.excerpts, state.mineQuery) : state.excerpts;
    const items = filteredExcerpts.slice().sort((a, b) => {
      const ta = String((a && (a.ts || a.date)) || '');
      const tb = String((b && (b.ts || b.date)) || '');
      return state.excerptSort === 'old' ? ta.localeCompare(tb) : tb.localeCompare(ta);
    });
    const excerptSortBtn = $('#excerptSortBtn');
    if (excerptSortBtn) excerptSortBtn.textContent = state.excerptSort === 'old' ? '最早在前 ↑' : '最新在前 ↓';
    count.textContent = state.mineQuery ? `匹配 ${items.length} / ${state.excerpts.length} 条` : `${state.excerpts.length} 条`;
    list.replaceChildren();
    if (!state.excerpts.length) {
      list.appendChild(node('p', 'muted small', '还没有摘录。读到喜欢的句子，随手记在这里，随时能翻回来看。'));
      return;
    }
    if (!items.length) {
      list.appendChild(node('p', 'muted small', '没有匹配的摘录。'));
      return;
    }
    items.forEach((item) => {
      const index = state.excerpts.indexOf(item);
      const row = node('div', 'excerpt-row');
      appendHighlighted(row, 'blockquote', 'excerpt-text', item.text, state.mineQuery || '');
      const meta = node('div', 'excerpt-meta');
      meta.appendChild(node('span', 'excerpt-from', item.from || '未注明出处'));
      if (item.date) {
        meta.appendChild(makeButton('mini-btn', `原文 · ${Core.shortDate(item.date)}`, { 'data-open-reader': item.date }));
      }
      const actions = node('div', 'excerpt-actions');
      actions.appendChild(makeButton('mini-btn', '编辑', { 'data-edit-excerpt': index }));
      actions.appendChild(makeButton('mini-btn', '复制', { 'data-copy-excerpt': index }));
      actions.appendChild(makeButton('mini-btn', '存图', { 'data-share-excerpt': index }));
      actions.appendChild(makeButton('mini-btn', '删除', { 'data-remove-excerpt': index }));
      meta.appendChild(actions);
      row.appendChild(meta);
      list.appendChild(row);
    });
  }

  function addExcerptFromForm() {
    const textInput = $('#excerptText');
    const fromInput = $('#excerptFrom');
    if (!textInput) return;
    const editIdx = state.excerptEditIndex;
    const editing = editIdx != null && Boolean(state.excerpts[editIdx]);
    const base = editing ? Core.removeExcerpt(state.excerpts, editIdx) : state.excerpts;
    const result = Core.addExcerpt(base, textInput.value, fromInput ? fromInput.value : '', new Date().toISOString());
    if (!result.ok) { toast(result.error); return; }
    state.excerpts = result.excerpts;
    state.excerptEditIndex = null;
    storageSet(KEYS.excerpts, state.excerpts);
    textInput.value = '';
    if (fromInput) fromInput.value = '';
    const addBtn = $('#excerptAddBtn');
    if (addBtn) addBtn.textContent = '＋ 加入摘录';
    renderExcerpts();
    updateMineSearchUi();
    toast(editing ? '摘录已更新' : '摘录已保存');
  }

  async function shareExcerptCard(item) {
    if (!item) return;
    try {
      const W = 1080, pad = 90, maxW = W - pad * 2;
      const serif = '"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif';
      const sans = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
      const measure = document.createElement('canvas').getContext('2d');
      measure.font = `52px ${serif}`;
      const lines = fitLines(measure, `“${item.text}”`, maxW - 46, 12);
      const fromLines = item.from ? fitLines(measure, `—— ${item.from}`, maxW, 2) : [];
      const H = Math.max(720, 150 + 70 + lines.length * 82 + 60 + fromLines.length * 46 + 140);
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#fbf7ee');
      bg.addColorStop(1, '#efe6d5');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1b7a66';
      ctx.fillRect(0, 0, W, 14);
      ctx.strokeStyle = 'rgba(31,28,24,.12)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, 26, 40, W - 52, H - 80, 32);
      ctx.stroke();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      let y = 112;
      ctx.fillStyle = '#2c2924';
      ctx.font = `bold 34px ${sans}`;
      ctx.fillText('每日一思', pad, y);
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText('我的摘录', pad + 172, y + 5);
      ctx.textAlign = 'right';
      ctx.fillText(Core.shortDate(Core.todayISO()), W - pad, y + 5);
      ctx.textAlign = 'left';
      y += 100;
      ctx.fillStyle = '#1b7a66';
      ctx.fillRect(pad, y + 8, 6, lines.length * 82 - 16);
      ctx.fillStyle = '#2c2924';
      ctx.font = `52px ${serif}`;
      lines.forEach((line) => { ctx.fillText(line, pad + 44, y); y += 82; });
      y += 44;
      if (fromLines.length) {
        ctx.fillStyle = '#8a7f70';
        ctx.font = `34px ${sans}`;
        fromLines.forEach((line) => { ctx.fillText(line, pad + 44, y); y += 46; });
      }
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText('每日一思 · 每天两条，读一点，想一下，用一次', pad, H - 96);
      canvas.toBlob((blob) => {
        if (!blob) { toast('生成失败'); return; }
        downloadBlob(`每日一思-摘录-${Core.todayISO()}.png`, blob);
        toast('摘录卡片已生成');
      }, 'image/png');
    } catch (e) { toast('生成失败：' + (e.message || '浏览器不支持')); }
  }

  // ---------- 每周回顾分享图（v8.0.0） ----------
  async function shareMonthlyCard(report) {
    if (!report) return;
    try {
      const W = 1080, pad = 90, maxW = W - pad * 2;
      const sans = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
      const measure = document.createElement('canvas').getContext('2d');
      measure.font = `30px ${sans}`;
      const entryLines = [];
      report.entries.slice(0, 8).forEach((entry) => {
        const line = `${Core.shortDate(entry.date)}  ${entry.psychology.title} / ${entry.mao.title}`;
        fitLines(measure, line, maxW, 1).forEach((l) => entryLines.push(l));
      });
      const tagLine = report.topTags.length ? `常读主题：${report.topTags.map((t) => `${t.tag} ×${t.count}`).join('、')}` : '';
      const H = 660 + entryLines.length * 48 + (tagLine ? 54 : 0) + 120;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#fbf7ee');
      bg.addColorStop(1, '#efe6d5');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1b7a66';
      ctx.fillRect(0, 0, W, 14);
      ctx.strokeStyle = 'rgba(31,28,24,.12)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, 26, 40, W - 52, H - 80, 32);
      ctx.stroke();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      let y = 112;
      ctx.fillStyle = '#2c2924';
      ctx.font = `bold 34px ${sans}`;
      ctx.fillText('每日一思', pad, y);
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText('本月回顾', pad + 172, y + 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${report.year} 年 ${report.mon} 月`, W - pad, y + 5);
      ctx.textAlign = 'left';
      y += 110;
      ctx.fillStyle = '#1b7a66';
      ctx.font = `bold 96px ${sans}`;
      ctx.fillText(String(report.readDays), pad, y);
      const statW = ctx.measureText(String(report.readDays)).width;
      ctx.fillStyle = '#2c2924';
      ctx.font = `34px ${sans}`;
      ctx.fillText(`/ ${report.daysInMonth} 天已读`, pad + statW + 14, y + 42);
      y += 140;
      ctx.fillStyle = 'rgba(27,122,102,.15)';
      roundRectPath(ctx, pad, y, maxW, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#1b7a66';
      roundRectPath(ctx, pad, y, Math.max(16, maxW * (report.readDays / report.daysInMonth)), 16, 8);
      ctx.fill();
      y += 70;
      ctx.font = `28px ${sans}`;
      if (tagLine) {
        ctx.fillStyle = '#8a7f70';
        fitLines(measure, tagLine, maxW, 1).forEach((l) => { ctx.fillText(l, pad, y); });
        y += 54;
      }
      if (entryLines.length) {
        ctx.fillStyle = '#2c2924';
        ctx.font = `30px ${sans}`;
        entryLines.forEach((l) => { ctx.fillText(l, pad, y); y += 48; });
      }
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText(`本月读完 ${report.readEntries} / ${report.entries.length} 期 · 笔记 ${report.notesCount} 篇`, pad, y + 10);
      ctx.fillText('每日一思 · 每天两条，读一点，想一下，用一次', pad, H - 96);
      canvas.toBlob((blob) => {
        if (!blob) { toast('生成失败'); return; }
        downloadBlob(`每日一思-本月回顾-${report.month}.png`, blob);
        toast('本月回顾卡片已生成');
      }, 'image/png');
    } catch (e) { toast('生成失败：' + (e.message || '浏览器不支持')); }
  }

  async function shareYearlyCard(report) {
    if (!report) return;
    try {
      const W = 1080, pad = 90, maxW = W - pad * 2;
      const sans = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
      const barsH = 220;
      const H = 660 + barsH + 120;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#fbf7ee');
      bg.addColorStop(1, '#efe6d5');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1b7a66';
      ctx.fillRect(0, 0, W, 14);
      ctx.strokeStyle = 'rgba(31,28,24,.12)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, 26, 40, W - 52, H - 80, 32);
      ctx.stroke();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      let y = 112;
      ctx.fillStyle = '#2c2924';
      ctx.font = `bold 34px ${sans}`;
      ctx.fillText('每日一思', pad, y);
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText('年度回顾', pad + 172, y + 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${report.year} 年`, W - pad, y + 5);
      ctx.textAlign = 'left';
      y += 110;
      ctx.fillStyle = '#1b7a66';
      ctx.font = `bold 96px ${sans}`;
      ctx.fillText(String(report.readDays), pad, y);
      const statW = ctx.measureText(String(report.readDays)).width;
      ctx.fillStyle = '#2c2924';
      ctx.font = `34px ${sans}`;
      ctx.fillText('/ 365 天已读', pad + statW + 14, y + 42);
      y += 140;
      ctx.fillStyle = 'rgba(27,122,102,.15)';
      roundRectPath(ctx, pad, y, maxW, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#1b7a66';
      roundRectPath(ctx, pad, y, Math.max(16, maxW * Math.min(1, report.readDays / 365)), 16, 8);
      ctx.fill();
      y += 70;
      const maxDays = Math.max(1, ...report.months.map((m) => m.readDays));
      const colW = maxW / 12;
      report.months.forEach((m, i) => {
        const x = pad + colW * i + 6;
        const bw = colW - 12;
        const h = m.readDays > 0 ? Math.max(10, Math.round((m.readDays / maxDays) * barsH * 0.72)) : 0;
        ctx.fillStyle = 'rgba(27,122,102,.16)';
        roundRectPath(ctx, x, y + barsH - h, bw, h, 6);
        ctx.fill();
        ctx.fillStyle = '#8a7f70';
        ctx.font = `24px ${sans}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${i + 1}月`, x + bw / 2, y + barsH + 14);
      });
      ctx.textAlign = 'left';
      y += barsH + 60;
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText(`最长连续 ${report.longestStreak} 天 · 读完 ${report.readEntries} / ${report.totalEntries} 期 · 专注 ${report.focusMinutes} 分钟`, pad, y);
      y += 54;
      ctx.fillText(`收藏 ${report.favoritesCount} 条 · 笔记 ${report.notesCount} 篇 · 摘录 ${report.excerptsCount} 条 · 实践 ${report.doneCount} 天`, pad, y);
      ctx.fillText('每日一思 · 每天两条，读一点，想一下，用一次', pad, H - 96);
      canvas.toBlob((blob) => {
        if (!blob) { toast('生成失败'); return; }
        downloadBlob(`每日一思-年度回顾-${report.year}.png`, blob);
        toast('年度回顾卡片已生成');
      }, 'image/png');
    } catch (e) { toast('生成失败：' + (e.message || '浏览器不支持')); }
  }

  async function shareWeeklyCard(review) {
    if (!review) return;
    try {
      const W = 1080, pad = 90, maxW = W - pad * 2;
      const sans = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
      const measure = document.createElement('canvas').getContext('2d');
      measure.font = `30px ${sans}`;
      const entryLines = [];
      review.entries.slice(0, 7).forEach((entry) => {
        const line = `${Core.shortDate(entry.date)}  ${entry.psychology.title} / ${entry.mao.title}`;
        fitLines(measure, line, maxW, 1).forEach((l) => entryLines.push(l));
      });
      const tagLine = review.topTags.length ? `常读主题：${review.topTags.map((t) => `${t.tag} ×${t.count}`).join('、')}` : '';
      const H = 660 + entryLines.length * 48 + (tagLine ? 54 : 0) + 120;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#fbf7ee');
      bg.addColorStop(1, '#efe6d5');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1b7a66';
      ctx.fillRect(0, 0, W, 14);
      ctx.strokeStyle = 'rgba(31,28,24,.12)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, 26, 40, W - 52, H - 80, 32);
      ctx.stroke();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      let y = 112;
      ctx.fillStyle = '#2c2924';
      ctx.font = `bold 34px ${sans}`;
      ctx.fillText('每日一思', pad, y);
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText('本周回顾', pad + 172, y + 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${Core.shortDate(review.weekStart)} — ${Core.shortDate(review.weekEnd)}`, W - pad, y + 5);
      ctx.textAlign = 'left';
      y += 110;
      ctx.fillStyle = '#1b7a66';
      ctx.font = `bold 96px ${sans}`;
      ctx.fillText(String(review.daysRead), pad, y);
      const statW = ctx.measureText(String(review.daysRead)).width;
      ctx.fillStyle = '#2c2924';
      ctx.font = `34px ${sans}`;
      ctx.fillText('/ 7 天已读', pad + statW + 14, y + 42);
      y += 140;
      ctx.fillStyle = 'rgba(27,122,102,.15)';
      roundRectPath(ctx, pad, y, maxW, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#1b7a66';
      roundRectPath(ctx, pad, y, Math.max(16, maxW * (review.daysRead / 7)), 16, 8);
      ctx.fill();
      y += 70;
      ctx.font = `28px ${sans}`;
      if (tagLine) {
        ctx.fillStyle = '#8a7f70';
        fitLines(measure, tagLine, maxW, 1).forEach((l) => { ctx.fillText(l, pad, y); });
        y += 54;
      }
      if (entryLines.length) {
        ctx.fillStyle = '#2c2924';
        ctx.font = `30px ${sans}`;
        entryLines.forEach((l) => { ctx.fillText(l, pad, y); y += 48; });
      }
      ctx.fillStyle = '#8a7f70';
      ctx.font = `28px ${sans}`;
      ctx.fillText(`本周笔记 ${review.notes.length} 篇`, pad, y + 10);
      ctx.fillText('每日一思 · 每天两条，读一点，想一下，用一次', pad, H - 96);
      canvas.toBlob((blob) => {
        if (!blob) { toast('生成失败'); return; }
        downloadBlob(`每日一思-本周回顾-${review.weekStart}.png`, blob);
        toast('本周回顾卡片已生成');
      }, 'image/png');
    } catch (e) { toast('生成失败：' + (e.message || '浏览器不支持')); }
  }

  // ---------- 每日提醒（v5.7.0） ----------
  function nowHHMM() {
    const d = new Date();
    return `${Core.pad2(d.getHours())}:${Core.pad2(d.getMinutes())}`;
  }

  function renderReminder() {
    const btn = $('#reminderToggle');
    const input = $('#reminderTime');
    if (!btn || !input) return;
    if (document.activeElement !== input) input.value = state.reminder.time;
    input.disabled = !state.reminder.enabled;
    const supported = typeof window.Notification === 'function';
    btn.textContent = !supported ? '当前浏览器不支持' : (state.reminder.enabled ? '关闭提醒' : '开启提醒');
    btn.disabled = !supported;
    btn.setAttribute('aria-pressed', state.reminder.enabled ? 'true' : 'false');
  }

  async function toggleReminder() {
    if (typeof window.Notification !== 'function') {
      toast('当前浏览器不支持系统通知');
      return;
    }
    if (state.reminder.enabled) {
      state.reminder = { enabled: false, time: state.reminder.time };
      storageSet(KEYS.reminder, state.reminder);
      renderReminder();
      toast('已关闭每日提醒');
      return;
    }
    let permission = Notification.permission;
    if (permission !== 'granted') {
      try { permission = await Notification.requestPermission(); } catch (e) { permission = 'denied'; }
    }
    if (permission !== 'granted') {
      toast('未获得通知权限，请在浏览器设置中允许通知');
      renderReminder();
      return;
    }
    state.reminder = { enabled: true, time: state.reminder.time };
    storageSet(KEYS.reminder, state.reminder);
    renderReminder();
    toast(`已开启每日提醒（${state.reminder.time}）`);
    maybeNotifyDaily();
  }

  function maybeNotifyDaily() {
    const today = Core.todayISO();
    if (!Core.reminderDue(state.reminder, state.reminderLast, today, nowHHMM())) return;
    if (typeof window.Notification !== 'function' || Notification.permission !== 'granted') return;
    state.reminderLast = today;
    storageSet(KEYS.reminderLast, today);
    try {
      const n = new Notification('每日一思', {
        body: '今天的两页已在等你，花三分钟读一读吧。',
        icon: './icon-192.png',
        tag: 'daily-reminder',
      });
      n.onclick = () => { try { window.focus(); n.close(); } catch (e) { /* ignore */ } };
    } catch (e) { /* ignore */ }
  }

  function renderAll() {
    renderToday();
    renderArchive();
    renderMine();
  }

  function renderGoal() {
    const bar = $('#goalBar');
    const text = $('#goalText');
    const targets = $('#goalTargets');
    if (!bar || !text || !targets) return;
    const gp = Core.weekGoalProgress(readDatesArray(), Core.todayISO(), state.goal);
    bar.style.width = `${Math.round(gp.ratio * 100)}%`;
    text.textContent = gp.met
      ? `本周已读 ${gp.read} / ${gp.target} 天，目标达成 🎉`
      : `本周已读 ${gp.read} / ${gp.target} 天，还差 ${gp.remaining} 天 · 本周还剩 ${gp.daysLeft} 天（含今天）`;
    targets.replaceChildren();
    [3, 5, 7].forEach((n) => {
      targets.appendChild(makeButton(`goal-target${gp.target === n ? ' active' : ''}`, `${n} 天`, {
        'data-week-goal': n, 'aria-pressed': gp.target === n ? 'true' : 'false',
      }));
    });
    const meta = $('#goalMeta');
    if (meta) meta.textContent = `已读 ${gp.read} / ${gp.target} 天`;
  }

  function renderBadges() {
    const grid = $('#badgesGrid');
    const count = $('#badgesCount');
    if (!grid) return;
    const badges = Core.buildAchievements({
      readDates: readDatesArray(),
      favorites: state.favorites,
      notes: state.notes,
      done: state.done,
      excerpts: state.excerpts,
      focus: state.focus,
      today: Core.todayISO(),
    });
    const earned = badges.filter((b) => b.earned).length;
    if (count) count.textContent = `已点亮 ${earned} / ${badges.length}`;
    grid.replaceChildren();
    badges.forEach((b) => {
      const card = node('div', `badge-card${b.earned ? ' earned' : ''}`);
      card.setAttribute('aria-label', `${b.title}：${b.description}（${b.progress}/${b.target}）`);
      card.appendChild(node('span', 'badge-icon', b.earned ? b.icon : '🔒'));
      const body = node('div', 'badge-body');
      body.appendChild(node('div', 'badge-title', b.title));
      body.appendChild(node('div', 'badge-desc', b.description));
      const bar = node('div', 'badge-progress');
      const fill = node('i');
      fill.style.width = `${Math.round((b.progress / b.target) * 100)}%`;
      bar.appendChild(fill);
      body.appendChild(bar);
      body.appendChild(node('div', 'badge-num', `${b.progress} / ${b.target}`));
      card.appendChild(body);
      grid.appendChild(card);
    });
  }

  // ---------- 备份 / 导入 / 清理 ----------
  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function exportBackup() {
    const payload = {
      app: 'daily-apk',
      schema_version: 8,
      version: APP_VERSION,
      exported_at: new Date().toISOString(),
      readDates: readDatesArray().sort(),
      favorites: state.favorites,
      notes: state.notes,
      review: state.review,
      goal: state.goal,
      searchHistory: state.searchHistory,
      focus: state.focus,
      reminder: state.reminder,
      excerpts: state.excerpts,
      done: state.done,
      settings: { theme: state.theme, font: state.font, skin: state.skin, fontFamily: state.fontFamily, lineHeight: state.lineHeight, speechRate: state.speechRate },
    };
    payload.checksum = Core.backupChecksum(payload);
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      downloadBlob(`daily-apk-backup-${Core.todayISO()}.json`, blob);
      storageSet(KEYS.lastBackup, new Date().toISOString());
      renderLastBackup();
      toast('备份已导出');
    } catch (e) { toast('导出失败：' + (e.message || '浏览器不支持')); }
  }

  function exportMarkdown() {
    try {
      const md = Core.buildMarkdownExport({
        readDates: readDatesArray(),
        favorites: state.favorites,
        notes: state.notes,
        excerpts: state.excerpts,
      }, state.archive);
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      downloadBlob(`daily-apk-手账-${Core.todayISO()}.md`, blob);
      toast('阅读手账已导出（Markdown）');
    } catch (e) { toast('导出失败：' + (e.message || '浏览器不支持')); }
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('文件过大（上限 2MB）');
      let obj;
      try { obj = JSON.parse(await file.text()); }
      catch (e) { throw new Error('文件不是合法的 JSON'); }
      const parsed = Core.normalizeBackup(obj);
      if (!parsed.ok) throw new Error(parsed.error);
      const summary = [];
      if (parsed.data.readDates.length) summary.push(`${parsed.data.readDates.length} 天打卡`);
      if (Object.keys(parsed.data.favorites).length) summary.push(`${Object.keys(parsed.data.favorites).length} 条收藏`);
      if (Object.keys(parsed.data.notes).length) summary.push(`${Object.keys(parsed.data.notes).length} 篇笔记`);
      if (parsed.data.excerpts && parsed.data.excerpts.length) summary.push(`${parsed.data.excerpts.length} 条摘录`);
      if (!window.confirm(`即将导入备份（${summary.join('、') || '空备份'}），与现有数据合并，不删除已有内容。继续？`)) return;
      const current = {
        readDates: readDatesArray(),
        favorites: state.favorites,
        notes: state.notes,
        review: state.review,
        goal: state.goal,
        searchHistory: state.searchHistory,
        focus: state.focus,
        reminder: state.reminder,
        excerpts: state.excerpts,
        done: state.done,
      };
      const merged = Core.mergeUserData(current, parsed.data);
      state.read = new Set(merged.data.readDates);
      state.favorites = merged.data.favorites;
      state.notes = merged.data.notes;
      state.review = merged.data.review || {};
      if (merged.data.goal != null) {
        state.goal = merged.data.goal;
        storageSet(KEYS.goal, state.goal);
      }
      state.searchHistory = merged.data.searchHistory || [];
      storageSet(KEYS.history, state.searchHistory);
      if (merged.data.focus) {
        state.focus = merged.data.focus;
        storageSet(KEYS.focus, state.focus);
      }
      if (merged.data.reminder) {
        state.reminder = merged.data.reminder;
        storageSet(KEYS.reminder, state.reminder);
        renderReminder();
      }
      if (merged.data.excerpts) {
        state.excerpts = merged.data.excerpts;
        storageSet(KEYS.excerpts, state.excerpts);
      }
      if (merged.data.done) {
        state.done = merged.data.done;
        storageSet(KEYS.done, state.done);
      }
      if (merged.data.settings) {
        const settings = merged.data.settings;
        if (settings.theme) { state.theme = settings.theme; storageSet(KEYS.theme, state.theme); applyTheme(); }
        if (settings.font != null) { state.font = settings.font; storageSet(KEYS.font, state.font); applyFont(); }
        if (settings.skin) { state.skin = settings.skin; storageSet(KEYS.skin, state.skin); applySkin(); }
      if (settings.fontFamily === 'serif' || settings.fontFamily === 'sans') {
        state.fontFamily = settings.fontFamily;
        storageSet(KEYS.fontFamily, state.fontFamily);
        applyFontFamily();
      }
      if (settings.lineHeight != null) {
        state.lineHeight = settings.lineHeight;
        storageSet(KEYS.lineHeight, state.lineHeight);
        applyLineHeight();
      }
      if (settings.speechRate != null) {
        state.speechRate = settings.speechRate;
        storageSet(KEYS.speechRate, state.speechRate);
        applySpeechRate();
      }
      }
      saveUserData();
      renderAll();
      refreshFavoriteButtons();
      const parts = [];
      if (merged.added.reads) parts.push(`${merged.added.reads} 条打卡`);
      if (merged.added.favs) parts.push(`${merged.added.favs} 条收藏`);
      if (merged.added.notes) parts.push(`${merged.added.notes} 篇笔记`);
      if (merged.updated.notes) parts.push(`更新 ${merged.updated.notes} 篇笔记`);
      if (merged.added.review) parts.push(`${merged.added.review} 条复习记录`);
      if (merged.updated.review) parts.push(`更新 ${merged.updated.review} 条复习记录`);
      if (merged.added.focus) parts.push(`${merged.added.focus} 天专注记录`);
      if (merged.updated.focus) parts.push(`更新 ${merged.updated.focus} 天专注记录`);
      if (merged.added.excerpts) parts.push(`${merged.added.excerpts} 条摘录`);
      if (merged.added.done) parts.push(`${merged.added.done} 天「今日一用」完成记录`);
      const skipped = parsed.skipped.reads + parsed.skipped.favs + parsed.skipped.notes + (parsed.skipped.review || 0) + (parsed.skipped.focus || 0) + (parsed.skipped.excerpts || 0) + (parsed.skipped.done || 0);
      toast(`导入完成：${parts.length ? parts.join('、') : '没有新内容'}${skipped ? `（忽略 ${skipped} 条无效数据）` : ''}`);
    } catch (e) {
      toast('导入失败：' + (e.message || '文件格式不正确'));
    }
  }

  function clearLocalData() {
    if (!window.confirm('确定清除本机的打卡、收藏和笔记吗？此操作不可撤销（可先导出备份）。')) return;
    const snap = snapshotUserData();
    state.read = new Set();
    state.favorites = {};
    state.notes = {};
    state.excerpts = [];
    storageRemove(KEYS.read);
    storageRemove(KEYS.favorites);
    storageRemove(KEYS.notes);
    storageRemove(KEYS.excerpts);
    renderAll();
    refreshFavoriteButtons();
    toast('本机阅读数据已清除', {
      actionLabel: '撤销',
      duration: 6000,
      onAction: () => {
        restoreUserData(snap);
        renderAll();
        refreshFavoriteButtons();
        toast('已恢复本机数据');
      },
    });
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

  async function systemShare(entry, kind) {
    if (!entry || !entry[kind]) return;
    const card = entry[kind];
    const text = Core.buildShareText(entry, kind, shareUrlFor(entry.date));
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: card.title || '每日一思', text });
        toast('已调起系统分享');
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        toast('分享失败：' + (e.message || '浏览器不支持'));
      }
      return;
    }
    const ok = await copyText(text);
    toast(ok ? '当前浏览器不支持系统分享，已复制文字' : '分享失败，请手动复制');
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

  // ---------- 路由 ----------
  function currentRouteString() {
    if (state.tab === 'archive') {
      return Core.buildRoute({
        name: 'archive',
        params: {
          q: state.query,
          tag: state.tag === '全部' ? '' : state.tag,
          status: state.statusFilter,
          sort: state.sort,
          month: state.month,
        },
      });
    }
    if (state.tab === 'mine') return '#mine';
    return '#today';
  }

  function pushRoute() {
    const route = currentRouteString();
    if (location.hash === route) return;
    try { history.pushState(null, '', route); } catch (e) { /* ignore */ }
  }

  function replaceRoute() {
    if (state.readerDate) return;
    const route = currentRouteString();
    if (location.hash === route) return;
    try { history.replaceState(null, '', route); } catch (e) { /* ignore */ }
  }

  function readRouteIntoState(route) {
    if (route.name === 'archive') {
      state.tab = 'archive';
      state.query = route.params.q || '';
      state.tag = route.params.tag || '全部';
      state.statusFilter = ['unread', 'fav'].includes(route.params.status) ? route.params.status : 'all';
      state.sort = route.params.sort === 'old' ? 'old' : 'new';
      state.month = /^\d{4}-\d{2}$/.test(route.params.month || '') ? route.params.month : '';
      state.archiveLimit = 30;
      const input = $('#searchInput');
      if (input) input.value = state.query;
      const clear = $('#searchClearBtn');
      if (clear) clear.hidden = !state.query;
    } else if (route.name === 'mine') {
      state.tab = 'mine';
    } else if (route.name !== 'read') {
      state.tab = 'today';
    }
  }

  function applyRouteFromLocation() {
    const route = Core.parseRoute(location.hash || '#today');
    if (route.name === 'read') {
      if (Core.validDate(route.date)) {
        openReader(route.date, { pushRoute: false });
      } else {
        toast('链接里的日期无效');
        replaceHash('#today');
      }
      return;
    }
    if (state.readerDate) hideReader();
    readRouteIntoState(route);
    showTabVisual();
  }

  function replaceHash(hash) {
    try { history.replaceState(null, '', hash); } catch (e) { /* ignore */ }
  }

  function showTabVisual() {
    const tab = TABS.includes(state.tab) ? state.tab : 'today';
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
    const pageTitles = { today: '每日一思', archive: '往期 · 每日一思', mine: '我的 · 每日一思' };
    document.title = pageTitles[tab] || '每日一思';
    if (tab === 'today') renderToday();
    else if (tab === 'archive') renderArchive();
    else renderMine();
    updateTodaySelectionBtn();
  }

  function switchTab(tab, options) {
    stopSpeech(true);
    const opts = options || {};
    if (!TABS.includes(tab)) tab = 'today';
    state.tab = tab;
    showTabVisual();
    if (opts.push !== false) pushRoute();
    if (opts.scroll !== false) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------- 随机一篇 ----------
  function openRandomEntry() {
    const current = state.data && state.tab === 'today' ? state.data.date : null;
    const unread = state.archive.filter((e) => !state.read.has(e.date));
    const entry = Core.pickRandomEntry(unread.length ? unread : state.archive, current);
    if (!entry) { toast('还没有可读的往期内容'); return; }
    openReader(entry.date);
  }

  // ---------- 安装 / Service Worker ----------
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
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          if (!sw) return;
          sw.addEventListener('statechange', () => {
            if (sw.state === 'installed' && navigator.serviceWorker.controller) {
              toast('发现新版本，点击刷新即可使用', {
                actionLabel: '刷新',
                duration: 8000,
                onAction: () => location.reload(),
              });
            }
          });
        });
      }).catch(() => { /* 离线增强失败不影响阅读 */ });
    });
  }

  // ---------- 回到顶部（v10.8.0） ----------
  function updateToTopBtn() {
    const btn = $('#toTopBtn');
    if (btn) btn.hidden = Boolean(state.readerDate) || window.scrollY < 600;
    const bar = $('#scrollProgress');
    if (bar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max > 0 ? Math.max(0, Math.min(100, (window.scrollY / max) * 100)) : 0;
      bar.style.width = pct.toFixed(2) + '%';
    }
  }

  // ---------- 事件绑定 ----------
  // ---------- 阅读器左右滑动（v12.1.0） ----------
  let readerTouch = null;
  function bindReaderSwipe() {
    const modal = $('#readerModal');
    if (!modal) return;
    modal.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { readerTouch = null; return; }
      readerTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    modal.addEventListener('touchend', (e) => {
      if (!readerTouch || !state.readerDate || e.changedTouches.length !== 1) { readerTouch = null; return; }
      const dx = e.changedTouches[0].clientX - readerTouch.x;
      const dy = e.changedTouches[0].clientY - readerTouch.y;
      readerTouch = null;
      if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      if (isEditing()) return;
      const selection = window.getSelection ? String(window.getSelection()) : '';
      if (selection.trim()) return;
      const neighbor = Core.entryNeighbors(state.archive, state.readerDate);
      const target = dx < 0 ? neighbor.next : neighbor.prev;
      if (target) openReader(target.date, { pushRoute: false });
      else toast(dx < 0 ? '已经是最后一篇了' : '已经是第一篇了');
    }, { passive: true });
  }

  function bindEvents() {
    bindReaderSwipe();
    $$('.tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    const brand = $('#brandLink');
    if (brand) brand.addEventListener('click', (e) => { e.preventDefault(); switchTab('today'); });
    const themeBtn = $('#themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', cycleTheme);
    const themeBtn2 = $('#themeBtn2');
    if (themeBtn2) themeBtn2.addEventListener('click', cycleTheme);
    const installBtn = $('#installBtn');
    if (installBtn) installBtn.addEventListener('click', promptInstall);
    const markReadBtn = $('#markReadBtn');
    if (markReadBtn) markReadBtn.addEventListener('click', () => { if (state.data) toggleRead(state.data.date); });
    const surpriseBtn = $('#surpriseBtn');
    if (surpriseBtn) surpriseBtn.addEventListener('click', openRandomEntry);
    const welcomeCloseBtn = $('#welcomeCloseBtn');
    if (welcomeCloseBtn) welcomeCloseBtn.addEventListener('click', () => {
      storageSet(KEYS.welcome, true);
      const card = $('#welcomeCard');
      if (card) card.hidden = true;
    });
    const noteInput = $('#todayNote');
    if (noteInput) {
      noteInput.addEventListener('input', () => handleNoteInput(noteInput.value, false));
      noteInput.addEventListener('blur', () => flushNote());
      noteInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handleNoteInput(noteInput.value, true); toast('笔记已保存'); }
      });
    }
    const noteClearBtn = $('#noteClearBtn');
    if (noteClearBtn) noteClearBtn.addEventListener('click', clearTodayNote);
    const searchInput = $('#searchInput');
    if (searchInput) searchInput.addEventListener('input', () => { setArchiveQueryFromInput(); replaceRoute(); });
    const searchClearBtn = $('#searchClearBtn');
    if (searchClearBtn) searchClearBtn.addEventListener('click', () => {
      const input = $('#searchInput');
      if (input) { input.value = ''; input.focus(); }
      state.query = '';
      state.archiveLimit = 30;
      searchClearBtn.hidden = true;
      renderArchive();
      replaceRoute();
    });
    const mineSearchInput = $('#mineSearchInput');
    if (mineSearchInput) mineSearchInput.addEventListener('input', () => {
      state.mineQuery = mineSearchInput.value;
      renderFavorites();
      renderNotes();
      renderExcerpts();
      updateMineSearchUi();
    });
    const mineSearchClearBtn = $('#mineSearchClearBtn');
    if (mineSearchClearBtn) mineSearchClearBtn.addEventListener('click', () => {
      const input = $('#mineSearchInput');
      if (input) { input.value = ''; input.focus(); }
      state.mineQuery = '';
      renderFavorites();
      renderNotes();
      renderExcerpts();
      updateMineSearchUi();
    });
    const excerptAddBtn = $('#excerptAddBtn');
    if (excerptAddBtn) excerptAddBtn.addEventListener('click', addExcerptFromForm);
    const excerptSortBtn = $('#excerptSortBtn');
    if (excerptSortBtn) excerptSortBtn.addEventListener('click', () => {
      state.excerptSort = state.excerptSort === 'old' ? 'new' : 'old';
      renderExcerpts();
    });
    const excerptText = $('#excerptText');
    if (excerptText) excerptText.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addExcerptFromForm(); }
    });
    const sortBtn = $('#sortBtn');
    if (sortBtn) sortBtn.addEventListener('click', () => {
      state.sort = state.sort === 'old' ? 'new' : 'old';
      state.archiveLimit = 30;
      renderArchive();
      replaceRoute();
    });
    const randomBtn = $('#randomBtn');
    if (randomBtn) randomBtn.addEventListener('click', openRandomEntry);
    const dateJump = $('#dateJump');
    if (dateJump) dateJump.addEventListener('change', () => {
      const date = dateJump.value;
      if (!date) return;
      if (!state.archive.some((e) => e.date === date)) { toast('这一天还没有内容'); return; }
      dateJump.value = '';
      openReader(date);
    });
    const refreshBtn = $('#refreshBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', async () => {
      refreshBtn.disabled = true;
      refreshBtn.textContent = '检查中…';
      const ok = await refreshContent(true);
      refreshBtn.disabled = false;
      refreshBtn.textContent = '立即检查更新';
      toast(ok ? '已是最新内容' : '检查失败，请稍后再试');
    });
    const reminderToggle = $('#reminderToggle');
    if (reminderToggle) reminderToggle.addEventListener('click', toggleReminder);
    const reminderTime = $('#reminderTime');
    if (reminderTime) reminderTime.addEventListener('change', () => {
      const value = String(reminderTime.value || '');
      if (!/^\d{2}:\d{2}$/.test(value)) {
        reminderTime.value = state.reminder.time;
        toast('时间格式应为 HH:MM');
        return;
      }
      state.reminder = { enabled: state.reminder.enabled, time: value };
      storageSet(KEYS.reminder, state.reminder);
      toast(`提醒时间已设为 ${value}`);
    });
    const calendarPrev = $('#calendarPrev');
    if (calendarPrev) calendarPrev.addEventListener('click', () => shiftCalendar(-1));
    const calendarNext = $('#calendarNext');
    if (calendarNext) calendarNext.addEventListener('click', () => shiftCalendar(1));
    const calendarToday = $('#calendarToday');
    if (calendarToday) calendarToday.addEventListener('click', () => {
      state.calendarMonth = '';
      renderCalendar();
    });
    const printTodayBtn = $('#printTodayBtn');
    if (printTodayBtn) printTodayBtn.addEventListener('click', () => { if (typeof window.print === 'function') window.print(); });
    const resetPrefsBtn = $('#resetPrefsBtn');
    if (resetPrefsBtn) resetPrefsBtn.addEventListener('click', resetPrefs);
    const exportBtn = $('#exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportBackup);
    const exportMdBtn = $('#exportMdBtn');
    if (exportMdBtn) exportMdBtn.addEventListener('click', exportMarkdown);
    const exportExcerptsBtn = $('#exportExcerptsBtn');
    if (exportExcerptsBtn) exportExcerptsBtn.addEventListener('click', () => {
      try {
        const md = Core.buildExcerptsMarkdown(state.excerpts);
        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        downloadBlob(`daily-apk-摘录-${Core.todayISO()}.md`, blob);
        toast(`已导出摘录（${(state.excerpts || []).length} 条）`);
      } catch (e) { toast('导出失败：' + (e.message || '浏览器不支持')); }
    });
    const copyExcerptsBtn = $('#copyExcerptsBtn');
    if (copyExcerptsBtn) copyExcerptsBtn.addEventListener('click', async () => {
      if (!(state.excerpts || []).length) { toast('还没有摘录可复制'); return; }
      const ok = await copyText(Core.buildExcerptsMarkdown(state.excerpts));
      toast(ok ? `已复制 ${state.excerpts.length} 条摘录` : '复制失败');
    });
    const importInput = $('#importInput');
    if (importInput) importInput.addEventListener('change', async () => {
      const file = importInput.files && importInput.files[0];
      await importBackup(file);
      importInput.value = '';
    });
    const clearBtn = $('#clearBtn');
    if (clearBtn) clearBtn.addEventListener('click', clearLocalData);
    $$('[data-font-delta]').forEach((btn) => btn.addEventListener('click', () => changeFont(Number(btn.dataset.fontDelta))));
    $$('[data-skin-pick]').forEach((btn) => btn.addEventListener('click', () => pickSkin(btn.dataset.skinPick)));
    $$('[data-line-height]').forEach((btn) => btn.addEventListener('click', () => pickLineHeight(btn.dataset.lineHeight)));
    $$('button[data-font-family]').forEach((btn) => btn.addEventListener('click', () => pickFontFamily(btn.dataset.fontFamily)));
    $$('[data-speech-rate]').forEach((btn) => btn.addEventListener('click', () => pickSpeechRate(btn.dataset.speechRate)));
    const closeReaderBtn = $('#closeReaderBtn');
    if (closeReaderBtn) closeReaderBtn.addEventListener('click', closeReader);
    const modal = $('#readerModal');
    if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) closeReader(); });
    const readerNote = $('#readerNote');
    if (readerNote) readerNote.addEventListener('input', () => handleReaderNoteInput(readerNote.value));
    const readerReadBtn = $('#readerReadBtn');
    if (readerReadBtn) readerReadBtn.addEventListener('click', () => { if (state.readerDate) toggleRead(state.readerDate); });
    const readerPrevBtn = $('#readerPrevBtn');
    if (readerPrevBtn) readerPrevBtn.addEventListener('click', () => {
      if (!state.readerDate) return;
      const neighbor = Core.entryNeighbors(state.archive, state.readerDate);
      if (neighbor.prev) openReader(neighbor.prev, { pushRoute: false });
    });
    const readerNextBtn = $('#readerNextBtn');
    if (readerNextBtn) readerNextBtn.addEventListener('click', () => {
      if (!state.readerDate) return;
      const neighbor = Core.entryNeighbors(state.archive, state.readerDate);
      if (neighbor.next) openReader(neighbor.next, { pushRoute: false });
    });
    const readerLinkBtn = $('#readerLinkBtn');
    if (readerLinkBtn) readerLinkBtn.addEventListener('click', async () => {
      if (!state.readerDate) return;
      const ok = await copyText(shareUrlFor(state.readerDate));
      toast(ok ? '本期链接已复制' : '复制失败，请手动复制地址栏链接');
    });
    const readerMdBtn = $('#readerMdBtn');
    if (readerMdBtn) readerMdBtn.addEventListener('click', async () => {
      const entry = state.readerDate ? getEntry(state.readerDate) : null;
      const ok = await copyText(entry ? Core.buildDayMarkdown(entry) : '');
      toast(ok ? '本期 Markdown 已复制' : '复制失败，请手动选择文本');
    });
    const readerFocusBtn = $('#readerFocusBtn');
    if (readerFocusBtn) readerFocusBtn.addEventListener('click', toggleFocus);
    const focusMinutesSel = $('#readerFocusMinutes');
    if (focusMinutesSel) focusMinutesSel.addEventListener('change', () => {
      if (state.focusUntil > 0) {
        focusMinutesSel.value = String(state.focusMinutes);
        toast('专注进行中，结束后再改时长');
        return;
      }
      const minutes = Number(focusMinutesSel.value);
      if (!FOCUS_MINUTES.includes(minutes)) return;
      state.focusMinutes = minutes;
      storageSet(KEYS.focusMinutes, minutes);
      renderFocusButton();
      toast(`专注时长已设为 ${minutes} 分钟`);
    });
    const readerSelBtn = $('#readerExcerptSelBtn');
    if (readerSelBtn) {
      readerSelBtn.addEventListener('mousedown', (e) => e.preventDefault());
      readerSelBtn.addEventListener('click', saveSelectedExcerpt);
    }
    const todaySelBtn = $('#todayExcerptSelBtn');
    if (todaySelBtn) {
      todaySelBtn.addEventListener('mousedown', (e) => e.preventDefault());
      todaySelBtn.addEventListener('click', saveSelectedExcerpt);
    }
    document.addEventListener('selectionchange', () => {
      if (state.readerDate) updateReaderSelectionBtn();
      if (state.tab === 'today') updateTodaySelectionBtn();
    });
    const readerScroll = $('#readerModal');
    if (readerScroll) readerScroll.addEventListener('scroll', () => {
      const max = readerScroll.scrollHeight - readerScroll.clientHeight;
      setReaderProgress(max > 0 ? readerScroll.scrollTop / max : 0);
      window.clearTimeout(readerPosTimer);
      readerPosTimer = window.setTimeout(saveReaderPosition, 300);
    });

    const resumeBtn = $('#resumeBtn');
    if (resumeBtn) resumeBtn.addEventListener('click', () => {
      if (state.lastRead && state.lastRead.date) openReader(state.lastRead.date);
    });
    const unreadBtn = $('#unreadBtn');
    if (unreadBtn) unreadBtn.addEventListener('click', () => {
      const date = Core.oldestUnread(state.archive, readDatesArray());
      if (date) openReader(date);
    });

    document.addEventListener('keydown', (e) => {
      const modalOpen = !$('#readerModal').hidden;
      if (e.key === 'Escape' && modalOpen) { closeReader(); return; }
      if (modalOpen) {
        if (e.key === 'Tab') {
          const focusables = Array.from($('#readerModal').querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex=\"-1\"])'))
            .filter((el) => !el.disabled && el.offsetParent !== null);
          if (focusables.length) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          if (isEditing()) return;
          const neighbor = Core.entryNeighbors(state.archive, state.readerDate);
          const target = e.key === 'ArrowLeft' ? neighbor.prev : neighbor.next;
          if (target) { e.preventDefault(); openReader(target, { pushRoute: false }); }
        }
        if (e.key === '+' || e.key === '=') { e.preventDefault(); changeFont(1); return; }
        if (e.key === '-' || e.key === '_') { e.preventDefault(); changeFont(-1); return; }
        if (!isEditing() && (e.key === 's' || e.key === 'S')) {
          e.preventDefault();
          speakEntry(state.readerDate, 'all');
          return;
        }
        return;
      }
      if (isEditing()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        switchTab('archive');
        const input = $('#searchInput');
        if (input) input.focus();
      } else if (e.key === 't') {
        switchTab('today');
      } else if (e.key === 'a') {
        switchTab('archive');
      } else if (e.key === 'm') {
        switchTab('mine');
      } else if (e.key === 'r') {
        openRandomEntry();
      } else if (e.key === '?') {
        e.preventDefault();
        switchTab('mine');
        const help = $('#shortcutHelp');
        if (help) {
          help.open = true;
          help.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
    });

    // 「更多」浮层：点外面关掉；同一时间只开一个
    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('.inline-more')) return;
      document.querySelectorAll('.inline-more[open]').forEach((m) => { m.open = false; });
    });
    document.addEventListener('toggle', (e) => {
      const d = e.target;
      if (d && d.classList && d.classList.contains('inline-more') && d.open) {
        document.querySelectorAll('.inline-more[open]').forEach((m) => { if (m !== d) m.open = false; });
      }
    }, true);

    // 动态内容统一事件委托
    document.addEventListener('click', async (e) => {
      const target = e.target && e.target.closest
        ? e.target.closest('button, [data-open-reader], [data-tag], [data-status]')
        : null;
      if (!target) return;

      if (target.closest('summary') && target.tagName !== 'SUMMARY') e.preventDefault();

      if (target.id === 'todayExcerptSwap') {
        state.excerptSpotlightSeed += 1;
        renderTodayExcerpt();
        return;
      }
      if (target.id === 'todayExcerptCopy') {
        const item = state.todayExcerptItem;
        if (!item) return;
        const ok = await copyText(item.from ? `${item.text}\n—— ${item.from}` : item.text);
        toast(ok ? '摘录已复制' : '复制失败');
        return;
      }
      if (target.id === 'todayExcerptSave') {
        if (state.todayExcerptItem) await shareExcerptCard(state.todayExcerptItem);
        return;
      }
      if (target.dataset.reviewRate) {
        const date = target.dataset.reviewDate;
        const record = state.review[date];
        if (!record) return;
        const next = Core.rateReview(record, target.dataset.reviewRate, Core.todayISO());
        state.review[date] = next;
        storageSet(KEYS.review, state.review);
        renderReview();
        toast(`下次复习：${Core.longDate(next.due)}`);
        return;
      }
      if (target.dataset.speakKind) {
        speakEntry(target.dataset.date, target.dataset.speakKind);
        return;
      }
      if (target.dataset.weekGoal) {
        const n = Math.round(Number(target.dataset.weekGoal));
        if (!Number.isFinite(n)) return;
        state.goal = Math.max(1, Math.min(7, n));
        storageSet(KEYS.goal, state.goal);
        renderGoal();
        toast(`每周目标已设为 ${state.goal} 天`);
        return;
      }
      if (target.dataset.historyRemove != null) {
        const idx = Number(target.dataset.historyRemove);
        if (Number.isInteger(idx) && idx >= 0 && idx < state.searchHistory.length) {
          state.searchHistory.splice(idx, 1);
          storageSet(KEYS.history, state.searchHistory);
          renderSearchHistory();
          toast('已删除这条搜索记录');
        }
        return;
      }
      if (target.dataset.history) {
        const q = target.dataset.history;
        state.query = q;
        state.archiveLimit = 30;
        const input = $('#searchInput');
        if (input) input.value = q;
        const clear = $('#searchClearBtn');
        if (clear) clear.hidden = false;
        rememberSearch(q);
        renderArchive();
        replaceRoute();
        return;
      }
      if (target.dataset.markDone) {
        const date = target.dataset.markDone;
        if (state.done[date]) delete state.done[date]; else state.done[date] = true;
        storageSet(KEYS.done, state.done);
        renderToday();
        toast(state.done[date] ? '今日一用已标记完成' : '已取消完成标记');
        return;
      }
      if (target.dataset.favKey) {
        toggleFavorite(target.dataset.date, target.dataset.favKind, target.dataset.favTitle);
        return;
      }
      if (target.dataset.saveExcerptKind) {
        const entry = getEntry(target.dataset.date);
        const kind = target.dataset.saveExcerptKind;
        const card = entry && entry[kind];
        if (!card) return;
        const text = kind === 'psychology' ? card.content : card.excerpt;
        const result = Core.addExcerpt(state.excerpts, text, `${card.title} · ${card.source || '每日一思'}`, new Date().toISOString());
        if (!result.ok) { toast(result.error); return; }
        state.excerpts = result.excerpts;
        storageSet(KEYS.excerpts, state.excerpts);
        renderExcerpts();
        updateMineSearchUi();
        toast('已存入摘录本');
        return;
      }
      if (target.dataset.copyLink) {
        const ok = await copyText(shareUrlFor(target.dataset.copyLink));
        toast(ok ? '本期链接已复制' : '复制失败');
        return;
      }
      if (target.dataset.copyKind) {
        const entry = getEntry(target.dataset.date);
        if (!entry) return;
        const ok = await copyText(Core.buildShareText(entry, target.dataset.copyKind, shareUrlFor(entry.date)));
        toast(ok ? '已复制到剪贴板' : '复制失败，请手动选择文字复制');
        return;
      }
      if (target.dataset.shareKind) {
        const entry = getEntry(target.dataset.date);
        if (entry) await shareCard(entry, target.dataset.shareKind);
        return;
      }
      if (target.dataset.shareTextKind) {
        const entry = getEntry(target.dataset.date);
        if (entry) await systemShare(entry, target.dataset.shareTextKind);
        return;
      }
      if (target.dataset.openReader) {
        openReader(target.dataset.openReader);
        return;
      }
      if (target.dataset.month !== undefined) {
        state.month = target.dataset.month === 'all' ? '' : target.dataset.month;
        state.archiveLimit = 30;
        renderArchive();
        replaceRoute();
        return;
      }
      if (target.dataset.status) {
        state.statusFilter = target.dataset.status;
        state.archiveLimit = 30;
        renderArchive();
        replaceRoute();
        return;
      }
      if (target.dataset.tag) {
        state.tag = target.dataset.tag;
        state.archiveLimit = 30;
        renderArchive();
        replaceRoute();
        return;
      }
      const action = target.dataset.action;
      if (action === 'more-archive') {
        state.archiveLimit += 30;
        renderArchive();
        return;
      }
      if (action === 'reset-filters') {
        resetArchiveFilters();
        return;
      }
      if (action === 'retry') {
        target.disabled = true;
        target.textContent = '加载中…';
        await loadContent();
        renderAll();
        refreshFavoriteButtons();
        return;
      }
      if (action === 'copy-today') {
        if (!state.data) return;
        const ok = await copyText(Core.buildDayMarkdown(state.data));
        toast(ok ? '今日内容已复制（Markdown）' : '复制失败');
        return;
      }
      if (action === 'share-weekly') {
        if (!weeklyReview) return;
        await shareWeeklyCard(weeklyReview);
        return;
      }
      if (action === 'share-monthly') {
        if (!monthlyReport) return;
        await shareMonthlyCard(monthlyReport);
        return;
      }
      if (action === 'share-yearly') {
        if (!yearlyReport) return;
        await shareYearlyCard(yearlyReport);
        return;
      }
      if (action === 'copy-weekly') {
        if (!weeklyReview) return;
        const ok = await copyText(Core.buildWeeklyMarkdown(weeklyReview));
        toast(ok ? '本周回顾已复制（Markdown）' : '复制失败');
        return;
      }
      if (action === 'copy-monthly') {
        if (!monthlyReport) return;
        const ok = await copyText(Core.buildMonthlyMarkdown(monthlyReport));
        toast(ok ? '本月回顾已复制（Markdown）' : '复制失败');
        return;
      }
      if (action === 'copy-yearly') {
        if (!yearlyReport) return;
        const ok = await copyText(Core.buildYearMarkdown(yearlyReport));
        toast(ok ? '年度回顾已复制（Markdown）' : '复制失败');
        return;
      }
      if (action === 'clear-history') {
        state.searchHistory = [];
        storageSet(KEYS.history, state.searchHistory);
        renderSearchHistory();
        toast('已清除搜索历史');
        return;
      }
      if (target.dataset.removeFavorite) {
        const key = target.dataset.removeFavorite;
        const removed = state.favorites[key];
        if (!removed) return;
        delete state.favorites[key];
        storageSet(KEYS.favorites, state.favorites);
        refreshFavoriteButtons();
        renderMine();
        toast('已移除收藏', {
          actionLabel: '撤销',
          onAction: () => {
            state.favorites[key] = removed;
            storageSet(KEYS.favorites, state.favorites);
            refreshFavoriteButtons();
            renderMine();
            toast('已恢复收藏');
          },
        });
        return;
      }
      if (target.dataset.copyNote) {
        const note = state.notes[target.dataset.copyNote];
        if (!note) return;
        const ok = await copyText(`${Core.longDate(note.date)}\n${note.text}`);
        toast(ok ? '笔记已复制' : '复制失败');
        return;
      }
      if (target.dataset.removeNote) {
        const date = target.dataset.removeNote;
        const removed = state.notes[date];
        if (!removed) return;
        delete state.notes[date];
        storageSet(KEYS.notes, state.notes);
        if (state.data && state.data.date === date) renderToday();
        renderMine();
        toast('笔记已删除', {
          actionLabel: '撤销',
          onAction: () => {
            state.notes[date] = removed;
            storageSet(KEYS.notes, state.notes);
            if (state.data && state.data.date === date) renderToday();
            renderMine();
            toast('已恢复笔记');
          },
        });
        return;
      }
      if (target.dataset.recallKey) {
        const key = target.dataset.recallKey;
        const card = target.closest('.daily-card');
        if (state.recall.has(key)) state.recall.delete(key); else state.recall.add(key);
        const on = state.recall.has(key);
        if (card) card.classList.toggle('recall', on);
        target.textContent = on ? '👁 显示内容' : '👁 遮住回忆';
        target.setAttribute('aria-pressed', on ? 'true' : 'false');
        return;
      }
      if (target.dataset.editExcerpt !== undefined) {
        const index = Number(target.dataset.editExcerpt);
        const item = state.excerpts[index];
        if (!item) return;
        state.excerptEditIndex = index;
        const textInput = $('#excerptText');
        const fromInput = $('#excerptFrom');
        if (textInput) { textInput.value = item.text; textInput.focus(); }
        if (fromInput) fromInput.value = item.from || '';
        const addBtn = $('#excerptAddBtn');
        if (addBtn) addBtn.textContent = '保存修改';
        toast('正在编辑这条摘录，改完点「保存修改」');
        return;
      }
      if (target.dataset.copyExcerpt !== undefined) {
        const item = state.excerpts[Number(target.dataset.copyExcerpt)];
        if (!item) return;
        const ok = await copyText(item.from ? `${item.text}\n—— ${item.from}` : item.text);
        toast(ok ? '摘录已复制' : '复制失败');
        return;
      }
      if (target.dataset.removeExcerpt !== undefined) {
        const index = Number(target.dataset.removeExcerpt);
        const removed = state.excerpts[index];
        if (!removed) return;
        state.excerpts = Core.removeExcerpt(state.excerpts, index);
        storageSet(KEYS.excerpts, state.excerpts);
        renderExcerpts();
        updateMineSearchUi();
        toast('摘录已删除', {
          actionLabel: '撤销',
          onAction: () => {
            state.excerpts = Core.normalizeExcerpts(state.excerpts.concat([removed]));
            storageSet(KEYS.excerpts, state.excerpts);
            renderExcerpts();
            updateMineSearchUi();
            toast('已恢复摘录');
          },
        });
      }
      if (target.dataset.shareExcerpt !== undefined) {
        const item = state.excerpts[Number(target.dataset.shareExcerpt)];
        if (item) await shareExcerptCard(item);
        return;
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
    window.addEventListener('hashchange', applyRouteFromLocation);
    window.addEventListener('beforeunload', () => { flushNote(); saveReaderPosition(); });
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onMedia = () => { if (state.theme === 'auto') applyTheme(); };
      if (mq.addEventListener) mq.addEventListener('change', onMedia);
      else if (mq.addListener) mq.addListener(onMedia);
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshContent();
      else flushNote();
    });
    window.setInterval(() => {
      if (!document.hidden) refreshContent();
    }, REFRESH_INTERVAL_MS);
    const toTopBtn = $('#toTopBtn');
    if (toTopBtn) toTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    window.addEventListener('scroll', updateToTopBtn, { passive: true });
    window.addEventListener('resize', updateToTopBtn, { passive: true });
    updateToTopBtn();
  }

  // ---------- 启动 ----------
  function applyShareTarget() {
    let params;
    try { params = new URLSearchParams(location.search || ''); } catch (err) { return false; }
    const text = (params.get('text') || '').trim();
    const title = (params.get('title') || '').trim();
    const url = (params.get('url') || '').trim();
    if (!text && !title && !url) return false;
    const content = text || title;
    const from = title && text ? title : (url || title || '');
    const dup = content && (state.excerpts || []).some((ex) => ex && ex.text === content.slice(0, 500));
    history.replaceState(null, '', location.pathname + location.hash);
    switchTab('mine');
    const ta = $('#excerptText');
    if (dup) {
      toast('这段文字已经在你的摘录本里了');
      return true;
    }
    const fromInput = $('#excerptFrom');
    if (ta && content) ta.value = content.slice(0, 500);
    if (fromInput && from) fromInput.value = from.slice(0, 80);
    if (ta) {
      ta.focus();
      toast('已收到分享内容，保存后会进入你的摘录本');
    }
    return true;
  }

  async function init() {
    loadPrefs();
    applyTheme();
    applyFont();
    applySkin();
    applyFontFamily();
    applyLineHeight();
    applySpeechRate();
    const versionEl = $('#appVersion');
    if (versionEl) versionEl.textContent = `v${APP_VERSION}`;
    bindEvents();
    registerServiceWorker();

    const route = Core.parseRoute(location.hash || '#today');
    if (route.name === 'read' && Core.validDate(route.date)) state.pendingReaderDate = route.date;
    else readRouteIntoState(route);

    await loadContent();
    renderAll();
    refreshFavoriteButtons();
    showTabVisual();
    applyShareTarget();
    renderedKey = currentContentKey();

    if (!storageGet(KEYS.welcome, false)) {
      const card = $('#welcomeCard');
      if (card) card.hidden = false;
    }
    if (state.pendingReaderDate) {
      const date = state.pendingReaderDate;
      state.pendingReaderDate = null;
      openReader(date, { pushRoute: false, keepReturn: false });
    }
    maybeNotifyDaily();
    window.setInterval(maybeNotifyDaily, 60 * 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
