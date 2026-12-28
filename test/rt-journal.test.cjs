const test = require('node:test');
const assert = require('node:assert/strict');
const { createRtJournal } = require('../rt-journal');
const { createLocalFirestore } = require('../local-firestore');

const SELL = { side: 'SELL', entry: 3630, entryFar: 3638, sl: 3643, tps: [3620, 3610, 3600] };
const BUY = { side: 'BUY', entry: 3600, entryFar: 3595, sl: 3590, tps: [3610, 3620, 3630] };

function setup(start = Date.UTC(2026, 11, 28, 3, 0, 10), db = createLocalFirestore()) {
  const clock = { ms: start };
  const said = [];
  const changes = [];
  const make = () => createRtJournal({
    requireDb: () => db, ordersName: 'o', countersName: 'c', now: () => clock.ms,
    dateKey: (date) => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10),
    announce: async (message, id) => said.push([id, message.title, message.body]),
    onChange: async (order) => changes.push([order.id, order.tpHits.length, order.closeResult || '']),
    log: (text) => { throw new Error(text); },
  });
  return { clock, said, changes, make, journal: make(), minute: () => { clock.ms += 60000; } };
}
const titles = (said) => said.map((item) => item[1]);

test('orders are numbered per day and a zone is never taken twice', async () => {
  const { journal, clock } = setup();
  assert.equal((await journal.add('a', SELL, 'XAUUSD')).number, 1);
  assert.equal((await journal.add('b', BUY, 'XAUUSD')).number, 2);
  assert.equal(await journal.add('a', SELL, 'XAUUSD'), null);
  clock.ms += 86400000;
  assert.equal((await journal.add('c', BUY, 'XAUUSD')).number, 1);
});

test('TP1, TP2, TP3 are announced once each, then the order is over', async () => {
  const { journal, said, minute, changes } = setup();
  await journal.add('a', SELL, 'XAUUSD');
  for (const value of [3629, 3620, 3619, 3620.5]) journal.tick(value);
  minute();
  for (const value of [3610, 3611, 3600, 3650]) journal.tick(value);
  await journal.idle();
  assert.deepEqual(titles(said), [
    '✅ LỆNH 1 SELL · TP1 +100 pip', '✅ LỆNH 1 SELL · TP2 +200 pip', '🎯 LỆNH 1 SELL · TP3 +300 pip',
  ]);
  assert.match(said[0][2], /3630\.0 → 3620\.0\nNhớ dời SL/);
  assert.match(said[2][2], /lệnh xong/);
  assert.deepEqual(changes.at(-1), ['a', 3, 'TP3']);
  assert.equal(journal.openCount(), 0);
});

test('SL is announced, coming back to the entry after TP1 is not', async () => {
  const { journal, said, minute } = setup();
  await journal.add('a', BUY, 'XAUUSD');
  await journal.add('b', SELL, 'XAUUSD');
  journal.tick(3610.2); // BUY TP1, and TP2 of the SELL
  minute();
  journal.tick(3599.9); // BUY back at entry, SELL TP3
  await journal.idle();
  assert.deepEqual(titles(said), [
    '✅ LỆNH 1 BUY · TP1 +100 pip', '✅ LỆNH 2 SELL · TP1 +100 pip',
    '🎯 LỆNH 2 SELL · TP3 +300 pip',
  ]);
  const other = setup();
  await other.journal.add('a', SELL, 'XAUUSD');
  other.journal.tick(3643);
  await other.journal.idle();
  assert.deepEqual(titles(other.said), ['❌ LỆNH 1 SELL · SL -130 pip']);
});

test('candles fill the gaps, but not with prices from before the entry', async () => {
  const { journal, said, clock, minute } = setup();
  await journal.add('a', SELL, 'XAUUSD');
  const openBar = Math.floor(clock.ms / 60000) * 60;
  journal.check([{ time: openBar, high: 3630, low: 3605, close: 3630 }], true);
  await journal.idle();
  assert.equal(said.length, 0);
  minute();
  minute();
  journal.tick(3625); // a tick must not make the candle before it look checked
  journal.check([{ time: openBar + 60, high: 3630, low: 3619, close: 3626 }], true);
  await journal.idle();
  assert.deepEqual(titles(said), ['✅ LỆNH 1 SELL · TP1 +100 pip']);
});

test('a restarted server goes on with the open orders', async () => {
  const { journal, make, said, minute } = setup();
  await journal.add('a', SELL, 'XAUUSD');
  journal.tick(3620);
  await journal.idle();
  const next = make();
  await next.load();
  assert.equal(next.openCount(), 1);
  minute();
  next.tick(3618);
  next.tick(3630);
  await next.idle();
  assert.equal(said.length, 1); // back at the entry: over, but not announced
  assert.equal(next.openCount(), 0);
  assert.match((await next.summary('2026-12-28')).body, /Lệnh 1 · SELL · ✅ TP1 · \+100 pip/);
});

