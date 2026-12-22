const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { advanceSignal, mergeSignalProgress, monitorStart, signalResultPips, tradeLevels } = require('../signal-outcome');

const T = 1766400000;
const buy = {
  isBuy: true, side: 'BUY', interval: '5m', signalTime: T - 300, entry: 100, sl: 89, originalSl: 89, tp1: 105, tp2: 110, tp3: 115, tpHits: [], breakEvenMoved: false, closed: false,
};
const bar = (minute, low, high) => ({ time: T + minute * 60, low, high, close: (low + high) / 2 });
const run = (signal, ...bars) => {
  const { updates, events } = advanceSignal(signal, bars);
  return { signal: { ...signal, ...updates }, names: events.map((event) => event.result) };
};

test('a wick to SL or TP counts even if price came back', () => {
  assert.deepEqual(run(buy, bar(0, 88, 101)).names, ['SL']);
  assert.deepEqual(run(buy, bar(0, 99, 111), bar(1, 101, 102)).names, ['TP1', 'TP2']);
  const sell = { ...buy, isBuy: false, side: 'SELL', sl: 111, originalSl: 111, tp1: 95, tp2: 90, tp3: 85 };
  assert.deepEqual(run(sell, bar(0, 84, 101)).names, ['TP1', 'TP2', 'TP3']);
  assert.deepEqual(run(sell, bar(0, 99, 112)).names, ['SL']);
});

test('candles before the entry are ignored; SL wins inside one candle', () => {
  assert.equal(monitorStart(buy), T);
  assert.deepEqual(run(buy, bar(-1, 80, 120), bar(0, 99, 101)).names, []);
  assert.deepEqual(run(buy, bar(0, 88, 120)).names, ['SL']);
});

test('reading the forming candle again repeats nothing', () => {
  const first = run(buy, bar(0, 99, 106));
  assert.deepEqual(first.names, ['TP1']);
  // Same candle, its low under the entry was made before TP1.
  const again = run(first.signal, bar(0, 99, 106));
  assert.deepEqual(again.names, []);
  const later = run(again.signal, bar(0, 99, 106), bar(1, 99.5, 104));
  assert.deepEqual(later.names, ['BE']);
  assert.equal(later.signal.closeResult, 'BE');
});

test('an older browser copy cannot undo saved progress', () => {
  const saved = run(buy, bar(0, 101, 106)).signal;
  const merged = mergeSignalProgress(saved, buy);
  assert.deepEqual(merged.tpHits, ['TP1']);
  assert.equal(merged.sl, 100);
  const closed = { ...buy, closed: true, closeResult: 'SL' };
  assert.equal(mergeSignalProgress(closed, buy).closed, true);
  assert.deepEqual(mergeSignalProgress(buy, saved).tpHits, ['TP1']);
});

test('pips: thirds at each TP, the rest at the entry', () => {
  const pips = (fields) => Math.round(signalResultPips({ ...buy, ...fields }));
  assert.equal(pips({ closed: true, closeResult: 'SL' }), -110);
  assert.equal(pips({ closed: true, closeResult: 'BE', tpHits: ['TP1'], sl: 100 }), 17);
  assert.equal(pips({ closed: true, closeResult: 'BE', tpHits: ['TP1', 'TP2'], sl: 100 }), 50);
  assert.equal(pips({ closed: true, closeResult: 'TP3', tpHits: ['TP1', 'TP2', 'TP3'], sl: 100 }), 100);
  assert.equal(pips({}), 0);
});

test('SL is 10 and TP1-3 are 5/10/15 from the entry, on server and chart', () => {
  const levels = (entry, isBuy) => { const { sl, tp1, tp2, tp3, entryLow, entryHigh } = tradeLevels(entry, isBuy); return [entryLow, entryHigh, sl, tp1, tp2, tp3]; };
  assert.deepEqual(levels(3600, true), [3596, 3600, 3590, 3605, 3610, 3615]);
  assert.deepEqual(levels(3600, false), [3600, 3604, 3610, 3595, 3590, 3585]);
  const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  const rule = app.match(/function tradeLevelsFromEntry[\s\S]*?\n}/)[0];
  const constants = app.match(/const TRADE_\w+ = [^;]+;/g).join('\n');
  const chart = new Function(`${constants}\nconst formatTradePrice = String;\n${rule}\nreturn tradeLevelsFromEntry;`)();
  for (const isBuy of [true, false]) {
    const c = chart(3600, isBuy);
    assert.deepEqual([c.entryLow, c.entryHigh, c.sl, c.tp1, c.tp2, c.tp3], levels(3600, isBuy));
  }
});
