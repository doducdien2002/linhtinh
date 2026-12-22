const { computeSmc } = require('./smc-engine');

const COLORS = {
  background: '#111722',
  text: '#d1d4dc',
  grid: '#283142',
  border: '#2f3a4c',
  candleUp: '#089981',
  candleDown: '#f23645',
  lime: '#7fff00',
  yellow: '#ffff00',
  gold: '#daa520',
  magenta: '#ff1493',
  blue: '#148cff',
  cyan: '#00f0ff',
  kcb: '#c8f3ff',
  mlp: '#fff6a6',
  boysBuy: '#089981',
  boysSell: '#f23645',
  blinkGreen: '#00b300',
  markerAdd: '#ffd199',
};

const CRAZII_LEVEL_RATIOS = {
  pivot1: -0.47,
  ma30Fallback: -0.6208,
  mlp: 0.3622,
  kcb01: -4.25,
  kcb02: -5.11855357,
  pivot2: 1.2286,
  kcb03: -7.13861742,
};

const ADD_SIGNAL_TP_MIN_MOVE = 5;
const ADD_SIGNAL_TP_MAX_MOVE = 10;
const TRADE_SL_MOVE = 10;
const TRADE_TP_MAX_MOVE = 15;
const BEARISHNESS_SCALE = { min: -420, max: 20, extreme: -300 };
let hideDiamondSignals = false;
let hideProbabilitySignals = false;
let hideAddSignals = false;

function formatPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '--';
  if (number >= 1000) return number.toFixed(2);
  if (number >= 10) return number.toFixed(3);
  return number.toFixed(5);
}

function sma(values, length, index, key = null) {
  const start = Math.max(0, index - length + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= index; i += 1) {
    const value = key ? values[i][key] : values[i];
    if (Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count ? sum / count : 0;
}

function ema(values, length) {
  const k = 2 / (length + 1);
  const out = [];
  let prev = values[0] || 0;
  for (let i = 0; i < values.length; i += 1) {
    prev = i === 0 ? values[i] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function average(values) {
  const clean = values.filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
}

function lerp(previous, current, weight) {
  return previous * (1 - weight) + current * weight;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function candleSide(candle) {
  return candle.close >= candle.open ? 'buy' : 'sell';
}

function quantizePrice(value) {
  if (!Number.isFinite(value)) return value;
  if (value >= 1000) return Number(value.toFixed(2));
  if (value >= 10) return Number(value.toFixed(3));
  return Number(value.toFixed(5));
}

function computeTrendPhases(candles) {
  if (!candles.length) return [];
  const atrValues = atr(candles, 14);
  const closes = candles.map((item) => item.close);
  const fast = ema(closes, 5);
  const slow = ema(closes, 13);
  let side = candles[0].close >= candles[0].open ? 'buy' : 'sell';

  return candles.map((candle, index) => {
    const atrNow = Math.max(atrValues[index], Number.EPSILON);
    const prevFast = fast[index - 1] ?? fast[index];
    const trend = (fast[index] - slow[index]) / atrNow;
    const slope = (fast[index] - prevFast) / atrNow;
    const position = (candle.close - slow[index]) / atrNow;
    const bodyBias = ((candle.close - candle.open) / atrNow) * 0.2;
    const score = trend * 1.15 + slope * 2.8 + position * 0.35 + bodyBias;
    if (score > 0.1) side = 'buy';
    if (score < -0.1) side = 'sell';
    return { side, score, color: side === 'buy' ? COLORS.candleUp : COLORS.candleDown };
  });
}

function computeBoysSide(candles, index, context) {
  const { atrValues, emaFast, emaSlow, emaTrigger, previousSide } = context;
  const candle = candles[index];
  const previous = candles[index - 1] || candle;
  const atrNow = Math.max(atrValues[index], Number.EPSILON);
  const prevTrigger = emaTrigger[index - 1] ?? emaTrigger[index];
  const prevClose = previous.close ?? candle.open;
  const body = (candle.close - candle.open) / atrNow;
  const closeMove = (candle.close - prevClose) / atrNow;
  const triggerSlope = (emaTrigger[index] - prevTrigger) / atrNow;
  const trend = (emaFast[index] - emaSlow[index]) / atrNow;
  const closeVsTrigger = (candle.close - emaTrigger[index]) / atrNow;
  const pressure = closeMove * 1.35 + triggerSlope * 2.2 + trend * 0.95 + closeVsTrigger * 0.65 + body * 0.35;
  if (pressure > 0.18) return 'buy';
  if (pressure < -0.18) return 'sell';
  return previousSide;
}

function trueRange(candle, prevClose) {
  if (!prevClose) return candle.high - candle.low;
  return Math.max(candle.high - candle.low, Math.abs(candle.high - prevClose), Math.abs(candle.low - prevClose));
}

function atr(candles, length) {
  return candles.map((candle, index) => {
    const trValues = [];
    for (let i = Math.max(0, index - length + 1); i <= index; i += 1) {
      trValues.push(trueRange(candles[i], i > 0 ? candles[i - 1].close : null));
    }
    return trValues.reduce((sum, value) => sum + value, 0) / trValues.length;
  });
}

function localDayKey(timestampSeconds) {
  const date = new Date(timestampSeconds * 1000);
  const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 10);
}


function resolveOpOffset(rawOp, offset = 0) {
  const value = Number(offset);
  if (!Number.isFinite(value)) return 0;
  return Math.abs(value) >= 100 && Number.isFinite(rawOp) ? value - rawOp : value;
}

function computeLevels(candles, dailyCandles, interval = '5m', opOffset = 0) {
  const last = candles.at(-1);
  const chartInterval = String(interval || '5m');
  const day = localDayKey(last.time);
  const firstOfDay = candles.find((item) => localDayKey(item.time) === day) || candles[0];
  const currentDaily = dailyCandles.find((item) => localDayKey(item.time) === day) || dailyCandles.at(-1);
  const rawOp = quantizePrice(currentDaily?.open || firstOfDay.open);
  const resolvedOpOffset = resolveOpOffset(rawOp, opOffset);
  const op = quantizePrice(rawOp + resolvedOpOffset);
  return { ...levelsFromOp(op, dailyCandles, chartInterval), price: last.close };
}

function levelsFromOp(op, dailyCandles, interval) {
  const ktrStep = op * 0.004;
  const ratioLevel = (ratio) => quantizePrice(op + ktrStep * ratio);
  const dailyCloses = dailyCandles.map((item) => item.close).filter(Number.isFinite);
  const ma200 = dailyCloses.length >= 200
    ? quantizePrice(average(dailyCloses.slice(-200)))
    : null;

  return {
    interval,
    op,
    ktrStep,
    ktrPlus1: ratioLevel(1),
    ktrPlus2: ratioLevel(2),
    ktrPlus3: ratioLevel(3),
    ktrMinus1: ratioLevel(-1),
    ktrMinus2: ratioLevel(-2),
    ktrMinus3: ratioLevel(-3),
    pivot1: ratioLevel(CRAZII_LEVEL_RATIOS.pivot1),
    pivot2: ratioLevel(CRAZII_LEVEL_RATIOS.pivot2),
    mlp: ratioLevel(CRAZII_LEVEL_RATIOS.mlp),
    kcb01: ratioLevel(CRAZII_LEVEL_RATIOS.kcb01),
    kcb02: ratioLevel(CRAZII_LEVEL_RATIOS.kcb02),
    kcb03: ratioLevel(CRAZII_LEVEL_RATIOS.kcb03),
    ma30: ratioLevel(CRAZII_LEVEL_RATIOS.ma30Fallback),
    ma200,
  };
}

// Levels each candle had in its own session, as (index) => levels. Signals must
// use these: with today's OP on older candles, past arrows moved every day and
// no longer matched the signals that were sent.
function computeSessionLevels(candles, dailyCandles, interval = '5m', opOffset = 0) {
  const today = computeLevels(candles, dailyCandles, interval, opOffset);
  const lastTime = candles.at(-1).time;
  const daily = [...dailyCandles].sort((a, b) => a.time - b.time);
  const latest = daily.at(-1);
  const rawToday = computeLevels(candles, dailyCandles, interval, 0).op;
  const offset = today.op - rawToday;
  // Some feeds stamp a daily candle later than its session opens.
  const stampedLate = Boolean(latest) && latest.time > lastTime;
  const bySession = new Map();
  const result = [];
  let cursor = -1;
  for (const candle of candles) {
    while (cursor + 1 < daily.length && daily[cursor + 1].time <= candle.time) cursor += 1;
    const isToday = stampedLate
      ? localDayKey(candle.time) === localDayKey(latest.time)
      : cursor === daily.length - 1;
    const day = localDayKey(candle.time);
    const key = isToday ? 'today' : cursor >= 0 ? cursor : day;
    if (!bySession.has(key)) {
      const open = cursor >= 0 && daily[cursor].open ? daily[cursor].open : candle.open;
      bySession.set(key, isToday
        ? today
        : levelsFromOp(quantizePrice(quantizePrice(open) + offset), daily.slice(0, Math.max(cursor, 0)), String(interval || '5m')));
    }
    result.push(bySession.get(key));
  }
  return (index) => result[index];
}

// Tables built from the levels, once per session: (index) => table.
function perSession(levelsAt, build) {
  const tables = new Map();
  return (index) => {
    const levels = levelsAt(index);
    if (!tables.has(levels)) tables.set(levels, build(levels));
    return tables.get(levels);
  };
}

function isSwingLow(candles, index, leftBars = 2, rightBars = 2) {
  const low = candles[index]?.low;
  if (!Number.isFinite(low)) return false;

  for (let offset = 1; offset <= leftBars; offset += 1) {
    if (low > candles[index - offset]?.low) return false;
  }
  for (let offset = 1; offset <= rightBars; offset += 1) {
    if (low > candles[index + offset]?.low) return false;
  }
  return true;
}

function isSwingHigh(candles, index, leftBars = 2, rightBars = 2) {
  const high = candles[index]?.high;
  if (!Number.isFinite(high)) return false;

  for (let offset = 1; offset <= leftBars; offset += 1) {
    if (high < candles[index - offset]?.high) return false;
  }
  for (let offset = 1; offset <= rightBars; offset += 1) {
    if (high < candles[index + offset]?.high) return false;
  }
  return true;
}

function computeDiamondMarkers(candles, levels, context) {
  const { atrValues, emaFast, emaSlow, ksi, bullishness, trendPhases, levelsAt } = context;
  const sessionLevelValues = perSession(levelsAt, confluenceLevelValues);
  const nearestLevelDistance = (price, index) => nearestConfluenceLevelDistance(price, sessionLevelValues(index));

  const lookahead = levels.interval === '1d' ? 5 : 4;
  const minGapSameKind = levels.interval === '1d' ? 8 : 10;
  const minGapAny = levels.interval === '1d' ? 2 : 3;
  const candidates = [];

  for (let i = 5; i < candles.length - lookahead; i += 1) {
    const candle = candles[i];
    const atrNow = Math.max(atrValues[i], Number.EPSILON);
    const left = candles.slice(i - 5, i);
    const right = candles.slice(i + 1, i + 1 + lookahead);
    const neighborhood = [...left, ...right];
    const previousClose = candles[i - 5].close;
    const nextHigh = Math.max(...right.map((item) => item.high));
    const nextLow = Math.min(...right.map((item) => item.low));
    const nextCloseHigh = Math.max(...right.map((item) => item.close));
    const nextCloseLow = Math.min(...right.map((item) => item.close));
    const localLow = Math.min(...neighborhood.map((item) => item.low));
    const localHigh = Math.max(...neighborhood.map((item) => item.high));
    const levelLowDistance = nearestLevelDistance(candle.low, i) / atrNow;
    const levelHighDistance = nearestLevelDistance(candle.high, i) / atrNow;
    const levelLowScore = levelLowDistance <= 0.55 ? 0.72 : levelLowDistance <= 1.1 ? 0.42 : levelLowDistance <= 1.8 ? 0.18 : 0;
    const levelHighScore = levelHighDistance <= 0.55 ? 0.72 : levelHighDistance <= 1.1 ? 0.42 : levelHighDistance <= 1.8 ? 0.18 : 0;
    const lowProminence = (localLow - candle.low) / atrNow;
    const highProminence = (candle.high - localHigh) / atrNow;
    const lowerWick = (Math.min(candle.open, candle.close) - candle.low) / atrNow;
    const upperWick = (candle.high - Math.max(candle.open, candle.close)) / atrNow;
    const fallBefore = previousClose - candle.close > atrNow * 0.42 || emaFast[i] < emaSlow[i];
    const riseBefore = candle.close - previousClose > atrNow * 0.42 || emaFast[i] > emaSlow[i];
    const recoveryAfter = Math.max(nextHigh, nextCloseHigh) - candle.low > atrNow * 0.72;
    const rejectionAfter = candle.high - Math.min(nextLow, nextCloseLow) > atrNow * 0.72;
    const bearishNow = bullishness[i]?.value || 0;
    const bearishPrev1 = bullishness[i - 1]?.value || 0;
    const bearishPrev2 = bullishness[i - 2]?.value || 0;
    const bearishNext = bullishness[i + 1]?.value || bearishNow;
    const bearishExtreme = bearishNow < -245 || bearishPrev1 < -245 || bearishPrev2 < -245;
    const bearishEasing = bearishNow > bearishPrev1 || bearishNext > bearishNow;
    const boysTurnsUp = ksi[i].color === COLORS.boysBuy && ksi[i - 1].color === COLORS.boysSell;
    const boysTurnsDown = ksi[i].color === COLORS.boysSell && ksi[i - 1].color === COLORS.boysBuy;
    const boysSpike = ksi[i].value > 2.65 || ksi[i - 1].value > 2.75;
    const phaseSell = trendPhases[i]?.side === 'sell';
    const phaseBuy = trendPhases[i]?.side === 'buy';
    const levelLowConfluence = levelLowScore >= 0.18;
    const levelHighConfluence = levelHighScore >= 0.18;
    const buyOscillatorOk = bearishExtreme || bearishEasing || boysTurnsUp || ksi[i]?.color === COLORS.boysBuy;
    const sellOscillatorOk = boysSpike || boysTurnsDown || ksi[i]?.color === COLORS.boysSell;

    const buyScore =
      lowProminence * 1.35 +
      levelLowScore +
      (fallBefore ? 0.34 : 0) +
      (recoveryAfter ? 0.84 : 0) +
      (bearishExtreme ? 0.44 : 0) +
      (bearishEasing ? 0.18 : 0) +
      (boysTurnsUp ? 0.3 : 0) +
      (lowerWick > 0.16 ? 0.2 : 0) +
      (phaseSell ? 0.16 : 0);

    const supportRetestScore =
      levelLowScore +
      (fallBefore ? 0.26 : 0) +
      (recoveryAfter ? 0.48 : 0) +
      (lowerWick > 0.12 ? 0.22 : 0) +
      (bearishEasing ? 0.18 : 0) +
      (boysTurnsUp ? 0.24 : 0);

    if (
      isSwingLow(candles, i) &&
      recoveryAfter &&
      levelLowConfluence &&
      buyOscillatorOk &&
      buyScore >= 1.3 &&
      (lowProminence >= 0.08 || lowerWick > 0.16 || bearishExtreme || boysTurnsUp)
    ) {
      candidates.push({
        index: i,
        score: buyScore,
        time: candle.time,
        price: candle.low - atrNow * 0.08,
        anchorClose: candle.close,
        anchorLow: candle.low,
        anchorHigh: candle.high,
        position: 'belowBar',
        kind: 'buy',
        color: COLORS.cyan,
      });
    } else if (
      isSwingLow(candles, i, 2, 2) &&
      recoveryAfter &&
      supportRetestScore >= 1.16 &&
      levelLowConfluence &&
      (phaseBuy || ksi[i]?.color === COLORS.boysBuy) &&
      !bearishExtreme
    ) {
      candidates.push({
        index: i,
        score: supportRetestScore,
        time: candle.time,
        price: candle.low - atrNow * 0.08,
        anchorClose: candle.close,
        anchorLow: candle.low,
        anchorHigh: candle.high,
        position: 'belowBar',
        kind: 'add',
        color: COLORS.markerAdd,
      });
    }

    const addScore =
      highProminence * 1.35 +
      levelHighScore +
      (riseBefore ? 0.34 : 0) +
      (rejectionAfter ? 0.84 : 0) +
      (boysSpike ? 0.35 : 0) +
      (boysTurnsDown ? 0.32 : 0) +
      (upperWick > 0.16 ? 0.2 : 0) +
      (phaseBuy ? 0.12 : 0);

    if (
      isSwingHigh(candles, i) &&
      rejectionAfter &&
      levelHighConfluence &&
      sellOscillatorOk &&
      addScore >= 1.3 &&
      (highProminence >= 0.08 || upperWick > 0.16 || boysSpike || boysTurnsDown)
    ) {
      candidates.push({
        index: i,
        score: addScore,
        time: candle.time,
        price: candle.high + atrNow * 0.08,
        anchorClose: candle.close,
        anchorLow: candle.low,
        anchorHigh: candle.high,
        position: 'aboveBar',
        kind: 'add',
        color: COLORS.markerAdd,
      });
    }
  }

  const markers = [];
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    const overlapsAny = markers.some((marker) => Math.abs(marker.index - candidate.index) < minGapAny);
    const overlapsSameKind = markers.some((marker) => marker.kind === candidate.kind && Math.abs(marker.index - candidate.index) < minGapSameKind);
    if (!overlapsAny && !overlapsSameKind) markers.push(candidate);
  }

  return markers
    .sort((a, b) => a.index - b.index)
    .map((marker) => {
      const anchorClose = Number(marker.anchorClose ?? candles[marker.index]?.close);
      const atrNow = Math.max(atrValues[marker.index] || 0, Number.EPSILON);
      const stackWindow = levels.interval === '1d' ? 80 : 48;
      const stackTolerance = atrNow * 0.38;
      const stackCount = candidates.filter((candidate) => (
        candidate.kind === marker.kind
        && Math.abs(candidate.index - marker.index) <= stackWindow
        && Math.abs(Number(candidate.anchorClose ?? anchorClose) - anchorClose) <= stackTolerance
      )).length;

      return {
        ...marker,
        stackCount,
        strength: stackCount >= 3 ? 'accumulation' : marker.kind,
      };
    });
}

function latestDiamondLineFromMarkers(candles, diamondMarkers) {
  const marker = diamondMarkers
    .filter((item) => item.kind === 'buy')
    .at(-1);
  const candle = marker ? candles[marker.index] : null;
  if (!marker || !candle) return null;

  return {
    index: marker.index,
    time: candle.time,
    price: candle.close,
    kind: marker.kind,
    stackCount: marker.stackCount || 1,
    anchorLow: Number(marker.anchorLow ?? candle.low),
    anchorHigh: Number(marker.anchorHigh ?? candle.high),
  };
}

function candleTrendSide(candle, phase) {
  return phase?.side || candleSide(candle);
}

function computeDiamondLineTradeMarkers(candles, diamondLine, { atrValues, ksi, trendPhases }) {
  if (!diamondLine) return [];
  if (diamondLine.index >= candles.length - 1) return [];

  const markers = [];
  const startIndex = diamondLine.index + 1;
  const minGap = 3;
  let activeSide = null;

  for (let i = startIndex; i < candles.length; i += 1) {
    const candle = candles[i];
    const atrNow = Math.max(atrValues[i] || 0, Number.EPSILON);
    const tolerance = atrNow * 0.22;
    const side = candleTrendSide(candle, trendPhases[i]);
    const isYellowClose = side === 'buy';
    const isRedClose = side === 'sell';
    const ksiBuy = ksi[i]?.color === COLORS.boysBuy;
    const ksiSell = ksi[i]?.color === COLORS.boysSell;
    const aboveLine = candle.close >= diamondLine.price;
    const belowLine = candle.close < diamondLine.price;
    const touchesLine = candle.low <= diamondLine.price + tolerance && candle.high >= diamondLine.price - tolerance;
    const rejectsLine = touchesLine && candle.high >= diamondLine.price - tolerance && candle.close < diamondLine.price;
    const bouncesLine = touchesLine && candle.low <= diamondLine.price + tolerance && candle.close > diamondLine.price;
    const buyRuleA = aboveLine && isYellowClose && ksiBuy;
    const buyRuleB = bouncesLine && isYellowClose && ksiBuy;
    const sellRuleC = rejectsLine && isRedClose && ksiSell;
    const sellRuleD = belowLine && isRedClose && ksiSell;
    const sideSignal = buyRuleA || buyRuleB ? 'buy' : sellRuleC || sellRuleD ? 'sell' : null;

    if (!sideSignal) continue;
    if (activeSide === sideSignal) continue;
    if (markers.some((marker) => marker.sideSignal === sideSignal && Math.abs(marker.index - i) < minGap)) continue;

    const isBuy = sideSignal === 'buy';
    const rule = buyRuleB
      ? 'Bật lên từ DL'
      : buyRuleA
        ? 'Trên DL'
        : sellRuleC
          ? 'Bị từ chối tại DL'
          : 'Dưới DL';
    markers.push({
      index: i,
      time: candle.time,
      price: isBuy ? candle.low - atrNow * 0.12 : candle.high + atrNow * 0.12,
      position: isBuy ? 'belowBar' : 'aboveBar',
      kind: isBuy ? 'buy-arrow' : 'sell-arrow',
      color: isBuy ? COLORS.blinkGreen : COLORS.candleDown,
      label: isBuy ? 'BUY BIG' : 'SELL BIG',
      sideSignal,
      strategy: 'diamond-line',
      strategyLabel: `${rule} ${formatPrice(diamondLine.price)} + nến ${isBuy ? 'Vàng' : 'Đỏ'} + KSI ${isBuy ? 'Xanh' : 'Đỏ'}`,
      entry: candle.close,
      setupFirstLow: Math.min(diamondLine.anchorLow, candle.low),
      setupFirstHigh: Math.max(diamondLine.anchorHigh, candle.high),
      diamondLinePrice: diamondLine.price,
      diamondStackCount: diamondLine.stackCount,
    });
    activeSide = sideSignal;
  }

  return markers.length ? [markers.at(-1)] : [];
}

function confluenceLevelValues(levels) {
  return [
    levels.ktrPlus3,
    levels.ktrPlus2,
    levels.ktrPlus1,
    levels.pivot2,
    levels.pivot1,
    levels.op,
    levels.mlp,
    levels.ma30,
    levels.ktrMinus1,
    levels.ktrMinus2,
    levels.ktrMinus3,
    levels.kcb01,
    levels.kcb02,
    levels.kcb03,
    levels.ma200,
  ].filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value)));
}

