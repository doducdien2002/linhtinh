const test = require('node:test');
const assert = require('node:assert/strict');
const { readOrderText } = require('../order-text');

const sell = { side: 'SELL', entry: '3641', entryFar: '3645', sl: '3653', tps: ['3635', '3630', '3620'] };

test('the usual ways to write an order', () => {
  for (const text of [
    'Sell 3641-3645\nSL 3653\nTP1 3635\nTP2 3630\nTP3 3620',
    'SELL XAUUSD 3641 – 3645 | SL: 3653 | TP: 3635 / 3630 / 3620',
    '🔴 sell gold 3641-45 sl 3653 tp 3635 3630 3620',
    'Bán vàng 3641 đến 3645, cắt lỗ 3653, chốt lời 3635, 3630, 3620',
    'Entry: 3641/3645\nSELL limit\nStop loss: 3653\nTP1: 3635\nTP2: 3630\nTP3: 3620',
    'Sell 3,641-3,645\nSL=3,653\nTP1=3,635\nTP2=3,630\nTP3=3,620',
    'XAUUSD M30 28/12 sell now 3641-3645 sl3653 tp1 3635 tp2 3630 tp3 3620',
  ]) assert.deepEqual(readOrderText(text), sell, text);
});

test('decimals, one price, and what is missing', () => {
  assert.deepEqual(readOrderText('Buy 3600.5\nSL 3590,5\nTP 3610'), { side: 'BUY', entry: '3600.5', entryFar: '', sl: '3590.5', tps: ['3610'] });
  assert.deepEqual(readOrderText('mua 3600\ntp open'), { side: 'BUY', entry: '3600', entryFar: '', sl: '', tps: [] });
  assert.deepEqual(readOrderText('chào các bạn'), { side: '', entry: '', entryFar: '', sl: '', tps: [] });
});

test('a TP written as a zone counts from the price met first; "open" is left out', () => {
  assert.deepEqual(readOrderText(`🔴 Limit SELL Vàng : Tham khảo \n\nEntry : 3611 - 3618 \n\nSL : 3623 ‼️\n\nTP1 : 3597 - 3593 \n\nTP2 : 3580 \n\nTP3 : open ✅`), {
    side: 'SELL', entry: '3611', entryFar: '3618', sl: '3623', tps: ['3597', '3580'],
  });
  assert.deepEqual(readOrderText('🟢 Limit BUY Vàng\nEntry : 3570 - 3564\nSL : 3558\nTP1 : 3588 - 3584\nTP2 : 3600\nTP3 : open'), {
    side: 'BUY', entry: '3570', entryFar: '3564', sl: '3558', tps: ['3584', '3600'],
  });
});
