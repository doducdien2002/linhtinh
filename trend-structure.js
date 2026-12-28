// CRAZII "Xu hướng": up / down / sideways on H4 · H1 · M15 and the chart's
// timeframe (structure + EMA 34/89 + ADX), computed on the server
// (indicator-engine.js, computeTrendStructure). This file shows it: a trend
// table, the price that would reverse each timeframe, the latest trend-change
// break, and an "assessment" card; plus the on/off button and settings.
(function () {
  'use strict';

  const STORAGE_KEY = 'craziiTrendSettings.v4';
  const DEFAULTS = {
    enabled: true,
    pivotLength: 5,
    adxLength: 14,
    adxWeak: 20,
    showCard: true,
    showTable: true,
    tableCollapsed: false,
    tableStyle: 'auto',
    tablePos: 'tr',
    showAllFlips: true,
    showChartFlip: true,
    showBreak: true,
    colorUp: '#089981',
    colorDown: '#f23645',
    colorSide: '#868ea0',
  };
  const SERVER_KEYS = ['enabled', 'pivotLength', 'adxLength', 'adxWeak'];
  const TF_NAMES = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '30m': 'M30', '1h': 'H1', '4h': 'H4', '8h': 'H8', '12h': 'H12', '1d': 'D1', '1w': 'W1', '1mo': 'MN' };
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
  // On a phone the analysis card starts closed so it does not cover the chart.
  let cardClosed = window.matchMedia("(max-width: 620px)").matches;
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
    return Object.fromEntries(SERVER_KEYS.map((key) => [key, settings[key]]));
  }

  // ---- wording ---------------------------------------------------------------
  const color = (trend) => (trend === 'up' ? settings.colorUp : trend === 'down' ? settings.colorDown : settings.colorSide);
  const arrow = (trend) => (trend === 'up' ? '▲' : trend === 'down' ? '▼' : '◆');
  const word = (trend) => (trend === 'up' ? 'TĂNG' : trend === 'down' ? 'GIẢM' : 'SIDEWAY');
  const lower = (trend) => (trend === 'up' ? 'tăng' : trend === 'down' ? 'giảm' : 'đi ngang');
  const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function price(value, formatPrice) {
    return typeof formatPrice === 'function' ? formatPrice(value) : Number(value).toFixed(2);
  }

  function relation(own, other) {
    if (own === 'side' || other === 'side') return { ok: null, text: 'chưa rõ' };
    return own === other ? { ok: true, text: 'thuận' } : { ok: false, text: 'ngược' };
  }

  function compareHtml(data, trend, compare) {
    return compare
      .map((c) => {
        const rel = relation(trend, c.trend);
        if (rel.ok === null) return `<span class="tr-muted">· ${tfName(c.tf)} chưa rõ</span>`;
        return rel.ok
          ? `<span class="tr-ok">✓ thuận ${tfName(c.tf)}</span>`
          : `<span class="tr-warn">⚠ ngược ${tfName(c.tf)}</span>`;
      })
      .join(' ');
  }

  function subtitle(data) {
    const m15 = data.rows.find((r) => r.tf === '15m');
    if (!m15 || data.big === 'side') return data.big === 'side' ? 'H4 và H1 chưa cùng chiều' : '';
    if (m15.trend === data.big) return 'M15 cùng chiều xu hướng lớn';
    if (m15.trend === 'side') return 'M15 đang đi ngang';
    return 'M15 đang hồi ngược';
  }

  // ---- DOM: table + assessment card -------------------------------------------
  function tableHtml(data) {
    const compact =
      settings.tableStyle === 'compact' || (settings.tableStyle === 'auto' && window.matchMedia('(max-width: 520px)').matches);
    const rows = data.rows;
    if (settings.tableCollapsed) {
      return `<button type="button" class="tr-expand" title="Hiện bảng xu hướng"><b style="color:${color(data.big)}">${arrow(
        data.big,
      )}</b> Xu hướng ▾</button>`;
    }
    const hideButton = '<button type="button" class="tr-hide" title="Ẩn bảng xu hướng" aria-label="Ẩn bảng xu hướng">✕</button>';
    if (compact) {
      return `<div class="tr-compact">${rows
        .map((r) => `<span style="color:${color(r.trend)}">${tfName(r.tf)} ${arrow(r.trend)}</span>`)
        .join('')}${hideButton}</div>`;
    }
    const big = data.big;
    const bigLabel = data.bigFrames.map(tfName).join(' + ');
    const chart = data.chart;
    return `
      <div class="tr-cap">XU HƯỚNG LỚN (${esc(bigLabel)})${hideButton}</div>
      <div class="tr-big" style="color:${color(big)}">${arrow(big)} ${word(big)}</div>
      <div class="tr-sub">${esc(subtitle(data))}</div>
      <div class="tr-line"><span>Khung ${tfName(data.tf)}:</span><b style="color:${color(chart.trend)}">${word(chart.trend)}${
        chart.weak ? ' · lực yếu' : ''
      } ${arrow(chart.trend)}</b></div>
      <div class="tr-line tr-checks">${compareHtml(data, chart.trend, data.compare)}</div>
      <div class="tr-rows">${rows
        .map(
          (r) => `<div class="tr-row${r.tf === data.tf ? ' tr-current' : ''}"><span>${tfName(r.tf)}</span><b style="color:${color(r.trend)}">${word(
            r.trend,
          )}${r.weak ? ' · yếu' : ''} ${arrow(r.trend)}</b></div>`,
        )
        .join('')}</div>`;
  }

  function cardHtml(data, formatPrice) {
    const tf = tfName(data.tf);
    const chart = data.chart;
    const bias = chart.trend === 'up' ? 'Buy' : chart.trend === 'down' ? 'Sell' : 'đứng ngoài';
    const strength = chart.weak ? 'lực yếu' : 'lực tốt';
    const higher = data.compare
      .map((c) => {
        const rel = relation(chart.trend, c.trend);
        return `<b>${tfName(c.tf)}</b> <span style="color:${color(c.trend)}">${arrow(c.trend)} ${lower(c.trend)}</span> (${rel.text})`;
      })
      .join(' · ');

    const against = data.compare.filter((c) => relation(chart.trend, c.trend).ok === false);
    const notes = [];
    if (chart.trend === 'side') notes.push(`${tf} chưa có xu hướng rõ, dễ quét hai đầu.`);
    else if (against.length) {
      notes.push(
        `Ngược <b>${against.map((c) => tfName(c.tf)).join(', ')}</b>, nhịp ${lower(chart.trend)} này có thể chỉ là hồi.`,
      );
    } else notes.push(`Các khung cùng chiều ${lower(chart.trend)}, ưu tiên đánh theo xu hướng.`);
    if (chart.weak && chart.trend !== 'side') notes.push('ADX thấp: lực yếu, dễ đi ngang.');

    let plan = '';
    const flip = chart.flip;
    if (flip) {
      const level = `<b class="tr-level">${price(flip.price, formatPrice)}</b>`;
      const close = flip.side === 'below' ? 'đóng dưới' : 'đóng trên';
      const opposite = flip.side === 'below' ? 'Sell' : 'Buy';
      const higherAgainst = against[against.length - 1];
      plan = higherAgainst
        ? `${tf} ${close} ${level} → canh <b style="color:${color(higherAgainst.trend)}">${opposite}</b> theo <b>${tfName(higherAgainst.tf)}</b>`
        : `Giữ hướng <b style="color:${color(chart.trend)}">${bias}</b> khi giá chưa ${close} ${level}; ${close} thì đứng ngoài chờ xu hướng mới.`;
    } else plan = 'Chờ giá phá đỉnh hoặc đáy gần nhất để xác định hướng.';

    return `
      <button type="button" class="tr-card-close" aria-label="Ẩn nhận định">✕</button>
      <div class="tr-card-row"><span>XU HƯỚNG</span><div><b>${tf}</b> <span style="color:${color(chart.trend)}">${arrow(chart.trend)} ${
        chart.trend === 'side' ? 'Đi ngang' : lower(chart.trend)[0].toUpperCase() + lower(chart.trend).slice(1)
      }</span> · ${strength} · ưu tiên <b style="color:${color(chart.trend)}">${bias}</b></div></div>
      <div class="tr-card-row"><span>KHUNG LỚN</span><div>${higher || '–'}</div></div>
      <div class="tr-card-row"><span>LƯU Ý</span><div>${notes.join(' ')}</div></div>
      <div class="tr-card-row"><span>KỊCH BẢN</span><div>${plan}</div></div>`;
  }

  // ---- chart layer --------------------------------------------------------
  function createLayer({ chart, series, formatPrice, host }) {
    let data = null;

    const table = document.createElement('div');
    table.className = 'tr-table hidden';
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'tr-chip hidden';
    chip.textContent = 'Nhận định ▾';
    const card = document.createElement('div');
    card.className = 'tr-card hidden';
    for (const node of [table, chip, card]) {
      node.addEventListener('pointerdown', (event) => event.stopPropagation());
      host?.appendChild(node);
    }
    table.addEventListener('click', (event) => {
      const toggle = event.target.closest('.tr-hide, .tr-expand');
      if (!toggle) return;
      settings = { ...settings, tableCollapsed: toggle.classList.contains('tr-hide') };
      emit(false);
      renderDom();
    });
    chip.addEventListener('click', () => {
      cardClosed = !cardClosed;
      renderDom();
    });
    card.addEventListener('click', (event) => {
      if (event.target.closest('.tr-card-close')) {
        cardClosed = true;
        renderDom();
      }
    });

    function renderDom() {
      const on = settings.enabled && data;
      const mobileHidden = settings.tableStyle === 'hideMobile' && window.matchMedia('(max-width: 760px)').matches;
      table.classList.toggle('hidden', !on || !settings.showTable || mobileHidden);
      table.dataset.pos = settings.tablePos;
      table.classList.toggle('tr-collapsed', Boolean(settings.tableCollapsed));
      chip.classList.toggle('hidden', !on || !settings.showCard);
      card.classList.toggle('hidden', !on || !settings.showCard || cardClosed);
      chip.textContent = cardClosed ? 'Nhận định ▾' : 'Nhận định ▴';
      if (!on) return;
      if (settings.showTable) table.innerHTML = tableHtml(data);
      if (settings.showCard && !cardClosed) card.innerHTML = cardHtml(data, formatPrice);
    }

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
      // The scale only answers whole bars, so place the time between two bars here
      // (a level of a smaller frame can start inside a bar of this chart).
      const from = chart.timeScale().logicalToCoordinate(lo);
      const to = chart.timeScale().logicalToCoordinate(hi);
      if (from === null || to === null) return from ?? to;
      return from + ((to - from) * (time - list[lo].time)) / (list[hi].time - list[lo].time);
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

    function tag(ctx, text, x, y, c, align) {
      ctx.font = '600 11px Inter, Arial, sans-serif';
      const w = ctx.measureText(text).width + 12;
      const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ctx.fillStyle = 'rgba(19, 23, 34, 0.9)';
      roundRect(ctx, left, y - 9, w, 18, 3);
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = c;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, left + 6, y + 0.5);
    }

    // The table's box in the chart pane's coordinates, or null when hidden.
    function tableBox() {
      if (table.classList.contains('hidden') || typeof chart.chartElement !== 'function') return null;
      const t = table.getBoundingClientRect();
      const c = chart.chartElement().getBoundingClientRect();
      return { l: t.left - c.left, r: t.right - c.left, t: t.top - c.top, b: t.bottom - c.top };
    }

    // "H1·M30 đảo chiều 3567.7": frames come from the server, biggest first.
    // Gold-like prices get one decimal, small prices keep the chart's own.
    function levelText(group) {
      const value = Math.abs(group.price) >= 100 ? Number(group.price).toFixed(1) : price(group.price, formatPrice);
      return `${group.tfs.map(tfName).join('·')} đảo chiều ${value}`;
    }

    // The bigger the frame, the longer and thicker the dashes (like Nosd).
    function levelStroke(group) {
      if (group.tfs.includes('4h')) return { width: 2, dash: [9, 4] };
      if (group.tfs.includes('1h')) return { width: 1.75, dash: [6, 4] };
      return { width: 1.5, dash: [3, 3] };
    }

    // One reversal level: a dashed line from the swing it comes from to the
    // right edge. The tag sits at the right, above a red level (price has to
    // close over it) and under a green one (price has to close below it).
    function drawLevel(ctx, mediaSize, group, tags) {
      const y = series.priceToCoordinate(group.price);
      if (y === null || y < 2 || y > mediaSize.height - 2) return;
      const below = group.side === 'below';
      const c = below ? settings.colorUp : settings.colorDown;
      const startX = group.time != null ? timeToX(group.time) : null;
      const x0 = startX === null ? 0 : Math.min(Math.max(0, startX), mediaSize.width);
      const lineY = Math.round(y) + 0.5;
      const stroke = levelStroke(group);
      ctx.strokeStyle = c;
      ctx.lineWidth = stroke.width;
      ctx.setLineDash(stroke.dash);
      ctx.beginPath();
      ctx.moveTo(x0, lineY);
      ctx.lineTo(mediaSize.width, lineY);
      ctx.stroke();
      ctx.setLineDash([]);

      const text = levelText(group);
      ctx.font = '600 11px Inter, Arial, sans-serif';
      const w = ctx.measureText(text).width + 8;
      const h = 15;
      let top = below ? lineY + 3 : lineY - 3 - h;
      top = Math.min(Math.max(1, top), mediaSize.height - h - 1);
      const box = tableBox();
      const besideTable = box && box.r > mediaSize.width * 0.5 && top + h > box.t - 2 && top < box.b + 2;
      const left = (besideTable ? box.l - 6 : mediaSize.width - 3) - w;
      // Levels close to each other: move the tag further out, away from its line.
      const step = below ? h + 2 : -(h + 2);
      const hits = () => tags.some((t) => left < t.r && left + w > t.l && top < t.b && top + h > t.t);
      for (let n = 0; n < 4 && hits() && top + step > 0 && top + step + h < mediaSize.height; n += 1) top += step;
      tags.push({ l: left, r: left + w, t: top, b: top + h });
      ctx.fillStyle = 'rgba(19, 23, 34, 0.88)';
      roundRect(ctx, left, top, w, h, 3);
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = below ? '#7ee2cf' : '#ff9aa2';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, left + 4, top + h / 2 + 0.5);
    }

    function drawFlips(ctx, mediaSize, groups) {
      const tags = [];
      // Tags nearest to price first, so the ones further away move outwards.
      const list = groups.filter((group) => group && Number.isFinite(group.price));
      const above = list.filter((group) => group.side === 'above').sort((a, b) => a.price - b.price);
      const below = list.filter((group) => group.side !== 'above').sort((a, b) => b.price - a.price);
      for (const group of [...above, ...below]) drawLevel(ctx, mediaSize, group, tags);
    }

    function drawBreak(ctx, mediaSize) {
      const event = data.lastBreak;
      if (!event) return;
      const x1 = timeToX(event.pivotTime);
      const x2 = timeToX(event.time);
      const y = series.priceToCoordinate(event.level);
      if (x1 === null || x2 === null || y === null) return;
      if (Math.max(x1, x2) < 0 || Math.min(x1, x2) > mediaSize.width) return;
      const up = event.dir === 'up';
      const c = up ? settings.colorUp : settings.colorDown;
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x1, Math.round(y) + 0.5);
      ctx.lineTo(x2, Math.round(y) + 0.5);
      ctx.stroke();

      const main = `${tfName(data.tf)} đã phá ${up ? 'đỉnh' : 'đáy'} ${price(event.level, formatPrice)} → sang ${up ? 'tăng' : 'giảm'}`;
      const checks = (event.higher || [])
        .filter((h) => h.trend !== 'side')
        .map((h) => ({ ok: h.trend === event.dir, text: `${h.trend === event.dir ? '✓ thuận' : '⚠ ngược'} ${tfName(h.tf)}` }));
      ctx.font = '600 12px Inter, Arial, sans-serif';
      const mainW = ctx.measureText(main).width;
      ctx.font = '600 11px Inter, Arial, sans-serif';
      const widths = checks.map((k) => ctx.measureText(k.text).width);
      const checksW = widths.reduce((a, b) => a + b, 0) + 12 * Math.max(0, checks.length - 1);
      const h = checks.length ? 34 : 18;
      const x = Math.min(Math.max(4 + Math.max(mainW, checksW) / 2, (x1 + x2) / 2), mediaSize.width - 4 - Math.max(mainW, checksW) / 2);
      let top = up ? y - h - 4 : y + 4;
      if (top < 40) top = y + 4;
      if (top + h > mediaSize.height - 4) top = y - h - 4;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = '600 12px Inter, Arial, sans-serif';
      ctx.fillStyle = c;
      ctx.fillText(main, x, top + 8);
      if (checks.length) {
        ctx.font = '600 11px Inter, Arial, sans-serif';
        ctx.textAlign = 'left';
        let cx = x - checksW / 2;
        checks.forEach((k, i) => {
          ctx.fillStyle = k.ok ? '#d1d4dc' : '#f0b90b';
          ctx.fillText(k.text, cx, top + 25);
          cx += widths[i] + 12;
        });
      }
    }

    const view = {
      zOrder: () => 'top',
      renderer: () => ({
        draw(target) {
          if (!settings.enabled || !data) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            ctx.save();
            if (settings.showAllFlips) drawFlips(ctx, mediaSize, data.flips || []);
            else if (settings.showChartFlip && data.chart?.flip) drawFlips(ctx, mediaSize, [{ ...data.chart.flip, tfs: [data.tf] }]);
            if (settings.showBreak) drawBreak(ctx, mediaSize);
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
    const onSettings = () => {
      renderDom();
      requestUpdate();
    };
    listeners.add(onSettings);

    return {
      setData(next) {
        data = next && typeof next === 'object' && Array.isArray(next.rows) ? next : null;
        renderDom();
        requestUpdate();
      },
      destroy() {
        listeners.delete(onSettings);
        table.remove();
        chip.remove();
        card.remove();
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
      <div class="rt-head"><strong>Xu hướng – tăng / giảm / sideway trên H4 · H1 · M15</strong><button type="button" class="rt-close" aria-label="Đóng">✕</button></div>
      <div class="rt-body">
        <p class="tr-note">Tính từ cấu trúc đỉnh / đáy, EMA 34/89 và ADX.</p>
        <label class="rt-row rt-check rt-main"><input type="checkbox" data-tr="enabled"><span>Bật Xu hướng</span></label>
        <label class="rt-row"><span>Cấu trúc: số nến mỗi bên xác nhận đỉnh / đáy</span><input type="number" min="1" max="20" data-tr="pivotLength"></label>
        <label class="rt-row"><span>Chu kỳ ADX</span><input type="number" min="2" max="100" data-tr="adxLength"></label>
        <label class="rt-row"><span>ADX dưới mức này thì ghi "lực yếu"</span><input type="number" min="1" max="100" data-tr="adxWeak"></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showCard"><span>Thẻ nhận định ở giữa chart (bấm ✕ trên thẻ để ẩn nhanh, bấm "Nhận định ▾" để mở lại)</span></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showTable"><span>Hiện bảng xu hướng</span></label>
        <label class="rt-row"><span>Kiểu bảng</span><select data-tr="tableStyle">
          <option value="auto">Tự động (điện thoại: thu gọn)</option><option value="full">Đầy đủ</option>
          <option value="compact">Thu gọn một dòng</option><option value="hideMobile">Ẩn trên điện thoại</option></select></label>
        <label class="rt-row"><span>Vị trí bảng</span><select data-tr="tablePos">
          <option value="tr">Góc phải trên</option><option value="tl">Góc trái trên</option>
          <option value="br">Góc phải dưới</option><option value="bl">Góc trái dưới</option></select></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showAllFlips"><span>Vẽ mức đảo chiều của tất cả khung (H4 · H1 · M15 · khung đang xem), gộp khung cùng mức</span></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showChartFlip"><span>Khi tắt ô trên: chỉ vẽ mức đảo chiều của khung đang xem</span></label>
        <label class="rt-row rt-check"><input type="checkbox" data-tr="showBreak"><span>Vẽ mốc khung đang xem đã phá để đổi xu hướng</span></label>
        <div class="rt-row"><span>Màu tăng · giảm · chưa rõ</span><span class="rt-colors">
          <input type="color" data-tr="colorUp" aria-label="Màu tăng"><input type="color" data-tr="colorDown" aria-label="Màu giảm"><input type="color" data-tr="colorSide" aria-label="Màu chưa rõ"></span></div>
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
      if (key === 'showCard' && value) cardClosed = false;
      emit(SERVER_KEYS.includes(key));
    });
    panel.querySelector('.rt-close').addEventListener('click', () => panel.classList.add('hidden'));
    panel.querySelector('.rt-reset').addEventListener('click', () => {
      settings = { ...DEFAULTS };
      cardClosed = false;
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
    get settings() {
      return settings;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
