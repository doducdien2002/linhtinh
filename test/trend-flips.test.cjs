const test = require('node:test');
const assert = require('node:assert/strict');
const { computeTrendStructure } = require('../indicator-engine');

// A zigzag that climbs, then falls: every frame ends up with a reversal level.
function candles(count, seconds, scale = 1) {
  let price = 3600;
  return Array.from({ length: count }, (_, i) => {
    const open = price;
    price += (Math.sin(i / 6) * 3 + (i < count / 2 ? 0.6 : -0.6)) * scale;
    return { time: 1_760_000_000 - (1_760_000_000 % 86400) + i * seconds, open, close: price, high: Math.max(open, price) + 1, low: Math.min(open, price) - 1 };
  });
}

test('a big chart also gets the reversal levels of H1 and M15, but its table stays the same', () => {
  const chart = candles(300, 14400);
  const given = { '1h': candles(300, 3600, 0.7), '15m': candles(300, 900, 0.4) };
  const alone = computeTrendStructure(chart, '4h', {});
  const full = computeTrendStructure(chart, '4h', {}, given);
  assert.deepEqual(alone.flips.flatMap((group) => group.tfs), ['4h']);
  assert.deepEqual(full.flips.flatMap((group) => group.tfs).sort(), ['15m', '1h', '4h']);
  assert.deepEqual(full.rows, alone.rows);
  assert.deepEqual(full.chart, alone.chart);
});

test('a level shared by frames is one group, biggest frame first', () => {
  const chart = candles(300, 1800);
  const result = computeTrendStructure(chart, '30m', {}, { '1h': chart, '15m': chart });
  const group = result.flips.find((item) => item.tfs.includes('30m'));
  assert.deepEqual(group.tfs.filter((name) => name !== '4h'), ['1h', '30m', '15m']);
});

test('8h, 12h and week charts keep their own frame name', () => {
  for (const interval of ['8h', '12h', '1w']) assert.equal(computeTrendStructure(candles(200, 28800), interval, {}).tf, interval);
});
