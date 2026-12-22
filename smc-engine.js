// CRAZII SMC: fair value gaps (FVG), order blocks (OB) and structure breaks
// (BOS / CHoCH). Server only: listed in blockedFileNames of server.js.
//
// Definitions follow joshyattridge/smart-money-concepts (MIT). That library
// finds swings with candles on both sides, so it can report a break that was
// not known at the time. Here every item carries `confirmedTime`, the candle
// whose close made it known, and is decided from candles up to that one. An
// item is never moved or relabelled by later candles; it can only end.
const SMC_DEFAULTS = {
  enabled: false,
  showFvg: true,
  showOb: true,
  showStructure: true,
  pivotLength: 5,
  fvgMinAtr: 0.3,
  fvgEnd: 'touch', // 'touch': price comes back to the gap, 'fill': crosses it
  obEnd: 'wick', // 'wick': a wick beyond the block, 'close': a close beyond it
  maxPerSide: 3,
  maxBreaks: 8,
  keepEnded: false,
};

function normalizeSmcOptions(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const number = (key, min, max) => {
    const value = Number(raw[key]);
    return raw[key] !== undefined && raw[key] !== null && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value))
      : SMC_DEFAULTS[key];
  };
  const flag = (key) => (typeof raw[key] === 'boolean' ? raw[key] : SMC_DEFAULTS[key]);
  return {
    enabled: flag('enabled'),
    showFvg: flag('showFvg'),
    showOb: flag('showOb'),
    showStructure: flag('showStructure'),
    pivotLength: Math.round(number('pivotLength', 2, 50)),
    fvgMinAtr: number('fvgMinAtr', 0, 5),
    fvgEnd: raw.fvgEnd === 'fill' ? 'fill' : 'touch',
    obEnd: raw.obEnd === 'close' ? 'close' : 'wick',
    maxPerSide: Math.round(number('maxPerSide', 1, 20)),
    maxBreaks: Math.round(number('maxBreaks', 1, 50)),
    keepEnded: flag('keepEnded'),
  };
}

// First candle after `from` that ends the zone, or -1.
function findEnd(candles, from, ends) {
  for (let j = from + 1; j < candles.length; j += 1) {
    if (ends(candles[j])) return j;
  }
  return -1;
}

function makeZone(candles, { kind, side, top, bottom, index, confirmed, ends }) {
  const end = findEnd(candles, confirmed, ends);
  return {
    kind,
    side,
    top,
    bottom,
    time: candles[index].time,
    confirmedTime: candles[confirmed].time,
    status: end === -1 ? 'active' : 'ended',
    endTime: end === -1 ? null : candles[end].time,
  };
}

// Three candles whose first and third do not overlap. Known at the third close.
function findFvgs(candles, atrValues, opts) {
  const zones = [];
  for (let i = 2; i < candles.length; i += 1) {
    const first = candles[i - 2];
    const middle = candles[i - 1];
    const third = candles[i];
    const buy = first.high < third.low && middle.close > middle.open;
    const sell = first.low > third.high && middle.close < middle.open;
    if (!buy && !sell) continue;
    const top = buy ? third.low : first.low;
    const bottom = buy ? first.high : third.high;
    if (top - bottom < opts.fvgMinAtr * (atrValues[i] || 0)) continue;
    const edge = (opts.fvgEnd === 'fill') === buy ? bottom : top;
    zones.push(makeZone(candles, {
      kind: 'fvg',
      side: buy ? 'buy' : 'sell',
      top,
      bottom,
      index: i - 1,
      confirmed: i,
      ends: buy ? (c) => c.low <= edge : (c) => c.high >= edge,
    }));
  }
  return zones;
}

// The candle the breaking move started from: lowest low (or highest high)
// between the broken swing and the candle that broke it.
function findOrderBlocks(candles, events, opts) {
  const zones = [];
  const seen = new Set();
  for (const event of events) {
    const buy = event.dir > 0;
    let origin = event.index - 1;
    for (let k = event.index - 1; k > event.pivotIndex; k -= 1) {
      if (buy ? candles[k].low < candles[origin].low : candles[k].high > candles[origin].high) origin = k;
    }
    const key = `${origin}:${event.dir}`;
    if (origin < 0 || seen.has(key)) continue;
    seen.add(key);
    const { high: top, low: bottom } = candles[origin];
    const byClose = opts.obEnd === 'close';
    zones.push(makeZone(candles, {
      kind: 'ob',
      side: buy ? 'buy' : 'sell',
      top,
      bottom,
      index: origin,
      confirmed: event.index,
      ends: buy
        ? (c) => (byClose ? c.close : c.low) < bottom
        : (c) => (byClose ? c.close : c.high) > top,
    }));
  }
  return zones;
}

function limitZones(zones, opts) {
  const kept = [];
  for (const kind of ['fvg', 'ob']) {
    for (const side of ['buy', 'sell']) {
      const own = zones.filter((zone) => zone.kind === kind && zone.side === side);
      kept.push(...own.filter((zone) => zone.status === 'active').slice(-opts.maxPerSide));
      if (opts.keepEnded) kept.push(...own.filter((zone) => zone.status === 'ended').slice(-opts.maxPerSide));
    }
  }
  return kept;
}

// `candles` must be closed candles. `structure` is swingStructure() of
// indicator-engine.js for those candles: swings there count only after
// `pivotLength` closed candles on their right, breaks only on a close.
function computeSmc(candles, rawOptions, { atrValues, swingStructure }) {
  const opts = normalizeSmcOptions(rawOptions);
  if (!opts.enabled || !Array.isArray(candles) || candles.length < opts.pivotLength * 2 + 2) return null;
  const needsStructure = opts.showStructure || opts.showOb;
  const events = needsStructure ? swingStructure(candles, opts.pivotLength).events : [];
  const zones = [
    ...(opts.showFvg ? findFvgs(candles, atrValues, opts) : []),
    ...(opts.showOb ? findOrderBlocks(candles, events, opts) : []),
  ];
  const breaks = events.map((event, position) => ({
    // The very first break has no earlier trend to reverse.
    type: event.change && position > 0 ? 'CHoCH' : 'BOS',
    side: event.dir > 0 ? 'buy' : 'sell',
    level: event.level,
    time: candles[event.pivotIndex].time,
    confirmedTime: candles[event.index].time,
  }));
  return {
    zones: limitZones(zones, opts),
    breaks: opts.showStructure ? breaks.slice(-opts.maxBreaks) : [],
  };
}

module.exports = { computeSmc, normalizeSmcOptions };
