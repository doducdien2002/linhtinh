// "Tìm mã" dialog: search the symbol catalog and switch the chart to the chosen symbol.
(function () {
  'use strict';

  const catalog = window.CraziiSymbolCatalog;
  if (!catalog) return;

  const RECENT_KEY = 'craziiRecentSymbols';
  const PRICE_TTL_MS = 30000;
  const priceCache = new Map();
  let dialog = null;
  let input = null;
  let list = null;
  let tabs = null;
  let activeGroup = 'all';
  let highlighted = 0;
  let rows = [];
  let onPick = () => {};
  let lastFocus = null;

  const COIN_MARKS = { XAUUSD: 'Au', XAGUSD: 'Ag', XPTUSD: 'Pt', XCUUSD: 'Cu' };

  function coinMark(code) {
    const item = catalog.find(code);
    if (COIN_MARKS[item?.code]) return COIN_MARKS[item.code];
    if (!item) return code.slice(0, 2);
    if (item.group === 'crypto') return item.code.slice(0, 3) === 'BTC' ? '₿' : item.code.slice(0, 2);
    if (item.group === 'index') return '📈';
    if (item.group === 'forex') return '$';
    return item.code.slice(0, 2);
  }

  function recent() {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(saved) ? saved.filter((code) => typeof code === 'string').slice(0, 5) : [];
    } catch (error) {
      return [];
    }
  }

  function remember(code) {
    const next = [code, ...recent().filter((item) => item !== code)].slice(0, 5);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch (error) {
      // Not persisted.
    }
  }

  function fold(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/gi, 'd')
      .toUpperCase();
  }

  function matches(item, query) {
    if (!query) return true;
    const haystack = fold([item.code, item.name, item.tv, ...(item.aliases || [])].join(' '));
    return fold(query).split(/\s+/).every((word) => haystack.includes(word));
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function formatPrice(value) {
    if (!Number.isFinite(value)) return '';
    if (value >= 1000) return value.toFixed(2);
    if (value >= 1) return value.toFixed(value >= 100 ? 2 : 4).replace(/0+$/, '').replace(/\.$/, '');
    return value.toPrecision(4);
  }

  async function loadPrice(item) {
    const cached = priceCache.get(item.code);
    if (cached && Date.now() - cached.at < PRICE_TTL_MS) return cached.price;
    const response = await fetch(`/api/binance/ticker?${new URLSearchParams({ symbol: item.code })}`);
    if (!response.ok) throw new Error(String(response.status));
    const price = Number((await response.json())?.price);
    priceCache.set(item.code, { price, at: Date.now() });
    return price;
  }

  function fillPrices() {
    for (const node of list.querySelectorAll('[data-price-for]')) {
      const item = catalog.find(node.dataset.priceFor);
      if (!item?.binance) continue;
      loadPrice(item)
        .then((price) => {
          if (Number.isFinite(price)) node.textContent = formatPrice(price);
        })
        .catch(() => {});
    }
  }

  function render() {
    const query = input.value.trim();
    const groupItems = catalog.SYMBOLS.filter((item) => activeGroup === 'all' || item.group === activeGroup);
    rows = groupItems.filter((item) => matches(item, query));

    if (!query && activeGroup === 'all') {
      const recentItems = recent().map((code) => catalog.find(code)).filter(Boolean);
      rows = [...recentItems, ...rows.filter((item) => !recentItems.includes(item))];
    }

    const typed = catalog.normalize(query);
    const exact = typed && catalog.find(typed);
    if (typed && !exact && /^[A-Z0-9:._!-]{2,30}$/.test(typed)) {
      rows.push({ code: typed, name: 'Mở mã này trên TradingView', custom: true });
    }

    highlighted = Math.min(highlighted, Math.max(rows.length - 1, 0));
    const recentSet = new Set(!query && activeGroup === 'all' ? recent() : []);
    list.innerHTML = rows.length
      ? rows
          .map((item, index) => {
            const right = item.binance
              ? `<span class="sp-price" data-price-for="${escapeHtml(item.code)}">${escapeHtml(item.name)}</span>`
              : `<span class="sp-name">${escapeHtml(item.name)}</span>`;
            return `<li role="option" class="sp-row${index === highlighted ? ' sp-active' : ''}" data-index="${index}" aria-selected="${index === highlighted}">
              <span class="sp-code">${escapeHtml(item.code)}${recentSet.has(item.code) ? '<small>gần đây</small>' : ''}</span>${right}</li>`;
          })
          .join('')
      : '<li class="sp-empty">Không tìm thấy mã phù hợp</li>';
    fillPrices();
  }

  function scrollToHighlighted() {
    list.querySelector('.sp-active')?.scrollIntoView({ block: 'nearest' });
  }

  function choose(index) {
    const item = rows[index];
    if (!item) return;
    remember(item.code);
    close();
    onPick(item.code);
  }

  function build() {
    dialog = document.createElement('div');
    dialog.className = 'sp-backdrop hidden';
    dialog.innerHTML = `
      <div class="sp-dialog" role="dialog" aria-modal="true" aria-label="Tìm mã">
        <div class="sp-head"><strong>Tìm mã</strong><button type="button" class="sp-close" aria-label="Đóng">✕</button></div>
        <input class="sp-input" type="search" placeholder="VD: XAU, vàng, BTC, ETH..." spellcheck="false" autocomplete="off" />
        <div class="sp-tabs" role="tablist">
          <button type="button" data-group="all" class="sp-tab-active">Tất cả</button>
          ${catalog.GROUPS.map((group) => `<button type="button" data-group="${group.id}">${escapeHtml(group.label)}</button>`).join('')}
        </div>
        <ul class="sp-list" role="listbox"></ul>
      </div>`;
    document.body.appendChild(dialog);
    input = dialog.querySelector('.sp-input');
    list = dialog.querySelector('.sp-list');
    tabs = dialog.querySelector('.sp-tabs');

    dialog.addEventListener('pointerdown', (event) => {
      if (event.target === dialog) close();
    });
    dialog.querySelector('.sp-close').addEventListener('click', close);
    input.addEventListener('input', () => {
      highlighted = 0;
      render();
    });
    tabs.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-group]');
      if (!tab) return;
      activeGroup = tab.dataset.group;
      for (const button of tabs.children) button.classList.toggle('sp-tab-active', button === tab);
      highlighted = 0;
      render();
      input.focus();
    });
    list.addEventListener('click', (event) => {
      const row = event.target.closest('.sp-row');
      if (row) choose(Number(row.dataset.index));
    });
    list.addEventListener('mousemove', (event) => {
      const row = event.target.closest('.sp-row');
      if (!row || Number(row.dataset.index) === highlighted) return;
      list.querySelector('.sp-active')?.classList.remove('sp-active');
      row.classList.add('sp-active');
      highlighted = Number(row.dataset.index);
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!rows.length) return;
        highlighted = (highlighted + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
        render();
        scrollToHighlighted();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        choose(highlighted);
      }
    });
  }

  function open() {
    if (!dialog) build();
    lastFocus = document.activeElement;
    input.value = '';
    highlighted = 0;
    dialog.classList.remove('hidden');
    render();
    input.focus();
  }

  function close() {
    if (!dialog || dialog.classList.contains('hidden')) return;
    dialog.classList.add('hidden');
    lastFocus?.focus?.();
  }

  function mount({ buttonEl, labelEl, markEl, onSelect }) {
    onPick = onSelect;
    buttonEl?.addEventListener('click', open);
    document.addEventListener('keydown', (event) => {
      // Ctrl+K / "/" opens the picker unless the user is typing somewhere.
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
      if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing)) {
        event.preventDefault();
        open();
      }
    });
    return {
      setSymbol(code) {
        const normalized = catalog.normalize(code);
        if (labelEl) labelEl.textContent = normalized;
        if (buttonEl) buttonEl.title = `${normalized}${catalog.find(normalized) ? ' · ' + catalog.find(normalized).name : ''} — bấm để đổi mã (Ctrl+K)`;
        if (markEl) markEl.dataset.mark = coinMark(normalized);
      },
      open,
      close,
    };
  }

  window.CraziiSymbolPicker = { mount };
})();
