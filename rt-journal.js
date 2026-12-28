// The RT orders after they were sent: number of the day, TP / SL results and
// the end-of-day summary. Server only: listed in blockedFileNames of server.js.
// An order counts as filled at its Entry price when price reaches the zone.
// After TP1 the stop goes to the entry (advanceSignal in signal-outcome.js): an
// order that comes back there is over and keeps the TP it reached.
// 1 giá = 10 pip, spread not included.
const { advanceSignal, monitorStart, normalizeTpHits } = require('./signal-outcome');

const minuteOf = (ms) => Math.floor(ms / 60000) * 60;
// The summary goes out at 23:00, so what ends later is in the next one.
const SUMMARY_HOUR = 23;
// After the summary no automatic order goes out until this hour. The first order
// from then on is number 1; an admin's order before it still has the old day's.
const START_HOUR = 6;
const SUMMARY_LEAD_MS = (24 - SUMMARY_HOUR) * 60 * 60 * 1000;

const price = (value) => Number(value).toFixed(1);

function formatPips(pips) {
  const rounded = Math.round(pips);
  return `${rounded > 0 ? '+' : ''}${rounded || 0} pip`;
}

// The result of an order is the highest TP it reached, whatever price did after.
function orderPips(order) {
  const best = normalizeTpHits(order.tpHits).at(-1);
  const level = best ? order[best.toLowerCase()] : order.closeResult === 'SL' ? order.originalSl : order.entry;
  return (Number(level) - order.entry) * (order.side === 'BUY' ? 1 : -1) * 10;
}

function orderStatus(order) {
  const best = normalizeTpHits(order.tpHits).at(-1);
  const pips = formatPips(orderPips(order));
  if (order.closeResult === 'CANCEL') return { kind: 'cancelled', text: '⚪ Đã hủy' };
  if (order.pending) return { kind: 'waiting', text: '⏳ Chưa khớp' };
  if (best) return { kind: 'win', text: `✅ ${best}${order.closed ? '' : ' (còn chạy)'} · ${pips}` };
  if (!order.closed) return { kind: 'running', text: '⏳ Đang chạy' };
  return { kind: 'loss', text: `❌ SL · ${pips}` };
}

// The message for what just happened. Several TPs at once: the last one counts.
// null: price only came back to the entry after a TP, nothing to announce.
function resultMessage(order, events) {
  const last = events.filter((event) => event.result !== 'BE').at(-1)?.result;
  if (!last) return null;
  const title = `LỆNH ${order.number} ${order.side} · ${last} ${formatPips(orderPips(order))}`;
  if (last === 'SL') {
    return { tone: 'loss', title: `❌ ${title}`, body: `Entry ${price(order.entry)}, giá chạm SL ${price(order.sl)}.` };
  }
  const body = [`${price(order.entry)} → ${price(order[last.toLowerCase()])}`];
  const isOver = order.closeResult === last;
  if (isOver) body.push(last === 'TP1' ? 'Đã tới TP, lệnh xong.' : `Đủ ${last.slice(2)} TP, lệnh xong.`);
  else if (last === 'TP1') body.push('Nhớ dời SL về entry để giữ lời.');
  return { tone: 'win', title: `${isOver ? '🎯' : '✅'} ${title}`, body: body.join('\n') };
}

function fillMessage(order) {
  const targets = [order.tp1, order.tp2, order.tp3].filter(Number.isFinite);
  return {
    tone: 'fill',
    title: `🔔 LỆNH ${order.number} ${order.side} · khớp ${price(order.entry)}`,
    body: `SL: ${price(order.originalSl)}\n${targets.map((tp, index) => `TP${index + 1}: ${price(tp)}`).join(' | ')}`,
  };
}

// Has price come to the Entry in this bar? Then the part of the bar after it:
// coming from above it can only have gone lower, from below only higher.
function fillBar(order, bar) {
  const edge = order.fillAt ?? order.entry;
  if (order.fillFrom === 'above') return bar.low <= edge ? { ...bar, high: edge } : null;
  return bar.high >= edge ? { ...bar, low: edge } : null;
}

