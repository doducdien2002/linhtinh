// The RT orders after they were sent: number of the day, TP / SL results and
// the end-of-day summary. Server only: listed in blockedFileNames of server.js.
// An order counts as filled at its Entry price when price reaches the zone.
// After TP1 an automatic order keeps its SL and runs to its last TP (holdStop);
// for an admin's order the stop goes to the entry (advanceSignal in
// signal-outcome.js). Either way an order keeps the highest TP it reached.
// 1 giá = 10 pip, spread not included.
const { advanceSignal, monitorStart, normalizeTpHits, signalTargets } = require('./signal-outcome');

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

// Pips count from here: the middle of the entry zone once price reached both
// ends of it (the TPs moved with it, see advanceSignal), else the Entry price.
const entryOf = (order) => order.avgEntry || order.entry;

// The result of an order is the highest TP it reached, whatever price did after.
function orderPips(order) {
  const best = normalizeTpHits(order.tpHits).at(-1);
  const level = best ? order[best.toLowerCase()] : order.closeResult === 'SL' ? order.originalSl : entryOf(order);
  return (Number(level) - entryOf(order)) * (order.side === 'BUY' ? 1 : -1) * 10;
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

// What to announce of the events: the last TP, or the SL of an order without a
// TP. After a TP the end at the entry or the SL is silent: the TP counts.
const resultToTell = (order, events) => events
  .filter(({ result }) => result !== 'BE' && !(result === 'SL' && order.tpHits.length)).at(-1)?.result;

// The message for what just happened, null when there is nothing to announce.
// `day`: " (28/12)" for an order from before today, whose number is used again.
function resultMessage(order, events, day = '') {
  const last = resultToTell(order, events);
  if (!last) return null;
  const title = `LỆNH ${order.number}${day} ${order.side} · ${last} ${formatPips(orderPips(order))}`;
  if (last === 'SL') {
    return { tone: 'loss', title: `❌ ${title}`, body: `Entry ${price(entryOf(order))}, giá chạm SL ${price(order.sl)}.` };
  }
  const body = [`${price(entryOf(order))} → ${price(order[last.toLowerCase()])}`];
  const isOver = order.closeResult === last;
  if (isOver) body.push(last === 'TP1' ? 'Đã tới TP, lệnh xong.' : `Đủ ${last.slice(2)} TP, lệnh xong.`);
  else if (last === 'TP1') {
    body.push(order.holdStop
      ? `Chốt bớt một phần. Phần còn lại giữ SL ${price(order.sl)}, gồng tới TP${orderTargets(order).length}.`
      : 'Nhớ dời SL về entry để giữ lời.');
  }
  return { tone: 'win', title: `${isOver ? '🎯' : '✅'} ${title}`, body: body.join('\n') };
}

// An admin's order that waited for its Entry, or an automatic one that price
// filled at both ends of its entry zone.
function fillMessage(order, day = '') {
  const targets = orderTargets(order);
  return {
    tone: 'fill',
    title: `🔔 LỆNH ${order.number}${day} ${order.side} · khớp ${price(entryOf(order))}`,
    // An automatic order can have come in between: a locked phone must not take
    // the admin's for a new one.
    body: `${order.manual ? 'Kèo admin đã gửi trước đó, nay giá tới Entry.\n' : ''}SL: ${price(order.originalSl)}\n${targets.map((tp, index) => `TP${index + 1}: ${price(tp)}`).join(' | ')}`,
  };
}

// Ids of the messages in the signal box. An admin's order has the id of its
// message, an automatic one the id of its zone.
const orderPostId = (orderId) => (orderId.startsWith('post_') ? orderId : `rt-${orderId.replace(/:/g, '-')}`);
const resultPostId = (id) => `rtr-${id.replace(/:/g, '-')}`;

// The order a result message is about, '' for any other message. Read from the
// id, so messages saved before results were shown as answers have it too.
function answeredOrderPost(postId) {
  const [, orderId] = /^rtr-(.+)-(?:FILL|CANCEL|SL|TP\d)$/.exec(postId) || [];
  return orderId ? orderPostId(orderId) : '';
}

// The TP prices of an order: an automatic one has four, an admin's one to three.
const orderTargets = (order) => signalTargets(order).map((name) => order[name.toLowerCase()]);

// The order as its card in the signal box shows it.
const orderCard = (order) => ({
  number: order.number,
  side: order.side,
  entry: order.entry,
  entryFar: order.entryFar,
  avgEntry: order.avgEntry || 0, // see entryOf
  sl: order.originalSl,
  tps: orderTargets(order),
  frame: order.frame || '', // of its zone; '' for an admin's order and those until 29/12/2026 (M30, any trend)
  manual: order.manual === true,
  pending: order.pending === true,
  rebuilt: order.rebuilt === true, // worked out afterwards: see rt-rebuild.js
  tpHits: order.tpHits,
  result: order.closed ? order.closeResult : '',
});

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
  const line = (order, withDay = '') => `Lệnh ${order.number}${withDay}${order.manual ? ' (admin)' : ''}${order.rebuilt ? ' (tính lại)' : ''} · ${order.side} · ${orderStatus(order).text}`;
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
  return { tone: 'summary', title: `📊 TỔNG KẾT LỆNH ${day}/${month}`, body: lines.join('\n') };
}

