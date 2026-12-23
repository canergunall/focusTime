const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const task = (o) => C.normalizeTask({ title: 'x', ...o }, o.id || 'a', 1);

test('gün anahtarı yerel saati kullanır, ay ve yıl sınırını geçer', () => {
  assert.equal(C.dayKey(new Date(2026, 0, 1, 0, 5)), '2026-01-01');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2028-03-01', -1), '2028-02-29');
});

test('boş başlık reddedilir, geçersiz alanlar düzeltilir', () => {
  assert.equal(C.normalizeTask({ title: '   ' }, 'a', 1), null);
  const t = task({ priority: 'acil', due: '2026-02-31', estimate: 99 });
  assert.deepEqual([t.priority, t.due, t.estimate], ['normal', '', 20]);
});

test('sıralama: açıklar, yakın tarih, yüksek öncelik', () => {
  const list = [
    task({ id: 'bitti', done: true, due: '2026-01-01' }),
    task({ id: 'tarihsiz', priority: 'high' }),
    task({ id: 'dusuk', due: '2026-01-05', priority: 'low' }),
    task({ id: 'yuksek', due: '2026-01-05', priority: 'high' }),
  ];
  assert.deepEqual(C.sortTasks(list).map((t) => t.id), ['yuksek', 'dusuk', 'tarihsiz', 'bitti']);
});

test('bugün filtresi gecikenleri içerir, tarihsizleri içermez', () => {
  const list = [task({ id: 'gec', due: '2026-01-01' }), task({ id: 'yok' }), task({ id: 'ileri', due: '2026-01-09' })];
  assert.deepEqual(C.filterTasks(list, 'today', '', '2026-01-05').map((t) => t.id), ['gec']);
});

test('arama Türkçe büyük/küçük harfe uyar', () => {
  const list = [task({ title: 'IŞIK faturası' }), task({ title: 'İngilizce' })];
  assert.equal(C.filterTasks(list, 'all', 'ışık', '2026-01-05').length, 1);
  assert.equal(C.filterTasks(list, 'all', 'ingilizce', '2026-01-05').length, 1);
});

test('dördüncü odaktan sonra uzun mola gelir ve tur sıfırlanır', () => {
  assert.deepEqual(C.nextPhase('focus', 0, 4), { mode: 'short', round: 1 });
  assert.deepEqual(C.nextPhase('short', 1, 4), { mode: 'focus', round: 1 });
  assert.deepEqual(C.nextPhase('focus', 3, 4), { mode: 'long', round: 4 });
  assert.deepEqual(C.nextPhase('long', 4, 4), { mode: 'focus', round: 0 });
});

test('süre biçimi', () => {
  assert.equal(C.formatTime(1500000), '25:00');
  assert.equal(C.formatTime(-5), '00:00');
  assert.equal(C.formatTime(180 * 60000), '180:00');
});

test('haftalık toplam ve seri', () => {
  const at = (d) => new Date(2026, 0, d, 12).getTime();
  const s = [{ at: at(4), minutes: 25 }, { at: at(3), minutes: 25 }, { at: at(3), minutes: 10 }, { at: at(1), minutes: 5 }];
  const week = C.weekStats(s, '2026-01-05');
  assert.equal(week.length, 7);
  assert.equal(week[4].minutes, 35);
  assert.equal(C.streak(s, '2026-01-05'), 2);
  assert.equal(C.streak([], '2026-01-05'), 0);
});

test('bozuk veri uygulamayı çökertmez', () => {
  for (const bad of [null, 5, [], { tasks: 'x', sessions: [null], timer: { mode: 'zzz' }, settings: 3 }]) {
    const s = C.normalizeState(bad);
    assert.deepEqual([s.tasks.length, s.sessions.length, s.timer.mode, s.settings.focus], [0, 0, 'focus', 25]);
  }
  const dup = C.normalizeState({ tasks: [{ id: 1, title: 'a' }, { id: 1, title: 'b' }, { title: '' }] });
  assert.equal(dup.tasks.length, 1);
});

test('dışa aktarılan durum aynen geri yüklenir', () => {
  const s = C.normalizeState({ tasks: [{ id: 'a', title: 'x', due: '2026-01-05', estimate: 3 }], activeId: 'a', theme: 'dark' });
  assert.deepEqual(C.normalizeState(JSON.parse(JSON.stringify(s))), s);
});
