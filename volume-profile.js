// CRAZII volume profile of one candle (the RT candle), built from the smaller
// candles inside it. Server only: listed in blockedFileNames of server.js.
//
// Spot gold has no real traded volume: TradingView gives tick volume (number of
// price changes), so the profile and its POC are estimates.
const SECONDS = {
  '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '8h': 28800, '12h': 43200, '1d': 86400,
};
const FINE_FRAMES = ['1m', '5m', '15m', '1h'];
const MIN_BARS = 3;
const ROWS = 30;

// Smaller timeframes a candle can be split into, finest first.
function fineFramesFor(interval) {
  const seconds = SECONDS[interval];
  return seconds ? FINE_FRAMES.filter((name) => SECONDS[name] * MIN_BARS <= seconds) : [];
}

// Each small candle's volume is spread evenly over its own high-low range.
// Returns null when the small candles do not rebuild the zone's high and low
// (history too short, or a chart fed by another data source).
function computeVolumeProfile(bars, { time, top, bottom }, interval) {
  const height = top - bottom;
  if (!(height > 0) || !SECONDS[interval]) return null;
  const inside = bars.filter((bar) => bar.time >= time && bar.time < time + SECONDS[interval]);
  if (inside.length < MIN_BARS) return null;
  const high = Math.max(...inside.map((bar) => bar.high));
  const low = Math.min(...inside.map((bar) => bar.low));
  const tolerance = height * 0.05;
  if (Math.abs(high - top) > tolerance || Math.abs(low - bottom) > tolerance) return null;

  const step = height / ROWS;
  const rows = new Array(ROWS).fill(0);
  const rowOf = (price) => Math.min(ROWS - 1, Math.max(0, Math.floor((price - bottom) / step)));
  for (const bar of inside) {
    const range = bar.high - bar.low;
    if (!(range > 0)) {
      rows[rowOf(bar.close)] += bar.volume;
      continue;
    }
    for (let r = rowOf(bar.low); r <= rowOf(bar.high); r += 1) {
      const from = Math.max(bar.low, bottom + r * step);
      const to = Math.min(bar.high, bottom + (r + 1) * step);
      if (to > from) rows[r] += (bar.volume * (to - from)) / range;
    }
  }
  const max = Math.max(...rows);
  if (!(max > 0)) return null;
  return {
    poc: Math.round((bottom + (rows.indexOf(max) + 0.5) * step) * 100) / 100,
    // Lowest price first, 1 = the busiest row.
    rows: rows.map((value) => Math.round((value / max) * 1000) / 1000),
  };
}

// `fetchHistory(symbol, frame, limit)` returns candles. Histories are reused
// for a minute; a finished profile never changes, so it is kept.
function createProfileService(fetchHistory, { historyTtlMs = 60000, maxProfiles = 2000, now = Date.now } = {}) {
  const histories = new Map();
  const profiles = new Map();

  function history(symbol, frame) {
    const key = `${symbol}|${frame}`;
    const cached = histories.get(key);
    if (cached && now() - cached.at < historyTtlMs) return cached.bars;
    for (const [oldKey, entry] of histories) {
      if (now() - entry.at >= historyTtlMs) histories.delete(oldKey);
    }
    // A failed fetch is kept for the same minute so it is not hammered.
    const bars = Promise.resolve().then(() => fetchHistory(symbol, frame, 5000)).catch((error) => {
      console.warn(`Volume profile history ${key}: ${error.message}`);
      return [];
    });
    histories.set(key, { at: now(), bars });
    return bars;
  }

  async function profileOf(symbol, interval, zone) {
    const key = [symbol, interval, zone.time, zone.top, zone.bottom].join('|');
    if (profiles.has(key)) return profiles.get(key);
    for (const frame of fineFramesFor(interval)) {
      const profile = computeVolumeProfile(await history(symbol, frame), zone, interval);
      if (!profile) continue;
      if (profiles.size >= maxProfiles) profiles.delete(profiles.keys().next().value);
      profiles.set(key, { ...profile, frame });
      return profiles.get(key);
    }
    return null;
  }

  return (symbol, interval, zones) => Promise.all(zones.map((zone) => profileOf(symbol, interval, zone)));
}

module.exports = { computeVolumeProfile, createProfileService, fineFramesFor };