function nearestConfluenceLevelDistance(price, levelValues) {
  return levelValues.length
    ? Math.min(...levelValues.map((level) => Math.abs(Number(level) - price)))
    : Infinity;
}

function filterConfluenceSpacing(markers, minGap) {
  // In time order, the better score first within one candle. Letting a later,
  // better marker win would erase an arrow that was already sent.
  const filtered = [];
  for (const marker of [...markers].sort((a, b) => a.index - b.index || b.score - a.score)) {
    if (!filtered.length || marker.index - filtered.at(-1).index >= minGap) filtered.push(marker);
  }
  return filtered;
}

function mergeTradeMarkers(baseMarkers, addMarkers, minAddGap = 2) {
  const merged = [...baseMarkers].sort((a, b) => a.index - b.index);

  for (const addMarker of addMarkers.sort((a, b) => a.index - b.index)) {
    const addSide = markerSignalSide(addMarker);
    const isDuplicate = merged.some((marker) => (
      markerSignalSide(marker) === addSide
      && marker.index <= addMarker.index
      && addMarker.index - marker.index < minAddGap
    ));
    const conflictsOpposite = merged.some((marker) => (
      markerSignalSide(marker)
      && markerSignalSide(marker) !== addSide
      && marker.index <= addMarker.index
      && addMarker.index - marker.index <= 1
    ));

    if (!isDuplicate && !conflictsOpposite) merged.push(addMarker);
  }

  return merged.sort((a, b) => a.index - b.index);
}

// Grade a BUY/SELL arrow: 'A' (drawn) or 'B' (only with "show weaker waves").
// Backtest on XAUUSD 1m/5m/15m (Dec 2026): ADD signals won ~31-37%, below the
// 40% break-even of a 1.5:1 trade, so they are always 'B'. The rest need the
// 4 setup/trigger candles to carry at least 80% of the volume of the 20 before,
// must wait until price ran NEXT_SIGNAL_RUN from the previous 'A' arrow in its
// favour, or hit its SL (an opposite arrow already waits for TP3 or SL, see
// filterMarkersByOutcomeGap), must not sit within MIN_SIGNAL_GAP candles of it
// (two arrows that close are one move) nor within NEXT_SIGNAL_RUN of its price
// for a day (two entries at one price look like the same trade), and at most 8 are drawn per Vietnam
// calendar day.
// Weak arrows (not ADD) that close to any earlier arrow are `crowded`: the
// chart never draws them, even with "show weaker waves". Each grade only depends on candles
// up to the signal, so an arrow never flips when new data arrives.
const SIGNAL_MIN_VOLUME_RATIO = 0.8;
const MIN_SIGNAL_GAP = 10;
const NEXT_SIGNAL_RUN = 5; // TP1, in price
// Longest wick against the arrow on its trigger candle, as a share of its range.
// 0.3 dropped good 5th candles; on 47 days of M5, 0.5 gave the same result.
const MAX_TRIGGER_WICK = 0.5;
const DAILY_SIGNAL_CAP = 8;
const VN_OFFSET_SECONDS = 7 * 3600;

function isAddMarker(marker) {
  return /ADD/i.test(String(marker.label || '')) || /add/i.test(String(marker.strategy || ''));
}

function markerVolumeRatio(candles, index) {
  if (index < 23) return 1;
  const recent = candles.slice(index - 3, index + 1).reduce((sum, c) => sum + (Number(c.volume) || 0), 0) / 4;
  const base = candles.slice(index - 23, index - 3).reduce((sum, c) => sum + (Number(c.volume) || 0), 0) / 20;
  return base > 0 ? recent / base : 1;
}

// Price ran far enough from `last` (or stopped it out) by the candle `index`.
function signalHasRun(last, candles, index) {
  if (!last) return true;
  const entry = Number(candles[last.index].close);
  const isBuy = markerSignalSide(last) === 'buy';
  return candles.slice(last.index + 1, index + 1).some((candle) => (
    (isBuy ? candle.high - entry : entry - candle.low) >= NEXT_SIGNAL_RUN
    || (isBuy ? entry - candle.low : candle.high - entry) >= TRADE_SL_MOVE
  ));
}

