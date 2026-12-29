const test = require('node:test');
const assert = require('node:assert/strict');
const { createRtJournal } = require('../rt-journal');
const { rebuildOrders } = require('../rt-rebuild');
const { createLocalFirestore } = require('../local-firestore');

const dateKey = (date) => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const at = (hour, minute = 0) => Date.UTC(2026, 11, 29, hour - 7, minute); // Vietnam time
const bar = (ms, open, close) => ({ time: ms / 1000, open, close, high: Math.max(open, close), low: Math.min(open, close), volume: 1 });
const zone = (side, bottom, top) => ({ side, bottom, top, time: 1, status: 'active', retestTime: null });
// Up into the SELL zone, to its TP1, back to the entry (goes on), then down into the BUY zone (TP2 of the SELL).
// The day before has no candles, like a Sunday.
const m1 = [bar(at(-26), 3595, 3595), bar(at(5), 3595, 3595), bar(at(7), 3595, 3595), bar(at(7, 1), 3595, 3603), bar(at(7, 2), 3603, 3593.5), bar(at(7, 3), 3593.5, 3602), bar(at(9), 3602, 3585)];
const h1 = Array.from({ length: 120 }, (_, index) => bar(at(10) - (120 - index) * 3600000, 3595, 3595));
const m30 = Array.from({ length: 120 }, (_, index) => bar(at(5) - (120 - index) * 1800000, 3595, 3595));
// H1 closes over its dashed line at 8:00.
const turnsUp = (candles) => ({ chart: candles.at(-1).time * 1000 + 3600000 >= at(8) ? { trend: 'up', flip: { price: 3560 } } : { trend: 'down', flip: { price: 3620 } } });

async function setup() {
  const db = createLocalFirestore();
  const said = [];
  const journal = createRtJournal({
    requireDb: () => db, ordersName: 'o', countersName: 'c', now: () => at(10), dateKey,
    announce: async (message) => said.push(message.title), onChange: async () => {}, log: (text) => { throw new Error(text); },
  });
  const order = (id, ms, more) => db.collection('o').doc(id).set({
    id, side: 'BUY', isBuy: true, entry: 3570, entryFar: 3570, sl: 3560, originalSl: 3560, tp1: 3580, tpHits: [], closed: true, closeResult: 'SL', openedAt: new Date(ms).toISOString(), ...more,
  });
  const post = (id, more) => db.collection('p').doc(id).set({ id, createdAt: '2026-12-29T01:00:00.000Z', ...more });
  await order('30m:sell:9', at(-10), { number: 1 });
  await order('post_old', at(-9), { number: 2, manual: true });
  await order('post_a', at(8), { number: 6, manual: true, closed: false, pending: true, fillFrom: 'above', fillAt: 3570 });
  await post('rt-30m-sell-9', { kind: 'rt', order: { number: 1 } });
  await post('rtr-30m-sell-9-SL', { kind: 'rt', text: '❌ LỆNH 1 SELL' });
  await post('rtr-summary-2026-12-28', { kind: 'rt', tone: 'summary', text: '📊' });
  await post('post_old', { kind: 'admin', order: { number: 2, manual: true } });
  await post('post_a', { kind: 'admin', text: 'Vào nhẹ', order: { number: 6, manual: true } });
  await post('rtr-post_a-FILL', { kind: 'rt', text: '🔔 LỆNH 6 BUY · khớp 3570.0\nSL' });
  await post('post_note', { kind: 'admin', text: 'Plan hôm nay' });
  await journal.load();
  const all = async (name) => Object.fromEntries((await db.collection(name).get()).docs.map((item) => [item.id, item.data()]));
  const run = (candles, computeTrend = turnsUp) => rebuildOrders({
    db, ordersName: 'o', countersName: 'c', postsName: 'p', backupName: 'b', journal, dateKey, symbol: 'XAUUSD', now: () => at(10),
    computeZones: () => [zone('sell', 3602, 3610), zone('buy', 3580, 3586)], loadCandles: async () => ({ h1, m30, m1, ...candles }), computeTrend,
  });
  return { db, journal, said, all, run };
}

