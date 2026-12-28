const test = require('node:test');
const assert = require('node:assert/strict');
const { computeRtZones } = require('../indicator-engine');
const { createRtWatcher, rtOrder, rtBlockingZone, rtOrderMessage } = require('../rt-alerts');

const T0 = 1800000000 - (1800000000 % 1800);
const bar = (i, open, high, low, close) => ({ time: T0 + i * 1800, open, high, low, close, volume: 1 });
// Green candle, red RT candle 100-110, then price leaves below it.
const base = [bar(0, 100, 106, 99, 105), bar(1, 108, 110, 100, 101), bar(2, 98, 99, 90, 92)];
const at = (i, extra = 60) => T0 + i * 1800 + extra;

function watcher() {
  const hits = [];
  return { hits, w: createRtWatcher({ computeZones: computeRtZones, onTouch: (zone, price) => hits.push([zone.id, price]) }) };
}

test('announces a zone once, when the live price reaches its near edge', () => {
  const { w, hits } = watcher();
  w.update('30m', [...base, bar(3, 92, 95, 91, 94)], at(3));
  assert.equal(w.watching().length, 1);
  w.tick(99.9);
  assert.equal(hits.length, 0);
  w.tick(100);
  w.tick(103);
  w.update('30m', [...base, bar(3, 92, 103, 91, 98)], at(3, 120));
  w.tick(101);
  assert.deepEqual(hits, [[`30m:sell:${T0 + 1800}`, 100]]);
});

test('finds the touch in the candles when the live feed is down', () => {
  const { w, hits } = watcher();
  w.update('30m', [...base, bar(3, 92, 102, 91, 101)], at(3));
  assert.equal(hits.length, 1);
});

test('stays quiet for a zone touched long ago that price has not left by 10 giá', () => {
  const { w, hits } = watcher();
  const later = [...base, bar(3, 92, 102, 91, 93), bar(4, 93, 95, 91, 92), bar(5, 92, 94, 91, 93)];
  w.update('30m', later, at(5));
  w.tick(104);
  assert.equal(hits.length, 0);
});

test('BUY zones fire when price comes down to the top edge', () => {
  const { w, hits } = watcher();
  const buy = [bar(0, 105, 106, 99, 100), bar(1, 101, 110, 100, 109), bar(2, 112, 120, 111, 118), bar(3, 118, 119, 115, 116)];
  w.update('30m', buy, at(3));
  w.tick(111);
  assert.equal(hits.length, 0);
  w.tick(110);
  assert.equal(hits.length, 1);
  assert.match(hits[0][0], /:buy:/);
});

test('SELL order: entry at the near edge, SL behind the zone, TP 10/20/30', () => {
  const order = rtOrder({ side: 'sell', bottom: 3630, top: 3641 }, 3630.4);
  assert.deepEqual(order, { side: 'SELL', entry: 3630, entryFar: 3638, sl: 3643, tps: [3620, 3610, 3600] });
  assert.deepEqual(rtOrderMessage(order, 'XAUUSD', 3), {
    title: '🔴 LỆNH 3 · SELL XAUUSD · RT M30',
    body: 'Entry: 3630.0 - 3638.0 (ô M30)\nSL: 3643.0\nTP1: 3620.0 | TP2: 3610.0 | TP3: 3600.0\n👉 M5 đóng nến đỏ thì vào SELL',
  });
});

test('BUY order: SL stays within 10-15 giá for thin and thick zones', () => {
  assert.equal(rtOrder({ side: 'buy', bottom: 3597, top: 3600 }, 3600).sl, 3590);
  assert.equal(rtOrder({ side: 'buy', bottom: 3570, top: 3600 }, 3600).sl, 3585);
});

test('a price jump: enter at the live price, or not at all past the zone', () => {
  assert.equal(rtOrder({ side: 'buy', bottom: 3580, top: 3600 }, 3595).entry, 3595);
  assert.equal(rtOrder({ side: 'buy', bottom: 3590, top: 3600 }, 3589), null);
  assert.equal(rtOrder({ side: 'sell', bottom: 3590, top: 3600 }, 3601), null);
});