// TP1-3 of an arrow, set just before the levels price often reacts at: OP, KTR,
// pivots, swing highs/lows of the last day and round tens. TP1 is at least 5
// (50 pips). With no level inside a TP's range, that TP is 5/10/15 as before.
// Only uses what was known when the arrow's candle closed.
const TP_DEFAULTS = [5, 10, 15];
const TP_MAX_MOVES = [9, 14, 20];
const TP_MIN_STEP = 3;
const TP_BEFORE_LEVEL = 0.5;
const TP_LEVEL_NAMES = {
  op: 'OP', ktrPlus1: 'KTR+1', ktrPlus2: 'KTR+2', ktrPlus3: 'KTR+3', ktrMinus1: 'KTR-1', ktrMinus2: 'KTR-2', ktrMinus3: 'KTR-3', pivot1: 'Pivot 01', pivot2: 'Pivot 02', mlp: 'MLP',
};

function takeProfitTargets(candles, marker, levels) {
  const entry = Number(marker.entry ?? candles[marker.index].close);
  const step = markerSignalSide(marker) === 'buy' ? 1 : -1;
  const marks = Object.entries(TP_LEVEL_NAMES)
    .filter(([key]) => levels?.[key] !== null && levels?.[key] !== undefined)
    .map(([key, name]) => ({ price: Number(levels[key]), name }));
  for (let i = marker.index - 5; i >= Math.max(5, marker.index - 288); i -= 1) {
    const around = candles.slice(i - 5, i + 6);
    const { high, low } = candles[i];
    if (step > 0 && around.every((candle) => candle.high <= high)) marks.push({ price: high, name: 'đỉnh cũ' });
    if (step < 0 && around.every((candle) => candle.low >= low)) marks.push({ price: low, name: 'đáy cũ' });
  }
  if (entry >= 1000) {
    const first = Math.floor(entry / 10) * 10;
    for (let n = -3; n <= 3; n += 1) marks.push({ price: first + n * 10, name: 'mốc tròn' });
  }
  const moves = marks
    .map(({ price, name }) => ({ move: (price - entry) * step - TP_BEFORE_LEVEL, name }))
    .filter(({ move }) => move >= TP_DEFAULTS[0])
    .sort((a, b) => a.move - b.move);
  let last = 0;
  return TP_DEFAULTS.map((standard, n) => {
    const least = n ? last + TP_MIN_STEP : standard;
    const found = moves.find(({ move }) => move >= least && move <= TP_MAX_MOVES[n]);
    last = found ? found.move : Math.max(standard, least);
    return { price: Math.round((entry + step * last) * 100) / 100, name: found?.name || '' };
  });
}

function sameEntryPrice(last, marker, candles) {
  return Boolean(last)
    && candles[marker.index].time - candles[last.index].time < 86400
    && Math.abs(candles[marker.index].close - candles[last.index].close) < NEXT_SIGNAL_RUN;
}

function gradeTradeMarkers(markers, candles) {
  const vnDay = (time) => Math.floor((Number(time) + VN_OFFSET_SECONDS) / 86400);
  const keptPerDay = new Map();
  let lastKept = null;
  let lastDrawnIndex = -Infinity;

  return markers.map((marker) => {
    if (!markerSignalSide(marker)) return marker;
    const day = vnDay(marker.time);
    const keep = !isAddMarker(marker)
      && markerVolumeRatio(candles, marker.index) >= SIGNAL_MIN_VOLUME_RATIO
      && (!lastKept || marker.index - lastKept.index >= MIN_SIGNAL_GAP)
      && signalHasRun(lastKept, candles, marker.index)
      && !sameEntryPrice(lastKept, marker, candles)
      && (keptPerDay.get(day) || 0) < DAILY_SIGNAL_CAP;
    if (keep) {
      keptPerDay.set(day, (keptPerDay.get(day) || 0) + 1);
      lastKept = marker;
    }
    const crowded = !keep && !isAddMarker(marker) && marker.index - lastDrawnIndex < MIN_SIGNAL_GAP;
    if (!crowded && !isAddMarker(marker)) lastDrawnIndex = marker.index;
    return { ...marker, grade: keep ? 'A' : 'B', crowded };
  });
}

function markerSignalSide(marker) {
  if (marker.kind === 'buy-arrow') return 'buy';
  if (marker.kind === 'sell-arrow') return 'sell';
  return null;
}

function isAddSignalMarker(marker) {
  return ['add-pullback', 'tp-window-add', 'cycle-continuation-add'].includes(marker.strategy);
}

function filterTrueAddSignals(addMarkers, baseMarkers, minAfterBase = 6, rejectNearBase = 5) {
  if (!addMarkers.length) return [];

  return addMarkers.filter((addMarker) => {
    const side = markerSignalSide(addMarker);
    if (!side || !isAddSignalMarker(addMarker)) return false;

    const nearBase = baseMarkers.some((baseMarker) => (
      markerSignalSide(baseMarker)
      && baseMarker.index <= addMarker.index
      && addMarker.index - baseMarker.index <= rejectNearBase
    ));
    if (nearBase) return false;

    const previousSameSideBase = baseMarkers
      .filter((baseMarker) => (
        markerSignalSide(baseMarker) === side
        && baseMarker.index <= addMarker.index - minAfterBase
      ))
      .at(-1);
    if (!previousSameSideBase) return false;

    const oppositeAfterBase = baseMarkers.some((baseMarker) => (
      markerSignalSide(baseMarker) !== side
      && baseMarker.index > previousSameSideBase.index
      && baseMarker.index < addMarker.index
    ));
    return !oppositeAfterBase;
  });
}

function filterTpWindowAddSignals(addMarkers, baseMarkers, candles, minMove = ADD_SIGNAL_TP_MIN_MOVE, maxMove = ADD_SIGNAL_TP_MAX_MOVE) {
  if (!addMarkers.length) return [];

  return addMarkers
    .map((addMarker) => {
      const side = markerSignalSide(addMarker);
      if (!side || !isAddSignalMarker(addMarker)) return null;

      const previousSameSideBase = baseMarkers
        .filter((baseMarker) => markerSignalSide(baseMarker) === side && baseMarker.index < addMarker.index)
        .at(-1);
      if (!previousSameSideBase) return null;

      const oppositeAfterBase = baseMarkers.some((baseMarker) => (
        markerSignalSide(baseMarker) !== side
        && baseMarker.index > previousSameSideBase.index
        && baseMarker.index < addMarker.index
      ));
      if (oppositeAfterBase) return null;

      const baseEntry = Number(candles[previousSameSideBase.index]?.close);
      const addEntry = Number(candles[addMarker.index]?.close);
      if (!Number.isFinite(baseEntry) || !Number.isFinite(addEntry)) return null;

      const moveFromBase = side === 'buy' ? addEntry - baseEntry : baseEntry - addEntry;
      if (moveFromBase < minMove || moveFromBase > maxMove) return null;

      const sideText = side === 'buy' ? 'BUY' : 'SELL';
      return {
        ...addMarker,
        label: `${sideText} ADD`,
        strategyLabel: `${addMarker.strategyLabel} | TP ${moveFromBase.toFixed(2)} giá từ entry ${formatPrice(baseEntry)}`,
        baseEntry,
        moveFromBase,
      };
    })
    .filter(Boolean);
}

function computeTpWindowAddMarkers(candles, levels, { atrValues, ksi, bullishness, trendPhases, levelsAt }, baseMarkers) {
  if (!baseMarkers.length) return [];

  const minAfterAnchor = levels.interval === '1d' ? 3 : 4;
  const lookAheadBars = levels.interval === '1d' ? 22 : 48;
  const minGap = levels.interval === '1d' ? 4 : 5;
  const sessionTable = perSession(levelsAt, (levels) => {
    const touchRange = clamp(Math.abs(Number(levels.ktrStep || 0)) * 0.18, 1.1, 4.2);
    const addLevels = [
      { name: 'KTR+3', price: levels.ktrPlus3 },
      { name: 'KTR+2', price: levels.ktrPlus2 },
      { name: 'KTR+1', price: levels.ktrPlus1 },
      { name: 'Pivot 02', price: levels.pivot2 },
      { name: 'MLP', price: levels.mlp },
      { name: 'OP', price: levels.op },
      { name: 'Pivot 01', price: levels.pivot1 },
      { name: '30MA', price: levels.ma30 },
      { name: 'KTR-1', price: levels.ktrMinus1 },
      { name: 'KTR-2', price: levels.ktrMinus2 },
      { name: 'KTR-3', price: levels.ktrMinus3 },
      { name: 'KCB 01', price: levels.kcb01 },
      { name: 'KCB 02', price: levels.kcb02 },
      { name: 'KCB 03', price: levels.kcb03 },
    ].filter((item) => Number.isFinite(Number(item.price)));

    const nearestTouchedLevel = (price) => addLevels
      .map((item) => ({ ...item, distance: Math.abs(price - Number(item.price)) }))
      .sort((a, b) => a.distance - b.distance)[0] || null;
    return { touchRange, nearestTouchedLevel };
  });

  const markers = [];
  const anchors = baseMarkers
    .map((marker) => ({
      marker,
      side: markerSignalSide(marker),
      entry: Number(candles[marker.index]?.close),
      rootIndex: marker.index,
    }))
    .filter((anchor) => anchor.side && Number.isFinite(anchor.entry))
    .sort((a, b) => a.marker.index - b.marker.index);

  // Candle by candle, not anchor by anchor: a later ADD must not push out one
  // that was already shown.
  for (let i = 1; i < candles.length; i += 1) {
    for (const anchor of anchors) {
      if (anchor.done || i < anchor.marker.index + minAfterAnchor || i > anchor.marker.index + lookAheadBars) continue;
      const { side } = anchor;
      const anchorEntry = Number(anchor.entry);
      const candle = candles[i];
      const previous = candles[i - 1];
      const { touchRange, nearestTouchedLevel } = sessionTable(i);
      if (!candle || !previous) continue;

      const hasOppositeSignal = baseMarkers.some((marker) => (
        markerSignalSide(marker) !== side
        && marker.index > anchor.rootIndex
        && marker.index <= i
      ));
      if (hasOppositeSignal) {
        anchor.done = true;
        continue;
      }

      const overlapsExistingAdd = markers.some((marker) => (
        markerSignalSide(marker) === side
        && Math.abs(marker.index - i) < minGap
      ));
      if (overlapsExistingAdd) continue;

      const triggerEntry = side === 'buy'
        ? anchorEntry + ADD_SIGNAL_TP_MIN_MOVE
        : anchorEntry - ADD_SIGNAL_TP_MIN_MOVE;
      const reachedAddTrigger = side === 'buy'
        ? candle.high >= triggerEntry
        : candle.low <= triggerEntry;
      if (!reachedAddTrigger) continue;

      const entry = triggerEntry;
      const moveFromAnchor = ADD_SIGNAL_TP_MIN_MOVE;
      const atrNow = Math.max(atrValues[i] || candle.high - candle.low, Number.EPSILON);
      const range = Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open), Number.EPSILON);
      const lowerWick = Math.min(candle.open, candle.close) - candle.low;
      const upperWick = candle.high - Math.max(candle.open, candle.close);
      const touchedLevel = side === 'buy' ? nearestTouchedLevel(candle.low) : nearestTouchedLevel(candle.high);
      const nearLevelOk = Boolean(touchedLevel && touchedLevel.distance <= touchRange);
      const trendOk = displayedCandleSide(candles, trendPhases, i) === side;
      const ksiOk = side === 'buy' ? ksi[i]?.color === COLORS.boysBuy : ksi[i]?.color === COLORS.boysSell;
      const bearishNow = bearishnessValue(bullishness, i);
      const bearishPrev = bearishnessValue(bullishness, i - 1);
      const reactionOk = side === 'buy'
        ? candle.close >= candle.open || lowerWick / range >= 0.18 || candle.close >= previous.close
        : candle.close <= candle.open || upperWick / range >= 0.18 || candle.close <= previous.close;
      const pressureOk = side === 'buy'
        ? bearishNow >= bearishPrev || bearishNow === 0
        : bearishNow < 0 || bearishNow < bearishPrev;
      const continuedMoveOk = side === 'buy'
        ? candle.high >= anchorEntry + ADD_SIGNAL_TP_MIN_MOVE
        : candle.low <= anchorEntry - ADD_SIGNAL_TP_MIN_MOVE;

      const confluenceScore = [trendOk, ksiOk, reactionOk, nearLevelOk, pressureOk, continuedMoveOk]
        .filter(Boolean).length;
      if (confluenceScore < 3 || (!nearLevelOk && !reactionOk)) continue;

      const isBuy = side === 'buy';
      const sideText = isBuy ? 'BUY' : 'SELL';
      const addMarker = {
        index: i,
        score: 2.4 + confluenceScore * 0.18 + Math.max((ADD_SIGNAL_TP_MAX_MOVE - moveFromAnchor) / ADD_SIGNAL_TP_MAX_MOVE, 0),
        time: candle.time,
        price: isBuy ? candle.low - atrNow * 0.08 : candle.high + atrNow * 0.08,
        position: isBuy ? 'belowBar' : 'aboveBar',
        kind: isBuy ? 'buy-arrow' : 'sell-arrow',
        color: isBuy ? COLORS.blinkGreen : COLORS.candleDown,
        label: `${sideText} ADD`,
        strategy: 'tp-window-add',
        strategyLabel: `ADD sau ${moveFromAnchor.toFixed(2)} giá + hội tụ ${touchedLevel?.name || 'xu hướng'}`,
        baseEntry: anchorEntry,
        moveFromBase: moveFromAnchor,
        entry,
        setupFirstLow: Math.min(candle.low, previous.low, candles[anchor.marker.index]?.low ?? candle.low),
        setupFirstHigh: Math.max(candle.high, previous.high, candles[anchor.marker.index]?.high ?? candle.high),
      };

      markers.push(addMarker);
      anchors.push({
        marker: addMarker,
        side,
        entry,
        rootIndex: anchor.rootIndex,
      });
      anchor.done = true;
    }
  }

  return markers.sort((a, b) => a.index - b.index);
}
function filterFirstSignalPerCycle(markers) {
  const filtered = [];
  let activeSignalKey = null;

  for (const marker of markers.sort((a, b) => a.index - b.index)) {
    const signalSide = markerSignalSide(marker);
    const signalKey = signalSide ? `${signalSide}:${marker.strategy || 'ksi'}` : null;

    if (!signalSide) {
      filtered.push(marker);
      continue;
    }

    if (isAddSignalMarker(marker) || marker.strategy === 'tp-window-add') {
      filtered.push(marker);
      continue;
    }

    if (signalKey === activeSignalKey) continue;
    activeSignalKey = signalKey;
    filtered.push(marker);
  }

  return filtered;
}

