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

test('five TPs: runs on to TP5, equal fifths; a saved 3-TP signal still ends at TP3', () => {
  const five = { ...buy, ...tradeLevels(100, true) };
  assert.deepEqual(run(five, bar(0, 99, 116)).names, ['TP1', 'TP2', 'TP3']);
  assert.notEqual(run(five, bar(0, 99, 116)).signal.closed, true);
  const full = run(five, bar(0, 99, 116), bar(1, 101, 131)).signal;
  assert.equal(full.closeResult, 'TP5');
  assert.equal(Math.round(signalResultPips(full)), 160);
  assert.equal(Math.round(signalResultPips(run(five, bar(0, 88, 101)).signal)), -110);
  assert.equal(run({ ...buy, tp4: null }, bar(0, 99, 140)).signal.closeResult, 'TP3');
});

test('the chart and the server use the same Entry, SL and TPs', () => {
  const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  const rule = app.match(/function tradeLevelsFromEntry[\s\S]*?\r?\n}/)[0];
  const constants = app.match(/const TRADE_\w+ = [^;]+;/g).join('\n');
  const chart = new Function(`${constants}\nconst formatTradePrice = String;\n${rule}\nreturn tradeLevelsFromEntry;`)();
  for (const [isBuy, stopMove] of [[true, 10], [false, 10], [true, 15], [false, 12.34], [true, undefined]]) {
    const { entryText, ...levels } = chart(3600, isBuy, stopMove);
    const { entryFar, ...server } = tradeLevels(3600, isBuy, stopMove);
    assert.equal(Math.abs(server.sl - 3600).toFixed(2), (stopMove ?? 11).toFixed(2));
    assert.deepEqual(levels, server);
    assert.equal(entryText, `3600 - ${entryFar}`);
  }
});
