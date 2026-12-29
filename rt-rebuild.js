// "Dựng lại kho kèo" (admins): deletes the old orders from the signal box and
// works out the automatic orders of yesterday and today again, with the rules of
// today's code and real candles. Yesterday also gets its 23:00 summary. Admin
// orders of both days stay as they are, except those whose card an admin deleted:
// they go for good. Both kinds are numbered together by the time they were sent.
// Nothing goes to the phones.
// Everything replaced or deleted is copied to the backup collection first.
// Server only: listed in blockedFileNames of server.js.
const { RT_FRAME, RT_FRAME_SECONDS, RT_TREND_SECONDS, createRtWatcher, decideRtOrder, rtOrderMessage, rtTrend } = require('./rt-alerts');
const { answeredOrderPost, createRtJournal, orderCard, orderPostId, orderTargets, resultPostId, summaryMessage } = require('./rt-journal');
const { advanceSignal } = require('./signal-outcome');
const { createLocalFirestore } = require('./local-firestore');

const ZONE_CANDLES = 1000; // like refreshRtZones in server.js
const STEP = 0.25; // giá between two prices tried inside a 1-minute candle
const BATCH = 400; // Firestore takes 500 writes at once

const pause = () => new Promise((resolve) => { setTimeout(resolve, 0); });

// An admin's order as it was at `end` (seconds): what came later is taken back.
function stateAt(order, day, end, bars) {
  if (order.closed && !(order.closedDate > day)) return order;
  const start = { ...order, tpHits: [], sl: order.originalSl, breakEvenMoved: false, breakEvenBar: null, closed: false, closeResult: '' };
  if (order.pending || order.openBar >= end) return { ...start, pending: true };
  const seen = bars.filter((bar) => bar.time > order.openBar && bar.time < end);
  return { ...start, ...advanceSignal({ ...start, monitorBar: order.openBar }, seen).updates };
}