function averageAtrAround(atrValues, index, lookback = 20) {
  const start = Math.max(0, index - lookback + 1);
  const slice = atrValues.slice(start, index + 1).filter(Number.isFinite);
  if (!slice.length) return 0;
  return slice.reduce((sum, value) => sum + value, 0) / slice.length;
}

// 0.85 dropped real waves (e.g. XAUUSD 5m 17/12 23:50) and did not raise the
// win rate in a backtest; 0.7 only removes truly flat stretches.
function filterMarkersByTrendAndVolatility(markers, candles, { atrValues, trendPhases }, volatilityRatio = 0.7) {
  return markers.filter((marker) => {
    const side = markerSignalSide(marker);
    if (!side) return true;

    // Chỉ giữ tín hiệu thuận theo xu hướng hiện tại của nến (buy trong sóng tăng,
    // sell trong sóng giảm) — loại các tín hiệu ngược pha gây nhiễu trong vùng giằng co.
    const trendSide = displayedCandleSide(candles, trendPhases, marker.index);
    if (trendSide !== side) return false;

    // Chỉ giữ tín hiệu khi biến động (ATR) tại thời điểm đó không quá thấp so với
    // trung bình gần đây — tránh bắn tín hiệu trong vùng đi ngang, biên độ hẹp.
    const atrNow = Number(atrValues[marker.index]);
    const atrAvg = averageAtrAround(atrValues, marker.index);
    if (!Number.isFinite(atrNow) || !Number.isFinite(atrAvg) || atrAvg <= 0) return true;
    return atrNow >= atrAvg * volatilityRatio;
  });
}

function filterMarkersByOutcomeGap(markers, candles, tpMove = TRADE_TP_MAX_MOVE, slMove = TRADE_SL_MOVE) {
  if (!markers.length) return [];

  const sorted = [...markers].sort((a, b) => a.index - b.index);
  const filtered = [];
  let lastKept = null;

  for (const marker of sorted) {
    const side = markerSignalSide(marker);
    if (!side) {
      filtered.push(marker);
      continue;
    }

    if (!lastKept) {
      filtered.push(marker);
      lastKept = marker;
      continue;
    }

    const lastSide = markerSignalSide(lastKept);

    // Tín hiệu CÙNG CHIỀU (tiếp diễn xu hướng) được giữ ngay, không cần chờ lệnh
    // trước đóng — vì đây không phải đảo lệnh, không có gì mâu thuẫn cần chờ giải quyết.
    if (lastSide && side === lastSide) {
      filtered.push(marker);
      lastKept = marker;
      continue;
    }

    const lastEntry = Number(candles[lastKept.index]?.close);
    if (!Number.isFinite(lastEntry)) {
      filtered.push(marker);
      lastKept = marker;
      continue;
    }

    // Tín hiệu NGƯỢC CHIỀU (đảo lệnh) chỉ được chấp nhận sau khi lệnh trước đã
    // thực sự đóng hẳn — chạm TP3 (tpMove) hoặc dính SL (slMove) — tránh đảo lệnh
    // non trên những cú giật ngược tạm thời rồi giá quay lại xu hướng cũ.
    let outcomeReached = false;
    for (let i = lastKept.index + 1; i <= marker.index && i < candles.length; i += 1) {
      const candle = candles[i];
      if (!candle) continue;
      const favorableMove = lastSide === 'buy' ? candle.high - lastEntry : lastEntry - candle.low;
      const adverseMove = lastSide === 'buy' ? lastEntry - candle.low : candle.high - lastEntry;
      if (favorableMove >= tpMove || adverseMove >= slMove) {
        outcomeReached = true;
        break;
      }
    }

    if (!outcomeReached) continue;

    filtered.push(marker);
    lastKept = marker;
  }

  return filtered;
}

function displayedCandleSide(candles, trendPhases, index) {
  return trendPhases[index]?.side || candleSide(candles[index]);
}

function bearishnessValue(bullishness, index) {
  return bullishness[index]?.value || 0;
}

function computeHighProbabilityMarkers(candles, levels, { atrValues, ksi, bullishness, trendPhases, levelsAt }) {
  if (hideProbabilitySignals) return [];

  const minGap = levels.interval === '1d' ? 5 : 7;
  const rawMarkers = [];
  const nearestTouchedLevel = (price, candidates) => candidates
    .map((item) => ({ ...item, distance: Math.abs(price - Number(item.price)) }))
    .sort((a, b) => a.distance - b.distance)[0] || null;
  const sessionTable = perSession(levelsAt, (levels) => {
    const touchRange = clamp(Math.abs(Number(levels.ktrStep || 0)) * 0.18, 1.1, 4.5);
    const buyTrendLevels = [
      { name: 'KTR-1', price: levels.ktrMinus1 },
      { name: 'Pivot 01', price: levels.pivot1 },
      { name: '30MA', price: levels.ma30 },
      { name: 'MLP', price: levels.mlp },
    ].filter((item) => Number.isFinite(Number(item.price)));
    const buyDeepLevels = [
      { name: 'KTR-2', price: levels.ktrMinus2 },
      { name: 'KTR-3', price: levels.ktrMinus3 },
      { name: 'Pivot 01', price: levels.pivot1 },
    ].filter((item) => Number.isFinite(Number(item.price)));
    const sellTrendLevels = [
      { name: 'KTR+1', price: levels.ktrPlus1 },
      { name: 'Pivot 02', price: levels.pivot2 },
      { name: '30MA', price: levels.ma30 },
      { name: 'MLP', price: levels.mlp },
    ].filter((item) => Number.isFinite(Number(item.price)));
    const sellExtremeLevels = [
      { name: 'KTR+2', price: levels.ktrPlus2 },
      { name: 'KTR+3', price: levels.ktrPlus3 },
      { name: 'Pivot 02', price: levels.pivot2 },
    ].filter((item) => Number.isFinite(Number(item.price)));
    return { levels, touchRange, buyTrendLevels, buyDeepLevels, sellTrendLevels, sellExtremeLevels };
  });

  for (let i = 4; i < candles.length; i += 1) {
    const candle = candles[i];
    const previous = candles[i - 1];
    const { levels: session, touchRange, buyTrendLevels, buyDeepLevels, sellTrendLevels, sellExtremeLevels } = sessionTable(i);
    if (!candle || !previous) continue;

    const atrNow = Math.max(atrValues[i] || candle.high - candle.low, Number.EPSILON);
    const range = Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open), Number.EPSILON);
    const lowerWickRatio = (Math.min(candle.open, candle.close) - candle.low) / range;
    const upperWickRatio = (candle.high - Math.max(candle.open, candle.close)) / range;
    const recent = candles.slice(Math.max(0, i - 4), i + 1);
    const recentLow = Math.min(...recent.map((item) => item.low));
    const recentHigh = Math.max(...recent.map((item) => item.high));
    const boysBuy = ksi[i]?.color === COLORS.boysBuy;
    const boysSell = ksi[i]?.color === COLORS.boysSell;
    const boysTurnsBuy = boysBuy && ksi[i - 1]?.color === COLORS.boysSell;
    const boysTurnsSell = boysSell && ksi[i - 1]?.color === COLORS.boysBuy;
    const bearishNow = bearishnessValue(bullishness, i);
    const bearishPrev = bearishnessValue(bullishness, i - 1);
    const bearishExtreme = bearishNow < -245 || bearishPrev < -245;
    const bearishEasing = bearishNow === 0 || bearishNow > bearishPrev;
    const bearishPressing = bearishNow < -120 && bearishNow <= bearishPrev;
    const reactionBuy = candle.close >= candle.open || candle.close > previous.close || lowerWickRatio >= 0.28;
    const reactionSell = candle.close <= candle.open || candle.close < previous.close || upperWickRatio >= 0.28;
    const phaseBuy = displayedCandleSide(candles, trendPhases, i) === 'buy';
    const phaseSell = displayedCandleSide(candles, trendPhases, i) === 'sell';
    const aboveOp = candle.close >= session.op;
    const belowOp = candle.close <= session.op;

    const buyTrendLevel = nearestTouchedLevel(candle.low, buyTrendLevels);
    const buyDeepLevel = nearestTouchedLevel(candle.low, buyDeepLevels);
    const sellTrendLevel = nearestTouchedLevel(candle.high, sellTrendLevels);
    const sellExtremeLevel = nearestTouchedLevel(candle.high, sellExtremeLevels);
    const buyTrendTouch = Boolean(buyTrendLevel && buyTrendLevel.distance <= touchRange);
    const buyDeepTouch = Boolean(buyDeepLevel && buyDeepLevel.distance <= touchRange);
    const sellTrendTouch = Boolean(sellTrendLevel && sellTrendLevel.distance <= touchRange);
    const sellExtremeTouch = Boolean(sellExtremeLevel && sellExtremeLevel.distance <= touchRange);

    const buyTrendScore =
      (aboveOp ? 30 : 0) +
      (buyTrendTouch ? 24 : 0) +
      (reactionBuy ? 18 : 0) +
      (boysBuy ? 14 : 0) +
      (bearishEasing ? 10 : 0) +
      (phaseBuy ? 8 : 0) +
      (candle.low <= recentLow ? 6 : 0);
    const buyDeepScore =
      (buyDeepTouch ? 28 : 0) +
      (bearishExtreme ? 22 : 0) +
      (reactionBuy ? 18 : 0) +
      (bearishEasing ? 14 : 0) +
      (boysBuy || boysTurnsBuy ? 12 : 0) +
      (candle.low <= recentLow ? 8 : 0);

    if ((buyTrendScore >= 74 && buyTrendTouch) || (buyDeepScore >= 78 && buyDeepTouch)) {
      const isTrend = buyTrendScore >= buyDeepScore;
      const touchedLevel = isTrend ? buyTrendLevel : buyDeepLevel;
      rawMarkers.push({
        index: i,
        score: 3 + Math.max(buyTrendScore, buyDeepScore) / 100,
        time: candle.time,
        price: candle.low - atrNow * 0.12,
        position: 'belowBar',
        kind: 'buy-arrow',
        color: COLORS.blinkGreen,
        label: isTrend ? 'BUY OK' : 'BUY HỒI',
        strategy: 'probability-ok',
        strategyLabel: `${isTrend ? 'OK thuận xu hướng' : 'OK bắt hồi'}: ${aboveOp ? 'trên OP' : 'quá đà'} + ${touchedLevel?.name || 'level'} + phản ứng BUY`,
        entry: candle.close,
        setupFirstLow: recentLow,
        setupFirstHigh: recentHigh,
      });
      continue;
    }

    const sellTrendScore =
      (belowOp ? 30 : 0) +
      (sellTrendTouch ? 24 : 0) +
      (reactionSell ? 18 : 0) +
      (boysSell ? 14 : 0) +
      (bearishPressing ? 10 : 0) +
      (phaseSell ? 8 : 0) +
      (candle.high >= recentHigh ? 6 : 0);
    const sellExtremeScore =
      (sellExtremeTouch ? 28 : 0) +
      (reactionSell ? 20 : 0) +
      (boysSell || boysTurnsSell ? 16 : 0) +
      (upperWickRatio >= 0.24 ? 14 : 0) +
      (candle.high >= recentHigh ? 10 : 0) +
      (!bearishEasing ? 6 : 0);

    if ((sellTrendScore >= 74 && sellTrendTouch) || (sellExtremeScore >= 78 && sellExtremeTouch)) {
      const isTrend = sellTrendScore >= sellExtremeScore;
      const touchedLevel = isTrend ? sellTrendLevel : sellExtremeLevel;
      rawMarkers.push({
        index: i,
        score: 3 + Math.max(sellTrendScore, sellExtremeScore) / 100,
        time: candle.time,
        price: candle.high + atrNow * 0.12,
        position: 'aboveBar',
        kind: 'sell-arrow',
        color: COLORS.candleDown,
        label: isTrend ? 'SELL OK' : 'SELL HỒI',
        strategy: 'probability-ok',
        strategyLabel: `${isTrend ? 'OK thuận xu hướng' : 'OK bắt hồi'}: ${belowOp ? 'dưới OP' : 'quá đà'} + ${touchedLevel?.name || 'level'} + phản ứng SELL`,
        entry: candle.close,
        setupFirstHigh: recentHigh,
        setupFirstLow: recentLow,
      });
    }
  }

  return filterConfluenceSpacing(rawMarkers, minGap);
}

