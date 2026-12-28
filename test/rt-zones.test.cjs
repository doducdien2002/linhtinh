const test = require('node:test');
const assert = require('node:assert/strict');
const { computeRtZones } = require('../indicator-engine');

// Two trading days of made-up five-minute candles.
function market() {
  let state = 7;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  let price = 3600;
  return Array.from({ length: 576 }, (_, i) => {
    const open = price;
    price = open + (random() - 0.5) * 6 + Math.sin(i / 40) * 0.7;
    return {
      time: Date.UTC(2026, 10, 30, 22) / 1000 + i * 300,
      open,
      close: price,
      high: Math.max(open, price) + random() * 2,
      low: Math.min(open, price) - random() * 2,
    };
  });
}

test('a newer RT zone replaces the shown one; at most one active zone per side', () => {
  const candles = market();
  let replaced = 0;
  let previous;
  for (let end = 30; end <= candles.length; end += 1) {
    // An old saved "fixed" setting is ignored.
    const active = computeRtZones(candles.slice(0, end), { holdMode: 'fixed' }).filter((zone) => zone.status === 'active');
    for (const side of ['sell', 'buy']) assert.ok(active.filter((zone) => zone.side === side).length <= 1);
    const sell = active.find((zone) => zone.side === 'sell');
    if (previous && sell && sell.time !== previous.time && candles[end - 1].high < previous.top) replaced += 1;
    previous = sell;
  }
  assert.ok(replaced > 0);
});

const bar = (time, open, high, low, close) => ({ time: time * 1800, open, high, low, close });
// A wide SELL candle (top 144), then a small one inside it (136-140.5); price
// drops away from both, comes back and breaks only the small one.
const nested = [
  bar(1, 138, 142, 137, 141),
  bar(2, 141, 144, 133, 134),
  bar(3, 134, 135, 130, 131),
  bar(4, 131, 139, 131, 138.5),
  bar(5, 138.5, 140.5, 136, 137),
  bar(6, 130, 131, 122, 123),
];
const sells = (candles, options) => computeRtZones(candles, options).filter((zone) => zone.side === 'sell');
const active = (zones) => zones.filter((zone) => zone.status === 'active').map((zone) => [zone.bottom, zone.top]);

test('a covered zone is hidden, and comes back when only the newer one is broken', () => {
  assert.deepEqual(active(sells(nested)), [[136, 140.5]]);
  assert.deepEqual(active(sells([...nested, bar(7, 123, 143.4, 123, 126)])), [[133, 144]]);
  // Broken together: neither stays, and the hidden one is not drawn faded.
  const both = sells([...nested, bar(7, 123, 145, 123, 126)]);
  assert.deepEqual(active(both), []);
  assert.deepEqual(both.map((zone) => zone.top), [140.5]);
});

test('a forming candle wholly outside shows the zone; back inside, it goes away', () => {
  assert.deepEqual(active(sells(nested.slice(0, 6), { formingLast: true })), [[136, 140.5]]);
  const back = [...nested.slice(0, 5), bar(6, 130, 137, 122, 136.5)];
  assert.deepEqual(active(sells(back, { formingLast: true })), []);
});

test('an overlapping zone of the other side hides the older one until it is broken', () => {
  const candles = [
    bar(1, 110, 111, 104, 105),
    bar(2, 105, 120, 100, 119), // BUY 100-120
    bar(3, 121, 126, 121, 125),
    bar(4, 125, 125, 115, 116), // SELL 115-125
    bar(5, 114, 114.5, 110, 111),
  ];
  const buys = (list) => active(computeRtZones(list).filter((zone) => zone.side === 'buy'));
  assert.deepEqual(buys(candles.slice(0, 3)), [[100, 120]]);
  assert.deepEqual(buys(candles), []);
  assert.deepEqual(buys([...candles, bar(6, 111, 127, 111, 126.5)]), [[100, 120]]);
});

test('of two valid zones on a side, the one nearest to price is drawn', () => {
  const candles = [
    bar(1, 118, 121, 117, 120),
    bar(2, 120, 122, 115, 116), // SELL 115-122, older
    bar(3, 112, 113, 108, 109),
    bar(4, 104, 107, 103, 106),
    bar(5, 106, 108, 104, 105), // SELL 104-108, newer
    bar(6, 101, 102, 99, 100),
  ];
  assert.deepEqual(active(sells(candles)), [[104, 108]]);
  assert.deepEqual(active(sells([...candles, bar(7, 100, 107.9, 100, 107.5)])), [[104, 108]]);
  const wide = candles.map((candle, i) => (i === 4 ? bar(5, 106, 114, 104, 105) : candle));
  assert.deepEqual(active(sells([...wide, bar(7, 100, 113, 100, 112)])), [[115, 122]]);
  assert.deepEqual(active(sells([...wide, bar(7, 100, 113, 100, 106)])), [[104, 114]]);
});