test('old orders go, today is worked out again and numbered with the admin orders', async () => {
  const { journal, said, all, run } = await setup();
  assert.deepEqual(await run(), { day: '2026-12-29', removed: 4, orders: 2, manual: 1 });
  const orders = Object.values(await all('o')).sort((a, b) => a.number - b.number);
  // Up into RT SELL is a SELL, down into RT BUY is a BUY.
  assert.deepEqual(orders.map((item) => [item.number, item.side, item.entry, item.manual, item.tpHits.length]), [
    [1, 'SELL', 3602, false, 2], [2, 'BUY', 3570, true, 0], [3, 'BUY', 3586, false, 0],
  ]);
  const posts = await all('p');
  assert.deepEqual(Object.keys(posts).sort(), ['post_a', 'post_note', 'rt-30m-buy-1', 'rt-30m-sell-1', 'rtr-30m-sell-1-TP1', 'rtr-30m-sell-1-TP2', 'rtr-post_a-FILL']);
  assert.equal(posts.post_a.order.number, 2);
  assert.equal(posts.post_a.text, 'Vào nhẹ');
  assert.match(posts['rtr-post_a-FILL'].text, /^🔔 LỆNH 2 BUY · khớp 3570\.0\nSL/);
  assert.match(posts['rtr-30m-sell-1-TP1'].text, /LỆNH 1 SELL · TP1 \+50 pip/);
  assert.deepEqual(posts['rt-30m-sell-1'].order.tps, [3597, 3592, 3582, 3572]);
  assert.match(posts['rtr-30m-sell-1-TP2'].text, /TP2 \+100 pip/);
  assert.deepEqual([posts['rt-30m-sell-1'].order.tpHits, posts['rt-30m-sell-1'].order.rebuilt], [['TP1', 'TP2'], true]);
  assert.equal(said.length, 0); // nothing to the phones

  // Everything there was is in the backup.
  const backup = Object.values(await all('b'));
  assert.equal(backup.length, 9);
  assert.equal(backup.find((item) => item.from === 'o' && item.id === 'post_a').data.number, 6);

  // The server goes on from there: next number, and the open orders are followed.
  assert.equal(journal.openCount(), 3); // the SELL too: its SL did not move
  assert.equal(journal.waitingFor('BUY').number, 3);
  assert.equal((await journal.add('post_b', { side: 'SELL', entry: 3650, sl: 3660, tps: [3640], manual: true, pending: true, fillFrom: 'below' }, 'XAUUSD')).number, 4);
  journal.tick(3591);
  await journal.idle();
  assert.deepEqual(said, ['✅ LỆNH 3 BUY · TP1 +50 pip']);
});

test('yesterday is worked out too, with its 23:00 summary as things were then', async () => {
  const { db, said, all, run } = await setup();
  // An admin's order: TP1 on that day, TP2 the next morning.
  await db.collection('o').doc('post_b').set({
    id: 'post_b', number: 9, manual: true, side: 'SELL', isBuy: false, entry: 3595, entryFar: 3595, sl: 3595, originalSl: 3620, tp1: 3594, tp2: 3592, tpHits: ['TP1', 'TP2'], breakEvenMoved: true,
    closed: true, closeResult: 'TP2', closedDate: '2026-12-29', openBar: at(-17) / 1000, openedAt: new Date(at(-17)).toISOString(),
  });
  await db.collection('p').doc('post_b').set({ id: 'post_b', kind: 'admin', createdAt: new Date(at(-17)).toISOString(), order: { number: 9, manual: true } });
  const two = [
    m1[0], bar(at(-17), 3595, 3595), bar(at(-17, 1), 3595, 3603), bar(at(-17, 2), 3603, 3593.5), bar(at(-2), 3593.5, 3594),
    bar(at(5), 3594, 3594), bar(at(6, 30), 3594, 3591), ...m1.slice(2),
  ];
  assert.deepEqual(await run({ m1: two }), { day: '2026-12-29', removed: 2, orders: 3, manual: 3 });
  const orders = Object.values(await all('o')).sort((a, b) => a.signalDate.localeCompare(b.signalDate) || a.number - b.number);
  assert.deepEqual(orders.map((item) => [item.signalDate.slice(8), item.number, item.id]), [
    ['28', 1, 'post_b'], ['28', 2, '30m:sell:1'], ['28', 3, 'post_old'], ['29', 1, '30m:sell:1:2'], ['29', 2, 'post_a'], ['29', 3, '30m:buy:1'],
  ]);
  const posts = await all('p');
  assert.equal(posts['rtr-summary-2026-12-28'].text, [
    '📊 TỔNG KẾT LỆNH 28/12', 'Tổng 3 lệnh: 2 thắng, 1 thua', 'Kết quả: -40 pip', '',
    'Lệnh 1 (admin) · SELL · ✅ TP1 (còn chạy) · +10 pip', 'Lệnh 2 (tính lại) · SELL · ✅ TP1 (còn chạy) · +50 pip', 'Lệnh 3 (admin) · BUY · ❌ SL · -100 pip',
  ].join('\n'));
  assert.equal(posts['rtr-summary-2026-12-28'].createdAt, new Date(at(-1)).toISOString());
  assert.match(posts['rtr-30m-sell-1-TP2'].text, /^✅ LỆNH 2 \(28\/12\) SELL · TP2 \+100 pip/); // after the summary
  assert.deepEqual([posts.post_b.order.number, posts.post_old.order.number, posts.post_a.order.number], [1, 3, 2]);
  assert.equal(orders[0].tpHits.length, 2); // the saved order itself did not change
  assert.equal(said.length, 0);
  const before = [await all('o'), await all('p')];
  assert.equal((await run({ m1: two })).removed, 0);
  assert.deepEqual([await all('o'), await all('p')], before);
  await assert.rejects(run({ m1: two.slice(1) }), /Chưa lấy đủ nến/);
});