function computeBuyConfluenceMarkers(candles, levels, { atrValues, ksi, bullishness, trendPhases }) {
  const lookback = 4;
  const minGap = 6;
  const maxExtensionAtr = 6;
  const rawMarkers = [];

  const getSetup = (endIndex) => {
    const start = endIndex - lookback + 1;
    if (start < 0) return null;

    const windowCandles = candles.slice(start, endIndex + 1);
    const firstCandle = windowCandles[0];
    const candle = candles[endIndex];
    const atrNow = Math.max(atrValues[endIndex] || candle.high - candle.low, Number.EPSILON);
    const candleColorsBuy = windowCandles.every((_, offset) => (
      displayedCandleSide(candles, trendPhases, start + offset) === 'buy'
    ));
    const boysBuy = windowCandles.every((_, offset) => ksi[start + offset]?.color === COLORS.boysBuy);
    const bearishnessClear = windowCandles.every((_, offset) => bearishnessValue(bullishness, start + offset) === 0);
    if (!candleColorsBuy || !boysBuy || !bearishnessClear) return null;

    let cycleStart = start;
    while (cycleStart > 0 && displayedCandleSide(candles, trendPhases, cycleStart - 1) === 'buy') {
      cycleStart -= 1;
    }
    const swingLow = Math.min(...candles.slice(cycleStart, endIndex + 1).map((item) => item.low));

    return {
      candle,
      index: endIndex,
      atrNow,
      cycleStart,
      swingLow,
      firstLow: firstCandle.low,
      setupHigh: Math.max(...windowCandles.map((item) => item.high)),
      setupLow: Math.min(...windowCandles.map((item) => item.low)),
      setupClose: candle.close,
      score: 1 + Math.max(candle.close - windowCandles[0].open, candle.close - windowCandles[0].close) / atrNow,
    };
  };

  const seenCycles = new Set();
  for (let i = lookback - 1; i < candles.length; i += 1) {
    const setup = getSetup(i);
    if (!setup) continue;
    // One chance per wave: the candle right after the first 4 (the 5th). If it
    // fails a check below there is no arrow, not a later one on candle 6-11.
    if (seenCycles.has(setup.cycleStart)) continue;
    seenCycles.add(setup.cycleStart);

    const triggerIndex = i + 1;
    const candle = candles[triggerIndex];
    if (!candle) continue;

    const atrNow = Math.max(atrValues[triggerIndex] || candle.high - candle.low, Number.EPSILON);
    const pullbackDepth = setup.setupClose - candle.low;
    const breaksFirstCandle = candle.low < setup.firstLow;
    // Chặn tín hiệu BUY khi sóng tăng đã đi quá xa (dễ mua đỉnh trước khi đảo chiều).
    const extension = (candle.close - setup.swingLow) / atrNow;
    const tooExtended = extension > maxExtensionAtr;
    // Chặn tín hiệu BUY nếu ngay tại cây nến kích hoạt, momentum (histogram boys) đã
    // đảo sang đỏ — tránh bắn BUY đúng lúc đà tăng vừa gãy.
    const triggerTurnedBearish = ksi[triggerIndex]?.color === COLORS.boysSell;
    // Chặn tín hiệu BUY nếu chính cây trigger đã có dấu hiệu bị bán ép — đóng cửa dưới
    // mở cửa (nến đỏ) hoặc bóng trên dài — dù setup 4 cây trước vẫn hợp lệ, đây là dấu
    // hiệu mua đỉnh (không có chỉ báo lực mua liên tục như bên sell nên dùng price action).
    const triggerRange = Math.max(candle.high - candle.low, Number.EPSILON);
    const triggerUpperWick = candle.high - Math.max(candle.open, candle.close);
    const triggerToppingCandle = candle.close < candle.open || triggerUpperWick / triggerRange >= MAX_TRIGGER_WICK;

    if (breaksFirstCandle || tooExtended || triggerTurnedBearish || triggerToppingCandle) continue;

    rawMarkers.push({
      index: triggerIndex,
      score: setup.score + Math.max(Math.min(pullbackDepth / atrNow, 1), 0),
      time: candle.time,
      price: candle.low - atrNow * 0.08,
      position: 'belowBar',
      kind: 'buy-arrow',
      color: COLORS.blinkGreen,
      cycleStart: setup.cycleStart,
      setupStart: setup.index - lookback + 1,
      setupFirstLow: setup.firstLow,
      setupFirstHigh: setup.setupHigh,
    });
  }

  return filterConfluenceSpacing(rawMarkers, minGap);
}

function computeSellConfluenceMarkers(candles, levels, { atrValues, ksi, bullishness, trendPhases }) {
  const lookback = 4;
  const minGap = levels.interval === '1d' ? 8 : 14;
  const maxExtensionAtr = 6;
  const rawMarkers = [];

  const getSetup = (endIndex) => {
    const start = endIndex - lookback + 1;
    if (start < 0) return null;

    const windowCandles = candles.slice(start, endIndex + 1);
    const firstCandle = windowCandles[0];
    const candle = candles[endIndex];
    const atrNow = Math.max(atrValues[endIndex] || candle.high - candle.low, Number.EPSILON);
    const candleColorsSell = windowCandles.every((_, offset) => (
      displayedCandleSide(candles, trendPhases, start + offset) === 'sell'
    ));
    const boysSell = windowCandles.every((_, offset) => ksi[start + offset]?.color === COLORS.boysSell);
    const bearishnessSell = windowCandles.every((_, offset) => bearishnessValue(bullishness, start + offset) < 0);
    const bearishPressure = windowCandles.reduce((sum, _, offset) => sum + Math.abs(bearishnessValue(bullishness, start + offset)), 0) / lookback;

    if (!candleColorsSell || !boysSell || !bearishnessSell) return null;

    let cycleStart = start;
    while (cycleStart > 0 && displayedCandleSide(candles, trendPhases, cycleStart - 1) === 'sell') {
      cycleStart -= 1;
    }
    const swingHigh = Math.max(...candles.slice(cycleStart, endIndex + 1).map((item) => item.high));

    return {
      candle,
      index: endIndex,
      atrNow,
      cycleStart,
      swingHigh,
      firstHigh: firstCandle.high,
      setupHigh: Math.max(...windowCandles.map((item) => item.high)),
      setupLow: Math.min(...windowCandles.map((item) => item.low)),
      setupClose: candle.close,
      score: 1 + bearishPressure / 120,
    };
  };

  const seenCycles = new Set();
  for (let i = lookback - 1; i < candles.length; i += 1) {
    const setup = getSetup(i);
    if (!setup) continue;
    // One chance per wave: the candle right after the first 4 (the 5th). If it
    // fails a check below there is no arrow, not a later one on candle 6-11.
    if (seenCycles.has(setup.cycleStart)) continue;
    seenCycles.add(setup.cycleStart);

    const triggerIndex = i + 1;
    const candle = candles[triggerIndex];
    if (!candle) continue;

    const atrNow = Math.max(atrValues[triggerIndex] || candle.high - candle.low, Number.EPSILON);
    const pullbackDepth = candle.high - setup.setupClose;
    const breaksFirstCandle = candle.high > setup.firstHigh;
    // Chặn tín hiệu SELL khi sóng giảm đã đi quá xa (dễ bán đáy trước khi đảo chiều).
    const extension = (setup.swingHigh - candle.close) / atrNow;
    const tooExtended = extension > maxExtensionAtr;
    // Chặn tín hiệu SELL nếu ngay tại cây nến kích hoạt, momentum (histogram boys) đã
    // đảo sang xanh — tránh bắn SELL đúng lúc đà giảm vừa gãy.
    const triggerTurnedBullish = ksi[triggerIndex]?.color === COLORS.boysBuy;
    // Chặn tín hiệu SELL nếu lực bán (bearishness) tại cây trigger đã cạn dần so với
    // cây trước — giá vẫn giảm nhưng lực yếu đi là dấu hiệu quá đà, sắp đảo chiều (kiểu
    // "bán đáy" như trong case bị báo lỗi).
    // So với trung bình lực bán của cả 4 cây setup (mượt hơn, tránh bị 1 cây bất
    // thường "cứu" điều kiện) — nếu lực bán tại trigger đã yếu hơn baseline này, coi
    // là đang cạn đà, bất kể cây liền trước nó ra sao.
    const bearishMagnitudeAtTrigger = Math.abs(bearishnessValue(bullishness, triggerIndex));
    const momentumEasing = bearishMagnitudeAtTrigger === 0 || bearishMagnitudeAtTrigger < setup.bearishPressure;
    // Chặn tín hiệu SELL nếu chính cây trigger đã có dấu hiệu bị mua đỡ — đóng cửa trên
    // mở cửa (nến xanh) hoặc bóng dưới dài — đối xứng với check "topping" bên buy.
    const triggerRange = Math.max(candle.high - candle.low, Number.EPSILON);
    const triggerLowerWick = Math.min(candle.open, candle.close) - candle.low;
    const triggerBottomingCandle = candle.close > candle.open || triggerLowerWick / triggerRange >= MAX_TRIGGER_WICK;

    if (breaksFirstCandle || tooExtended || triggerTurnedBullish || momentumEasing || triggerBottomingCandle) continue;

    rawMarkers.push({
      index: triggerIndex,
      score: setup.score + Math.max(Math.min(pullbackDepth / atrNow, 1), 0),
      time: candle.time,
      price: candle.high + atrNow * 0.08,
      position: 'aboveBar',
      kind: 'sell-arrow',
      color: COLORS.candleDown,
      cycleStart: setup.cycleStart,
      setupStart: setup.index - lookback + 1,
      setupFirstHigh: setup.firstHigh,
      setupFirstLow: setup.setupLow,
    });
  }

  return filterConfluenceSpacing(rawMarkers, minGap);
}

function computeAddMarkers(candles, levels, { atrValues, ksi, bullishness, trendPhases, levelsAt }) {
  const minGap = levels.interval === '1d' ? 8 : 10;
  const lookback = levels.interval === '1d' ? 5 : 8;
  const rawMarkers = [];
  const sessionTable = perSession(levelsAt, (levels) => {
    const touchRange = clamp(Math.abs(Number(levels.ktrStep || 0)) * 0.12, 0.8, 3.2);
    const addLevels = [
      { name: 'KTR+2', price: levels.ktrPlus2 },
      { name: 'KTR+1', price: levels.ktrPlus1 },
      { name: 'Pivot 02', price: levels.pivot2 },
      { name: 'MLP', price: levels.mlp },
      { name: 'OP', price: levels.op },
      { name: 'Pivot 01', price: levels.pivot1 },
      { name: '30MA', price: levels.ma30 },
      { name: 'KTR-1', price: levels.ktrMinus1 },
      { name: 'KTR-2', price: levels.ktrMinus2 },
    ].filter((item) => Number.isFinite(Number(item.price)));

    const nearestTouchedLevel = (price) => addLevels
      .map((item) => ({ ...item, distance: Math.abs(price - Number(item.price)) }))
      .sort((a, b) => a.distance - b.distance)[0] || null;
    return { touchRange, nearestTouchedLevel };
  });

  for (let i = lookback; i < candles.length; i += 1) {
    const candle = candles[i];
    const previous = candles[i - 1];
    const { touchRange, nearestTouchedLevel } = sessionTable(i);
    const atrNow = Math.max(atrValues[i] || candle.high - candle.low, Number.EPSILON);
    const range = Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open), Number.EPSILON);
    const lowerWick = Math.min(candle.open, candle.close) - candle.low;
    const upperWick = candle.high - Math.max(candle.open, candle.close);
    const recent = candles.slice(Math.max(0, i - lookback), i);
    const buyTrendCount = recent.filter((_, offset) => (
      displayedCandleSide(candles, trendPhases, i - recent.length + offset) === 'buy'
    )).length;
    const sellTrendCount = recent.length - buyTrendCount;
    const buyLevel = nearestTouchedLevel(candle.low);
    const sellLevel = nearestTouchedLevel(candle.high);
    const touchedBuyLevel = Boolean(buyLevel && buyLevel.distance <= touchRange);
    const touchedSellLevel = Boolean(sellLevel && sellLevel.distance <= touchRange);
    const ksiBuy = ksi[i]?.color === COLORS.boysBuy;
    const ksiSell = ksi[i]?.color === COLORS.boysSell;
    const bearishNow = bearishnessValue(bullishness, i);
    const bearishPrev = bearishnessValue(bullishness, i - 1);
    const bearishEasing = bearishNow >= bearishPrev || bearishNow === 0;
    const bearishPressing = bearishNow < 0 || bearishNow < bearishPrev;
    const buyAdd = touchedBuyLevel
      && buyTrendCount >= Math.ceil(recent.length * 0.58)
      && candle.close >= Number(buyLevel.price)
      && (candle.close > candle.open || lowerWick / range >= 0.28 || candle.close > previous.close)
      && ksiBuy
      && bearishEasing;
    const sellAdd = touchedSellLevel
      && sellTrendCount >= Math.ceil(recent.length * 0.58)
      && candle.close <= Number(sellLevel.price)
      && (candle.close < candle.open || upperWick / range >= 0.28 || candle.close < previous.close)
      && ksiSell
      && bearishPressing;

    if (buyAdd) {
      rawMarkers.push({
        index: i,
        score: 1.45 + Math.min(lowerWick / range, 1) + Math.min((touchRange - buyLevel.distance) / atrNow, 0.6),
        time: candle.time,
        price: candle.low - atrNow * 0.08,
        position: 'belowBar',
        kind: 'buy-arrow',
        color: COLORS.blinkGreen,
        label: 'BUY ADD',
        strategy: 'add-pullback',
        strategyLabel: `ADD pullback ${buyLevel.name}`,
        setupFirstLow: Math.min(candle.low, previous.low),
        setupFirstHigh: Math.max(candle.high, previous.high),
      });
    }

    if (sellAdd) {
      rawMarkers.push({
        index: i,
        score: 1.45 + Math.min(upperWick / range, 1) + Math.min((touchRange - sellLevel.distance) / atrNow, 0.6),
        time: candle.time,
        price: candle.high + atrNow * 0.08,
        position: 'aboveBar',
        kind: 'sell-arrow',
        color: COLORS.candleDown,
        label: 'SELL ADD',
        strategy: 'add-pullback',
        strategyLabel: `ADD pullback ${sellLevel.name}`,
        setupFirstHigh: Math.max(candle.high, previous.high),
        setupFirstLow: Math.min(candle.low, previous.low),
      });
    }
  }

  return filterConfluenceSpacing(rawMarkers, minGap);
}