function summaryMessage(dateKey, today, carried) {
  if (!today.length && !carried.length) return null;
  const [, month, day] = dateKey.split('-');
  const line = (order, withDay = '') => `Lệnh ${order.number}${withDay}${order.manual ? ' (admin)' : ''} · ${order.side} · ${orderStatus(order).text}`;
  const byNumber = (a, b) => a.number - b.number;
  // The total first: a locked phone shows only the first lines.
  const lines = [];
  if (today.length) {
    const count = (kind) => today.filter((order) => orderStatus(order).kind === kind).length;
    const running = count('running');
    const waiting = count('waiting');
    lines.push(
      `Tổng ${today.length - waiting - count('cancelled')} lệnh: ${count('win')} thắng, ${count('loss')} thua${running ? `, ${running} đang chạy` : ''}${waiting ? `, ${waiting} chưa khớp` : ''}`,
      `Kết quả: ${formatPips(today.reduce((sum, order) => sum + orderPips(order), 0))}`,
      '',
      ...[...today].sort(byNumber).map((order) => line(order)),
    );
  }
  if (carried.length) {
    if (lines.length) lines.push('');
    lines.push('Lệnh hôm trước vừa xong:');
    for (const order of [...carried].sort(byNumber)) {
      lines.push(line(order, ` (${order.signalDate.slice(8)}/${order.signalDate.slice(5, 7)})`));
    }
  }
  lines.push('', 'Tính theo TP cao nhất đã chạm, chưa trừ spread.');
  return { tone: 'summary', title: `📊 TỔNG KẾT LỆNH ${day}/${month}`, body: lines.join('\n') };
}