test('an admin order whose card was deleted goes for good', async () => {
  const { db, journal, all, run } = await setup();
  await db.collection('p').doc('post_a').delete();
  assert.deepEqual(await run(), { day: '2026-12-29', removed: 5, orders: 2, manual: 0 });
  assert.deepEqual(Object.values(await all('o')).map((order) => [order.number, order.manual]).sort(), [[1, false], [2, false]]);
  assert.equal((await all('p'))['rtr-post_a-FILL'], undefined);
  assert.doesNotMatch((await journal.summary('2026-12-29')).body, /admin/);
  assert.ok(Object.values(await all('b')).some((item) => item.id === 'post_a')); // still in the backup
});

test('the other side is sent while an order is still running', async () => {
  const { all, run } = await setup();
  // Straight from the SELL zone down into the BUY zone: TP2, but not TP3 yet.
  await run({ m1: [...m1.slice(0, 4), bar(at(7, 2), 3603, 3591), bar(at(9), 3591, 3585)] });
  const orders = Object.values(await all('o')).filter((order) => !order.manual).sort((a, b) => a.number - b.number);
  assert.deepEqual(orders.map((order) => [order.side, order.tpHits.length, order.closed]), [['SELL', 2, false], ['BUY', 0, false]]);
});

test('a second run gives the same, and without candles nothing is changed', async () => {
  const { all, run } = await setup();
  await run();
  const before = [await all('o'), await all('p')];
  assert.equal((await run()).removed, 0);
  assert.deepEqual([await all('o'), await all('p')], before);
  await assert.rejects(run({ h1: [] }), /Chưa lấy đủ nến/);
  assert.deepEqual([await all('o'), await all('p')], before);
  await assert.rejects(run({ m30: [] }), /Chưa lấy đủ nến/);
  assert.deepEqual([await all('o'), await all('p')], before);
});

test('orders sent meanwhile wait for the new numbers', async () => {
  const { journal, run } = await setup();
  const work = run();
  const added = journal.add('post_c', { side: 'BUY', entry: 3500, sl: 3490, tps: [3510], manual: true, pending: true, fillFrom: 'above' }, 'XAUUSD');
  await assert.rejects(run(), /Đang dựng lại/);
  await work;
  assert.equal((await added).number, 4);
});

test('candles that start in the middle of the day change nothing', async () => {
  const { all, run } = await setup();
  const before = [await all('o'), await all('p')];
  await assert.rejects(run({ m1: m1.slice(2) }), /Chưa lấy đủ nến/);
  assert.deepEqual([await all('o'), await all('p')], before);
});

test('the summary of the day, already sent, is worked out again too', async () => {
  const { db, all, run } = await setup();
  await db.collection('p').doc('rtr-summary-2026-12-29').set({ id: 'rtr-summary-2026-12-29', kind: 'rt', tone: 'summary', text: 'old', createdAt: '2026-12-29T16:00:00.000Z' });
  await run();
  const summary = (await all('p'))['rtr-summary-2026-12-29'];
  assert.match(summary.text, /^📊 TỔNG KẾT LỆNH 29\/12\nTổng 2 lệnh: 1 thắng, 0 thua, 1 đang chạy, 1 chưa khớp/);
  assert.equal(summary.createdAt, '2026-12-29T16:00:00.000Z');
});

test('only orders with the H1 trend of that moment are worked out', async () => {
  const sides = async (way) => {
    const { all, run } = await setup();
    await run({}, () => ({ chart: { trend: way, flip: null } }));
    return Object.values(await all('o')).filter((order) => !order.manual).map((order) => [order.side, order.frame]);
  };
  assert.deepEqual(await sides('up'), [['BUY', 'M30']]);
  assert.deepEqual(await sides('down'), [['SELL', 'M30']]);
  assert.deepEqual(await sides('side'), []);
});

test('the card and the message say it goes with H1', async () => {
  const { all, run } = await setup();
  await run();
  const posts = await all('p');
  assert.equal(posts['rt-30m-sell-1'].order.frame, 'M30');
  assert.match(posts['rt-30m-sell-1'].text, /Thuận H1 đang giảm \(đảo trên 3620\.0\)$/);
  assert.match(posts['rt-30m-buy-1'].text, /Thuận H1 đang tăng \(đảo dưới 3560\.0\)$/);
});
