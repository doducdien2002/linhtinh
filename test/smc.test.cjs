// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeLevels, computeIndicators } = require('../indicator-engine');

function randomCandles(count, seed) {
  let state = seed;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  let price = 3600;
  return Array.from({ length: count }, (_, index) => {
    const open = price + (random() - 0.5);
    const close = open + (random() - 0.5) * 8;
    price = close;
    return {
      time: 1700000000 + index * 300,
      open,
      close,
      high: Math.max(open, close) + random() * 2,
      low: Math.min(open, close) - random() * 2,
      volume: 100,
    };
  });
}

const smcOf = (candles, options = {}) => computeIndicators(candles, computeLevels(candles, candles, '5m', 0), {
  interval: '5m',
  rt: { enabled: false },
  trend: { enabled: false },
  hideDiamondSignals: true,
  smc: { enabled: true, keepEnded: true, maxPerSide: 20, maxBreaks: 50, ...options },
}).smc;

const zoneKey = (z) => [z.kind, z.side, z.time, z.confirmedTime, z.top, z.bottom].join('|');
const breakKey = (b) => [b.type, b.side, b.level, b.time, b.confirmedTime].join('|');

test('off unless asked for', () => {
  const candles = randomCandles(60, 1);
  assert.equal(smcOf(candles, { enabled: false }), null);
  assert.equal(computeIndicators(candles, computeLevels(candles, candles, '5m', 0), { interval: '5m' }).smc, null);
});

test('later candles never add, move or relabel a past item', () => {
  const candles = randomCandles(420, 7);
  const zones = new Set();
  const breaks = new Set();
  for (let end = 30; end <= candles.length; end += 1) {
    const now = candles[end - 1].time;
    const smc = smcOf(candles.slice(0, end));
    for (const [items, seen, keyOf] of [[smc.zones, zones, zoneKey], [smc.breaks, breaks, breakKey]]) {
      for (const item of items) {
        assert.ok(item.confirmedTime <= now);
        // On the first pass everything is new; after that only this candle's items are.
        if (end > 30 && item.confirmedTime < now) assert.ok(seen.has(keyOf(item)), `appeared late: ${keyOf(item)}`);
        seen.add(keyOf(item));
      }
    }
  }
  assert.ok(zones.size > 20);
  assert.ok(breaks.size > 5);
});

test('fair value gap: found at the third close, ends when price returns', () => {
  const base = randomCandles(30, 3).map((c) => ({ ...c, open: 100, close: 100, high: 101, low: 99 }));
  const at = (i, open, high, low, close) => { base[i] = { ...base[i], open, high, low, close }; };
  at(20, 100, 110, 100, 109);
  for (let i = 21; i < 30; i += 1) at(i, 109, 111, 107, 109);
  const gap = smcOf(base).zones.find((z) => z.kind === 'fvg');
  assert.deepEqual([gap.side, gap.bottom, gap.top, gap.status], ['buy', 101, 107, 'ended']);
  assert.equal(gap.confirmedTime, base[21].time);
  assert.equal(smcOf(base, { fvgEnd: 'fill' }).zones.find((z) => z.kind === 'fvg').status, 'active');
});
