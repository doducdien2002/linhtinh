// CRAZII "Xu hướng": breaks of swing highs / lows with the higher timeframes'
// direction. Computed on the server (indicator-engine.js, computeTrendStructure);
// this file draws it and keeps the settings.
(function () {
  'use strict';

  const STORAGE_KEY = 'craziiTrendSettings.v1';
  const DEFAULTS = {
    enabled: true,
    pivotLength: 3,
    showContinuation: true,
    maxEvents: 6,
    showLabel: true,
    showBadge: true,
    colorUp: '#089981',
    colorDown: '#f23645',
  };
  const DISPLAY_ONLY = new Set(['showLabel', 'showBadge', 'colorUp', 'colorDown']);
  const TF_NAMES = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '30m': 'M30', '1h': 'H1', '4h': 'H4', '1d': 'D1' };
  const tfName = (tf) => TF_NAMES[tf] || tf;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
    } catch (error) {
      return { ...DEFAULTS };
    }
  }

  let settings = load();
  const listeners = new Set();

  function emit(needsRecompute) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      // Not persisted.
    }
    syncButton();
    for (const listener of listeners) listener(settings, needsRecompute);
  }

  function serverOptions() {
    const { showLabel, showBadge, colorUp, colorDown, ...rest } = settings;
    return rest;
  }

  function priceText(value, formatPrice) {
    return typeof formatPrice === 'function' ? formatPrice(value) : Number(value).toFixed(2);
  }

  function eventLines(event, tf, formatPrice) {
    const up = event.dir === 'up';
    const what = `${tfName(tf)} ${event.change ? 'đã ' : ''}phá ${up ? 'đỉnh' : 'đáy'} ${priceText(event.level, formatPrice)}`;
    const main = event.change ? `${what} → sang ${up ? 'tăng' : 'giảm'}` : `${what} · tiếp diễn ${up ? 'tăng' : 'giảm'}`;
    const checks = (event.higher || [])
      .filter((h) => h.trend !== 'none')
      .map((h) => ({ ok: h.trend === event.dir, text: `${h.trend === event.dir ? '✓ thuận' : '⚠ ngược'} ${tfName(h.tf)}` }));
    return { main, checks };
  }

  // ---- chart layer --------------------------------------------------------
  function createLayer({ chart, series, formatPrice }) {
    let data = { events: [], current: [], tf: '5m' };

    function bars() {
      const list = typeof series.data === 'function' ? series.data() : [];
      return Array.isArray(list) ? list : [];
    }

    function timeToX(time) {
      const direct = chart.timeScale().timeToCoordinate(time);
      if (direct !== null) return direct;
      const list = bars();
      if (!list.length) return null;
      let lo = 0;
      let hi = list.length - 1;
      if (time <= list[0].time) return chart.timeScale().logicalToCoordinate(0);
      if (time >= list[hi].time) return chart.timeScale().logicalToCoordinate(hi);
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (list[mid].time <= time) lo = mid;
        else hi = mid;
      }
      return chart.timeScale().logicalToCoordinate(lo + (time - list[lo].time) / (list[hi].time - list[lo].time));
    }

    function roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function drawLabel(ctx, event, x, y, color, mediaSize) {
      const { main, checks } = eventLines(event, data.tf, formatPrice);
      ctx.font = '600 12px Inter, Arial, sans-serif';
      const mainW = ctx.measureText(main).width;
      ctx.font = '600 11px Inter, Arial, sans-serif';
      const gap = 12;
      const checkWs = checks.map((c) => ctx.measureText(c.text).width);
      const checksW = checkWs.reduce((a, b) => a + b, 0) + gap * Math.max(0, checks.length - 1);
      const w = Math.max(mainW, checksW) + 18;
      const h = checks.length ? 38 : 22;
      const up = event.dir === 'up';
      let left = Math.min(Math.max(4, x - w / 2), mediaSize.width - w - 4);
      // Above the line for a break up, below for a break down; flip if it
      // would leave the pane (or sit under the corner badge / watermark).
      const above = y - h - 6;
      const below = y + 6;
      const minTop = 40;
      let top = up ? (above >= minTop ? above : below) : (below + h <= mediaSize.height - 4 ? below : above);
      top = Math.min(Math.max(minTop, top), mediaSize.height - h - 4);

      ctx.fillStyle = 'rgba(19, 23, 34, 0.88)';
      roundRect(ctx, left, top, w, h, 4);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 12px Inter, Arial, sans-serif';
      ctx.fillStyle = color;
      ctx.fillText(main, left + w / 2, top + 11);
      if (checks.length) {
        ctx.font = '600 11px Inter, Arial, sans-serif';
        ctx.textAlign = 'left';
        let cx = left + (w - checksW) / 2;
        checks.forEach((c, i) => {
          ctx.fillStyle = c.ok ? '#c8e6c9' : '#f0b90b';
          ctx.fillText(c.text, cx, top + 27);
          cx += checkWs[i] + gap;
        });
      }
    }

    function drawBadge(ctx) {
      const parts = (data.current || []).map((c) => ({
        text: `${tfName(c.tf)} ${c.trend === 'up' ? '▲' : c.trend === 'down' ? '▼' : '–'}`,
        color: c.trend === 'up' ? settings.colorUp : c.trend === 'down' ? settings.colorDown : '#868ea0',
      }));
      if (!parts.length) return;
      ctx.font = '700 11px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const widths = parts.map((p) => ctx.measureText(p.text).width);
      const w = widths.reduce((a, b) => a + b, 0) + 10 * (parts.length - 1) + 16;
      const x = 52;
      const y = 8;
      ctx.fillStyle = 'rgba(19, 23, 34, 0.8)';
      roundRect(ctx, x, y, w, 22, 4);
      ctx.fill();
      let cx = x + 8;
      parts.forEach((p, i) => {
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, cx, y + 11);
        cx += widths[i] + 10;
      });
    }

    const view = {
      zOrder: () => 'top',
      renderer: () => ({
        draw(target) {
          if (!settings.enabled) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            ctx.save();
            const events = data.events || [];
            events.forEach((event, i) => {
              const latest = i === events.length - 1;
              const x1 = timeToX(event.pivotTime);
              const x2 = timeToX(event.time);
              const y = series.priceToCoordinate(event.level);
              if (x1 === null || x2 === null || y === null) return;
              if (Math.max(x1, x2) < 0 || Math.min(x1, x2) > mediaSize.width) return;
              const color = event.dir === 'up' ? settings.colorUp : settings.colorDown;
              ctx.globalAlpha = latest ? 1 : 0.5;
              ctx.strokeStyle = color;
              ctx.lineWidth = latest ? 1.5 : 1;
              ctx.setLineDash(event.change ? [] : [4, 3]);
              ctx.beginPath();
              ctx.moveTo(x1, Math.round(y) + 0.5);
              ctx.lineTo(x2, Math.round(y) + 0.5);
              ctx.stroke();
              ctx.setLineDash([]);
              if (settings.showLabel) {
                if (latest) drawLabel(ctx, event, (x1 + x2) / 2, y, color, mediaSize);
                else {
                  ctx.font = '600 10px Inter, Arial, sans-serif';
                  ctx.fillStyle = color;
                  ctx.textAlign = 'center';
                  ctx.textBaseline = event.dir === 'up' ? 'bottom' : 'top';
                  ctx.fillText(event.change ? (event.dir === 'up' ? 'CHoCH ▲' : 'CHoCH ▼') : 'BOS', (x1 + x2) / 2, y + (event.dir === 'up' ? -3 : 3));
                }
              }
            });
            ctx.globalAlpha = 1;
            if (settings.showBadge) drawBadge(ctx);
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
        data = next && typeof next === 'object' ? next : { events: [], current: [] };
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

  // ---- button + settings panel ---------------------------------------------
  let button = null;
  let panel = null;

  function syncButton() {
    button?.classList.toggle('active', settings.enabled);
    button?.setAttribute('aria-pressed', settings.enabled ? 'true' : 'false');
  }

  function fillPanel() {
    for (const input of panel.querySelectorAll('[data-tr]')) {
      const value = settings[input.dataset.tr];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value);
    }
  }

  function buildPanel(host) {
    panel = document.createElement('div');
    panel.className = 'rt-panel hidden';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Cài đặt Xu hướng');
    panel.innerHTML = `
      <div class="rt-head"><strong>Xu hướng – phá đỉnh / đáy</strong><button type="button" class="rt-close" aria-label="Đóng">✕</button></div>
      <div class="rt-body">
        <label class="rt-row rt-check rt-main"><input type="checkbox" data-tr="enabled"><span>Bật chỉ báo Xu hướng</span></label>
        <label class="rt-row"><span>Số nến mỗi bên để xác nhận đỉnh / đáy</span><input type="number" min="1" max="20" data-tr="pivotLength"></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showContinuation"><span>Hiện cả lần phá tiếp diễn xu hướng (BOS), không chỉ lần đổi xu hướng</span></label>
        <label class="rt-row"><span>Số lần phá gần nhất được vẽ</span><input type="number" min="1" max="50" data-tr="maxEvents"></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showLabel"><span>Hiện nhãn thuận / ngược khung lớn</span></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showBadge"><span>Hiện ô xu hướng các khung ở góc chart</span></label>
        <div class="rt-row"><span>Màu tăng · giảm</span><span class="rt-colors">
          <input type="color" data-tr="colorUp" aria-label="Màu tăng"><input type="color" data-tr="colorDown" aria-label="Màu giảm"></span></div>
        <p class="tr-note">Khung lớn được dựng từ nến của khung đang xem: M5 so với M15 và H1, M15 so với H1 và H4… Muốn khung lớn chính xác hơn thì tải nhiều nến hơn.</p>
      </div>
      <div class="rt-foot"><button type="button" class="rt-reset">Về mặc định</button><small>Thay đổi áp dụng ngay và được lưu trên máy này.</small></div>`;
    panel.addEventListener('change', (event) => {
      const input = event.target.closest('[data-tr]');
      if (!input) return;
      const key = input.dataset.tr;
      let value;
      if (input.type === 'checkbox') value = input.checked;
      else if (input.type === 'number') {
        const number = Math.round(Number(input.value));
        value = Number.isFinite(number) ? Math.min(Number(input.max), Math.max(Number(input.min), number)) : DEFAULTS[key];
        input.value = String(value);
      } else value = input.value;
      settings = { ...settings, [key]: value };
      emit(!DISPLAY_ONLY.has(key));
    });
    panel.querySelector('.rt-close').addEventListener('click', () => panel.classList.add('hidden'));
    panel.querySelector('.rt-reset').addEventListener('click', () => {
      settings = { ...DEFAULTS };
      fillPanel();
      emit(true);
    });
    panel.addEventListener('pointerdown', (event) => event.stopPropagation());
    host.appendChild(panel);
  }

  function mountControls({ buttonEl, settingsEl, panelHost }) {
    button = buttonEl;
    button?.addEventListener('click', () => {
      settings = { ...settings, enabled: !settings.enabled };
      if (panel) fillPanel();
      emit(true);
    });
    if (panelHost) buildPanel(panelHost);
    settingsEl?.addEventListener('click', () => {
      if (!panel) return;
      fillPanel();
      panel.classList.toggle('hidden');
    });
    syncButton();
  }

  window.CraziiTrend = {
    createLayer,
    mountControls,
    serverOptions,
    eventLines,
    get settings() {
      return settings;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
