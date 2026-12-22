const test = require('node:test');
const assert = require('node:assert/strict');
const { computeRtZones } = require('../indicator-engine');

// Four trading days (from 22:00 UTC) of made-up five-minute candles.
function market() {
  let state = 7;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  let price = 3600;
  return Array.from({ length: 288 * 4 }, (_, i) => {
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

const day = (time) => Math.floor((time + 7200) / 86400);
const live = (candles, options) => Object.fromEntries(computeRtZones(candles, options)
  .filter((zone) => zone.status === 'active').map((zone) => [zone.side, zone]));

{
  const holdMode = 'fixed';
  test('a fixed zone only changes when it is broken or the day changes', () => {
    const candles = market();
    const previous = {};
    let changes = 0;
    for (let end = 30; end <= candles.length; end += 1) {
      const now = live(candles.slice(0, end), { holdMode });
      const last = candles[end - 1];
      const newDay = day(last.time) !== day(candles[end - 2].time);
      if (now.sell && now.buy) {
        assert.ok(now.sell.bottom >= now.buy.top || now.sell.top <= now.buy.bottom, 'the two zones overlap');
      }
      for (const side of ['sell', 'buy']) {
        const old = previous[side];
        if (old && (now[side]?.time !== old.time)) {
          const broken = side === 'sell' ? last.high > old.top - 0.01 : last.low < old.bottom + 0.01;
          assert.ok(broken || newDay, `${side} zone changed at candle ${end} without a reason`);
          changes += 1;
        } else if (old) {
          assert.equal(now[side].top, old.top);
          assert.equal(now[side].bottom, old.bottom);
        }
        previous[side] = now[side];
      }
    }
    assert.ok(changes > 3);
  });
}

test('the fixed zone does not depend on how much history the chart loaded', () => {
  const candles = market();
  for (let end = 700; end <= candles.length; end += 3) {
    const long = live(candles.slice(0, end), {});
    const short = live(candles.slice(end - 650, end), {});
    for (const side of ['sell', 'buy']) assert.equal(short[side]?.time, long[side]?.time);
  }
});

test('newest mode still replaces a zone before it is broken', () => {
  const candles = market();
  let replaced = 0;
  let previous;
  for (let end = 30; end <= 300; end += 1) {
    const { sell } = live(candles.slice(0, end), { holdMode: 'newest' });
    if (previous && sell && sell.time !== previous.time && candles[end - 1].high < previous.top) replaced += 1;
    previous = sell;
  }
  assert.ok(replaced > 0);
});
