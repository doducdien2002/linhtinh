const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanOrder, manualOrderMessage } = require('../manual-orders');
const { createRtJournal } = require('../rt-journal');
const { createLocalFirestore } = require('../local-firestore');

const sell = { side: 'SELL', entry: '3600', sl: '3610', tps: ['3590', '3580,5', ''] };

test('prices are read, checked, and typing mistakes refused', () => {
  assert.deepEqual(cleanOrder(sell, 3585), {
    side: 'SELL', entry: 3600, sl: 3610, tps: [3590, 3580.5], manual: true, pending: true, fillFrom: 'below',
  });
  assert.equal(cleanOrder(sell, 3600.6).pending, false);
  const bad = (change, text) => assert.throws(() => cleanOrder({ ...sell, ...change }, 3585), text);
  bad({ side: 'x' }, /BUY hoặc SELL/);
  bad({ entry: '' }, /Entry chưa đúng/);
  bad({ entry: '3,600' }, /SL|Entry/);
  bad({ sl: '3590' }, /SL phải cao hơn/);
  bad({ side: 'BUY' }, /SL phải thấp hơn/);
  bad({ tps: ['', '', ''] }, /ít nhất TP1/);
  bad({ tps: ['3590', 'abc', '3570'] }, /TP2 chưa đúng/);
  bad({ tps: ['3590', '', '3570'] }, /TP2 chưa đúng/);
  bad({ tps: ['3590', '3595'] }, /TP2 phải thấp hơn TP1/);
  bad({ entry: '360', sl: '370', tps: ['350'] }, /giá hiện tại/);
  bad({ sl: '3910' }, /SL cách Entry quá xa/);
  assert.equal(manualOrderMessage({ ...cleanOrder(sell, 3585), number: 6 }, 'XAUUSD', 'Vào nhẹ').body,
    'Entry: 3600.0 (chờ khớp)\nSL: 3610.0\nTP1: 3590.0 | TP2: 3580.5\nVào nhẹ');
});

function setup() {
  const clock = { ms: Date.UTC(2026, 11, 28, 3, 0, 10) };
  const said = [];
  const changes = [];
  const db = createLocalFirestore();
  const journal = createRtJournal({
    requireDb: () => db, ordersName: 'o', countersName: 'c', now: () => clock.ms,
    dateKey: (date) => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10),
    announce: async (message, id) => said.push([id, message.title]),
    onChange: async (order) => changes.push([order.pending, order.closeResult || '']),
    log: (text) => { throw new Error(text); },
  });
  const bar = (minute, low, high) => ({ time: (Math.floor(Date.UTC(2026, 11, 28, 3) / 60000) + minute) * 60, low, high, close: low });
  return { clock, said, changes, journal, bar };
}
const titles = (said) => said.map((item) => item[1]);

test('nothing counts before price comes to the Entry', async () => {
  const { journal, said, clock } = setup();
  await journal.add('post_a', cleanOrder(sell, 3585), 'XAUUSD');
  for (const value of [3589, 3580, 3570]) journal.tick(value);
  await journal.idle();
  assert.equal(said.length, 0);
  assert.match((await journal.summary('2026-12-28')).body, /^Tổng 0 lệnh: 0 thắng, 0 thua, 1 chưa khớp\nKết quả: 0 pip\n\nLệnh 1 \(admin\) · SELL · ⏳ Chưa khớp/);
  journal.tick(3600);
  clock.ms += 60000;
  journal.tick(3590);
  journal.tick(3580);
  await journal.idle();
  assert.deepEqual(titles(said), ['🔔 LỆNH 1 SELL · khớp 3600.0', '✅ LỆNH 1 SELL · TP1 +100 pip', '🎯 LỆNH 1 SELL · TP2 +195 pip']);
  assert.equal(journal.openCount(), 0);
});

test('candles: the one that fills counts only what came after the Entry', async () => {
  // SELL limit, price from below: the candle's low was before the fill.
  const one = setup();
  await one.journal.add('post_a', cleanOrder(sell, 3585), 'XAUUSD');
  one.journal.check([one.bar(1, 3582, 3590), one.bar(2, 3579, 3601)], true);
  await one.journal.idle();
  assert.deepEqual(titles(one.said), ['🔔 LỆNH 1 SELL · khớp 3600.0']);
  one.journal.check([one.bar(2, 3579, 3601), one.bar(3, 3589, 3600)], true); // read again: nothing new
  await one.journal.idle();
  assert.deepEqual(titles(one.said).slice(1), ['✅ LỆNH 1 SELL · TP1 +100 pip']);
  // Straight through Entry and SL.
  const two = setup();
  await two.journal.add('post_a', cleanOrder(sell, 3585), 'XAUUSD');
  two.journal.check([two.bar(1, 3588, 3611)], true);
  await two.journal.idle();
  assert.deepEqual(titles(two.said), ['🔔 LỆNH 1 SELL · khớp 3600.0', '❌ LỆNH 1 SELL · SL -100 pip']);
});

test('an order that waits can be cancelled, one that runs cannot', async () => {
  const { journal, said, changes } = setup();
  await journal.add('post_a', cleanOrder(sell, 3585), 'XAUUSD');
  assert.equal(await journal.cancel('post_a'), true);
  assert.equal(await journal.cancel('post_a'), false);
  assert.deepEqual(titles(said), ['⚪ LỆNH 1 SELL · đã hủy']);
  assert.deepEqual(changes, [[true, 'CANCEL']]);
  await journal.add('post_b', cleanOrder(sell, 3600), 'XAUUSD');
  assert.equal(await journal.cancel('post_b'), false);
  journal.tick(3610);
  await journal.idle();
  const { body } = await journal.summary('2026-12-28');
  assert.match(body, /^Tổng 1 lệnh: 0 thắng, 1 thua\nKết quả: -100 pip\n\nLệnh 1 \(admin\) · SELL · ⚪ Đã hủy\nLệnh 2 \(admin\) · SELL · ❌ SL · -100 pip/);
});
