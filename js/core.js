/* Arayüzden bağımsız saf mantık. Hem tarayıcıda hem Node testlerinde çalışır. */
(function (root) {
  'use strict';

  const PRIORITIES = ['high', 'normal', 'low'];
  const MODES = ['focus', 'short', 'long'];
  const DEFAULT_SETTINGS = { focus: 25, short: 5, long: 15, rounds: 4, sound: true, notify: false };

  const pad = (n) => String(n).padStart(2, '0');

  /** Yerel saate göre YYYY-AA-GG (toISOString UTC'ye kaydırdığı için kullanılmaz). */
  function dayKey(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function addDays(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    return dayKey(new Date(y, m - 1, d + n));
  }

  function isDayKey(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
  }

  function clampInt(value, min, max, fallback) {
    const n = Math.round(Number(value));
    return value !== '' && value != null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }

  function normalizeTask(input, id, now) {
    const title = String(input.title ?? '').trim().slice(0, 200);
    if (!title) return null;
    return {
      id: String(input.id ?? id),
      title,
      priority: PRIORITIES.includes(input.priority) ? input.priority : 'normal',
      due: isDayKey(input.due) ? input.due : '',
      estimate: clampInt(input.estimate, 0, 20, 0),
      spent: clampInt(input.spent, 0, 9999, 0),
      done: Boolean(input.done),
      createdAt: Number.isFinite(input.createdAt) ? input.createdAt : now,
    };
  }

  function sortTasks(tasks) {
    return [...tasks].sort((a, b) =>
      a.done - b.done ||
      (a.due || '9999').localeCompare(b.due || '9999') ||
      PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
      a.createdAt - b.createdAt);
  }

  function filterTasks(tasks, filter, query, today) {
    const q = (query || '').trim().toLocaleLowerCase('tr');
    return tasks.filter((t) => {
      if (q && !t.title.toLocaleLowerCase('tr').includes(q)) return false;
      if (filter === 'done') return t.done;
      if (filter === 'today') return !t.done && t.due !== '' && t.due <= today;
      if (filter === 'open') return !t.done;
      return true;
    });
  }

  function dueLabel(due, today) {
    if (!due) return '';
    if (due === today) return 'Bugün';
    if (due === addDays(today, 1)) return 'Yarın';
    if (due === addDays(today, -1)) return 'Dün';
    const [y, m, d] = due.split('-').map(Number);
    const options = { day: 'numeric', month: 'short' };
    if (y !== Number(today.slice(0, 4))) options.year = 'numeric';
    return new Date(y, m - 1, d).toLocaleDateString('tr-TR', options);
  }

  /** round: bu turda tamamlanan odak sayısı. */
  function nextPhase(mode, round, rounds) {
    if (mode === 'focus') {
      const completed = round + 1;
      return { mode: completed >= rounds ? 'long' : 'short', round: completed };
    }
    return { mode: 'focus', round: mode === 'long' ? 0 : round };
  }

  function formatTime(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  }

  function weekStats(sessions, today) {
    const totals = {};
    for (const s of sessions) totals[dayKey(s.at)] = (totals[dayKey(s.at)] || 0) + s.minutes;
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { day, minutes: totals[day] || 0 };
    });
  }

  /** Art arda odaklanılan gün sayısı. Bugün henüz boşsa seri bozulmaz. */
  function streak(sessions, today) {
    const days = new Set(sessions.map((s) => dayKey(s.at)));
    let day = days.has(today) ? today : addDays(today, -1);
    let count = 0;
    while (days.has(day)) { count++; day = addDays(day, -1); }
    return count;
  }

  function idleTimer(settings, mode = 'focus', round = 0) {
    return { mode, round, status: 'idle', remaining: settings[mode] * 60000, endsAt: 0 };
  }

  /** Kayıtlı ya da içe aktarılan veriyi güvenli bir duruma çevirir. */
  function normalizeState(raw, now = Date.now()) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const s = src.settings && typeof src.settings === 'object' ? src.settings : {};
    const settings = {
      focus: clampInt(s.focus, 1, 180, 25),
      short: clampInt(s.short, 1, 60, 5),
      long: clampInt(s.long, 1, 120, 15),
      rounds: clampInt(s.rounds, 1, 10, 4),
      sound: s.sound !== false,
      notify: s.notify === true,
    };
    const seen = new Set();
    const tasks = (Array.isArray(src.tasks) ? src.tasks : [])
      .map((t, i) => (t && typeof t === 'object' ? normalizeTask(t, `t${now}-${i}`, now) : null))
      .filter((t) => t && !seen.has(t.id) && seen.add(t.id));
    const sessions = (Array.isArray(src.sessions) ? src.sessions : [])
      .filter((x) => x && Number.isFinite(x.at) && !Number.isNaN(new Date(x.at).getTime()) &&
        Number.isFinite(x.minutes) && x.minutes > 0)
      .map((x) => ({ at: x.at, minutes: x.minutes }));
    const t = src.timer;
    const validTimer = t && MODES.includes(t.mode) && ['idle', 'running', 'paused'].includes(t.status) &&
      Number.isFinite(t.remaining) && t.remaining >= 0 && Number.isFinite(t.endsAt);
    const timer = validTimer
      ? { mode: t.mode, status: t.status, remaining: t.remaining, endsAt: t.endsAt, round: clampInt(t.round, 0, 10, 0) }
      : idleTimer(settings);
    return {
      tasks,
      sessions,
      settings,
      timer,
      activeId: tasks.some((x) => x.id === src.activeId && !x.done) ? src.activeId : null,
      theme: ['light', 'dark'].includes(src.theme) ? src.theme : 'auto',
    };
  }

  const Core = {
    PRIORITIES, DEFAULT_SETTINGS, dayKey, addDays, normalizeTask, sortTasks, filterTasks, dueLabel,
    nextPhase, formatTime, weekStats, streak, idleTimer, normalizeState,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(globalThis);
