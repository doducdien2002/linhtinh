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

function arrowsAt({ candles, daily }, end) {
  const seen = candles.slice(0, end);
  const days = daily.filter((day) => day.time <= seen.at(-1).time);
  const { markers } = computeIndicators(seen, computeLevels(seen, days, '5m', 0), {
    interval: '5m',
    hideDiamondSignals: true,
    rt: { enabled: false },
    trend: { enabled: false },
    levelsAt: computeSessionLevels(seen, days, '5m', 0),
  });
  return markers.filter((marker) => /arrow/.test(marker.kind)).map((marker) => `${marker.time}|${marker.kind}|${marker.label}|${marker.grade}|${marker.stopMove}`);
}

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

test('the SL of every arrow is 10 to 15 away', () => {
  const data = market();
  const stops = arrowsAt(data, data.candles.length).map((arrow) => Number(arrow.split('|')[4]));
  assert.ok(stops.length > 3);
  for (const stop of stops) assert.ok(stop >= 10 && stop <= 15, String(stop));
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
