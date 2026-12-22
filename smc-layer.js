// CRAZII SMC: chart layer, on/off button and settings panel for FVG, order
// blocks and BOS / CHoCH. Everything is computed on the server (smc-engine.js);
// this file only draws it and keeps the user's settings.
(function () {
  'use strict';

  const STORAGE_KEY = 'craziiSmcSettings.v1';

  const DEFAULTS = {
    enabled: false,
    showFvg: true,
    showOb: true,
    showStructure: true,
    pivotLength: 5,
    fvgMinAtr: 0.3,
    fvgEnd: 'touch',
    obEnd: 'wick',
    maxPerSide: 3,
    maxBreaks: 8,
    keepEnded: false,
  };

  const COLORS = { buy: '8, 153, 129', sell: '242, 54, 69', ended: '134, 142, 160' };

  // Settings panel layout: [key, label, kind, extra]
  const FIELDS = [
    ['showFvg', 'Hiện FVG (khoảng trống giá)', 'check'],
    ['showOb', 'Hiện Order Block (OB)', 'check'],
    ['showStructure', 'Hiện BOS / CHoCH (phá cấu trúc)', 'check'],
    ['pivotLength', 'Số nến mỗi bên để xác nhận đỉnh / đáy', 'number', [2, 50, 1]],
    ['fvgMinAtr', 'FVG nhỏ nhất (lần ATR)', 'number', [0, 5, 0.1]],
    ['fvgEnd', 'FVG hết hiệu lực', 'select', [['touch', 'Khi giá quay lại chạm'], ['fill', 'Khi giá lấp đầy']]],
    ['obEnd', 'OB hết hiệu lực', 'select', [['wick', 'Khi râu nến xuyên qua'], ['close', 'Khi nến đóng xuyên qua']]],
    ['maxPerSide', 'Số vùng hiện mỗi chiều', 'number', [1, 20, 1]],
    ['maxBreaks', 'Số lần phá cấu trúc hiện trên chart', 'number', [1, 50, 1]],
    ['keepEnded', 'Giữ lại vùng đã hết hiệu lực (tô mờ)', 'check'],
  ];

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
    } catch (error) {
      return { ...DEFAULTS };
    }
  }

  let settings = loadSettings();
  const listeners = new Set();

  function update(next) {
    settings = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      // Not persisted; the change still applies to this page.
    }
    syncButton();
    for (const listener of listeners) listener(settings, true);
  }

  // ---- chart layer --------------------------------------------------------
  function createLayer({ chart, series }) {
    let data = null;

    function timeToX(time) {
      const scale = chart.timeScale();
      const direct = scale.timeToCoordinate(time);
      if (direct !== null) return direct;
      const bars = series.data();
      if (!bars.length) return null;
      return scale.logicalToCoordinate(time <= bars[0].time ? 0 : bars.length - 1);
    }

    function drawZone(ctx, zone, mediaWidth, halfBar) {
      const startX = timeToX(zone.time);
      const y1 = series.priceToCoordinate(zone.top);
      const y2 = series.priceToCoordinate(zone.bottom);
      if (startX === null || y1 === null || y2 === null) return;
      const ended = zone.status !== 'active';
      const endX = ended ? timeToX(zone.endTime) : null;
      const left = startX - halfBar;
      const right = ended ? (endX === null ? left : endX + halfBar) : mediaWidth;
      if (right < 0 || left > mediaWidth || right <= left) return;
      const top = Math.min(y1, y2);
      const height = Math.max(1, Math.abs(y2 - y1));
      const color = ended ? COLORS.ended : COLORS[zone.side];
      const isOb = zone.kind === 'ob';
      ctx.fillStyle = `rgba(${color}, ${ended ? 0.07 : isOb ? 0.2 : 0.1})`;
      ctx.fillRect(left, top, right - left, height);
      if (ended) return;
      // FVG: dashed border, order block: solid.
      ctx.strokeStyle = `rgba(${color}, 0.6)`;
      ctx.setLineDash(isOb ? [] : [4, 3]);
      ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(right - left) - 1), Math.max(1, Math.round(height) - 1));
      ctx.setLineDash([]);
      if (height >= 10) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(${color}, 0.95)`;
        ctx.fillText(isOb ? 'OB' : 'FVG', Math.max(left, 0) + 5, top + height / 2);
      }
    }

    function drawBreak(ctx, item, mediaWidth) {
      const x1 = timeToX(item.time);
      const x2 = timeToX(item.confirmedTime);
      const y = series.priceToCoordinate(item.level);
      if (x1 === null || x2 === null || y === null || x2 < 0 || x1 > mediaWidth) return;
      const color = COLORS[item.side];
      ctx.strokeStyle = `rgba(${color}, 0.9)`;
      ctx.setLineDash(item.type === 'CHoCH' ? [5, 3] : []);
      ctx.beginPath();
      ctx.moveTo(x1, Math.round(y) + 0.5);
      ctx.lineTo(x2, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'center';
      ctx.textBaseline = item.side === 'buy' ? 'bottom' : 'top';
      ctx.fillStyle = `rgba(${color}, 1)`;
      ctx.fillText(item.type, (x1 + x2) / 2, item.side === 'buy' ? y - 3 : y + 4);
    }

    const view = {
      zOrder: () => 'bottom',
      renderer: () => ({
        draw(target) {
          if (!settings.enabled || !data) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            const halfBar = Math.max(1, (chart.timeScale().options().barSpacing || 6) / 2);
            ctx.save();
            ctx.lineWidth = 1;
            ctx.font = '600 10px Inter, Arial, sans-serif';
            for (const zone of data.zones) drawZone(ctx, zone, mediaSize.width, halfBar);
            for (const item of data.breaks) drawBreak(ctx, item, mediaSize.width);
            ctx.restore();
          });
        },
      }),
    };

    let requestUpdate = () => {};
    const primitive = {
      attached(param) {
        requestUpdate = param.requestUpdate || requestUpdate;
      },
      detached() {
        requestUpdate = () => {};
      },
      updateAllViews() {},
      paneViews: () => [view],
    };
    series.attachPrimitive(primitive);
    const onSettings = () => requestUpdate();
    listeners.add(onSettings);

    return {
      setData(next) {
        data = next && Array.isArray(next.zones) && Array.isArray(next.breaks) ? next : null;
        requestUpdate();
      },
      destroy() {
        listeners.delete(onSettings);
        try {
          series.detachPrimitive(primitive);
        } catch (error) {
          // Chart already removed.
        }
      },
    };
  }

  // ---- toolbar button + settings panel (styles shared with .rt-*) -----------
  let button = null;
  let panel = null;

  function syncButton() {
    button?.classList.toggle('active', settings.enabled);
    button?.setAttribute('aria-pressed', settings.enabled ? 'true' : 'false');
  }

  function fieldHtml([key, label, kind, extra]) {
    if (kind === 'select') {
      const options = extra.map(([value, text]) => `<option value="${value}">${text}</option>`).join('');
      return `<label class="rt-row"><span>${label}</span><select data-smc="${key}">${options}</select></label>`;
    }
    if (kind === 'number') {
      return `<label class="rt-row"><span>${label}</span><input type="number" min="${extra[0]}" max="${extra[1]}" step="${extra[2]}" data-smc="${key}"></label>`;
    }
    return `<label class="rt-row rt-check"><input type="checkbox" data-smc="${key}"><span>${label}</span></label>`;
  }

  function fillPanel() {
    for (const input of panel.querySelectorAll('[data-smc]')) {
      const value = settings[input.dataset.smc];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value);
    }
  }

  function readInput(input) {
    if (input.type === 'checkbox') return input.checked;
    if (input.type !== 'number') return input.value;
    const number = input.value === '' ? NaN : Number(input.value);
    if (!Number.isFinite(number)) return DEFAULTS[input.dataset.smc];
    const clamped = Math.min(Number(input.max), Math.max(Number(input.min), number));
    return Number(input.step) === 1 ? Math.round(clamped) : clamped;
  }

  function buildPanel(host) {
    panel = document.createElement('div');
    panel.className = 'rt-panel hidden';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Cài đặt SMC');
    panel.innerHTML = `
      <div class="rt-head"><strong>SMC – FVG, Order Block, BOS / CHoCH</strong><button type="button" class="rt-close" aria-label="Đóng">✕</button></div>
      <div class="rt-body">
        <label class="rt-row rt-check rt-main"><input type="checkbox" data-smc="enabled"><span>Bật SMC</span></label>
        ${FIELDS.map(fieldHtml).join('')}
      </div>
      <div class="rt-foot">
        <button type="button" class="rt-reset">Về mặc định</button>
        <small>Chỉ hiện sau khi nến đóng xác nhận. Dùng để tham khảo, không phải lệnh mua bán.</small>
      </div>`;
    panel.addEventListener('change', (event) => {
      const input = event.target.closest('[data-smc]');
      if (!input) return;
      update({ ...settings, [input.dataset.smc]: readInput(input) });
      fillPanel();
    });
    panel.querySelector('.rt-close').addEventListener('click', () => panel.classList.add('hidden'));
    panel.querySelector('.rt-reset').addEventListener('click', () => {
      update({ ...DEFAULTS, enabled: settings.enabled });
      fillPanel();
    });
    panel.addEventListener('pointerdown', (event) => event.stopPropagation());
    host.appendChild(panel);
  }

  function mountControls({ buttonEl, settingsEl, panelHost }) {
    button = buttonEl;
    if (panelHost) buildPanel(panelHost);
    button?.addEventListener('click', () => {
      update({ ...settings, enabled: !settings.enabled });
      if (panel) fillPanel();
    });
    settingsEl?.addEventListener('click', () => {
      if (!panel) return;
      fillPanel();
      panel.classList.toggle('hidden');
    });
    syncButton();
  }

  window.CraziiSmc = {
    createLayer,
    mountControls,
    serverOptions: () => settings,
    get settings() {
      return settings;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
