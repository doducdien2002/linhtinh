// Reads an order written as text ("Sell 3641-3645 / SL 3653 / TP1 3635 …") for
// the order form of the signal box. What is not found stays empty.
(function (root) {
  'use strict';

  const NUM = '\\d{3,5}(?:[.,]\\d{1,2})?(?!\\d)';
  const GAP = '[^\\d\\n]{0,8}?';
  const RANGE = '\\s*(?:-|–|/|~|đến|tới|to)\\s*';
  const LIST = `${NUM}(?:[\\s,;|/&–-]+${NUM})*`;
  const numbers = (text) => (text.match(new RegExp(NUM, 'g')) || []).map((item) => item.replace(',', '.'));

  function readOrderText(input) {
    let text = String(input || '').normalize('NFC').toLowerCase()
      .replace(/(?<![\d.,])(\d)[.,](\d{3})(?!\d)/g, '$1$2') // 3,641 or 3.641
      .replace(/(?<!\d)(\d{2})(\d{2})(\s*[-–]\s*)(\d{2})(?![\d.,]*\d)/g, '$1$2$3$1$4'); // 3641-45

    const at = (pattern) => {
      const index = text.search(pattern);
      return index < 0 ? Infinity : index;
    };
    const buy = at(/(?<!\p{L})(buy|long|mua)(?!\p{L})/u);
    const sell = at(/(?<!\p{L})(sell|short|bán)(?!\p{L})/u);
    const side = buy === sell ? '' : buy < sell ? 'BUY' : 'SELL';

    let sl = '';
    text = text.replace(new RegExp(`(?<!\\p{L})(?:sl|stop\\s*loss|cắt lỗ)${GAP}(${NUM})`, 'u'), (all, value) => {
      [sl] = numbers(value);
      return ' ; ';
    });
    const tps = [];
    const TP = '(?<!\\p{L})(?:tp|take\\s*profit|chốt lời|target)\\s*';
    // "TP1: 3597 - 3593" is one TP: the price met first counts.
    text = text.replace(new RegExp(`${TP}[1-9](?!\\d)${GAP}(${NUM}(?:${RANGE}${NUM})?)`, 'gu'), (all, values) => {
      const prices = numbers(values).sort((a, b) => a - b);
      tps.push(side === 'BUY' ? prices[0] : prices.at(-1));
      return ' ; ';
    });
    // "TP: 3635 / 3630 / 3620" is a list.
    text = text.replace(new RegExp(`${TP}${GAP}(${LIST})`, 'gu'), (all, values) => {
      tps.push(...numbers(values));
      return ' ; ';
    });
    const [zone = ''] = text.match(new RegExp(`${NUM}(?:${RANGE}${NUM})?`)) || [];
    const [entry = '', entryFar = ''] = numbers(zone);
    return { side, entry, entryFar, sl, tps };
  }

  if (typeof module === 'object' && module.exports) module.exports = { readOrderText };
  else root.readOrderText = readOrderText;
})(typeof window === 'object' ? window : globalThis);
