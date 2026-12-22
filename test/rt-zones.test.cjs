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