function computeCycleContinuationAddMarkers(candles, levels, { atrValues, ksi, bullishness, trendPhases, levelsAt }) {
  const trendLookback = levels.interval === '1d' ? 5 : 7;
  const pullbackLookback = levels.interval === '1d' ? 2 : 3;
  const minGap = levels.interval === '1d' ? 4 : 5;
  const rawMarkers = [];
  const sessionTable = perSession(levelsAt, (levels) => {
    const touchRange = clamp(Math.abs(Number(levels.ktrStep || 0)) * 0.18, 1.1, 4.5);
    const addLevels = [
      { name: 'KTR+3', price: levels.ktrPlus3 },
      { name: 'KTR+2', price: levels.ktrPlus2 },
      { name: 'KTR+1', price: levels.ktrPlus1 },
      { name: 'Pivot 01', price: levels.pivot1 },
      { name: 'MLP', price: levels.mlp },
      { name: 'OP', price: levels.op },
      { name: '30MA', price: levels.ma30 },
      { name: 'KTR-1', price: levels.ktrMinus1 },
      { name: 'KTR-2', price: levels.ktrMinus2 },
      { name: 'KTR-3', price: levels.ktrMinus3 },
      { name: 'Pivot 02', price: levels.pivot2 },
      { name: 'KCB 01', price: levels.kcb01 },
      { name: 'KCB 02', price: levels.kcb02 },
      { name: 'KCB 03', price: levels.kcb03 },
    ].filter((item) => Number.isFinite(Number(item.price)));

    const nearestTouchedLevel = (prices) => {
      let best = null;
      for (const price of prices) {
        if (!Number.isFinite(price)) continue;
        for (const level of addLevels) {
          const distance = Math.abs(price - Number(level.price));
          if (!best || distance < best.distance) best = { ...level, distance };
        }
      }
      return best;
    };
    return { touchRange, nearestTouchedLevel };
  });

  for (let i = trendLookback + pullbackLookback; i < candles.length; i += 1) {
    const candle = candles[i];
    const previous = candles[i - 1];
    const { touchRange, nearestTouchedLevel } = sessionTable(i);
    if (!candle || !previous) continue;

    const side = displayedCandleSide(candles, trendPhases, i);
    const isBuy = side === 'buy';
    const sideColor = isBuy ? COLORS.boysBuy : COLORS.boysSell;
    if (candleSide(candle) !== side) continue;

    const trendStart = i - pullbackLookback - trendLookback;
    const pullbackStart = i - pullbackLookback;
    const trendWindow = candles.slice(trendStart, pullbackStart);
    const pullbackWindow = candles.slice(pullbackStart, i);
    if (!trendWindow.length || !pullbackWindow.length) continue;

    const trendCount = trendWindow.filter((_, offset) => (
      displayedCandleSide(candles, trendPhases, trendStart + offset) === side
    )).length;
    const ksiTrendCount = trendWindow.filter((_, offset) => ksi[trendStart + offset]?.color === sideColor).length;
    const oppositePullbacks = pullbackWindow.filter((item) => candleSide(item) !== side);
    if (!oppositePullbacks.length) continue;

    const atrNow = Math.max(atrValues[i] || candle.high - candle.low, Number.EPSILON);
    const range = Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open), Number.EPSILON);
    const lowerWickRatio = (Math.min(candle.open, candle.close) - candle.low) / range;
    const upperWickRatio = (candle.high - Math.max(candle.open, candle.close)) / range;
    const trendLow = Math.min(...trendWindow.map((item) => item.low));
    const trendHigh = Math.max(...trendWindow.map((item) => item.high));
    const pullbackLow = Math.min(...pullbackWindow.map((item) => item.low));
    const pullbackHigh = Math.max(...pullbackWindow.map((item) => item.high));
    const noStructureBreak = isBuy
      ? pullbackLow >= trendLow - atrNow * 0.35
      : pullbackHigh <= trendHigh + atrNow * 0.35;
    const touchedLevel = isBuy
      ? nearestTouchedLevel([pullbackLow, candle.low, Math.min(candle.open, candle.close)])
      : nearestTouchedLevel([pullbackHigh, candle.high, Math.max(candle.open, candle.close)]);
    const nearLevelOk = Boolean(touchedLevel && touchedLevel.distance <= touchRange);
    const reclaimedLevel = Boolean(touchedLevel && (
      isBuy ? candle.close >= Number(touchedLevel.price) : candle.close <= Number(touchedLevel.price)
    ));
    const reactionOk = isBuy
      ? candle.close >= candle.open || candle.close > previous.close || lowerWickRatio >= 0.22
      : candle.close <= candle.open || candle.close < previous.close || upperWickRatio >= 0.22;
    const ksiOk = ksi[i]?.color === sideColor || ksi[i - 1]?.color === sideColor;
    const bearishNow = bearishnessValue(bullishness, i);
    const bearishPrev = bearishnessValue(bullishness, i - 1);
    const pressureOk = isBuy
      ? bearishNow === 0 || bearishNow >= bearishPrev
      : bearishNow < 0 && (bearishNow <= bearishPrev || bearishNow < -120);
    const trendPoint = trendCount >= Math.ceil(trendWindow.length * 0.66)
      && ksiTrendCount >= Math.ceil(trendWindow.length * 0.55);
    const pullbackPoint = noStructureBreak && oppositePullbacks.length >= 1;
    const levelPoint = nearLevelOk && (reclaimedLevel || reactionOk);
    const pressurePoint = ksiOk && pressureOk;
    const triggerPoint = reactionOk && candleSide(candle) === side;
    const confluenceScore = [trendPoint, pullbackPoint, levelPoint, pressurePoint, triggerPoint]
      .filter(Boolean).length;

    if (!trendPoint || !pullbackPoint || !levelPoint || confluenceScore < 3) continue;

    rawMarkers.push({
      index: i,
      score: 2.1 + confluenceScore * 0.24 + Math.max((touchRange - (touchedLevel?.distance || touchRange)) / atrNow, 0),
      time: candle.time,
      price: isBuy ? candle.low - atrNow * 0.1 : candle.high + atrNow * 0.1,
      position: isBuy ? 'belowBar' : 'aboveBar',
      kind: isBuy ? 'buy-arrow' : 'sell-arrow',
      color: isBuy ? COLORS.blinkGreen : COLORS.candleDown,
      label: isBuy ? 'BUY ADD' : 'SELL ADD',
      strategy: 'cycle-continuation-add',
      strategyLabel: `ADD chu kỳ: kéo ngược + hội tụ ${touchedLevel?.name || 'level'}`,
      entry: candle.close,
      setupFirstLow: Math.min(trendLow, pullbackLow, candle.low),
      setupFirstHigh: Math.max(trendHigh, pullbackHigh, candle.high),
    });
  }

  return filterConfluenceSpacing(rawMarkers, minGap);
}

function computeIndicators(candles, levels, options = {}) {
  hideDiamondSignals = options.hideDiamondSignals === true;
  hideProbabilitySignals = options.hideProbabilitySignals === true;
  hideAddSignals = options.hideAddSignals === true;
  const atrValues = atr(candles, 14);
  const closes = candles.map((item) => item.close);
  const emaFast = ema(closes, 8);
  const emaSlow = ema(closes, 21);
  const emaTrigger = ema(closes, 5);
  const trendPhases = computeTrendPhases(candles);

  let previousKsi = 2.2;
  let previousBoysSide = candleSide(candles[0]) === 'buy' ? 'buy' : 'sell';
  const ksi = candles.map((candle, index) => {
    const atrNow = Math.max(atrValues[index], Number.EPSILON);
    const prevTrigger = emaTrigger[index - 1] ?? emaTrigger[index];
    const prevCandle = candles[index - 1] || candle;
    const volAvg = Math.max(sma(candles, 20, index, 'volume'), Number.EPSILON);
    const range = Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open));
    const bodySize = Math.abs(candle.close - candle.open);
    const trend = (emaFast[index] - emaSlow[index]) / atrNow;
    const triggerSlope = (emaTrigger[index] - prevTrigger) / atrNow;
    const volumeRatio = clamp(candle.volume / volAvg, 0.25, 2.8);
    const volumeChange = clamp(candle.volume / Math.max(prevCandle.volume || 1, Number.EPSILON), 0.35, 2.8);
    const rangePower = clamp(range / atrNow, 0.12, 2.85);
    const bodyPower = clamp(bodySize / atrNow, 0, 2.25);
    const closeImpulse = clamp(Math.abs(candle.close - prevCandle.close) / atrNow, 0, 2.45);
    const momentumImpulse = clamp(Math.abs(triggerSlope) * 1.2 + Math.abs(trend) * 0.55, 0, 2.2);
    const volumeImpulse = Math.max(volumeRatio, (volumeRatio + volumeChange) / 2);
    const raw = clamp(
      0.32 +
        volumeImpulse * 0.78 +
        rangePower * 0.72 +
        bodyPower * 0.38 +
        closeImpulse * 0.3 +
        momentumImpulse * 0.18,
      0.25,
      4,
    );
    const value = clamp(lerp(previousKsi, raw, 0.62), 0.25, 4);
    previousKsi = value;
    previousBoysSide = computeBoysSide(candles, index, {
      atrValues,
      emaFast,
      emaSlow,
      emaTrigger,
      previousSide: previousBoysSide,
    });

    return {
      time: candle.time,
      value,
      color: previousBoysSide === 'buy' ? COLORS.boysBuy : COLORS.boysSell,
    };
  });

  const bullishness = candles.map((candle, index) => {
    const atrNow = Math.max(atrValues[index], Number.EPSILON);
    const prevCandle = candles[index - 1] || candle;
    const prevClose = prevCandle.close ?? candle.open;
    const volAvg = Math.max(sma(candles, 20, index, 'volume'), Number.EPSILON);
    const range = Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open), Number.EPSILON);
    const upperWick = candle.high - Math.max(candle.open, candle.close);
    const lowerClose = (candle.high - candle.close) / range;
    const volumeRatio = clamp(candle.volume / volAvg, 0.35, 2.6);
    const rangePower = clamp(range / atrNow, 0.15, 2.8);
    const trendPressure = clamp((emaSlow[index] - emaFast[index]) / atrNow, -1.6, 2.6);
    const closePressure = clamp((prevClose - candle.close) / atrNow, -1.4, 2.5);
    const positionPressure = clamp((emaFast[index] - candle.close) / atrNow, -1.4, 2.4);
    const wickPressure = clamp(upperWick / atrNow, 0, 1.8);
    const phasePressure = trendPhases[index]?.side === 'sell' ? 0.48 : -0.32;
    const rawPressure =
      trendPressure * 0.95 +
      closePressure * 1.2 +
      positionPressure * 0.72 +
      wickPressure * 0.38 +
      lowerClose * 0.42 +
      phasePressure;
    const activity = 0.78 + volumeRatio * 0.28 + rangePower * 0.24;
    const pressure = rawPressure * activity;
    const value = pressure > 0.2 ? -clamp(pressure * 92 + 42, 40, 400) : 0;
    return {
      time: candle.time,
      value,
      color: COLORS.blue,
    };
  });

  const context = {
    atrValues,
    emaFast,
    emaSlow,
    ksi,
    bullishness,
    trendPhases,
    levelsAt: options.levelsAt || (() => levels),
  };
  const diamondMarkers = hideDiamondSignals ? [] : computeDiamondMarkers(candles, levels, context);
  const diamondLine = latestDiamondLineFromMarkers(candles, diamondMarkers);
  const diamondLineTradeMarkers = hideDiamondSignals
    ? []
    : computeDiamondLineTradeMarkers(candles, diamondLine, context);
  const probabilityMarkers = computeHighProbabilityMarkers(candles, levels, context);
  const buyConfluenceMarkers = computeBuyConfluenceMarkers(candles, levels, context);
  const sellConfluenceMarkers = computeSellConfluenceMarkers(candles, levels, context);
  const baseConfluenceMarkers = filterMarkersByOutcomeGap(
    filterMarkersByTrendAndVolatility(
      filterConfluenceSpacing(
        [...probabilityMarkers, ...buyConfluenceMarkers, ...sellConfluenceMarkers],
        levels.interval === '1d' ? 6 : 5,
      ),
      candles,
      context,
    ),
    candles,
  );
  const baseMarkers = [...baseConfluenceMarkers].sort((a, b) => a.index - b.index);
  const tpWindowAddMarkers = hideAddSignals ? [] : computeTpWindowAddMarkers(candles, levels, context, baseMarkers);
  const rawAddMarkers = hideAddSignals ? [] : computeAddMarkers(candles, levels, context);
  const cycleContinuationAddMarkers = hideAddSignals ? [] : computeCycleContinuationAddMarkers(candles, levels, context);
  const trueAddMarkers = hideAddSignals
    ? []
    : [
        ...tpWindowAddMarkers,
        ...cycleContinuationAddMarkers,
        ...filterTpWindowAddSignals(filterTrueAddSignals(rawAddMarkers, baseMarkers), baseMarkers, candles),
      ];
  const confluenceMarkers = mergeTradeMarkers(baseMarkers, trueAddMarkers, levels.interval === '1d' ? 2 : 2);
  const tradeMarkers = [...confluenceMarkers].sort((a, b) => a.index - b.index);
  const visibleTradeMarkers = diamondLine && !hideDiamondSignals
    ? tradeMarkers.filter((marker) => marker.index < diamondLine.index)
    : tradeMarkers;
  const markers = gradeTradeMarkers(
    [...diamondMarkers, ...visibleTradeMarkers, ...diamondLineTradeMarkers].sort((a, b) => a.index - b.index),
    candles,
  ).map((marker) => (markerSignalSide(marker)
    ? { ...marker, takeProfits: takeProfitTargets(candles, marker, context.levelsAt(marker.index)) }
    : marker));

  // New RT candles, price leaving a zone and the trend structure are decided on
  // closed candles only: the forming candle can still change. Like Nosd, the
  // forming candle's wick may already finish a zone (a wick only grows, so a
  // zone it finished never comes back: no flicker).
  const closedCandles = withoutFormingCandle(candles, options.interval);
  const rtZones = options.rt && options.rt.enabled === false
    ? []
    : computeRtZones(candles, { ...options.rt, formingLast: closedCandles.length < candles.length });

  const trend = computeTrendStructure(closedCandles, options.interval, options.trend, options.trendFrames);
  const smc = computeSmc(closedCandles, options.smc, { atrValues, swingStructure });
  return { ksi, bullishness, markers, trendPhases, diamondLine, rtZones, trend, smc };
}

