// Symbols offered in the "Tìm mã" picker. Shared by the browser (window.CraziiSymbolCatalog)
// and server.js (require), which maps each code to its TradingView ticker.
(function (root) {
  'use strict';

  const GROUPS = [
    { id: 'metal', label: 'Kim loại · Hàng hóa' },
    { id: 'forex', label: 'Forex' },
    { id: 'index', label: 'Chỉ số' },
    { id: 'crypto', label: 'Crypto' },
  ];

  const SYMBOLS = [
    { code: 'XAUUSD', name: 'Vàng', group: 'metal', tv: 'OANDA:XAUUSD', aliases: ['GOLD', 'VANG', 'VÀNG'] },
    { code: 'XAGUSD', name: 'Bạc', group: 'metal', tv: 'OANDA:XAGUSD', aliases: ['SILVER', 'BAC', 'BẠC'] },
    { code: 'XPTUSD', name: 'Bạch kim', group: 'metal', tv: 'OANDA:XPTUSD', aliases: ['PLATINUM'] },
    { code: 'XCUUSD', name: 'Đồng', group: 'metal', tv: 'OANDA:XCUUSD', aliases: ['COPPER'] },
    { code: 'USOIL', name: 'Dầu WTI', group: 'metal', tv: 'OANDA:WTICOUSD', aliases: ['WTI', 'OIL', 'DAU', 'DẦU'] },
    { code: 'UKOIL', name: 'Dầu Brent', group: 'metal', tv: 'OANDA:BCOUSD', aliases: ['BRENT'] },
    { code: 'NATGAS', name: 'Khí tự nhiên', group: 'metal', tv: 'OANDA:NATGASUSD', aliases: ['GAS'] },

    { code: 'EURUSD', name: 'Euro / Đô la Mỹ', group: 'forex', tv: 'OANDA:EURUSD' },
    { code: 'GBPUSD', name: 'Bảng Anh / Đô la Mỹ', group: 'forex', tv: 'OANDA:GBPUSD' },
    { code: 'USDJPY', name: 'Đô la Mỹ / Yên Nhật', group: 'forex', tv: 'OANDA:USDJPY' },
    { code: 'AUDUSD', name: 'Đô la Úc / Đô la Mỹ', group: 'forex', tv: 'OANDA:AUDUSD' },
    { code: 'USDCAD', name: 'Đô la Mỹ / Đô la Canada', group: 'forex', tv: 'OANDA:USDCAD' },
    { code: 'USDCHF', name: 'Đô la Mỹ / Franc Thụy Sĩ', group: 'forex', tv: 'OANDA:USDCHF' },
    { code: 'NZDUSD', name: 'Đô la NZ / Đô la Mỹ', group: 'forex', tv: 'OANDA:NZDUSD' },
    { code: 'EURJPY', name: 'Euro / Yên Nhật', group: 'forex', tv: 'OANDA:EURJPY' },
    { code: 'GBPJPY', name: 'Bảng Anh / Yên Nhật', group: 'forex', tv: 'OANDA:GBPJPY' },
    { code: 'AUDJPY', name: 'Đô la Úc / Yên Nhật', group: 'forex', tv: 'OANDA:AUDJPY' },
    { code: 'EURGBP', name: 'Euro / Bảng Anh', group: 'forex', tv: 'OANDA:EURGBP' },
    { code: 'DXY', name: 'Chỉ số Đô la Mỹ', group: 'forex', tv: 'CAPITALCOM:DXY', aliases: ['DOLLAR'] },

    { code: 'US30', name: 'Dow Jones', group: 'index', tv: 'OANDA:US30USD', aliases: ['DOW', 'DJI'] },
    { code: 'US500', name: 'S&P 500', group: 'index', tv: 'OANDA:SPX500USD', aliases: ['SPX', 'SP500'] },
    { code: 'NAS100', name: 'Nasdaq 100', group: 'index', tv: 'OANDA:NAS100USD', aliases: ['NASDAQ', 'NDX', 'US100'] },
    { code: 'GER40', name: 'DAX Đức', group: 'index', tv: 'OANDA:DE30EUR', aliases: ['DAX', 'DE40'] },
    { code: 'UK100', name: 'FTSE 100 Anh', group: 'index', tv: 'OANDA:UK100GBP', aliases: ['FTSE'] },
    { code: 'JP225', name: 'Nikkei 225', group: 'index', tv: 'OANDA:JP225USD', aliases: ['NIKKEI'] },
    { code: 'HK50', name: 'Hang Seng', group: 'index', tv: 'OANDA:HK33HKD', aliases: ['HSI', 'HANGSENG'] },

    { code: 'BTCUSD', name: 'Bitcoin', group: 'crypto', tv: 'COINBASE:BTCUSD', aliases: ['BITCOIN'] },
    { code: 'ETHUSD', name: 'Ethereum', group: 'crypto', tv: 'COINBASE:ETHUSD', aliases: ['ETHEREUM'] },
    { code: 'BTCUSDT', name: 'Bitcoin · Binance', group: 'crypto', tv: 'BINANCE:BTCUSDT', binance: true },
    { code: 'ETHUSDT', name: 'Ethereum · Binance', group: 'crypto', tv: 'BINANCE:ETHUSDT', binance: true },
    { code: 'SOLUSDT', name: 'Solana', group: 'crypto', tv: 'BINANCE:SOLUSDT', binance: true },
    { code: 'BNBUSDT', name: 'BNB', group: 'crypto', tv: 'BINANCE:BNBUSDT', binance: true },
    { code: 'XRPUSDT', name: 'XRP', group: 'crypto', tv: 'BINANCE:XRPUSDT', binance: true },
    { code: 'PAXGUSDT', name: 'PAX Gold', group: 'crypto', tv: 'BINANCE:PAXGUSDT', binance: true },
    { code: 'DOGEUSDT', name: 'Dogecoin', group: 'crypto', tv: 'BINANCE:DOGEUSDT', binance: true },
    { code: 'ADAUSDT', name: 'Cardano', group: 'crypto', tv: 'BINANCE:ADAUSDT', binance: true },
    { code: 'LTCUSDT', name: 'Litecoin', group: 'crypto', tv: 'BINANCE:LTCUSDT', binance: true },
    { code: 'LINKUSDT', name: 'Chainlink', group: 'crypto', tv: 'BINANCE:LINKUSDT', binance: true },
    { code: 'AVAXUSDT', name: 'Avalanche', group: 'crypto', tv: 'BINANCE:AVAXUSDT', binance: true },
  ];

  function normalize(value) {
    return String(value || '').trim().toUpperCase().replace('/', '');
  }

  function find(code) {
    const normalized = normalize(code);
    return SYMBOLS.find((item) => item.code === normalized || (item.aliases || []).includes(normalized)) || null;
  }

  const catalog = { GROUPS, SYMBOLS, find, normalize };
  if (typeof module === 'object' && module.exports) module.exports = catalog;
  else root.CraziiSymbolCatalog = catalog;
})(typeof window !== 'undefined' ? window : globalThis);
