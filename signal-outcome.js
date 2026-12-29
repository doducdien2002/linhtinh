// How a sent signal ends (TP1-5, break-even, SL) and how many pips it made.
// Server only: listed in blockedFileNames of server.js.
const TP_ORDER = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5'];
const TP_MOVES = [5, 10, 15, 20, 30]; // giá from the entry
const INTERVAL_SECONDS = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };

const minuteOf = (ms) => Math.floor(ms / 60000) * 60;

function normalizeTpHits(tpHits) {
  const names = new Set((Array.isArray(tpHits) ? tpHits : []).map((item) => String(item || '').toUpperCase()));
  const missing = TP_ORDER.findIndex((name) => !names.has(name));
  return TP_ORDER.slice(0, missing === -1 ? TP_ORDER.length : missing);
}

// The TPs a signal has: older ones stop at TP3.
function signalTargets(signal) {
  const missing = TP_ORDER.findIndex((name) => !Number.isFinite(parseFloat(signal?.[name.toLowerCase()])));
  return TP_ORDER.slice(0, missing === -1 ? TP_ORDER.length : missing);
}

const isBuySignal = (signal) => signal.isBuy === true || signal.side === 'BUY';

// Start of the first 1-minute candle still to be checked for this signal.
function monitorStart(signal, nowMs = Date.now()) {
  if (Number.isFinite(signal.monitorBar)) return signal.monitorBar;
  // Signals saved before this field existed: go on from their last check.
  const checked = Date.parse(signal.checkedAt || '');
  if (Number.isFinite(checked)) return minuteOf(checked);
  const time = Number(signal.signalTime);
  if (signal.signalTime && Number.isFinite(time)) {
    return (time > 1e12 ? Math.floor(time / 1000) : time) + (INTERVAL_SECONDS[signal.interval] || 300);
  }
  return minuteOf(nowMs);
}

// Walks the signal through 1-minute candles, wicks included. Returns the fields
// to save and the results to announce, in order. The last candle may still be
// forming: it is read again next time, which is safe because
// - a candle that touches both SL and a new TP counts as SL (order unknown);
// - the break-even stop set by TP1 only works from the next candle on.
// `holdStop` (automatic RT orders): the SL stays where it is after TP1. Coming
// back to it ends the signal with SL, and it keeps the TPs it reached. Reaching
// entryFar before TP1 fills both ends of the entry zone: avgEntry is the middle
// and the TPs move with it. They work from the next candle on.
function advanceSignal(signal, bars, nowMs = Date.now()) {
  const isBuy = isBuySignal(signal);
  const entry = Number(signal.entry);
  const far = Number(signal.entryFar ?? signal.entry);
  const targets = signalTargets(signal);
  const tpHits = normalizeTpHits(signal.tpHits);
  const from = monitorStart(signal, nowMs);
  const updates = { monitorBar: from };
  const events = [];
  const levels = Object.fromEntries(targets.map((name) => [name, Number(signal[name.toLowerCase()])]));
  let sl = Number(signal.sl);
  let averaged = Boolean(signal.avgEntry);
  let averagedBar = Number.isFinite(signal.avgBar) ? signal.avgBar : -Infinity;
  let breakEven = signal.breakEvenMoved === true;
  let breakEvenBar = Number.isFinite(signal.breakEvenBar) ? signal.breakEvenBar : -Infinity;

  for (const bar of bars) {
    if (bar.time < from) continue;
    updates.monitorBar = bar.time;
    const worst = isBuy ? bar.low : bar.high;
    const best = isBuy ? bar.high : bar.low;
    const stopWorks = !breakEven || bar.time > breakEvenBar;
    const stopped = stopWorks && (isBuy ? worst <= sl : worst >= sl);
    if (signal.holdStop && !averaged && !tpHits.length && far !== entry && (isBuy ? worst <= far : worst >= far)) {
      // Both entryFar and TP1 in one candle: the order is unknown, not averaged.
      if (stopped || (isBuy ? best < levels.TP1 : best > levels.TP1)) {
        averaged = true;
        averagedBar = bar.time;
        Object.assign(updates, { avgEntry: Math.round((entry + far) * 50) / 100, avgBar: bar.time });
        for (const name of targets) {
          levels[name] = Math.round((levels[name] + updates.avgEntry - entry) * 100) / 100;
          updates[name.toLowerCase()] = levels[name];
        }
      }
    }
    if (stopped) {
      const result = breakEven && Math.abs(sl - entry) < 0.000001 ? 'BE' : 'SL';
      events.push({ result, price: worst });
      Object.assign(updates, { closed: true, closedAt: nowMs, closeResult: result });
      break;
    }
    while (tpHits.length < targets.length && bar.time > averagedBar) {
      const name = targets[tpHits.length];
      const target = levels[name];
      if (!Number.isFinite(target) || (isBuy ? best < target : best > target)) break;
      tpHits.push(name);
      events.push({ result: name, price: best });
      if (name === 'TP1' && !signal.holdStop) {
        updates.originalSl = Number.isFinite(Number(signal.originalSl)) ? Number(signal.originalSl) : sl;
        sl = entry;
        breakEven = true;
        breakEvenBar = bar.time;
        Object.assign(updates, { sl, breakEvenMoved: true, breakEvenBar });
      }
    }
    if (targets.length && tpHits.length >= targets.length) {
      Object.assign(updates, { closed: true, closedAt: nowMs, closeResult: targets.at(-1) });
      break;
    }
  }
  updates.tpHits = tpHits;
  return { updates, events };
}