// `days`: one day, or two in a row. `m1`: the 1-minute candles since 23:00 before
// the first one, so touches in the night are known. `manual`: the admin's orders
// of these days, only to be numbered.
async function replayDays({ days, h1, m30, m1, manual, symbol, computeZones, computeTrend, dateKey }) {
  const memory = createLocalFirestore(); // no file: kept in memory only
  const posts = [];
  let clock = m1[0].time * 1000;
  let problem = '';
  const createdAt = () => new Date(clock).toISOString();
  const journal = createRtJournal({
    requireDb: () => memory, ordersName: 'orders', countersName: 'counters', dateKey, now: () => clock,
    announce: async (message, id) => {
      posts.push({ id: resultPostId(id), kind: 'rt', tone: message.tone, text: `${message.title}\n${message.body}`, hasImage: false, createdAt: createdAt() });
    },
    onChange: async () => {},
    log: (text) => { problem = text; },
  });

  let trend = null;
  let sending = Promise.resolve();
  async function send(zone, price, drawn) {
    const { order } = decideRtOrder(zone, price, drawn, trend, journal);
    const saved = order && await journal.add(zone.id, order, symbol);
    if (!saved) return;
    const message = rtOrderMessage(order, symbol, saved.number, zone.touch, trend);
    posts.push({ id: orderPostId(zone.id), orderId: zone.id, kind: 'rt', title: message.title, text: message.body, hasImage: false, createdAt: createdAt() });
  }
  const watcher = createRtWatcher({
    computeZones,
    onTouch: (...touch) => { sending = sending.then(() => send(...touch)); },
  });

  // Given its time, the journal numbers an order but does not follow it.
  const waiting = [...manual].sort((left, right) => left.openedAt.localeCompare(right.openedAt));
  async function numberManual(until) {
    while (waiting.length && Date.parse(waiting[0].openedAt) < until) {
      const order = waiting.shift();
      await journal.add(order.id, { ...order, tps: orderTargets(order), manual: true }, symbol, Date.parse(order.openedAt));
    }
  }

  // The 23:00 summary of the first of two days, as things were then.
  async function sumUp(day, end) {
    const saved = (await memory.collection('orders').get()).docs.map((document) => document.data()).filter((order) => order.signalDate === day);
    const message = summaryMessage(day, saved.map((order) => (order.manual
      ? { ...stateAt(manual.find((item) => item.id === order.id), day, end, m1), number: order.number, manual: true }
      : { ...order, rebuilt: true })), []);
    if (message) {
      posts.push({ id: resultPostId(`summary-${day}`), kind: 'rt', tone: message.tone, text: `${message.title}\n${message.body}`, hasImage: false, createdAt: new Date(end * 1000).toISOString() });
    }
  }

  let summed = days.length < 2;
  let forming = null;
  let trendSlot = null;
  for (const [index, bar] of m1.entries()) {
    if (index % 20 === 0) await pause(); // the server has other work too
    if (!summed && journal.dayOf(bar.time * 1000) !== days[0]) {
      summed = true;
      const end = Date.parse(`${days[0]}T23:00:00+07:00`) / 1000;
      await numberManual(end * 1000);
      await sumUp(days[0], end);
    }
    await numberManual(bar.time * 1000);
    const slot = Math.floor(bar.time / RT_FRAME_SECONDS) * RT_FRAME_SECONDS;
    if (forming?.time !== slot) forming = { time: slot, open: bar.open, high: bar.open, low: bar.open, close: bar.open, volume: 1 };
    clock = bar.time * 1000;
    // The trend changes only when an H1 candle closes.
    if (trendSlot !== Math.floor(bar.time / RT_TREND_SECONDS)) {
      trendSlot = Math.floor(bar.time / RT_TREND_SECONDS);
      trend = rtTrend(h1, bar.time, computeTrend);
    }
    watcher.update(RT_FRAME, [...m30.filter((candle) => candle.time < slot).slice(1 - ZONE_CANDLES), { ...forming }], bar.time);
    // The way inside the candle is not known: first against its direction.
    const path = bar.close >= bar.open ? [bar.open, bar.low, bar.high, bar.close] : [bar.open, bar.high, bar.low, bar.close];
    let price = path[0];
    let count = 0;
    for (const target of path) {
      do {
        price = Math.abs(target - price) <= STEP ? target : price + Math.sign(target - price) * STEP;
        clock = bar.time * 1000 + Math.min(59000, 200 * count);
        count += 1;
        watcher.tick(price);
        await sending;
        journal.tick(price);
        await journal.idle();
      } while (price !== target);
    }
    forming.high = Math.max(forming.high, bar.high);
    forming.low = Math.min(forming.low, bar.low);
    forming.close = bar.close;
  }
  await numberManual(Infinity);
  if (problem) throw new Error(problem);

  const saved = (await memory.collection('orders').get()).docs.map((document) => document.data());
  const orders = saved.filter((order) => !order.manual).map((order) => ({
    ...order, rebuilt: true, ...(order.closed ? {} : { monitorBar: m1.at(-1).time }),
  }));
  const byId = new Map(orders.map((order) => [order.id, order]));
  return {
    orders,
    posts: posts.map(({ orderId, ...post }) => (orderId ? { ...post, order: orderCard(byId.get(orderId)) } : post)),
    manualNumbers: new Map(saved.filter((order) => order.manual).map((order) => [order.id, { number: order.number, signalDate: order.signalDate }])),
    counters: await Promise.all(days.map(async (day) => (
      (await memory.collection('counters').doc(journal.counterOf(day)).get()).data() || { dateKey: day, lastNumber: 0 }
    ))),
  };
}

