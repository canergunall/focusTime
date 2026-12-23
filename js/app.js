(function () {
  'use strict';

  const KEY = 'focustime:v1';
  const MODE_NAMES = { focus: 'Odak', short: 'Kısa mola', long: 'Uzun mola' };
  const PRIORITY_NAMES = { high: 'Yüksek öncelik', low: 'Düşük öncelik' };
  const EMPTY = {
    open: 'Açık görev yok. Yukarıdan ilk görevini ekle.',
    today: 'Bugüne ait görev yok.',
    done: 'Henüz biten görev yok.',
    all: 'Liste boş. Yukarıdan ilk görevini ekle.',
  };
  const THEMES = { auto: 'otomatik', light: 'açık', dark: 'koyu' };
  const $ = (sel) => document.querySelector(sel);

  let state = load();
  let filter = 'open';
  let editingId = null;
  let undo = null;
  let toastTimer = 0;
  let audio = null;
  let shownDay = '';

  // ---------- Kayıt ----------
  function load() {
    try { return Core.normalizeState(JSON.parse(localStorage.getItem(KEY))); }
    catch { return Core.normalizeState(null); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch { toast('Tarayıcı kaydetmeye izin vermedi. Değişiklikler sayfa kapanınca silinir.'); }
  }
  function commit() { save(); render(); }

  // ---------- Yardımcılar ----------
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  const today = () => Core.dayKey(Date.now());
  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const findTask = (id) => state.tasks.find((t) => t.id === id);

  function toast(message, onUndo) {
    clearTimeout(toastTimer);
    undo = onUndo || null;
    $('#toast span').textContent = message;
    $('#toast button').hidden = !undo;
    $('#toast').hidden = false;
    toastTimer = setTimeout(() => { $('#toast').hidden = true; undo = null; }, 7000);
  }

  // ---------- Sayaç ----------
  function remaining() {
    const t = state.timer;
    return t.status === 'running' ? Math.max(0, t.endsAt - Date.now()) : t.remaining;
  }
  function start() {
    const t = state.timer;
    unlockAudio();
    if (t.status === 'running') {
      t.remaining = remaining();
      t.status = 'paused';
    } else {
      t.endsAt = Date.now() + t.remaining;
      t.status = 'running';
    }
    commit();
  }
  function setMode(mode, round = state.timer.round) {
    state.timer = Core.idleTimer(state.settings, mode, round);
    commit();
  }
  function skip() {
    // Atlanan odak tamamlanmış sayılmaz: tur sayısı ve istatistik değişmez.
    const t = state.timer;
    if (t.mode === 'focus') setMode('short');
    else setMode('focus', Core.nextPhase(t.mode, t.round, state.settings.rounds).round);
  }
  function complete() {
    // Başka bir sekme bu süreyi zaten bitirdiyse iki kez sayma.
    const saved = load();
    if (saved.timer.endsAt !== state.timer.endsAt || saved.timer.status !== 'running') {
      state = saved;
      render();
      return;
    }
    const { mode, round, endsAt } = state.timer;
    if (mode === 'focus') {
      state.sessions.push({ at: endsAt, minutes: state.settings.focus });
      const task = findTask(state.activeId);
      if (task) task.spent++;
    }
    const next = Core.nextPhase(mode, round, state.settings.rounds);
    state.timer = Core.idleTimer(state.settings, next.mode, next.round);
    commit();
    const message = mode === 'focus' ? `Odak bitti. Sırada ${MODE_NAMES[next.mode].toLocaleLowerCase('tr')} var.` : 'Mola bitti. Odaklanmaya hazır mısın?';
    toast(message);
    if (state.settings.sound) beep();
    if (state.settings.notify && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('focusTime', { body: message }); } catch { /* bazı mobil tarayıcılar desteklemez */ }
    }
  }
  function tick() {
    if (state.timer.status === 'running' && remaining() <= 0) complete();
    else renderTimer();
    if (shownDay !== today()) render();
  }

  function unlockAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = audio || new Ctx();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }
  function beep() {
    if (!audio) return;
    [0, 0.25, 0.5].forEach((delay, i) => {
      const at = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = [660, 660, 880][i];
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + 0.24);
    });
  }

  // ---------- Çizim ----------
  function buildDial() {
    for (let i = 0; i < 60; i++) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      const attrs = { x1: 150, x2: 150, y1: 6, y2: i % 5 ? 18 : 26, transform: `rotate(${i * 6} 150 150)` };
      for (const [k, v] of Object.entries(attrs)) line.setAttribute(k, v);
      $('#ticks').append(line);
    }
  }
  function renderTimer() {
    const t = state.timer;
    const left = remaining();
    const time = Core.formatTime(left);
    const lit = Math.min(60, Math.ceil((left / (state.settings[t.mode] * 60000)) * 60));
    document.documentElement.dataset.phase = t.mode;
    $('#time').textContent = time;
    [...$('#ticks').children].forEach((line, i) => line.classList.toggle('on', i < lit));
    $('#startBtn').textContent = { idle: 'Başlat', running: 'Duraklat', paused: 'Devam et' }[t.status];
    document.title = t.status === 'idle' ? 'focusTime: görev takibi ve Pomodoro' : `${time} ${MODE_NAMES[t.mode]} | focusTime`;
  }
  function renderTimerDetails() {
    const { mode, round } = state.timer;
    const rounds = state.settings.rounds;
    $('#round').textContent = mode === 'focus' ? `${Math.min(round + 1, rounds)}. odak / ${rounds}` : MODE_NAMES[mode];
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    const task = findTask(state.activeId);
    $('#active').replaceChildren(...(task ? ['Üzerinde çalıştığın görev: ', el('strong', { textContent: task.title })] : ['Listeden bir görev seçersen odak süresi ona yazılır.']));
  }
  function taskItem(t, day) {
    const check = el('input', { type: 'checkbox', checked: t.done });
    check.setAttribute('aria-label', `${t.title}: tamamlandı`);
    check.dataset.act = 'toggle';

    const meta = el('div', { className: 'meta' });
    if (t.due) {
      const late = !t.done && t.due < day;
      meta.append(el('span', { className: late ? 'late' : '', textContent: late ? `Gecikti: ${Core.dueLabel(t.due, day)}` : Core.dueLabel(t.due, day) }));
    }
    if (PRIORITY_NAMES[t.priority]) meta.append(el('span', { className: t.priority, textContent: PRIORITY_NAMES[t.priority] }));
    if (t.estimate || t.spent) meta.append(el('span', { textContent: `${t.spent}${t.estimate ? ` / ${t.estimate}` : ''} pomodoro` }));

    const actions = el('div', { className: 'actions' });
    const add = (act, text) => {
      const b = el('button', { type: 'button', textContent: text });
      b.dataset.act = act;
      b.setAttribute('aria-label', `${text}: ${t.title}`);
      actions.append(b);
      return b;
    };
    if (!t.done) {
      const active = t.id === state.activeId;
      add('focus', active ? 'Seçili' : 'Odaklan').setAttribute('aria-pressed', active);
    }
    add('edit', 'Düzenle');
    add('delete', 'Sil');

    const li = el('li', { className: t.done ? 'is-done' : '' }, check, el('div', {}, el('div', { className: 'title', textContent: t.title }), meta), actions);
    li.dataset.id = t.id;
    return li;
  }
  function renderTasks() {
    const day = today();
    const query = $('#search').value;
    const visible = Core.sortTasks(Core.filterTasks(state.tasks, filter, query, day));

    // Liste yeniden çizilirken klavye odağını koru.
    const focused = document.activeElement;
    const focusId = focused?.closest?.('#list li')?.dataset.id;
    const focusAct = focused?.dataset?.act;
    $('#list').replaceChildren(...visible.map((t) => taskItem(t, day)));
    if (focusId) {
      const row = [...$('#list').children].find((li) => li.dataset.id === focusId);
      (row?.querySelector(`[data-act="${focusAct}"]`) || $('#newTitle')).focus({ preventScroll: true });
    }

    $('#empty').hidden = visible.length > 0;
    $('#empty').textContent = query.trim() ? 'Aramana uyan görev yok.' : EMPTY[filter];
    $('#clearDone').hidden = filter !== 'done' || !state.tasks.some((t) => t.done);
    document.querySelectorAll('[data-filter]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.filter === filter);
    });
  }
  function renderStats() {
    const day = today();
    const week = Core.weekStats(state.sessions, day);
    const max = Math.max(60, ...week.map((d) => d.minutes));
    const total = week.reduce((sum, d) => sum + d.minutes, 0);
    const run = Core.streak(state.sessions, day);
    $('#summary').textContent = total ? `${total} dakika odaklandın${run > 1 ? `, ${run} gündür aralıksız` : ''}.` : 'İlk odak süren bitince burada görünür.';
    $('#week').replaceChildren(...week.map((d) => {
      const [y, m, dd] = d.day.split('-').map(Number);
      const date = new Date(y, m - 1, dd);
      const fill = el('div', { className: 'fill' });
      fill.style.height = `${(d.minutes / max) * 100}%`;
      const li = el('li', { className: d.day === day ? 'is-today' : '' },
        el('span', { textContent: d.minutes || '' }), el('div', { className: 'track' }, fill),
        el('span', { textContent: date.toLocaleDateString('tr-TR', { weekday: 'short' }) }));
      li.firstChild.style.minHeight = '1.5em';
      return li;
    }));
  }
  function render() {
    shownDay = today();
    if (state.theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = state.theme;
    $('#themeBtn').textContent = `Tema: ${THEMES[state.theme]}`;
    renderTimer();
    renderTimerDetails();
    renderTasks();
    renderStats();
  }

  // ---------- Olaylar ----------
  function removeTasks(ids, message) {
    const removed = state.tasks.filter((t) => ids.includes(t.id));
    const wasActive = ids.includes(state.activeId) ? state.activeId : null;
    state.tasks = state.tasks.filter((t) => !ids.includes(t.id));
    if (wasActive) state.activeId = null;
    commit();
    toast(message, () => {
      state.tasks.push(...removed);
      if (wasActive && !state.activeId) state.activeId = wasActive;
      commit();
    });
  }

  $('#addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const task = Core.normalizeTask(Object.fromEntries(new FormData(e.target)), newId(), Date.now());
    if (!task) return;
    state.tasks.push(task);
    e.target.reset();
    $('#search').value = '';
    if (filter === 'done' || (filter === 'today' && !(task.due && task.due <= today()))) filter = 'open';
    commit();
    $('#newTitle').focus();
  });

  $('#list').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const task = findTask(e.target.closest('li')?.dataset.id);
    if (!act || !task) return;
    if (act === 'toggle') {
      task.done = !task.done;
      if (task.done && state.activeId === task.id) state.activeId = null;
      commit();
    } else if (act === 'focus') {
      state.activeId = state.activeId === task.id ? null : task.id;
      commit();
    } else if (act === 'delete') {
      removeTasks([task.id], 'Görev silindi.');
    } else if (act === 'edit') {
      editingId = task.id;
      const f = $('#editForm').elements;
      for (const name of ['title', 'priority', 'due']) f[name].value = task[name];
      f.estimate.value = task.estimate || '';
      $('#editDialog').returnValue = '';
      $('#editDialog').showModal();
    }
  });
  $('#editDialog').addEventListener('close', () => {
    const index = state.tasks.findIndex((t) => t.id === editingId);
    if ($('#editDialog').returnValue !== 'save' || index < 0) return;
    const old = state.tasks[index];
    const updated = Core.normalizeTask({ ...old, ...Object.fromEntries(new FormData($('#editForm'))) }, old.id, old.createdAt);
    if (updated) { state.tasks[index] = updated; commit(); }
  });

  document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.filter; renderTasks(); }));
  $('#search').addEventListener('input', renderTasks);
  $('#clearDone').addEventListener('click', () => {
    const ids = state.tasks.filter((t) => t.done).map((t) => t.id);
    removeTasks(ids, `${ids.length} görev silindi.`);
  });
  $('#toast button').addEventListener('click', () => {
    const fn = undo;
    undo = null;
    $('#toast').hidden = true;
    fn?.();
  });

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.mode !== state.timer.mode) setMode(b.dataset.mode); }));
  $('#startBtn').addEventListener('click', start);
  $('#resetBtn').addEventListener('click', () => setMode(state.timer.mode));
  $('#skipBtn').addEventListener('click', skip);
  $('#themeBtn').addEventListener('click', () => {
    const order = Object.keys(THEMES);
    state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
    commit();
  });

  $('#settingsBtn').addEventListener('click', () => {
    const f = $('#settingsForm').elements;
    for (const name of ['focus', 'short', 'long', 'rounds']) f[name].value = state.settings[name];
    for (const name of ['sound', 'notify']) f[name].checked = state.settings[name];
    $('#settingsDialog').returnValue = '';
    $('#settingsDialog').showModal();
  });
  $('#settingsForm').elements.notify.addEventListener('change', async (e) => {
    const box = e.target;
    if (!box.checked) return;
    const permission = 'Notification' in window ? await Notification.requestPermission() : 'denied';
    if (permission !== 'granted') {
      box.checked = false;
      toast('Tarayıcı bildirimlere izin vermiyor. İzni site ayarlarından açabilirsin.');
    }
  });
  $('#settingsDialog').addEventListener('close', () => {
    if ($('#settingsDialog').returnValue !== 'save') return;
    const f = $('#settingsForm').elements;
    const values = { sound: f.sound.checked, notify: f.notify.checked };
    for (const name of ['focus', 'short', 'long', 'rounds']) values[name] = f[name].value;
    const old = state.settings;
    state.settings = Core.normalizeState({ settings: values }).settings;
    const { mode, round, status } = state.timer;
    // Süresi değişen sayaç baştan başlar; diğer ayarlar çalışan sayacı bozmaz.
    if (status === 'idle' || old[mode] !== state.settings[mode]) state.timer = Core.idleTimer(state.settings, mode, round);
    commit();
  });

  $('#exportBtn').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    el('a', { href: url, download: `focustime-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data?.tasks)) throw new Error('tasks yok');
      const previous = state;
      state = Core.normalizeState(data);
      state.timer = Core.idleTimer(state.settings);
      $('#settingsDialog').close('cancel');
      commit();
      toast(`Yedek yüklendi: ${state.tasks.length} görev.`, () => { state = previous; commit(); });
    } catch {
      $('#settingsDialog').close('cancel');
      toast('Bu dosya bir focusTime yedeği değil. Verilerin değişmedi.');
    }
  });

  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { state = load(); render(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  buildDial();
  render();
  tick();
  setInterval(tick, 250);
})();
