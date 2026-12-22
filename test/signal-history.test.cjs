const test = require('node:test');
const assert = require('node:assert/strict');
const { computeLevels, computeSessionLevels, computeIndicators } = require('../indicator-engine');

// Three sessions opening 22:00 UTC (05:00 Vietnam), like XAUUSD on TradingView.
function market() {
  let state = 11;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const start = Date.UTC(2026, 10, 30, 22) / 1000;
  const candles = [];
  const daily = [];
  let price = 3600;
  for (let i = 0; i < 276 * 3; i += 1) {
    const session = Math.floor(i / 276);
    const open = price;
    const close = open + (random() - 0.5) * 6 + Math.sin(i / 25) * 0.9;
    price = close;
    const candle = {
      time: start + session * 86400 + (i % 276) * 300,
      open,
      close,
      high: Math.max(open, close) + random() * 2,
      low: Math.min(open, close) - random() * 2,
      volume: 80 + random() * 80,
    };
    candles.push(candle);
    if (i % 276 === 0) daily.push({ ...candle });
    const day = daily.at(-1);
    day.high = Math.max(day.high, candle.high);
    day.low = Math.min(day.low, candle.low);
    day.close = close;
  }
  return { candles, daily };
}

function markersAt({ candles, daily }, end) {
  const seen = candles.slice(0, end);
  const days = daily.filter((day) => day.time <= seen.at(-1).time);
  const { markers } = computeIndicators(seen, computeLevels(seen, days, '5m', 0), {
    interval: '5m',
    hideDiamondSignals: true,
    rt: { enabled: false },
    trend: { enabled: false },
    levelsAt: computeSessionLevels(seen, days, '5m', 0),
  });
  return markers.filter((marker) => /arrow/.test(marker.kind));
}

const arrowsAt = (data, end) => markersAt(data, end)
  .map((marker) => `${marker.time}|${marker.kind}|${marker.label}|${marker.grade}|${marker.crowded}|${JSON.stringify(marker.takeProfits)}`);

test('arrows keep their distance', () => {
  const data = market();
  const base = markersAt(data, data.candles.length).filter((marker) => !/ADD/.test(marker.label));
  const main = base.filter((marker) => marker.grade === 'A');
  assert.ok(main.length > 1, String(main.length));
  for (let i = 1; i < main.length; i += 1) assert.ok(main[i].index - main[i - 1].index >= 10);
  for (let i = 1; i < main.length; i += 1) {
    const last = main[i - 1];
    const entry = data.candles[last.index].close;
    const side = last.kind === 'buy-arrow' ? 1 : -1;
    assert.ok(data.candles.slice(last.index + 1, main[i].index + 1).some((candle) => {
      const best = side > 0 ? candle.high - entry : entry - candle.low;
      const worst = side > 0 ? entry - candle.low : candle.high - entry;
      return best >= 5 || worst >= 10;
    }), `arrow ${i} came before the last one ran 5`);
    const near = Math.abs(data.candles[main[i].index].close - entry) < 5;
    assert.ok(!near || main[i].time - last.time >= 86400, `arrow ${i} repeats the last entry price`);
  }
  for (const marker of base) {
    const step = marker.kind === 'buy-arrow' ? 1 : -1;
    const moves = marker.takeProfits.map(({ price }) => (price - data.candles[marker.index].close) * step);
    assert.ok(moves[0] >= 4.99 && moves[1] - moves[0] >= 2.98 && moves[2] - moves[1] >= 2.98 && moves[2] <= 20.01, String(moves));
  }
  const drawn = base.filter((marker) => !marker.crowded);
  drawn.forEach((marker, i) => {
    if (i && marker.grade === 'B') assert.ok(marker.index - drawn[i - 1].index >= 10);
  });
});

test('each candle uses the OP of its own session', () => {
  const { candles, daily } = market();
  const levelsAt = computeSessionLevels(candles, daily, '5m', 0);
  for (let session = 0; session < 3; session += 1) {
    // First candle, one after midnight Vietnam, and the last one.
    for (const offset of [0, 240, 275]) {
      assert.ok(Math.abs(levelsAt(session * 276 + offset).op - daily[session].open) < 0.01, `${session}/${offset}`);
    }
  }
  assert.equal(levelsAt(candles.length - 1).op, computeLevels(candles, daily, '5m', 0).op);
});

test('an arrow never appears late, changes or disappears', () => {
  const data = market();
  const first = 480;
  let known = arrowsAt(data, first);
  for (let end = first + 1; end <= data.candles.length; end += 1) {
    const now = arrowsAt(data, end);
    assert.deepEqual(now.slice(0, known.length), known, `changed at candle ${end}`);
    for (const added of now.slice(known.length)) {
      assert.equal(Number(added.split('|')[0]), data.candles[end - 1].time, `late: ${added}`);
    }
    known = now;
  }
  assert.ok(known.length > 3, String(known.length));
});

test('a 3-condition arrow only sits on the 5th candle of its wave', () => {
  const data = market();
  const arrows = markersAt(data, data.candles.length).filter((marker) => marker.setupStart !== undefined);
  assert.ok(arrows.length > 1, String(arrows.length));
  for (const marker of arrows) assert.equal(marker.index - marker.setupStart, 4);
  const waves = arrows.map((marker) => `${marker.kind}|${marker.cycleStart}`);
  assert.equal(new Set(waves).size, waves.length);
});