// announce(message, id): tells the members, must be safe to repeat.
// onChange(order): the order's progress changed.
function createRtJournal({ requireDb, ordersName, countersName, dateKey, announce, onChange, now = Date.now, log = console.warn }) {
  const open = new Map(); // id -> order still running
  let queue = Promise.resolve(); // saves and messages, one after the other
  let replacing = null; // a promise while replaceAll runs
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
  const dayTag = (order) => {
    const day = orderDay(Date.parse(order.openedAt));
    return day === orderDay(now()) ? '' : ` (${day.slice(8)}/${day.slice(5, 7)})`;
  };

  function enqueue(job) {
    queue = queue.then(job).catch((error) => log(`RT journal: ${error.message}`));
    return queue;
  }

  // Shows a new order. Called right after `add`: results wait until it is done,
  // so none comes before its order or is missing on the order's card.
  function publish(job) {
    const work = queue.then(job);
    queue = work.catch(() => {}); // the caller handles it
    return work;
  }

  // Saves a new order with the next number of the day; null when it is known.
  // `sentAt`: an order that went out earlier without being followed. It is quiet
  // until the candles since then were read: its past results are not announced.
  async function add(id, order, symbol, sentAt = 0) {
    if (replacing) await replacing;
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
        tpHits: [], breakEvenMoved: false, holdStop: order.holdStop === true, closed: false, quiet: sentAt > 0,
        frame: order.frame || '', manual: order.manual === true, pending: order.pending === true, fillFrom: order.fillFrom || '', fillAt: order.fillAt ?? order.entry,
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
      await announce(fillMessage(state, dayTag(state)), `${state.id}-FILL`);
    });
    return [fillBar(order, bars[index]), ...bars.slice(index + 1)];
  }

  // Only while it waits; false when price was faster.
  async function cancel(id) {
    if (replacing) await replacing;
    const order = open.get(id);
    if (!order?.pending || order.closed) return false;
    Object.assign(order, { closed: true, closeResult: 'CANCEL', closedDate: dayOf(now()) });
    const state = { ...order };
    await enqueue(async () => {
      await orders().doc(id).set(state, { merge: true });
      open.delete(id);
      await onChange(state);
      await announce({ tone: 'fill', title: `⚪ LỆNH ${state.number}${dayTag(state)} ${state.side} · đã hủy`, body: `Entry ${price(state.entry)} chưa khớp, bỏ lệnh này.` }, `${id}-CANCEL`);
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
    const averaged = Boolean(updates.avgEntry) && !order.avgEntry;
    Object.assign(order, updates, { quiet: false });
    if (events.length || quiet || averaged) {
      if (order.closed) order.closedDate = dayOf(quiet ? lastBar * 1000 : now());
      const state = { ...order, tpHits: [...order.tpHits] };
      enqueue(async () => {
        await onChange(state);
        if (averaged && !quiet && !state.closed) await announce(fillMessage(state, dayTag(state)), `${state.id}-FILL`);
        const message = quiet ? null : resultMessage(state, events, dayTag(state));
        if (message) await announce(message, `${state.id}-${resultToTell(state, events)}`);
      });
    }
    if (events.length || averaged || !keepBar) {
      const state = { ...order };
      enqueue(async () => {
        await orders().doc(state.id).set(state, { merge: true });
        if (state.closed) open.delete(state.id);
      });
    }
  }

  // Orders of an earlier run of the server, or of one running next to it.
  async function load() {
    const snapshot = await orders().where('closed', '==', false).get();
    if (replacing) return;
    for (const document of snapshot.docs) if (!open.has(document.id)) open.set(document.id, document.data());
  }

  // `swap` changes the saved orders. Meanwhile nothing is followed or saved, new
  // orders wait; what price did in that time is read from the candles later.
  async function replaceAll(swap) {
    if (replacing) throw Object.assign(new Error('Đang dựng lại kho kèo, chờ một chút nhé.'), { status: 409 });
    let finish;
    replacing = new Promise((resolve) => { finish = resolve; });
    try {
      await queue;
      return await swap();
    } finally {
      open.clear();
      replacing = null;
      await load().catch((error) => log(`RT journal: ${error.message}`));
      finish();
    }
  }

  return {
    add,
    publish,
    cancel,
    load,
    replaceAll,
    orderDay,
    counterOf,
    // Live price: results are announced at once.
    tick(value) {
      if (!Number.isFinite(value) || replacing) return;
      const time = minuteOf(now());
      for (const order of open.values()) {
        if (!order.quiet) advance(order, [{ time, high: value, low: value, close: value }], true);
      }
    },
    // 1-minute candles, for what the live price missed. The minute the order
    // was opened in is left out: part of it is from before the entry.
    check(bars, complete) {
      if (replacing) return;
      for (const order of open.values()) {
        if (!order.quiet || complete) advance(order, bars.filter((bar) => bar.time > order.openBar), !complete);
      }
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

module.exports = { answeredOrderPost, createRtJournal, orderCard, orderPostId, orderTargets, resultMessage, resultPostId, summaryMessage };