// A browser sends its own copy of a signal, which can be older than what the
// server already found. Progress only moves forward.
function mergeSignalProgress(saved, incoming, nowMs = Date.now()) {
  if (!saved) return { ...incoming, monitorBar: minuteOf(nowMs) };
  const savedHits = normalizeTpHits(saved.tpHits);
  const incomingHits = normalizeTpHits(incoming.tpHits);
  const merged = { ...incoming };
  if (saved.closed || savedHits.length >= incomingHits.length) {
    for (const key of ['tpHits', 'sl', 'originalSl', 'breakEvenMoved']) {
      if (saved[key] !== undefined) merged[key] = saved[key];
    }
  } else if (!savedHits.length) {
    // The browser saw TP1 first.
    merged.breakEvenBar = minuteOf(nowMs);
  }
  if (saved.closed) {
    for (const key of ['closed', 'closedAt', 'closeResult']) merged[key] = saved[key];
  }
  return merged;
}

// Pips of a signal closed in equal parts, one at each TP, with the stop
// moved to the entry after TP1. 1 giá = 10 pip. Spread is not included.
// While it is still open only the parts already closed count.
function signalResultPips(signal) {
  const direction = isBuySignal(signal) ? 1 : -1;
  const pipsAt = (level) => (Number(level) - Number(signal.entry)) * direction * 10;
  const targets = signalTargets(signal);
  const hits = normalizeTpHits(signal.tpHits).slice(0, targets.length);
  let pips = hits.reduce((sum, name) => sum + pipsAt(signal[name.toLowerCase()]) / targets.length, 0);
  if (signal.closed && signal.closeResult === 'SL') {
    const stop = hits.length ? signal.sl : signal.originalSl ?? signal.sl;
    pips += (pipsAt(stop) * (targets.length - hits.length)) / targets.length;
  }
  return pips;
}

// Entry zone of 4, SL 10-15 (stopMove of the arrow, see indicator-engine.js)
// and the TPs of TP_MOVES from the entry (1 giá = 10 pip).
// The chart gets them with each arrow (marker.trade).
function tradeLevels(entry, isBuy, stopMove = 11) {
  const step = isBuy ? 1 : -1;
  const entryFar = entry - step * 4;
  return {
    entryLow: Math.min(entry, entryFar),
    entryHigh: Math.max(entry, entryFar),
    entryFar,
    sl: entry - step * stopMove,
    ...Object.fromEntries(TP_MOVES.map((move, n) => [`tp${n + 1}`, entry + step * move])),
  };
}

module.exports = { advanceSignal, mergeSignalProgress, monitorStart, normalizeTpHits, signalResultPips, signalTargets, tradeLevels };