// announce(message, id): tells the members, must be safe to repeat.
// onChange(order): the order's progress changed.
function createRtJournal({ requireDb, ordersName, countersName, dateKey, announce, onChange, now = Date.now, log = console.warn }) {
  const open = new Map(); // id -> order still running
  let queue = Promise.resolve(); // saves and messages, one after the other
  const dayOf = (ms) => dateKey(new Date(ms + SUMMARY_LEAD_MS));
  const orderDay = (ms) => dateKey(new Date(ms - START_HOUR * 60 * 60 * 1000));
  // Until 28/12/2026 orders after 22:00 took the next day's first numbers: from
  // the 29th another counter, so that day starts at 1 too.
  const counterOf = (day) => `${day < '2026-12-29' ? 'rtOrderNumber' : 'rtDayNumber'}_${day}`;
  const withDay = (document) => {
    const order = document.data();
    return { ...order, signalDate: orderDay(Date.parse(order.openedAt)) };
  };
  const orders = () => requireDb().collection(ordersName);

  function enqueue(job) {
    queue = queue.then(job).catch((error) => log(`RT journal: ${error.message}`));
    return queue;
  }

  // Saves a new order with the next number of the day; null when it is known.
  // `sentAt`: an order that went out earlier without being followed. It is quiet
  // until the candles since then were read: its past results are not announced.
  async function add(id, order, symbol, sentAt = 0) {
    const db = requireDb();
    const time = sentAt || now();
    const signalDate = orderDay(time);
    const ref = orders().doc(id);
    const counter = db.collection(countersName).doc(counterOf(signalDate));
    const saved = await db.runTransaction(async (transaction) => {
      const [known, last] = [await transaction.get(ref), await transaction.get(counter)];
      if (known.exists) return null;
      const number = (Number(last.data()?.lastNumber) || 0) + 1;
      const item = {
        id, number, signalDate, symbol, side: order.side, isBuy: order.side === 'BUY',
        entry: order.entry, entryFar: order.entryFar ?? order.entry, sl: order.sl, originalSl: order.sl,
        ...Object.fromEntries(order.tps.map((tp, index) => [`tp${index + 1}`, tp])),
        tpHits: [], breakEvenMoved: false, closed: false, quiet: sentAt > 0,
        manual: order.manual === true, pending: order.pending === true, fillFrom: order.fillFrom || '', fillAt: order.fillAt ?? order.entry,
        openBar: minuteOf(time), monitorBar: minuteOf(time), openedAt: new Date(time).toISOString(),
      };
      transaction.set(counter, { dateKey: signalDate, lastNumber: number }, { merge: true });
      transaction.set(ref, item);
      return item;
    });
    if (saved) open.set(id, saved);
    return saved;
  }

  // An admin's order waits for its Entry. Returns the bars left for TP and SL,
  // or null while it still waits.
  function fill(order, bars, keepBar) {
    const index = bars.findIndex((bar) => fillBar(order, bar));
    if (index < 0) {
      if (!keepBar && bars.length) {
        order.monitorBar = bars.at(-1).time;
        const state = { ...order };
        enqueue(() => orders().doc(state.id).set(state, { merge: true }));
      }
      return null;
    }
    const { time } = bars[index];
    // The candle it was filled in is not read again: see `check`.
    Object.assign(order, { pending: false, openBar: time, monitorBar: time, filledAt: new Date(now()).toISOString() });
    const state = { ...order };
    enqueue(async () => {
      await orders().doc(state.id).set(state, { merge: true });
      await onChange(state);
      await announce(fillMessage(state), `${state.id}-FILL`);
    });
    return [fillBar(order, bars[index]), ...bars.slice(index + 1)];
  }

  // Only while it waits; false when price was faster.
  async function cancel(id) {
    const order = open.get(id);
    if (!order?.pending || order.closed) return false;
    Object.assign(order, { closed: true, closeResult: 'CANCEL', closedDate: dayOf(now()) });
    const state = { ...order };
    await enqueue(async () => {
      await orders().doc(id).set(state, { merge: true });
      open.delete(id);
      await onChange(state);
      await announce({ tone: 'fill', title: `⚪ LỆNH ${state.number} ${state.side} · đã hủy`, body: `Entry ${price(state.entry)} chưa khớp, bỏ lệnh này.` }, `${id}-CANCEL`);
    });
    return true;
  }

  function advance(order, given, keepBar) {
    if (order.closed) return;
    const bars = order.pending ? fill(order, given, keepBar) : given;
    if (!bars) return;
    const { updates, events } = advanceSignal(order, bars, now());
    const lastBar = updates.monitorBar;
    if (keepBar) delete updates.monitorBar;
    const { quiet } = order;
    Object.assign(order, updates, { quiet: false });
    if (events.length || quiet) {
      if (order.closed) order.closedDate = dayOf(quiet ? lastBar * 1000 : now());
      const state = { ...order, tpHits: [...order.tpHits] };
      enqueue(async () => {
        await onChange(state);
        const message = quiet ? null : resultMessage(state, events);
        if (message) await announce(message, `${state.id}-${state.tpHits.at(-1) || 'SL'}`);
      });
    }
    if (events.length || !keepBar) {
      const state = { ...order };
      enqueue(async () => {
        await orders().doc(state.id).set(state, { merge: true });
        if (state.closed) open.delete(state.id);
      });
    }
  }

  return {
    add,
    cancel,
    // Live price: results are announced at once.
    tick(value) {
      if (!Number.isFinite(value)) return;
      const time = minuteOf(now());
      for (const order of open.values()) {
        if (!order.quiet) advance(order, [{ time, high: value, low: value, close: value }], true);
      }
    },
    // 1-minute candles, for what the live price missed. The minute the order
    // was opened in is left out: part of it is from before the entry.
    check(bars, complete) {
      for (const order of open.values()) {
        if (!order.quiet || complete) advance(order, bars.filter((bar) => bar.time > order.openBar), !complete);
      }
    },
    // Orders of an earlier run of the server, or of one running next to it.
    async load() {
      const snapshot = await orders().where('closed', '==', false).get();
      for (const document of snapshot.docs) if (!open.has(document.id)) open.set(document.id, document.data());
    },
    oldestBar: () => Math.min(...[...open.values()].map((order) => monitorStart(order))),
    openCount: () => open.size,
    // An automatic order of this side that has reached neither TP1 nor its SL.
    waitingFor: (side) => [...open.values()].find((order) => !order.manual && !order.closed && order.side === side && !order.tpHits.length),
    isQuiet: () => [...open.values()].some((order) => order.quiet),
    dayOf,
    // Between the summary and the start of the next day's orders.
    isResting() {
      const back = (hours) => dateKey(new Date(now() - hours * 60 * 60 * 1000));
      return back(SUMMARY_HOUR) === back(0) || back(START_HOUR) !== back(0);
    },
    // The last day whose summary is due.
    finishedDay: () => dateKey(new Date(now() - SUMMARY_HOUR * 60 * 60 * 1000)),
    async summary(key) {
      await queue;
      const today = await orders().where('signalDate', '==', key).get();
      const closed = await orders().where('closedDate', '==', key).get();
      return summaryMessage(
        key,
        today.docs.map(withDay).filter((order) => order.signalDate === key),
        closed.docs.map(withDay).filter((order) => order.signalDate !== key && order.closeResult !== 'CANCEL'),
      );
    },
    idle: () => queue,
  };
}

module.exports = { createRtJournal, resultMessage, summaryMessage };