async function rebuildOrders({
  db, ordersName, countersName, postsName, backupName, journal, loadCandles, computeZones, computeTrend, dateKey, symbol, now = Date.now,
}) {
  return journal.replaceAll(async () => {
    const day = journal.orderDay(now());
    const { h1, m30, m1 } = await loadCandles();
    const barsOf = (key) => m1.filter((bar) => journal.dayOf(bar.time * 1000) === key);
    const yesterday = journal.orderDay(now() - 24 * 60 * 60 * 1000);
    const before = barsOf(yesterday); // none after a weekend
    const days = before.length ? [yesterday, day] : [day];
    const bars = [...before, ...barsOf(day)];
    // Candles from the middle of a day on would lose the orders before them.
    if (bars.length === before.length || bars[0] === m1[0] || h1.length < 100 || m30.length < 100) {
      const error = new Error('Chưa lấy đủ nến để dựng lại, kho kèo vẫn giữ nguyên. Thử lại sau nhé.');
      error.status = 503;
      throw error;
    }
    const all = async (name) => (await db.collection(name).get()).docs.map((document) => ({ ...document.data(), id: document.id }));
    const oldOrders = await all(ordersName);
    const oldPosts = (await all(postsName)).filter((post) => post.kind === 'rt' || post.order);

    // An admin's order of these days, or an older one that still runs, is kept
    // while its card is there.
    const cards = new Set(oldPosts.map((post) => post.id));
    const isRecent = (order) => days.includes(journal.orderDay(Date.parse(order.openedAt)));
    const kept = new Set(oldOrders.filter((order) => order.manual && cards.has(order.id) && (isRecent(order) || !order.closed)).map((order) => order.id));
    const manual = oldOrders.filter((order) => kept.has(order.id) && isRecent(order));
    const fresh = await replayDays({ days, h1, m30, m1: bars, manual, symbol, computeZones, computeTrend, dateKey });

    const writes = [];
    const set = (name, id, data, options) => writes.push((batch) => batch.set(db.collection(name).doc(id), data, options));
    const remove = (name, id) => writes.push((batch) => batch.delete(db.collection(name).doc(id)));
    async function commit() {
      while (writes.length) {
        const batch = db.batch();
        for (const write of writes.splice(0, BATCH)) write(batch);
        await batch.commit();
      }
    }

    const savedAt = new Date(now()).toISOString();
    const stamp = savedAt.replace(/\D/g, '').slice(0, 14);
    for (const [name, items] of [[ordersName, oldOrders], [postsName, oldPosts]]) {
      for (const item of items) set(backupName, `${stamp}_${name}_${item.id.replace(/:/g, '-')}`, { from: name, id: item.id, savedAt, data: item });
    }
    await commit(); // all of it, before anything is changed

    for (const order of fresh.orders) set(ordersName, order.id, order);
    for (const post of fresh.posts) set(postsName, post.id, post);
    for (const [id, numbered] of fresh.manualNumbers) set(ordersName, id, numbered, { merge: true });
    for (const counter of fresh.counters) set(countersName, journal.counterOf(counter.dateKey), counter);
    const freshOrders = new Set(fresh.orders.map((order) => order.id));
    const freshPosts = new Set(fresh.posts.map((post) => post.id));
    const summaryId = resultPostId(`summary-${day}`);
    let removed = 0;
    for (const post of oldPosts) {
      const orderId = post.order ? post.id : answeredOrderPost(post.id);
      if (post.id === summaryId) continue;
      if (kept.has(orderId)) {
        const number = fresh.manualNumbers.get(orderId)?.number;
        if (!number) continue;
        set(postsName, post.id, post.order
          ? { order: { ...post.order, number } }
          : { text: post.text.replace(/LỆNH \d+/, `LỆNH ${number}`) }, { merge: true });
      } else if (!freshPosts.has(post.id)) {
        remove(postsName, post.id);
        removed += 1;
      }
    }
    for (const order of oldOrders) if (!kept.has(order.id) && !freshOrders.has(order.id)) remove(ordersName, order.id);
    await commit();
    // Sent already (after 23:00): it is not sent twice, so its text follows.
    const summary = oldPosts.some((post) => post.id === summaryId) && await journal.summary(day);
    if (summary) await db.collection(postsName).doc(summaryId).set({ text: `${summary.title}\n${summary.body}` }, { merge: true });
    return { day, removed, orders: fresh.orders.length, manual: manual.length };
  });
}

module.exports = { rebuildOrders };