test('day summary: results, total, and orders of the day before that ended', async () => {
  const { journal, clock, minute } = setup();
  assert.equal(await journal.summary('2026-12-28'), null);
  await journal.add('a', SELL, 'XAUUSD');
  journal.tick(3643); // SL -130
  await journal.add('b', BUY, 'XAUUSD');
  journal.tick(3610); // TP1, +100
  await journal.add('c', { ...BUY, entry: 3608, sl: 3595, tps: [3618, 3628, 3638] }, 'XAUUSD');
  const day = await journal.summary('2026-12-28');
  assert.equal(day.title, '📊 TỔNG KẾT LỆNH 28/12');
  assert.equal(day.body, [
    'Tổng 3 lệnh: 1 thắng, 1 thua, 1 đang chạy', 'Kết quả: -30 pip', '',
    'Lệnh 1 · SELL · ❌ SL · -130 pip', 'Lệnh 2 · BUY · ✅ TP1 (còn chạy) · +100 pip', 'Lệnh 3 · BUY · ⏳ Đang chạy', '', 'Tính theo TP cao nhất đã chạm, chưa trừ spread.',
  ].join('\n'));
  // 23:10 in Vietnam: after the summary, so it is part of the next one.
  assert.equal(journal.finishedDay(), '2026-12-27');
  clock.ms = Date.UTC(2026, 11, 28, 16, 10);
  assert.equal(journal.finishedDay(), '2026-12-28');
  minute();
  journal.tick(3638);
  const next = await journal.summary('2026-12-29');
  assert.match(next.body, /^Lệnh hôm trước vừa xong:\nLệnh 2 \(28\/12\) · BUY · ✅ TP3 · \+300 pip\nLệnh 3 \(28\/12\)/);
});

test('orders sent earlier are scored in silence, then followed as usual', async () => {
  const { journal, said, changes, clock } = setup();
  const sent = clock.ms;
  clock.ms += 3 * 3600000;
  assert.equal((await journal.add('a', SELL, 'XAUUSD', sent)).number, 1);
  assert.equal((await journal.add('b', BUY, 'XAUUSD', sent + 60000)).number, 2);
  journal.tick(3500); // before the candles were read: nothing yet
  const at = (n) => (Math.floor(sent / 60000) + n) * 60;
  const bars = [{ time: at(2), high: 3625, low: 3612, close: 3612 }, { time: at(3), high: 3615, low: 3589, close: 3595 }];
  journal.check(bars, false);
  assert.equal(journal.isQuiet(), true);
  journal.check([{ ...bars[0], low: 3619 }, { ...bars[1], high: 3625, low: 3621 }], true);
  await journal.idle();
  assert.equal(journal.isQuiet(), false);
  assert.equal(said.length, 0);
  assert.deepEqual(changes.map((item) => item[0]), ['a', 'b']);
  journal.tick(3610);
  await journal.idle();
  assert.deepEqual(titles(said), ['✅ LỆNH 1 SELL · TP2 +200 pip']);
  assert.match((await journal.summary('2026-12-28')).body, /Lệnh 1 · SELL · ✅ TP2 .*\nLệnh 2 · BUY · ✅ TP2/);
});

test('an order before TP1 or SL holds back others of its side', async () => {
  const { journal, minute } = setup();
  assert.equal(journal.waitingFor('SELL'), undefined);
  await journal.add('a', SELL, 'XAUUSD');
  assert.equal(journal.waitingFor('SELL').number, 1);
  assert.equal(journal.waitingFor('BUY'), undefined);
  journal.tick(3620); // TP1
  assert.equal(journal.waitingFor('SELL'), undefined);
  minute();
  await journal.add('b', BUY, 'XAUUSD');
  journal.tick(3590); // SL
  assert.equal(journal.waitingFor('BUY'), undefined);
  await journal.add('post_c', { ...SELL, manual: true }, 'XAUUSD');
  assert.equal(journal.waitingFor('SELL'), undefined);
  await journal.idle();
});

test('no automatic orders between 23:00 and 6:00 Vietnam time', () => {
  const at = (hour, minute) => setup(Date.UTC(2026, 11, 28, hour - 7, minute)).journal.isResting();
  assert.deepEqual([at(22, 59), at(23, 0), at(23, 59), at(24, 0), at(29, 59), at(30, 0), at(12, 0)], [false, true, true, true, true, false, false]);
});

test('6:00 starts at number 1, whatever was sent in the night', async () => {
  const { journal, clock } = setup(Date.UTC(2026, 11, 29, 3)); // 29/12, 10:00
  await journal.add('a', SELL, 'XAUUSD');
  clock.ms = Date.UTC(2026, 11, 29, 16); // 23:00
  assert.equal((await journal.add('b', { ...BUY, manual: true }, 'XAUUSD')).number, 2);
  clock.ms = Date.UTC(2026, 11, 29, 22, 59); // 5:59
  assert.equal((await journal.add('c', { ...BUY, manual: true }, 'XAUUSD')).number, 3);
  journal.tick(3590);
  clock.ms = Date.UTC(2026, 11, 29, 23); // 6:00
  assert.equal((await journal.add('d', SELL, 'XAUUSD')).number, 1);
  const { body } = await journal.summary('2026-12-30');
  assert.match(body, /^Tổng 1 lệnh: 0 thắng, 0 thua, 1 đang chạy/);
  assert.match(body, /Lệnh hôm trước vừa xong:\nLệnh 1 \(29\/12\) · SELL · ✅ TP3.*\nLệnh 2 \(29\/12\) \(admin\).*\nLệnh 3 \(29\/12\) \(admin\)/);
});

test('orders numbered for 29/12 in the evening of the 28th do not take its numbers', async () => {
  const db = createLocalFirestore();
  const { journal, clock } = setup(Date.UTC(2026, 11, 28, 16, 1), db); // 23:01
  // As the version before saved it.
  await journal.add('a', BUY, 'XAUUSD');
  await db.collection('o').doc('a').set({ signalDate: '2026-12-29', number: 1 }, { merge: true });
  await db.collection('c').doc('rtOrderNumber_2026-12-29').set({ lastNumber: 2 });
  clock.ms = Date.UTC(2026, 11, 28, 23, 1); // 6:01
  journal.tick(3590);
  await journal.idle();
  assert.equal((await journal.add('b', SELL, 'XAUUSD')).number, 1);
  const { body } = await journal.summary('2026-12-29');
  assert.match(body, /^Tổng 1 lệnh/);
  assert.match(body, /vừa xong:\nLệnh 1 \(28\/12\) · BUY · ❌ SL/);
});