// ---- RT (retest) zones ----------------------------------------------------
// RT SELL: the first red candle after a run of green candles (the turn at
// the top of a push). RT BUY: the first green candle after a run of reds.
// The zone is that candle's full range (wicks included). It is shown once a
// later candle sits completely outside it; it expires when price closes
// (or wicks) through it from the other side.
const RT_DEFAULTS = {
  enabled: true,
  // Like Nosd: when a zone is confirmed, a still-valid zone of the OTHER side
  // that it overlaps (any amount) is finished. Checked against Nosd's replay:
  // XAUUSD 17/12, SELL 11:35 disappears the bar BUY 12:00 is confirmed.
  oppositeDrop: 'any', // off | any | percent (uses overlapPercent)
  side: 'both', // both | sell | buy
  leaveMode: 'leave', // leave: a candle fully outside the zone; confirm: a close beyond it
  discardMode: 'close', // before leaving: drop the RT candle on a close (or 'wick') beyond its far side
  expireMode: 'close', // close: a close through the zone; touch: price touching it
  wickThrough: true, // a wick going right through the zone also expires it
  overlapKeepNewest: true,
  overlapPercent: 50,
  insideDropsOld: true,
  // fixed: one zone per side, kept until price breaks it or a new period starts
  // (see holdPeriod); newest: a newer zone replaces it (then the overlap
  // options and maxActivePerSide apply).
  holdMode: 'fixed',
  maxActivePerSide: 1, // like Nosd: draw only the newest still-valid zone per side
  minOpposite: 1,
  requireExtreme: false,
  emaFilter: false,
  emaLength: 50,
  showOnlyAfterLeave: true,
  keepExpired: true,
  maxZones: 60,
};

function normalizeRtOptions(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const pick = (key, allowed) => (allowed.includes(raw[key]) ? raw[key] : RT_DEFAULTS[key]);
  const bool = (key) => (typeof raw[key] === 'boolean' ? raw[key] : RT_DEFAULTS[key]);
  const int = (key, min, max) => {
    const value = Math.round(Number(raw[key]));
    return Number.isFinite(value) ? clamp(value, min, max) : RT_DEFAULTS[key];
  };
  return {
    enabled: bool('enabled'),
    side: pick('side', ['both', 'sell', 'buy']),
    leaveMode: pick('leaveMode', ['leave', 'confirm']),
    discardMode: pick('discardMode', ['close', 'wick']),
    expireMode: pick('expireMode', ['close', 'touch']),
    wickThrough: bool('wickThrough'),
    overlapKeepNewest: bool('overlapKeepNewest'),
    overlapPercent: int('overlapPercent', 1, 100),
    insideDropsOld: bool('insideDropsOld'),
    holdMode: pick('holdMode', ['fixed', 'newest']),
    maxActivePerSide: int('maxActivePerSide', 1, 20),
    minOpposite: int('minOpposite', 1, 10),
    requireExtreme: bool('requireExtreme'),
    emaFilter: bool('emaFilter'),
    emaLength: int('emaLength', 2, 400),
    showOnlyAfterLeave: bool('showOnlyAfterLeave'),
    keepExpired: bool('keepExpired'),
    maxZones: int('maxZones', 1, 300),
    formingLast: raw.formingLast === true,
    oppositeDrop: pick('oppositeDrop', ['off', 'any', 'percent']),
  };
}

const INTERVAL_SECONDS = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };

// Drops the last candle while it is still forming (its period has not ended).
function withoutFormingCandle(candles, interval, nowSeconds = Date.now() / 1000) {
  const seconds = INTERVAL_SECONDS[interval];
  const last = candles?.at?.(-1);
  if (!seconds || !last || candles.length < 4) return candles;
  return Number(last.time) + seconds > nowSeconds ? candles.slice(0, -1) : candles;
}

function rtCandleColor(candle) {
  if (candle.close > candle.open) return 'green';
  if (candle.close < candle.open) return 'red';
  return 'flat';
}

function computeRtZones(candles, rawOptions) {
  const opts = normalizeRtOptions(rawOptions);
  if (!Array.isArray(candles) || candles.length < 3) return [];
  const emaValues = opts.emaFilter ? ema(candles.map((item) => item.close), opts.emaLength) : null;
  const pending = [];
  const shown = [];
  let nextId = 1;

  // Does zone `newer` cover enough of `older` to replace it?
  const replaces = (newer, older) => {
    const height = older.top - older.bottom;
    const covered = Math.max(0, Math.min(older.top, newer.top) - Math.max(older.bottom, newer.bottom));
    const inside = newer.top <= older.top && newer.bottom >= older.bottom;
    return (height > 0 && (covered / height) * 100 >= opts.overlapPercent) || (opts.insideDropsOld && inside);
  };

  const fixed = opts.holdMode !== 'newest';

  const showZone = (zone, index) => {
    if (!fixed && opts.overlapKeepNewest) {
      // "Newest" means the later RT candle, not the zone that happened to be
      // confirmed later: an older zone confirmed on the same bar as (or after)
      // a newer overlapping one must not wipe the newer one out.
      const newerCover = shown.some((other) => other.side === zone.side && other.status === 'active'
        && other.index > zone.index && replaces(other, zone));
      if (newerCover) {
        zone.dropped = true;
        return;
      }
      for (let k = shown.length - 1; k >= 0; k -= 1) {
        const old = shown[k];
        if (old.side !== zone.side || old.status !== 'active' || old.index > zone.index) continue;
        if (replaces(zone, old)) shown.splice(k, 1);
      }
    }
    if (!fixed && opts.oppositeDrop !== 'off') {
      for (const old of shown) {
        if (old.side === zone.side || old.status !== 'active' || old.index > zone.index) continue;
        const overlap = Math.min(old.top, zone.top) - Math.max(old.bottom, zone.bottom);
        if (overlap <= 0) continue;
        if (opts.oppositeDrop === 'percent' && !replaces(zone, old)) continue;
        old.status = 'expired';
        old.endIndex = index ?? zone.index;
      }
    }
    zone.shown = true;
    zone.shownIndex = index ?? zone.index;
    zone.leftIndex = index;
    shown.push(zone);
  };

  const formingIndex = opts.formingLast ? candles.length - 1 : -1;

  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i];
    const forming = i === formingIndex;

    // 1. Candidates waiting for price to leave the zone.
    for (const zone of pending.slice()) {
      const k = pending.indexOf(zone);
      if (zone.index >= i) continue;
      const isBuy = zone.side === 'buy';
      // A close only counts once the candle has closed.
      const brokeFarSide = (!forming || opts.discardMode === 'wick') && (isBuy
        ? (opts.discardMode === 'wick' ? candle.low : candle.close) < zone.bottom
        : (opts.discardMode === 'wick' ? candle.high : candle.close) > zone.top);
      if (brokeFarSide) {
        pending.splice(k, 1);
        if (zone.shown) {
          zone.status = 'expired';
          zone.endIndex = i;
        }
        continue;
      }
      // Price leaving a zone is only judged on closed candles (Nosd too).
      const left = !forming && (opts.leaveMode === 'confirm'
        ? (isBuy ? candle.close > zone.top : candle.close < zone.bottom)
        : (isBuy ? candle.low > zone.top : candle.high < zone.bottom));
      if (left) {
        pending.splice(k, 1);
        if (zone.shown) {
          zone.leftIndex = i;
        } else {
          showZone(zone, i);
        }
      }
    }

    // 2. Live zones: expire when price comes back through them.
    for (const zone of shown) {
      if (zone.status !== 'active' || zone.leftIndex === undefined || zone.leftIndex >= i || pending.includes(zone)) continue;
      const isBuy = zone.side === 'buy';
      const closedThrough = !forming && (isBuy ? candle.close < zone.bottom : candle.close > zone.top);
      const wickedThrough = opts.wickThrough && (isBuy ? candle.low < zone.bottom : candle.high > zone.top);
      const touched = opts.expireMode === 'touch' && (isBuy ? candle.low <= zone.top : candle.high >= zone.bottom);
      if (closedThrough || wickedThrough || touched) {
        zone.status = 'expired';
        zone.endIndex = i;
      } else if (zone.retestIndex === undefined && (isBuy ? candle.low <= zone.top : candle.high >= zone.bottom)) {
        zone.retestIndex = i;
      }
    }

    // 3. Is this candle a new RT candle? (never the forming one)
    if (forming) continue;
    const color = rtCandleColor(candle);
    if (color === 'flat') continue;
    const side = color === 'red' ? 'sell' : 'buy';
    if (opts.side !== 'both' && opts.side !== side) continue;
    const opposite = color === 'red' ? 'green' : 'red';
    let run = 0;
    for (let j = i - 1; j >= 0 && rtCandleColor(candles[j]) === opposite; j -= 1) run += 1;
    if (run < opts.minOpposite) continue;
    if (opts.requireExtreme) {
      let extreme = true;
      for (let j = i - run; j < i; j += 1) {
        if (side === 'sell' ? candles[j].high > candle.high : candles[j].low < candle.low) {
          extreme = false;
          break;
        }
      }
      if (!extreme) continue;
    }
    if (emaValues && (side === 'sell' ? candle.close > emaValues[i] : candle.close < emaValues[i])) continue;

    const zone = {
      id: nextId,
      side,
      index: i,
      top: candle.high,
      bottom: candle.low,
      status: 'active',
      shown: false,
    };
    nextId += 1;
    pending.push(zone);
    if (!opts.showOnlyAfterLeave) showZone(zone, undefined);
  }

  if (fixed) return holdZones(candles, shown, opts).map((zone) => rtZoneResult(candles, zone));

  // Like Nosd: of the zones still valid, only the newest per side are drawn
  // (an older one comes back if the newer one gets broken).
  const newestLive = new Set();
  for (const side of ['buy', 'sell']) {
    shown
      .filter((zone) => zone.side === side && zone.status === 'active')
      .sort((a, b) => a.index - b.index)
      .slice(-opts.maxActivePerSide)
      .forEach((zone) => newestLive.add(zone));
  }

  const result = shown
    .slice()
    .sort((a, b) => a.index - b.index)
    .filter((zone) => (zone.status === 'active' ? newestLive.has(zone) : opts.keepExpired))
    .slice(-opts.maxZones)
    .map((zone) => rtZoneResult(candles, zone));
  return result;
}

function rtZoneResult(candles, zone) {
  return {
    side: zone.side,
    status: zone.status,
    time: candles[zone.index].time,
    endTime: zone.endIndex !== undefined ? candles[zone.endIndex].time : null,
    leftTime: zone.leftIndex !== undefined ? candles[zone.leftIndex].time : null,
    retestTime: zone.retestIndex !== undefined ? candles[zone.retestIndex].time : null,
    top: quantizePrice(zone.top),
    bottom: quantizePrice(zone.bottom),
  };
}

// How long a zone is held: a trading day, a third of it on M1 (the chart only
// has 1000 candles there), a week on H4, 30 days on D1. Gold's trading day
// starts at 22:00 / 23:00 UTC (05:00 / 06:00 in Vietnam), its week on Sunday.
function holdPeriod(candles) {
  let step = Infinity;
  for (let i = 1; i < candles.length; i += 1) step = Math.min(step, candles[i].time - candles[i - 1].time);
  const seconds = step <= 60 ? 8 * 3600 : step < 14400 ? 86400 : step < 86400 ? 7 * 86400 : step < 7 * 86400 ? 30 * 86400 : 365 * 86400;
  return (time) => Math.floor((Number(time) + 2 * 3600 - 4 * 86400) / seconds);
}

