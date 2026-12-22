const test = require('node:test');
const assert = require('node:assert/strict');
const { computeVolumeProfile, createProfileService, fineFramesFor } = require('../volume-profile');

const bar = (minute, low, high, volume) => ({ time: 300 + minute * 60, open: low, close: high, low, high, volume });
const zone = { time: 300, top: 110, bottom: 100 };
const bars = [bar(-1, 90, 95, 999), bar(0, 100, 110, 10), bar(1, 103, 104, 50), bar(2, 103, 105, 20), bar(5, 120, 130, 999)];

test('POC is the busiest price inside the candle only', () => {
  const profile = computeVolumeProfile(bars, zone, '5m');
  assert.ok(profile.poc >= 103 && profile.poc <= 104, String(profile.poc));
  assert.equal(profile.rows.length, 30);
  assert.equal(Math.max(...profile.rows), 1);
});

test('no profile when small candles are missing or from another feed', () => {
  assert.equal(computeVolumeProfile(bars.slice(0, 3), zone, '5m'), null);
  assert.equal(computeVolumeProfile(bars, { ...zone, top: 112 }, '5m'), null);
  assert.deepEqual(fineFramesFor('1m'), []);
  assert.deepEqual(fineFramesFor('30m'), ['1m', '5m']);
});

test('histories are shared and an older zone falls back to bigger candles', async () => {
  const calls = [];
  const service = createProfileService(async (symbol, frame) => {
    calls.push(frame);
    return frame === '1m' ? [] : [0, 5, 10].map((m) => bar(m, 100, 110, 5));
  });
  const [a, b] = await service('XAUUSD', '15m', [zone, zone]);
  assert.equal(a.frame, '5m');
  assert.deepEqual(a, b);
  assert.deepEqual(calls, ['1m', '5m']);
});

test('a failed history gives no profile instead of an error', async () => {
  const service = createProfileService(async () => { throw new Error('test: offline'); });
  assert.deepEqual(await service('XAUUSD', '5m', [zone]), [null]);
});
