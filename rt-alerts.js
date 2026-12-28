// RT orders: when price comes back to a valid RT SELL / RT BUY zone of M30, the
// server sends an order (Entry, SL, TP1-3) to take on M5. The zones are the ones
// the chart draws with its default RT settings. Each zone gives at most two
// orders, for its first two touches, and none once price broke through it.
const RT_ALERT_FRAMES = { '30m': 1800 };
// A touch found in the candles instead of the live price (price feed down) is
// still announced when its candle ended less than this long ago.
const LATE_TOUCH_SECONDS = 90;

// Entry: the zone's near edge (the live price if it jumped more than 2 giá past
// it), up to entryFar inside the zone, always 5 giá or more from the SL.
// SL: 2 giá behind the zone, kept between 10 and 15 giá. TP: 10 / 20 / 30.
// On 27 days of XAUUSD (Dec 2026, 202 touches, an equal part closed at each TP,
// SL to entry after TP1) TP 5/10/15 only broke even and this set made money in
// both halves. null: price is already past the zone, too late to enter.
const RT_TP_MOVES = [10, 20, 30];

function rtOrder(zone, price) {
  const isBuy = zone.side === 'buy';
  const step = isBuy ? 1 : -1;
  const edge = isBuy ? zone.top : zone.bottom;
  const farSide = isBuy ? zone.bottom : zone.top;
  if ((price - farSide) * step < 0) return null;
  const entry = Math.abs(price - edge) > 2 ? price : edge;
  const depth = Math.abs(entry - farSide);
  const risk = Math.min(15, Math.max(10, depth + 2));
  const round = (value) => Math.round(value * 10) / 10;
  return {
    side: isBuy ? 'BUY' : 'SELL',
    entry: round(entry),
    entryFar: round(entry - step * Math.min(depth, risk - 5)),
    sl: round(entry - step * risk),
    tps: RT_TP_MOVES.map((move) => round(entry + step * move)),
  };
}

// The drawn zone of the other side that price would have to cross before TP1
// (a SELL zone just above a BUY entry), if any: such an order is not sent.
// On 27 days of XAUUSD (Dec 2026) this left 103 of 144 orders, wins 57% -> 61%.
function rtBlockingZone(order, zones) {
  const isBuy = order.side === 'BUY';
  return zones.find((zone) => zone.status === 'active' && (isBuy
    ? zone.side === 'sell' && zone.top >= order.entry && zone.bottom < order.tps[0]
    : zone.side === 'buy' && zone.bottom <= order.entry && zone.top > order.tps[0]));
}

// Four short lines, so a locked phone shows all of it.
function rtOrderMessage(order, symbol, number, touch = 1) {
  const price = (value) => value.toFixed(1);
  const icon = order.side === 'BUY' ? '🟢' : '🔴';
  return {
    title: `${icon} ${number ? `LỆNH ${number} · ` : ''}${order.side} ${symbol} · RT M30${touch > 1 ? ` · lần ${touch}` : ''}`,
    body: [
      `Entry: ${price(order.entry)} - ${price(order.entryFar)} (ô M30)`,
      `SL: ${price(order.sl)}`,
      order.tps.map((tp, n) => `TP${n + 1}: ${price(tp)}`).join(' | '),
      `👉 M5 đóng nến ${order.side === 'BUY' ? 'xanh' : 'đỏ'} thì vào ${order.side}`,
    ].join('\n'),
  };
}

// A zone is touched again only after price moved this far (giá) away from it.
const TOUCH_AWAY = 10;
const MAX_TOUCHES = 2;

const distanceAway = (zone, price) => (zone.side === 'sell' ? zone.bottom - price : price - zone.top);

// Touches of a zone that was already touched when the server started.
function touchesSoFar(zone, candles) {
  const isSell = zone.side === 'sell';
  const last = candles.at(-1);
  const inside = last.close >= zone.bottom && last.close <= zone.top;
  const state = { count: 0, away: true };
  for (const candle of candles) {
    if (candle.time < zone.retestTime) continue;
    if (distanceAway(zone, isSell ? candle.high : candle.low) <= 0) {
      // Price is there right now: left to the watcher.
      if (candle === last && inside && state.count && state.away) break;
      if (state.away) state.count += 1;
      state.away = distanceAway(zone, candle.close) >= TOUCH_AWAY;
    } else if (distanceAway(zone, isSell ? candle.low : candle.high) >= TOUCH_AWAY) {
      state.away = true;
    }
  }
  return state;
}

function createRtWatcher({ computeZones, onTouch }) {
  const watched = new Map(); // frame -> Map(id -> zone)
  const touches = new Map(); // id -> { count, away }
  const drawn = new Map(); // frame -> every zone on the chart, touched or not

  function check(zone, price) {
    const state = touches.get(zone.id) || { count: 0, away: true };
    const distance = distanceAway(zone, price);
    if (distance >= TOUCH_AWAY) state.away = true;
    if (distance > 0 || !state.away || state.count >= MAX_TOUCHES) return;
    state.count += 1;
    state.away = false;
    touches.set(zone.id, state);
    if (state.count >= MAX_TOUCHES) watched.get(zone.frame)?.delete(zone.id);
    // Each touch is an order of its own.
    const id = state.count > 1 ? `${zone.id}:${state.count}` : zone.id;
    onTouch({ ...zone, id, touch: state.count }, price, drawn.get(zone.frame) || []);
  }

  return {
    // New candles of one frame, the forming one last. A zone price broke
    // through is no longer active, so it is not watched any more.
    update(frame, candles, nowSeconds) {
      const seconds = RT_ALERT_FRAMES[frame];
      const last = candles?.at?.(-1);
      if (!seconds || !last) return;
      const forming = last.time + seconds > nowSeconds;
      const zones = new Map();
      watched.set(frame, zones);
      const items = computeZones(candles, { keepExpired: false, formingLast: forming });
      drawn.set(frame, items);
      for (const item of items) {
        const zone = { ...item, frame, id: `${frame}:${item.side}:${item.time}` };
        if (item.status !== 'active') continue;
        const inside = last.close >= item.bottom && last.close <= item.top;
        if (item.retestTime !== null && !touches.has(zone.id)) {
          const recent = item.retestTime + seconds + LATE_TOUCH_SECONDS > nowSeconds;
          if (!recent || !inside) touches.set(zone.id, touchesSoFar(zone, candles));
        }
        if ((touches.get(zone.id)?.count || 0) >= MAX_TOUCHES) continue;
        zones.set(zone.id, zone);
        // For when the live price is down.
        if (item.retestTime !== null && (inside || touches.has(zone.id))) check(zone, last.close);
      }
    },
    // Live price.
    tick(price) {
      if (!Number.isFinite(price)) return;
      for (const zones of watched.values()) {
        for (const zone of [...zones.values()]) check(zone, price);
      }
    },
    watching: () => [...watched.values()].flatMap((zones) => [...zones.values()]),
  };
}

module.exports = { RT_ALERT_FRAMES, rtOrder, rtBlockingZone, rtOrderMessage, createRtWatcher };