test('no order when a drawn zone of the other side is before TP1', () => {
  // 28/12 23:01: BUY 3596.2 right under the SELL zone 3596.93-3603.47.
  const buy = rtOrder({ side: 'buy', bottom: 3588.56, top: 3596.23 }, 3596.23);
  const above = { side: 'sell', status: 'active', bottom: 3596.93, top: 3603.47 };
  assert.equal(rtBlockingZone(buy, [above]), above);
  assert.equal(rtBlockingZone(buy, [{ ...above, status: 'expired' }]), undefined);
  assert.equal(rtBlockingZone(buy, [{ ...above, bottom: 3606.5, top: 3612 }]), undefined); // past TP1
  assert.equal(rtBlockingZone(buy, [{ ...above, bottom: 3580, top: 3590 }]), undefined); // behind the entry
  assert.equal(rtBlockingZone(buy, [{ ...above, side: 'buy' }]), undefined);
  const sell = rtOrder({ side: 'sell', bottom: 3630, top: 3641 }, 3630);
  assert.ok(rtBlockingZone(sell, [{ side: 'buy', status: 'active', bottom: 3615, top: 3622 }]));
  assert.equal(rtBlockingZone(sell, [{ side: 'buy', status: 'active', bottom: 3610, top: 3619 }]), undefined);
});

test('a touch comes with every drawn zone, already touched ones too', () => {
  const seen = [];
  const zone = { status: 'active', retestTime: null, bottom: 100, top: 110, side: 'sell', time: T0 };
  const touched = { ...zone, side: 'buy', retestTime: T0, bottom: 80, top: 95 };
  const w = createRtWatcher({ computeZones: () => [touched, zone], onTouch: (hit, price, drawn) => seen.push([hit.side, drawn]) });
  w.update('30m', [bar(9, 97, 98, 96, 97)], at(9));
  w.tick(100);
  assert.deepEqual(seen, [['sell', [touched, zone]]]);
});

test('a second touch after price moved 10 giá away gives a second order, a third none', () => {
  const seen = [];
  const w = createRtWatcher({ computeZones: computeRtZones, onTouch: (zone) => seen.push([zone.id, zone.touch]) });
  w.update('30m', [...base, bar(3, 92, 95, 91, 94)], at(3));
  for (const price of [100, 91, 100]) w.tick(price); // 9 giá away: not enough
  assert.equal(seen.length, 1);
  for (const price of [90, 99, 100, 104, 85, 101]) w.tick(price);
  const id = `30m:sell:${T0 + 1800}`;
  assert.deepEqual(seen, [[id, 1], [`${id}:2`, 2]]);
  w.update('30m', [...base, bar(3, 92, 104, 85, 101)], at(3, 120));
  w.tick(101);
  assert.equal(seen.length, 2);
  assert.match(rtOrderMessage(rtOrder({ side: 'sell', bottom: 3630, top: 3641 }, 3630), 'XAUUSD', 4, 2).title, /LỆNH 4 · SELL XAUUSD · RT M30 · lần 2$/);
});

test('a zone price broke through gives no second order', () => {
  const { w, hits } = watcher();
  w.update('30m', [...base, bar(3, 92, 95, 91, 94)], at(3));
  w.tick(100);
  w.tick(88);
  w.update('30m', [...base, bar(3, 92, 112, 88, 111), bar(4, 111, 112, 88, 89)], at(4));
  w.tick(101);
  assert.equal(hits.length, 1);
});

test('after a restart the touches so far are read from the candles', () => {
  const once = [...base, bar(3, 92, 102, 91, 93), bar(4, 93, 95, 88, 90)];
  const first = watcher();
  first.w.update('30m', [...once, bar(5, 90, 94, 90, 93)], at(5));
  assert.equal(first.hits.length, 0);
  first.w.tick(100);
  assert.deepEqual(first.hits, [[`30m:sell:${T0 + 1800}:2`, 100]]);
  const second = watcher();
  second.w.update('30m', [...once, bar(5, 90, 101, 89, 90), bar(6, 90, 92, 85, 91)], at(6));
  second.w.tick(100);
  assert.equal(second.hits.length, 0);
});
