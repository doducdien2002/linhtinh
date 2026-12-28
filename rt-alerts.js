// RT orders: when price comes back to a valid RT SELL / RT BUY zone of M30, the
// server sends an order (Entry, SL, TP1-3) to take on M5. The zones are the ones
// the chart draws with its default RT settings. Each zone gives one order, the
// first time it is touched.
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
function rtOrderMessage(order, symbol, number) {
  const price = (value) => value.toFixed(1);
  const icon = order.side === 'BUY' ? '🟢' : '🔴';
  return {
    title: `${icon} ${number ? `LỆNH ${number} · ` : ''}${order.side} ${symbol} · RT M30`,
    body: [
      `Entry: ${price(order.entry)} - ${price(order.entryFar)} (ô M30)`,
      `SL: ${price(order.sl)}`,
      order.tps.map((tp, n) => `TP${n + 1}: ${price(tp)}`).join(' | '),
      `👉 M5 đóng nến ${order.side === 'BUY' ? 'xanh' : 'đỏ'} thì vào ${order.side}`,
    ].join('\n'),
  };
}

function createRtWatcher({ computeZones, onTouch }) {
  const watched = new Map(); // frame -> Map(id -> zone)
  const done = new Set(); // zones already touched
  const drawn = new Map(); // frame -> every zone on the chart, touched or not

  function fire(zone, price) {
    done.add(zone.id);
    watched.get(zone.frame)?.delete(zone.id);
    onTouch(zone, price, drawn.get(zone.frame) || []);
  }

  return {
    // New candles of one frame, the forming one last.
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
        if (item.status !== 'active' || done.has(zone.id)) continue;
        if (item.retestTime === null) {
          zones.set(zone.id, zone);
          continue;
        }
        const recent = item.retestTime + seconds + LATE_TOUCH_SECONDS > nowSeconds;
        const inside = last.close >= item.bottom && last.close <= item.top;
        if (recent && inside) fire(zone, last.close);
        else done.add(zone.id);
      }
    },
    // Live price.
    tick(price) {
      if (!Number.isFinite(price)) return;
      for (const zones of watched.values()) {
        for (const zone of [...zones.values()]) {
          if (zone.side === 'sell' ? price >= zone.bottom : price <= zone.top) fire(zone, price);
        }
      }
    },
    watching: () => [...watched.values()].flatMap((zones) => [...zones.values()]),
  };
}

module.exports = { RT_ALERT_FRAMES, rtOrder, rtBlockingZone, rtOrderMessage, createRtWatcher };
