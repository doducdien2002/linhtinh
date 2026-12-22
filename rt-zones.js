// CRAZII RT (retest) zones: chart layer, on/off button and settings panel.
// The zones themselves are computed on the server (indicator-engine.js,
// computeRtZones); this file only draws them and keeps the user's settings.
(function () {
  'use strict';

  const STORAGE_KEY = 'craziiRtSettings.v1';

  const DEFAULTS = {
    enabled: true,
    side: 'both',
    leaveMode: 'leave',
    discardMode: 'close',
    expireMode: 'close',
    wickThrough: true,
    overlapKeepNewest: true,
    overlapPercent: 50,
    insideDropsOld: true,
    holdMode: 'fixed',
    maxActivePerSide: 1,
    minOpposite: 1,
    requireExtreme: false,
    emaFilter: false,
    emaLength: 50,
    showOnlyAfterLeave: true,
    keepExpired: true,
    showText: true,
    showProfile: true,
    colorSell: '#f23645',
    colorBuy: '#089981',
    colorExpired: '#868ea0',
    opacity: 13,
  };

  // Settings panel layout: [key, label, kind, extra]
  const FIELDS = [
    ['side', 'Loại nến RT', 'select', [['both', 'Cả hai'], ['sell', 'Chỉ Sell'], ['buy', 'Chỉ Buy']]],
    ['holdMode', 'Giữ ô (mỗi chiều 1 ô cố định)', 'select', [['fixed', 'Cố định trong ngày, tới khi bị phá'], ['newest', 'Luôn đổi sang ô mới nhất']]],
    ['leaveMode', 'Kiểu vẽ ô', 'select', [['leave', 'Chờ giá rời ô'], ['confirm', 'Có nến xác nhận']]],
    ['discardMode', 'Giá chưa rời ô: bỏ nến RT khi', 'select', [['close', 'Có nến đóng vượt đỉnh / đáy nến RT'], ['wick', 'Chỉ cần râu vượt']]],
    ['expireMode', 'Ô hết hiệu lực', 'select', [['close', 'Khi nến đóng xuyên qua ô'], ['touch', 'Ngay khi giá chạm ô']]],
    ['wickThrough', 'Râu nến xuyên hẳn qua ô thì ô hết hiệu lực', 'check'],
    ['overlapKeepNewest', 'Ô cùng chiều chồng nhau: chỉ giữ ô mới hơn (khi đổi ô mới nhất)', 'check'],
    ['overlapPercent', 'Ô cũ bị ô mới phủ từ bao nhiêu % chiều cao thì bỏ', 'number', [1, 100]],
    ['insideDropsOld', 'Ô mới nằm trọn trong ô cũ thì bỏ ô cũ', 'check'],
    ['maxActivePerSide', 'Số ô còn hiệu lực hiện mỗi chiều (khi đổi ô mới nhất)', 'number', [1, 20]],
    ['minOpposite', 'Số nến ngược màu tối thiểu trước nến RT', 'number', [1, 10]],
    ['requireExtreme', 'Nến RT phải là đỉnh/đáy của nhịp hồi (cả râu)', 'check'],
    ['emaFilter', 'Lọc xu hướng bằng EMA', 'check'],
    ['emaLength', 'Chu kỳ EMA lọc', 'number', [2, 400]],
    ['showOnlyAfterLeave', 'Chỉ hiện ô sau khi giá đã rời khỏi ô', 'check'],
    ['keepExpired', 'Giữ lại ô đã hết hiệu lực (tô mờ)', 'check'],
    ['showText', 'Hiện chữ trong ô', 'check'],
    ['showProfile', 'Hiện volume profile + POC (ước lượng)', 'check'],
    ['colors', 'Màu vùng Sell · Buy · đã hết hiệu lực', 'colors'],
    ['opacity', 'Độ đậm nền vùng (%)', 'number', [1, 60]],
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

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      // Not persisted; the change still applies to this page.
    }
  }

  function emit(needsRecompute) {
    saveSettings();
    syncButton();
    for (const listener of listeners) listener(settings, needsRecompute);
  }

  // Options the server needs (colors and text are display-only).
  function serverOptions() {
    const { showText, showProfile, colorSell, colorBuy, colorExpired, opacity, ...rest } = settings;
    return rest;
  }

  // ---- chart layer --------------------------------------------------------
  function withAlpha(hex, alpha) {
    const value = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(value)) return `rgba(134, 142, 160, ${alpha})`;
    return `rgba(${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(value.slice(4, 6), 16)}, ${alpha})`;
  }

  const POC_COLOR = '#f0b90b';
  const PROFILE_RETRY_MS = 60000;

  // `fetchProfiles(context, zones)` resolves to one profile (or null) per zone.
  function createLayer({ chart, series, fetchProfiles }) {
    let zones = [];
    let context = null;
    // zone key -> { profile, triedAt }. A profile never changes once known.
    const profiles = new Map();

    const profileKey = (zone, ctx = context) => [ctx?.symbol, ctx?.interval, zone.time, zone.top, zone.bottom].join('|');

    async function loadProfiles() {
      if (!fetchProfiles || !context || !settings.enabled || !settings.showProfile) return;
      const now = Date.now();
      const wanted = zones.filter((zone) => {
        const known = profiles.get(profileKey(zone));
        return zone.status === 'active' && !known?.profile && !(known && now - known.triedAt < PROFILE_RETRY_MS);
      });
      if (!wanted.length) return;
      const asked = context;
      for (const zone of wanted) profiles.set(profileKey(zone, asked), { profile: null, triedAt: now });
      try {
        const found = await fetchProfiles(asked, wanted);
        wanted.forEach((zone, i) => {
          if (found?.[i]) profiles.set(profileKey(zone, asked), { profile: found[i], triedAt: now });
        });
        requestUpdate();
      } catch (error) {
        console.warn('Volume profile unavailable:', error.message);
      }
    }

    function drawProfile(ctx, profile, { left, right, y1, y2, color, candleRight }) {
      const from = Math.max(candleRight, 0);
      const width = Math.min(150, (right - from) * 0.35);
      if (width < 12) return;
      const rowHeight = (y1 - y2) / profile.rows.length; // y1: top price, so negative
      ctx.fillStyle = withAlpha(color, 0.5);
      profile.rows.forEach((value, r) => {
        if (value > 0) ctx.fillRect(from, y2 + (r + 1) * rowHeight, width * value, Math.max(1, -rowHeight));
      });
      const y = series.priceToCoordinate(profile.poc);
      if (y === null) return;
      ctx.fillStyle = POC_COLOR;
      // Stop before the "RT SELL / RT BUY" text at the right edge.
      const lineEnd = right - (settings.showText ? 66 : 0);
      ctx.fillRect(Math.max(left, 0), Math.round(y), Math.max(0, lineEnd - Math.max(left, 0)), 1);
      ctx.fillRect(from, Math.round(y) - 1, width, 3);
      if (settings.showText && Math.abs(y2 - y1) >= 24) {
        ctx.save();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`POC ${profile.poc}`, from + width + 6, y - 2);
        ctx.restore();
      }
    }

    function bars() {
      const data = typeof series.data === 'function' ? series.data() : [];
      return Array.isArray(data) ? data : [];
    }

    function timeToX(time) {
      const direct = chart.timeScale().timeToCoordinate(time);
      if (direct !== null) return direct;
      const data = bars();
      if (!data.length) return null;
      // Between bars (gaps) or outside the data: interpolate on the logical axis.
      let lo = 0;
      let hi = data.length - 1;
      if (time <= data[0].time) return chart.timeScale().logicalToCoordinate(0);
      if (time >= data[hi].time) return chart.timeScale().logicalToCoordinate(hi);
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (data[mid].time <= time) lo = mid;
        else hi = mid;
      }
      return chart.timeScale().logicalToCoordinate(lo + (time - data[lo].time) / (data[hi].time - data[lo].time));
    }

    const view = {
      zOrder: () => 'bottom',
      renderer: () => ({
        draw(target) {
          if (!settings.enabled || !zones.length) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            const halfBar = Math.max(1, (chart.timeScale().options().barSpacing || 6) / 2);
            const fill = settings.opacity / 100;
            ctx.save();
            ctx.font = '600 11px Inter, Arial, sans-serif';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'right';
            for (const zone of zones) {
              const expired = zone.status !== 'active';
              const startX = timeToX(zone.time);
              if (startX === null) continue;
              const left = startX - halfBar;
              const endX = expired && zone.endTime !== null ? timeToX(zone.endTime) : null;
              const right = expired ? (endX === null ? left : endX + halfBar) : mediaSize.width;
              if (right < 0 || left > mediaSize.width || right <= left) continue;
              const y1 = series.priceToCoordinate(zone.top);
              const y2 = series.priceToCoordinate(zone.bottom);
              if (y1 === null || y2 === null) continue;
              const top = Math.min(y1, y2);
              const height = Math.max(1, Math.abs(y2 - y1));
              const color = expired ? settings.colorExpired : zone.side === 'sell' ? settings.colorSell : settings.colorBuy;

              // Like Nosd: an expired zone is only a faint shade (no border) so
              // old zones do not clutter the chart; a live zone is a filled box
              // with a thin border on every side.
              if (expired) {
                ctx.fillStyle = withAlpha(color, fill * 0.45);
                ctx.fillRect(left, top, right - left, height);
                continue;
              }
              ctx.fillStyle = withAlpha(color, fill * 1.5);
              ctx.fillRect(left, top, right - left, height);
              ctx.strokeStyle = withAlpha(color, 0.55);
              ctx.lineWidth = 1;
              ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(right - left) - 1), Math.max(1, Math.round(height) - 1));

              const profile = settings.showProfile ? profiles.get(profileKey(zone))?.profile : null;
              if (profile) drawProfile(ctx, profile, { left, right, y1, y2, color, candleRight: startX + halfBar });

              if (settings.showText && height >= 10) {
                ctx.fillStyle = withAlpha(color, 0.85);
                ctx.fillText(zone.side === 'sell' ? 'RT SELL' : 'RT BUY', right - 10, top + height / 2);
              }
            }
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
      paneViews() {
        return [view];
      },
    };
    series.attachPrimitive(primitive);

    const onSettings = () => {
      loadProfiles();
      requestUpdate();
    };
    listeners.add(onSettings);

    return {
      // `nextContext`: { symbol, interval } the zones belong to.
      setZones(next, nextContext = null) {
        zones = Array.isArray(next) ? next : [];
        context = nextContext;
        loadProfiles();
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

  // ---- toolbar button + settings panel --------------------------------------
  let button = null;
  let panel = null;

  function syncButton() {
    button?.classList.toggle('active', settings.enabled);
    button?.setAttribute('aria-pressed', settings.enabled ? 'true' : 'false');
  }

  function fieldHtml([key, label, kind, extra]) {
    if (kind === 'select') {
      const options = extra.map(([value, text]) => `<option value="${value}">${text}</option>`).join('');
      return `<label class="rt-row"><span>${label}</span><select data-rt="${key}">${options}</select></label>`;
    }
    if (kind === 'check') {
      return `<label class="rt-row rt-check"><input type="checkbox" data-rt="${key}"><span>${label}</span></label>`;
    }
    if (kind === 'number') {
      return `<label class="rt-row"><span>${label}</span><input type="number" min="${extra[0]}" max="${extra[1]}" step="1" data-rt="${key}"></label>`;
    }
    return `<div class="rt-row"><span>${label}</span><span class="rt-colors">
      <input type="color" data-rt="colorSell" aria-label="Màu Sell">
      <input type="color" data-rt="colorBuy" aria-label="Màu Buy">
      <input type="color" data-rt="colorExpired" aria-label="Màu ô hết hiệu lực"></span></div>`;
  }

  function fillPanel() {
    for (const input of panel.querySelectorAll('[data-rt]')) {
      const value = settings[input.dataset.rt];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value);
    }
  }

  const DISPLAY_ONLY = new Set(['showText', 'showProfile', 'colorSell', 'colorBuy', 'colorExpired', 'opacity']);

  function buildPanel(host) {
    panel = document.createElement('div');
    panel.className = 'rt-panel hidden';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Cài đặt RT');
    panel.innerHTML = `
      <div class="rt-head"><strong>Nến RT – vùng retest</strong><button type="button" class="rt-close" aria-label="Đóng">✕</button></div>
      <div class="rt-body">
        <label class="rt-row rt-check rt-main"><input type="checkbox" data-rt="enabled"><span>Bật nến RT – vùng retest</span></label>
        ${FIELDS.map(fieldHtml).join('')}
      </div>
      <div class="rt-foot">
        <button type="button" class="rt-reset">Về mặc định</button>
        <small>Thay đổi áp dụng ngay và được lưu trên máy này.</small>
      </div>`;
    panel.addEventListener('change', (event) => {
      const input = event.target.closest('[data-rt]');
      if (!input) return;
      const key = input.dataset.rt;
      let value;
      if (input.type === 'checkbox') value = input.checked;
      else if (input.type === 'number') {
        const number = Math.round(Number(input.value));
        value = Number.isFinite(number)
          ? Math.min(Number(input.max), Math.max(Number(input.min), number))
          : DEFAULTS[key];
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

  window.CraziiRt = {
    createLayer,
    mountControls,
    serverOptions,
    get settings() {
      return settings;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