// Picks one zone per side and keeps it: a newer zone waits until the held one
// is broken or the next period starts. Each pick is the newest valid zone known
// at that candle that does not overlap the zone held on the other side, so
// later candles never change an earlier pick. Only zones of this period and
// the one before count: how much history the chart loaded must not matter.
function holdZones(candles, zones, opts) {
  const held = { sell: null, buy: null };
  const past = new Map(); // zone -> candle where it stopped being held
  const waiting = zones.slice().sort((a, b) => a.shownIndex - b.shownIndex || a.index - b.index);
  const known = { sell: [], buy: [] };
  const periodOf = holdPeriod(candles);
  let cursor = 0;
  let periodStart = 0;
  let previousStart = 0;
  for (let i = 0; i < candles.length; i += 1) {
    while (cursor < waiting.length && waiting[cursor].shownIndex <= i) {
      known[waiting[cursor].side].push(waiting[cursor]);
      cursor += 1;
    }
    const newPeriod = i > 0 && periodOf(candles[i].time) !== periodOf(candles[i - 1].time);
    if (newPeriod) {
      previousStart = periodStart;
      periodStart = i;
    }
    for (const side of ['sell', 'buy']) {
      const current = held[side];
      if (current && (newPeriod || current.endIndex === i)) {
        past.set(current, i);
        held[side] = null;
      }
    }
    for (const side of ['sell', 'buy']) {
      if (held[side]) continue;
      known[side] = known[side].filter((zone) => zone.index >= previousStart && (zone.endIndex === undefined || zone.endIndex > i));
      const other = held[side === 'sell' ? 'buy' : 'sell'];
      const free = known[side].filter((zone) => !other || zone.top <= other.bottom || zone.bottom >= other.top);
      if (!free.length) continue;
      held[side] = free.reduce((best, zone) => (zone.index > best.index ? zone : best));
      past.delete(held[side]);
    }
  }
  const live = [held.sell, held.buy].filter(Boolean).map((zone) => ({ ...zone, status: 'active', endIndex: undefined }));
  const ended = opts.keepExpired
    ? [...past].map(([zone, endIndex]) => ({ ...zone, status: 'expired', endIndex }))
    : [];
  return [...ended, ...live].sort((a, b) => a.index - b.index).slice(-opts.maxZones);
}

// ---- Trend: H4 · H1 · M15 + the chart's timeframe ---------------------------
// Direction comes from market structure (breaks of confirmed swing highs /
// lows), cross-checked with EMA 34/89; ADX says whether the move is strong.
const TREND_TF_SECONDS = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
const TREND_FRAMES = ['4h', '1h', '15m'];
const TREND_DEFAULTS = {
  enabled: true,
  pivotLength: 5,
  adxLength: 14,
  adxWeak: 20,
};

function normalizeTrendOptions(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const int = (key, min, max) => {
    const value = Math.round(Number(raw[key]));
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : TREND_DEFAULTS[key];
  };
  return {
    enabled: raw.enabled !== false,
    pivotLength: int('pivotLength', 1, 20),
    adxLength: int('adxLength', 2, 100),
    adxWeak: int('adxWeak', 1, 100),
  };
}

function aggregateCandles(candles, seconds) {
  const out = [];
  for (const candle of candles) {
    const bucket = Math.floor(candle.time / seconds) * seconds;
    const last = out[out.length - 1];
    if (last && last.time === bucket) {
      last.high = Math.max(last.high, candle.high);
      last.low = Math.min(last.low, candle.low);
      last.close = candle.close;
    } else {
      out.push({ time: bucket, open: candle.open, high: candle.high, low: candle.low, close: candle.close });
    }
  }
  return out;
}

// Real higher-timeframe candles when the client sent them, brought up to date
// with the chart's newest candles; otherwise built from the chart's candles.
function trendFrameCandles(name, chartCandles, provided) {
  const seconds = TREND_TF_SECONDS[name];
  const built = aggregateCandles(chartCandles, seconds);
  if (!Array.isArray(provided) || provided.length < 10) return built;
  const frame = provided.map((c) => ({ ...c }));
  const lastTime = frame[frame.length - 1].time;
  for (const bar of built) {
    if (bar.time < lastTime) continue;
    if (bar.time === lastTime) {
      const last = frame[frame.length - 1];
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
    } else frame.push(bar);
  }
  return frame;
}

function emaSeries(values, length) {
  const k = 2 / (length + 1);
  const out = [];
  let prev = null;
  for (const value of values) {
    prev = prev === null ? value : value * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function adxLast(candles, length) {
  if (candles.length < length * 2 + 1) return null;
  let tr = 0;
  let plus = 0;
  let minus = 0;
  let adx = null;
  const dxs = [];
  for (let i = 1; i < candles.length; i += 1) {
    const c = candles[i];
    const p = candles[i - 1];
    const up = c.high - p.high;
    const down = p.low - c.low;
    const pdm = up > down && up > 0 ? up : 0;
    const mdm = down > up && down > 0 ? down : 0;
    const t = Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    if (i <= length) {
      tr += t;
      plus += pdm;
      minus += mdm;
      if (i < length) continue;
    } else {
      tr = tr - tr / length + t;
      plus = plus - plus / length + pdm;
      minus = minus - minus / length + mdm;
    }
    const pdi = tr ? (100 * plus) / tr : 0;
    const mdi = tr ? (100 * minus) / tr : 0;
    const dx = pdi + mdi ? (100 * Math.abs(pdi - mdi)) / (pdi + mdi) : 0;
    if (adx === null) {
      dxs.push(dx);
      if (dxs.length === length) adx = dxs.reduce((a, b) => a + b, 0) / length;
    } else adx = (adx * (length - 1) + dx) / length;
  }
  return adx;
}

// One pass over the candles. A swing high/low is confirmed `length` bars after
// it forms. A close over the structure high is a break up; the trend then only
// turns down on a close under the low that leg started from (the "protected"
// low), not on every pullback low. Same for downtrends.
// The structure high is the highest unbroken swing high: a lower high that
// forms inside a pullback does not replace it, so closing over that lower high
// is not a new break and does not move the protected low up. Only a close over
// the leg's real top does (higher high = new break, like Nosd / SMC structure).
function swingStructure(candles, length) {
  const trend = new Array(candles.length).fill(0);
  const events = [];
  let lastHigh = null;
  let lastLow = null;
  let state = 0;
  let guard = null; // { price, index }: close beyond it flips the trend
  const extreme = (from, to, pick) => {
    let best = from;
    for (let k = from + 1; k <= to; k += 1) {
      if (pick === 'low' ? candles[k].low < candles[best].low : candles[k].high > candles[best].high) best = k;
    }
    return { index: best, price: pick === 'low' ? candles[best].low : candles[best].high };
  };
  for (let j = 0; j < candles.length; j += 1) {
    const p = j - length;
    if (p >= length) {
      let isHigh = true;
      let isLow = true;
      for (let k = p - length; k <= p + length && (isHigh || isLow); k += 1) {
        if (k === p) continue;
        if (k < p ? candles[k].high >= candles[p].high : candles[k].high > candles[p].high) isHigh = false;
        if (k < p ? candles[k].low <= candles[p].low : candles[k].low < candles[p].low) isLow = false;
      }
      if (isHigh && (!lastHigh || lastHigh.broken || candles[p].high > lastHigh.price)) {
        lastHigh = { index: p, price: candles[p].high, broken: false };
      }
      if (isLow && (!lastLow || lastLow.broken || candles[p].low < lastLow.price)) {
        lastLow = { index: p, price: candles[p].low, broken: false };
      }
    }
    const close = candles[j].close;
    if (state === 1 && guard && close < guard.price) {
      events.push({ index: j, dir: -1, change: true, level: guard.price, pivotIndex: guard.index });
      guard = extreme(guard.index, j, 'high');
      state = -1;
      // A new downtrend: its structure low is the next swing low that forms.
      lastLow = null;
    } else if (state === -1 && guard && close > guard.price) {
      events.push({ index: j, dir: 1, change: true, level: guard.price, pivotIndex: guard.index });
      guard = extreme(guard.index, j, 'low');
      state = 1;
      // A new uptrend: its structure high is the next swing high that forms.
      lastHigh = null;
    } else if (state !== -1 && lastHigh && !lastHigh.broken && close > lastHigh.price) {
      lastHigh.broken = true;
      events.push({ index: j, dir: 1, change: state !== 1, level: lastHigh.price, pivotIndex: lastHigh.index });
      guard = extreme(lastHigh.index, j, 'low');
      state = 1;
    } else if (state !== 1 && lastLow && !lastLow.broken && close < lastLow.price) {
      lastLow.broken = true;
      events.push({ index: j, dir: -1, change: state !== -1, level: lastLow.price, pivotIndex: lastLow.index });
      guard = extreme(lastLow.index, j, 'high');
      state = -1;
    }
    trend[j] = state;
  }
  return { trend, events, guard, state };
}

function analyseFrame(tf, candles, opts) {
  const structure = swingStructure(candles, opts.pivotLength);
  const closes = candles.map((c) => c.close);
  const ema34 = emaSeries(closes, 34).at(-1);
  const ema89 = emaSeries(closes, 89).at(-1);
  const close = closes.at(-1);
  const emaDir = close > ema34 && ema34 > ema89 ? 1 : close < ema34 && ema34 < ema89 ? -1 : 0;
  let dir = structure.state;
  if (dir === 0) dir = emaDir;
  const adx = adxLast(candles, opts.adxLength);
  const weak = dir !== 0 && ((adx !== null && adx < opts.adxWeak) || (emaDir !== 0 && emaDir !== dir));
  // Price that flips this frame: a close under the last swing low (uptrend)
  // or over the last swing high (downtrend).
  const flip = structure.state !== 0 && structure.guard
    ? {
        side: structure.state === 1 ? 'below' : 'above',
        price: structure.guard.price,
        time: candles[structure.guard.index]?.time ?? null,
      }
    : null;
  return {
    tf,
    trend: dir > 0 ? 'up' : dir < 0 ? 'down' : 'side',
    weak,
    adx: adx === null ? null : Math.round(adx * 10) / 10,
    flip,
    structure,
    candles,
  };
}

function trendAt(frame, time) {
  let lo = 0;
  let hi = frame.candles.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frame.candles[mid].time <= time) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const value = found > 0 ? frame.structure.trend[found - 1] : 0;
  return value > 0 ? 'up' : value < 0 ? 'down' : 'side';
}

function computeTrendStructure(candles, interval = '5m', rawOptions, providedFrames) {
  const opts = normalizeTrendOptions(rawOptions);
  if (!opts.enabled || !Array.isArray(candles) || candles.length < opts.pivotLength * 2 + 2) return null;
  const tf = TREND_TF_SECONDS[interval] ? interval : '5m';
  const given = providedFrames && typeof providedFrames === 'object' ? providedFrames : {};
  const names = TREND_FRAMES.filter((name) => TREND_TF_SECONDS[name] >= TREND_TF_SECONDS[tf]);
  const frames = names.map((name) =>
    analyseFrame(
      name,
      name === tf ? candles : withoutFormingCandle(trendFrameCandles(name, candles, given[name]), name),
      opts,
    ),
  );
  const chartFrame = frames.find((f) => f.tf === tf) || analyseFrame(tf, candles, opts);
  const byTf = Object.fromEntries([...frames, chartFrame].map((f) => [f.tf, f]));

  // The big picture is H4 + H1 (or the two highest frames available).
  const bigNames = ['4h', '1h'].filter((n) => byTf[n]);
  const bigTrends = bigNames.map((n) => byTf[n].trend);
  const big = bigTrends.length && bigTrends.every((t) => t === bigTrends[0]) ? bigTrends[0] : 'side';

  // Frames the chart's timeframe is compared with: the next two above it.
  const compareNames = TREND_FRAMES.slice().reverse().filter((n) => TREND_TF_SECONDS[n] > TREND_TF_SECONDS[tf]).slice(0, 2);
  const compare = compareNames.map((n) => ({ tf: n, trend: byTf[n].trend }));

  // Latest break on the chart's timeframe that changed its trend.
  const change = chartFrame.structure.events.filter((e) => e.change).at(-1);
  const lastBreak = change
    ? {
        dir: change.dir > 0 ? 'up' : 'down',
        level: change.level,
        pivotTime: candles[change.pivotIndex].time,
        time: candles[change.index].time,
        higher: compareNames.map((n) => ({ tf: n, trend: trendAt(byTf[n], candles[change.index].time) })),
      }
    : null;

  // Reversal levels, frames sharing a price grouped together.
  const order = [...new Set([...TREND_FRAMES, tf])].filter((n) => byTf[n]);
  const groups = [];
  for (const name of order) {
    const flip = byTf[name].flip;
    if (!flip) continue;
    const same = groups.find((g) => g.side === flip.side && Math.abs(g.price - flip.price) < 1e-6);
    // `time`: the swing the level comes from, taken from the smallest frame in the group.
    if (same) {
      same.tfs.push(name);
      if (TREND_TF_SECONDS[name] < TREND_TF_SECONDS[same.timeFrom]) {
        same.time = flip.time;
        same.timeFrom = name;
      }
    } else groups.push({ side: flip.side, price: flip.price, time: flip.time, timeFrom: name, tfs: [name] });
  }

  const rows = order.map((name) => ({ tf: name, trend: byTf[name].trend, weak: byTf[name].weak, adx: byTf[name].adx }));
  return {
    tf,
    big,
    bigFrames: bigNames,
    rows,
    chart: {
      trend: chartFrame.trend,
      weak: chartFrame.weak,
      flip: chartFrame.flip,
    },
    compare,
    flips: groups.map(({ timeFrom, ...group }) => group),
    lastBreak,
  };
}

module.exports = { computeLevels, computeSessionLevels, computeIndicators, computeRtZones, normalizeRtOptions, computeTrendStructure, formatPrice };

