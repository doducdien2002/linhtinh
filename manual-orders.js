// Orders an admin writes in the signal box ("Tạo lệnh"). They get a number and
// are followed like the RT orders (rt-journal.js), but wait until price comes to
// the Entry. Server only: listed in blockedFileNames of server.js.
const NEAR = 1; // giá: this close to the Entry the order is taken at once

function orderError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

const readPrice = (value) => {
  const number = Number(String(value ?? '').trim().replace(',', '.'));
  return Number.isFinite(number) && number > 0 ? Math.round(number * 10) / 10 : NaN;
};

// `market`: the live price. The limits catch typing mistakes (3500 for 3590).
function cleanOrder(input, market) {
  const side = input?.side === 'BUY' || input?.side === 'SELL' ? input.side : '';
  if (!side) throw orderError('Hãy chọn BUY hoặc SELL.');
  const step = side === 'BUY' ? 1 : -1;
  const from = readPrice(input.entry);
  const typedFar = String(input.entryFar ?? '').trim();
  const to = typedFar ? readPrice(typedFar) : from;
  // A zone: `entry` is the edge met first, the worse price, and pips count from it.
  const entry = side === 'BUY' ? Math.max(from, to) : Math.min(from, to);
  const entryFar = side === 'BUY' ? Math.min(from, to) : Math.max(from, to);
  const sl = readPrice(input.sl);
  const typed = (Array.isArray(input.tps) ? input.tps : []).slice(0, 3).map((value) => String(value ?? '').trim());
  while (typed.length && !typed.at(-1)) typed.pop();
  const tps = typed.map(readPrice);
  if (!entry) throw orderError('Entry chưa đúng.');
  if (!sl) throw orderError('SL chưa đúng.');
  if (!tps.length) throw orderError('Hãy điền ít nhất TP1.');
  const bad = tps.findIndex((tp) => !tp);
  if (bad >= 0) throw orderError(`TP${bad + 1} chưa đúng.`);
  if ((entryFar - sl) * step <= 0) throw orderError(`Lệnh ${side} thì SL phải ${side === 'BUY' ? 'thấp' : 'cao'} hơn Entry.`);
  tps.forEach((tp, index) => {
    const before = index ? tps[index - 1] : entry;
    if ((tp - before) * step <= 0) {
      throw orderError(`Lệnh ${side} thì TP${index + 1} phải ${side === 'BUY' ? 'cao' : 'thấp'} hơn ${index ? `TP${index}` : 'Entry'}.`);
    }
  });
  if (Math.abs(entry - market) > market * 0.05) throw orderError(`Entry cách giá hiện tại (${market.toFixed(1)}) quá xa, xem lại nhé.`);
  if (Math.abs(sl - entry) > entry * 0.05) throw orderError('SL cách Entry quá xa, xem lại nhé.');
  if (Math.abs(tps.at(-1) - entry) > entry * 0.1) throw orderError('TP cách Entry quá xa, xem lại nhé.');
  // Outside the zone: wait for the edge on price's side of it.
  const low = Math.min(entry, entryFar);
  const high = Math.max(entry, entryFar);
  const pending = market > high + NEAR || market < low - NEAR;
  return {
    side, entry, entryFar, sl, tps, manual: true, pending, fillFrom: market > high ? 'above' : 'below', fillAt: market > high ? high : low,
  };
}

function manualOrderMessage(order, symbol, note) {
  const price = (value) => value.toFixed(1);
  return {
    title: `${order.side === 'BUY' ? '🟢' : '🔴'} LỆNH ${order.number} · ${order.side} ${symbol}`,
    body: [
      `Entry: ${price(order.entry)}${order.entryFar === order.entry ? '' : ` - ${price(order.entryFar)}`}${order.pending ? ' (chờ khớp)' : ''}`,
      `SL: ${price(order.sl)}`,
      order.tps.map((tp, index) => `TP${index + 1}: ${price(tp)}`).join(' | '),
      note.slice(0, 200),
    ].filter(Boolean).join('\n'),
  };
}

module.exports = { cleanOrder, manualOrderMessage };
