// CRAZII drawing tools for Lightweight Charts v5.
// Drawings are rendered by a series primitive, i.e. on the chart's own canvas,
// so they stay glued to candles while panning, zooming or dragging the price
// scale. Points are stored as { time, price } and persisted per symbol.
(function () {
  'use strict';

  const TOOL_GROUPS = [
    [
      { id: 'cursor', title: 'Con trỏ (Esc)' },
    ],
    [
      { id: 'trendline', title: 'Đường xu hướng', points: 2 },
      { id: 'ray', title: 'Tia', points: 2 },
      { id: 'extended', title: 'Đường mở rộng', points: 2 },
      { id: 'hline', title: 'Đường ngang', points: 1 },
      { id: 'hray', title: 'Tia ngang', points: 1 },
      { id: 'vline', title: 'Đường dọc', points: 1 },
      { id: 'channel', title: 'Kênh song song', points: 3 },
    ],
    [
      { id: 'fib', title: 'Fibonacci thoái lui', points: 2 },
      { id: 'rect', title: 'Hình chữ nhật', points: 2 },
      { id: 'arrow', title: 'Mũi tên', points: 2 },
      { id: 'text', title: 'Chữ', points: 1 },
      { id: 'measure', title: 'Đo giá / số nến', points: 2 },
    ],
  ];
  const ACTIONS = [
    { id: 'undo', title: 'Hoàn tác (Ctrl+Z)' },
    { id: 'redo', title: 'Làm lại (Ctrl+Y)' },
    { id: 'magnet', title: 'Nam châm: bám giá O/H/L/C', toggle: true },
    { id: 'lock', title: 'Khóa hình vẽ', toggle: true },
    { id: 'hide', title: 'Ẩn hình vẽ', toggle: true },
    { id: 'delete', title: 'Xóa hình đang chọn (Delete) / xóa tất cả' },
  ];
  const TOOLS = Object.fromEntries(TOOL_GROUPS.flat().map((tool) => [tool.id, tool]));

  const ICONS = {
    cursor: '<path d="M6 4l12 8-5.2 1.3L15.5 19l-2.2 1-2.7-5.6L6.8 18z"/>',
    trendline: '<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/>',
    ray: '<path d="M5 19L21 3"/><circle cx="5" cy="19" r="1.8"/><circle cx="12" cy="12" r="1.8"/>',
    extended: '<path d="M2 22L22 2"/><circle cx="8" cy="16" r="1.8"/><circle cx="16" cy="8" r="1.8"/>',
    hline: '<path d="M3 12h18"/><circle cx="12" cy="12" r="1.8"/>',
    hray: '<path d="M8 12h14"/><circle cx="8" cy="12" r="1.8"/>',
    vline: '<path d="M12 3v18"/><circle cx="12" cy="12" r="1.8"/>',
    channel: '<path d="M3 15L15 5M9 19L21 9"/><circle cx="3" cy="15" r="1.6"/><circle cx="15" cy="5" r="1.6"/>',
    fib: '<path d="M3 5h18M3 9.5h18M3 14.5h18M3 19h18" opacity=".9"/><path d="M5 19L19 5" stroke-dasharray="2 2"/>',
    rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    arrow: '<path d="M5 19L18 6M10 6h8v8"/>',
    text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
    measure: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/><path d="M4 12h16" stroke-dasharray="2 2"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
    magnet: '<path d="M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4z"/><path d="M6 8h4M14 8h4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    hide: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
    delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    pencil: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>',
  };

  const FIB_LEVELS = [
    { level: 0, color: '#787b86' },
    { level: 0.236, color: '#f23645' },
    { level: 0.382, color: '#ff9800' },
    { level: 0.5, color: '#4caf50' },
    { level: 0.618, color: '#089981' },
    { level: 0.786, color: '#00bcd4' },
    { level: 1, color: '#787b86' },
    { level: 1.618, color: '#2962ff' },
  ];

  const HIT_TOLERANCE = 8;
  const HIT_TOLERANCE_TOUCH = 14;
  const HISTORY_LIMIT = 60;

  function svgIcon(name) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    let t = lengthSq ? ((px - ax) * dx + (py - ay) * dy) / lengthSq : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  // Extend segment a->b to the pane edges (forward only, or both ways).
  function extendLine(a, b, both, width, height) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (!dx && !dy) return [a, b];
    const far = (width + height) * 4 / Math.hypot(dx, dy);
    const end = { x: b.x + dx * far, y: b.y + dy * far };
    const start = both ? { x: a.x - dx * far, y: a.y - dy * far } : a;
    return [start, end];
  }

  function create(options) {
    const { chart, series, container, host } = options;
    const storageKey = options.storageKey;
    const formatPrice = options.formatPrice || ((value) => Number(value).toFixed(2));
    const lineColor = options.color || '#2962ff';

    const state = {
      tool: 'cursor',
      drawings: [],
      selectedId: '',
      hoverId: '',
      draft: null,
      drag: null,
      magnet: false,
      locked: false,
      hidden: false,
      undo: [],
      redo: [],
      textBoxes: new Map(),
      lastPointerType: 'mouse',
      destroyed: false,
    };

    // ---- persistence ----------------------------------------------------
    function load() {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (saved && Array.isArray(saved.drawings)) {
          state.drawings = saved.drawings.filter((d) => d && TOOLS[d.type] && Array.isArray(d.points));
          state.magnet = Boolean(saved.magnet);
          state.locked = Boolean(saved.locked);
          state.hidden = Boolean(saved.hidden);
        }
      } catch (error) {
        state.drawings = [];
      }
    }

    function save() {
      try {
        localStorage.setItem(storageKey, JSON.stringify({
          drawings: state.drawings,
          magnet: state.magnet,
          locked: state.locked,
          hidden: state.hidden,
        }));
      } catch (error) {
        // Storage full or blocked: drawings just won't survive a reload.
      }
    }

    function snapshot() {
      return JSON.stringify(state.drawings);
    }

    function pushHistory() {
      state.undo.push(snapshot());
      if (state.undo.length > HISTORY_LIMIT) state.undo.shift();
      state.redo = [];
    }

    function restore(stackFrom, stackTo) {
      if (!stackFrom.length) return;
      stackTo.push(snapshot());
      state.drawings = JSON.parse(stackFrom.pop());
      if (!state.drawings.some((d) => d.id === state.selectedId)) state.selectedId = '';
      commit();
    }

    function commit() {
      save();
      syncToolbar();
      requestUpdate();
    }

    // ---- coordinates ------------------------------------------------------
    function bars() {
      const data = typeof series.data === 'function' ? series.data() : [];
      return Array.isArray(data) ? data : [];
    }

    function barStep(data) {
      let step = Infinity;
      for (let i = Math.max(1, data.length - 6); i < data.length; i += 1) {
        const diff = Number(data[i].time) - Number(data[i - 1].time);
        if (diff > 0 && diff < step) step = diff;
      }
      return Number.isFinite(step) ? step : 60;
    }

    function timeToLogical(time) {
      const data = bars();
      const count = data.length;
      if (!count) return null;
      const step = barStep(data);
      const first = Number(data[0].time);
      const last = Number(data[count - 1].time);
      if (time >= last) return count - 1 + (time - last) / step;
      if (time <= first) return (time - first) / step;
      let lo = 0;
      let hi = count - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (Number(data[mid].time) <= time) lo = mid;
        else hi = mid;
      }
      const t0 = Number(data[lo].time);
      const t1 = Number(data[hi].time);
      return lo + (t1 > t0 ? (time - t0) / (t1 - t0) : 0);
    }

    function logicalToTime(logical) {
      const data = bars();
      const count = data.length;
      if (!count) return null;
      const step = barStep(data);
      if (logical >= count - 1) return Number(data[count - 1].time) + (logical - (count - 1)) * step;
      if (logical <= 0) return Number(data[0].time) + logical * step;
      const index = Math.floor(logical);
      const fraction = logical - index;
      const t0 = Number(data[index].time);
      const t1 = Number(data[index + 1].time);
      return Math.round(t0 + fraction * (t1 - t0));
    }

    function toPixel(point) {
      if (!point) return null;
      const logical = timeToLogical(Number(point.time));
      if (logical === null) return null;
      const x = chart.timeScale().logicalToCoordinate(logical);
      const y = series.priceToCoordinate(Number(point.price));
      if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x, y };
    }

    function paneSize() {
      const pane = typeof chart.panes === 'function' ? chart.panes()[0] : null;
      const height = pane?.getHeight?.() || container.clientHeight;
      const width = chart.timeScale().width?.() || container.clientWidth;
      return { width, height };
    }

    function eventPosition(event) {
      const rect = container.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    function insidePane(pos) {
      const { width, height } = paneSize();
      return pos.x >= 0 && pos.y >= 0 && pos.x <= width && pos.y <= height;
    }

    // Pixel position -> chart point, snapped to the bar (and to O/H/L/C with
    // the magnet on).
    function pointFromPosition(pos, { snapBar = true } = {}) {
      let logical = chart.timeScale().coordinateToLogical(pos.x);
      if (logical === null) return null;
      if (snapBar) logical = Math.round(logical);
      const time = logicalToTime(logical);
      let price = series.coordinateToPrice(pos.y);
      if (time === null || price === null || !Number.isFinite(price)) return null;
      if (state.magnet) {
        const bar = bars()[Math.round(logical)];
        if (bar && Number.isFinite(bar.high)) {
          const candidates = [bar.open, bar.high, bar.low, bar.close].map(Number);
          price = candidates.reduce((best, value) => (Math.abs(value - price) < Math.abs(best - price) ? value : best));
        }
      }
      return { time, price };
    }

    // ---- geometry shared by drawing and hit-testing ------------------------
    function channelOffset(points, pixels) {
      if (pixels.length < 3) return 0;
      const [a, b, c] = pixels;
      if (Math.abs(b.x - a.x) < 0.0001) return c.x - a.x;
      const lineY = a.y + (b.y - a.y) * ((c.x - a.x) / (b.x - a.x));
      return c.y - lineY;
    }

    function fibLevels(drawing, pixels) {
      const [p1, p2] = drawing.points;
      const startPrice = Number(p1.price);
      const endPrice = Number(p2.price);
      const left = Math.min(pixels[0].x, pixels[1].x);
      const right = Math.max(pixels[0].x, pixels[1].x);
      return FIB_LEVELS.map((item) => {
        const price = endPrice + (startPrice - endPrice) * item.level;
        return { ...item, price, y: series.priceToCoordinate(price), left, right };
      }).filter((item) => item.y !== null);
    }

    function segmentsOf(drawing, pixels, size) {
      const [a, b] = pixels;
      switch (drawing.type) {
        case 'trendline':
        case 'arrow':
          return [[a, b]];
        case 'ray':
          return [extendLine(a, b, false, size.width, size.height)];
        case 'extended':
          return [extendLine(a, b, true, size.width, size.height)];
        case 'hline':
          return [[{ x: 0, y: a.y }, { x: size.width, y: a.y }]];
        case 'hray':
          return [[a, { x: size.width, y: a.y }]];
        case 'vline':
          return [[{ x: a.x, y: 0 }, { x: a.x, y: size.height }]];
        case 'channel': {
          if (!b) return [];
          const offset = channelOffset(drawing.points, pixels);
          const shift = (point) => ({ x: point.x, y: point.y + offset });
          return [[a, b], [shift(a), shift(b)]];
        }
        case 'rect':
        case 'measure': {
          const tl = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) };
          const br = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
          return [
            [tl, { x: br.x, y: tl.y }], [{ x: br.x, y: tl.y }, br],
            [br, { x: tl.x, y: br.y }], [{ x: tl.x, y: br.y }, tl],
          ];
        }
        case 'fib':
          return [[a, b], ...fibLevels(drawing, pixels).map((lvl) => [{ x: lvl.left, y: lvl.y }, { x: lvl.right, y: lvl.y }])];
        default:
          return [];
      }
    }

    function pixelsOf(drawing) {
      const pixels = drawing.points.map(toPixel);
      return pixels.every(Boolean) ? pixels : null;
    }

    function hitTest(pos) {
      if (state.hidden) return null;
      const tolerance = state.lastPointerType === 'mouse' ? HIT_TOLERANCE : HIT_TOLERANCE_TOUCH;
      const size = paneSize();
      const selected = state.drawings.find((d) => d.id === state.selectedId);
      if (selected) {
        const pixels = pixelsOf(selected);
        const handle = pixels?.findIndex((p) => Math.hypot(p.x - pos.x, p.y - pos.y) <= tolerance + 3);
        if (handle !== undefined && handle >= 0) return { drawing: selected, handle };
      }
      for (let i = state.drawings.length - 1; i >= 0; i -= 1) {
        const drawing = state.drawings[i];
        const pixels = pixelsOf(drawing);
        if (!pixels) continue;
        if (drawing.type === 'text') {
          const box = state.textBoxes.get(drawing.id);
          if (box && pos.x >= box.x - 4 && pos.x <= box.x + box.w + 4 && pos.y >= box.y - 4 && pos.y <= box.y + box.h + 4) {
            return { drawing, handle: -1 };
          }
          continue;
        }
        if (drawing.type === 'rect' || drawing.type === 'measure' || drawing.type === 'fib') {
          // Filled shapes: a tap anywhere inside selects them.
          const [a, b] = pixels;
          let top = Math.min(a.y, b.y);
          let bottom = Math.max(a.y, b.y);
          if (drawing.type === 'fib') {
            const ys = fibLevels(drawing, pixels).map((lvl) => lvl.y);
            top = Math.min(...ys);
            bottom = Math.max(...ys);
          }
          if (pos.x >= Math.min(a.x, b.x) && pos.x <= Math.max(a.x, b.x) && pos.y >= top && pos.y <= bottom) {
            return { drawing, handle: -1 };
          }
        }
        for (const [s, e] of segmentsOf(drawing, pixels, size)) {
          if (distToSegment(pos.x, pos.y, s.x, s.y, e.x, e.y) <= tolerance) return { drawing, handle: -1 };
        }
      }
      return null;
    }

    // ---- rendering ----------------------------------------------------------
    function withAlpha(hex, alpha) {
      const value = String(hex).replace('#', '');
      if (value.length !== 6) return hex;
      const r = parseInt(value.slice(0, 2), 16);
      const g = parseInt(value.slice(2, 4), 16);
      const b = parseInt(value.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function drawLabel(ctx, text, x, y, { color = '#fff', background = 'rgba(19, 23, 34, 0.86)', align = 'left' } = {}) {
      ctx.font = '600 11px Inter, Arial, sans-serif';
      const width = ctx.measureText(text).width + 10;
      const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
      ctx.fillStyle = background;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(left, y - 9, width, 18, 4);
      else ctx.rect(left, y - 9, width, 18);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, left + 5, y + 0.5);
    }

    function strokeSegments(ctx, segments) {
      ctx.beginPath();
      for (const [s, e] of segments) {
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(e.x, e.y);
      }
      ctx.stroke();
    }

    function drawOne(ctx, drawing, size, { selected, hover, draft }) {
      const pixels = pixelsOf(drawing);
      if (!pixels) return;
      const color = drawing.color || lineColor;
      ctx.lineWidth = selected || hover ? 2 : 1.5;
      ctx.strokeStyle = color;
      ctx.setLineDash(draft ? [5, 4] : []);
      const [a, b] = pixels;

      switch (drawing.type) {
        case 'fib': {
          const levels = fibLevels(drawing, pixels);
          for (let i = 0; i < levels.length - 1; i += 1) {
            const top = levels[i];
            const bottom = levels[i + 1];
            ctx.fillStyle = withAlpha(bottom.color, 0.08);
            ctx.fillRect(top.left, Math.min(top.y, bottom.y), top.right - top.left, Math.abs(bottom.y - top.y));
          }
          let lastLabelY = null;
          for (const lvl of levels) {
            ctx.strokeStyle = lvl.color;
            ctx.lineWidth = 1;
            strokeSegments(ctx, [[{ x: lvl.left, y: lvl.y }, { x: lvl.right, y: lvl.y }]]);
            // When zoomed out the levels squeeze together: skip labels that
            // would sit on top of the previous one.
            if (lastLabelY !== null && Math.abs(lvl.y - lastLabelY) < 13) continue;
            lastLabelY = lvl.y;
            ctx.font = '600 11px Inter, Arial, sans-serif';
            ctx.fillStyle = lvl.color;
            ctx.textBaseline = 'bottom';
            ctx.fillText(`${lvl.level} (${formatPrice(lvl.price)})`, lvl.left + 4, lvl.y - 2);
          }
          ctx.strokeStyle = withAlpha('#787b86', 0.8);
          ctx.setLineDash([4, 4]);
          strokeSegments(ctx, [[a, b]]);
          break;
        }
        case 'rect': {
          ctx.fillStyle = withAlpha(color, 0.14);
          ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
          strokeSegments(ctx, segmentsOf(drawing, pixels, size));
          break;
        }
        case 'measure': {
          const up = Number(drawing.points[1].price) >= Number(drawing.points[0].price);
          const tone = up ? '#089981' : '#f23645';
          ctx.fillStyle = withAlpha(tone, 0.16);
          ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
          ctx.strokeStyle = tone;
          ctx.lineWidth = 1;
          const midX = (a.x + b.x) / 2;
          strokeSegments(ctx, [[{ x: midX, y: a.y }, { x: midX, y: b.y }]]);
          const delta = Number(drawing.points[1].price) - Number(drawing.points[0].price);
          const percent = Number(drawing.points[0].price) ? (delta / Number(drawing.points[0].price)) * 100 : 0;
          const barsCount = Math.round((timeToLogical(Number(drawing.points[1].time)) || 0) - (timeToLogical(Number(drawing.points[0].time)) || 0));
          const labelY = up ? Math.min(a.y, b.y) - 14 : Math.max(a.y, b.y) + 14;
          drawLabel(ctx, `${delta >= 0 ? '+' : ''}${formatPrice(delta)} (${percent.toFixed(2)}%) · ${barsCount} nến`, midX, labelY, { background: tone, align: 'center' });
          break;
        }
        case 'channel': {
          const segments = segmentsOf(drawing, pixels, size);
          if (segments.length === 2) {
            const [[s1, e1], [s2, e2]] = segments;
            ctx.fillStyle = withAlpha(color, 0.1);
            ctx.beginPath();
            ctx.moveTo(s1.x, s1.y);
            ctx.lineTo(e1.x, e1.y);
            ctx.lineTo(e2.x, e2.y);
            ctx.lineTo(s2.x, s2.y);
            ctx.closePath();
            ctx.fill();
            ctx.setLineDash(draft ? [5, 4] : []);
            strokeSegments(ctx, segments);
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            strokeSegments(ctx, [[{ x: (s1.x + s2.x) / 2, y: (s1.y + s2.y) / 2 }, { x: (e1.x + e2.x) / 2, y: (e1.y + e2.y) / 2 }]]);
          } else {
            strokeSegments(ctx, segments);
          }
          break;
        }
        case 'arrow': {
          strokeSegments(ctx, [[a, b]]);
          const angle = Math.atan2(b.y - a.y, b.x - a.x);
          const head = 11;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - head * Math.cos(angle - 0.45), b.y - head * Math.sin(angle - 0.45));
          ctx.lineTo(b.x - head * Math.cos(angle + 0.45), b.y - head * Math.sin(angle + 0.45));
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'text': {
          ctx.font = '600 13px Inter, Arial, sans-serif';
          const text = String(drawing.text || 'Chữ');
          const width = ctx.measureText(text).width;
          state.textBoxes.set(drawing.id, { x: a.x, y: a.y - 16, w: width, h: 18 });
          if (selected || hover) {
            ctx.strokeStyle = withAlpha(color, 0.7);
            ctx.lineWidth = 1;
            ctx.strokeRect(a.x - 4, a.y - 18, width + 8, 22);
          }
          ctx.fillStyle = color;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(text, a.x, a.y);
          break;
        }
        default:
          strokeSegments(ctx, segmentsOf(drawing, pixels, size));
      }
      ctx.setLineDash([]);

      if (drawing.type === 'hline' || drawing.type === 'hray') {
        drawLabel(ctx, formatPrice(drawing.points[0].price), size.width - 4, a.y, { background: color, color: '#131722', align: 'right' });
      }

      if (selected || draft) {
        for (const point of pixels) {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#131722';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      }
    }

    const paneView = {
      zOrder: () => 'top',
      renderer: () => ({
        draw(target) {
          if (state.hidden && !state.draft) return;
          target.useMediaCoordinateSpace(({ context: ctx }) => {
            const size = paneSize();
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            if (!state.hidden) {
              for (const drawing of state.drawings) {
                drawOne(ctx, drawing, size, {
                  selected: drawing.id === state.selectedId,
                  hover: drawing.id === state.hoverId,
                  draft: false,
                });
              }
            }
            if (state.draft) drawOne(ctx, state.draft, size, { selected: false, hover: false, draft: true });
            ctx.restore();
          });
        },
      }),
    };

    let requestPrimitiveUpdate = () => {};
    const primitive = {
      attached(param) {
        requestPrimitiveUpdate = param.requestUpdate || requestPrimitiveUpdate;
      },
      detached() {
        requestPrimitiveUpdate = () => {};
      },
      updateAllViews() {},
      paneViews() {
        return [paneView];
      },
    };

    function requestUpdate() {
      requestPrimitiveUpdate();
    }

    series.attachPrimitive(primitive);

    // ---- chart interaction lock ---------------------------------------------
    let chartLocked = false;
    function setChartInteraction(enabled) {
      if (chartLocked === !enabled) return;
      chartLocked = !enabled;
      chart.applyOptions(enabled
        ? { handleScroll: true, handleScale: true }
        : {
          handleScroll: false,
          handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: false, axisDoubleClickReset: true },
        });
    }

    function updateCursor(pos) {
      if (state.tool !== 'cursor') {
        container.style.cursor = 'crosshair';
        return;
      }
      if (state.drag) {
        container.style.cursor = 'grabbing';
        return;
      }
      const hit = pos && insidePane(pos) ? hitTest(pos) : null;
      const hoverId = hit?.drawing.id || '';
      if (hoverId !== state.hoverId) {
        state.hoverId = hoverId;
        requestUpdate();
      }
      container.style.cursor = hit ? (hit.handle >= 0 ? 'move' : 'pointer') : '';
    }

    // ---- creating ---------------------------------------------------------
    function newId() {
      return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    }

    function finishDraft() {
      const drawing = state.draft;
      state.draft = null;
      if (!drawing) return;
      if (drawing.type === 'text') {
        const text = window.prompt('Nội dung chữ:', '');
        if (!text || !text.trim()) {
          requestUpdate();
          return;
        }
        drawing.text = text.trim().slice(0, 120);
      }
      pushHistory();
      state.drawings.push(drawing);
      state.selectedId = drawing.id;
      setTool('cursor');
      commit();
    }

    function startOrAdvanceDraft(point) {
      const tool = TOOLS[state.tool];
      if (!state.draft) {
        state.draft = { id: newId(), type: tool.id, color: lineColor, points: [point], fixed: 1 };
        if (tool.points === 1) {
          finishDraft();
          return;
        }
        state.draft.points.push({ ...point });
        requestUpdate();
        return;
      }
      state.draft.points[state.draft.fixed] = point;
      state.draft.fixed += 1;
      if (state.draft.fixed >= tool.points) {
        delete state.draft.fixed;
        finishDraft();
        return;
      }
      state.draft.points.push({ ...point });
      requestUpdate();
    }

    // ---- pointer handlers ---------------------------------------------------
    let downInfo = null;

    function onPointerDown(event) {
      if (event.button !== undefined && event.button !== 0) return;
      state.lastPointerType = event.pointerType || 'mouse';
      const pos = eventPosition(event);
      if (!insidePane(pos)) return;

      if (state.tool !== 'cursor') {
        const point = pointFromPosition(pos);
        if (!point) return;
        event.preventDefault();
        event.stopPropagation();
        downInfo = { pos, draftStage: state.draft ? state.draft.fixed : 0 };
        startOrAdvanceDraft(point);
        return;
      }

      const hit = hitTest(pos);
      if (!hit) {
        if (state.selectedId) {
          state.selectedId = '';
          syncToolbar();
          requestUpdate();
        }
        return;
      }
      state.selectedId = hit.drawing.id;
      syncToolbar();
      requestUpdate();
      if (state.locked) return;
      // Take over this gesture so the chart does not pan underneath it.
      setChartInteraction(false);
      event.preventDefault();
      event.stopPropagation();
      const start = pointFromPosition(pos, { snapBar: false });
      state.drag = {
        id: hit.drawing.id,
        handle: hit.handle,
        startPos: pos,
        startLogical: chart.timeScale().coordinateToLogical(pos.x),
        startPrice: start?.price,
        original: JSON.parse(JSON.stringify(hit.drawing.points)),
        before: snapshot(),
        moved: false,
      };
      try {
        container.setPointerCapture?.(event.pointerId);
      } catch (error) {
        // Some browsers refuse capture for synthetic events; dragging still works.
      }
    }

    function onPointerMove(event) {
      const pos = eventPosition(event);
      if (state.draft) {
        const point = pointFromPosition(pos);
        if (point) {
          state.draft.points[state.draft.points.length - 1] = point;
          requestUpdate();
        }
        updateCursor(pos);
        return;
      }

      if (state.drag) {
        event.preventDefault();
        event.stopPropagation();
        const drawing = state.drawings.find((d) => d.id === state.drag.id);
        if (!drawing) return;
        if (Math.hypot(pos.x - state.drag.startPos.x, pos.y - state.drag.startPos.y) > 2) state.drag.moved = true;
        if (state.drag.handle >= 0) {
          const point = pointFromPosition(pos);
          if (point) drawing.points[state.drag.handle] = point;
        } else {
          const logical = chart.timeScale().coordinateToLogical(pos.x);
          const price = series.coordinateToPrice(pos.y);
          if (logical === null || price === null || state.drag.startLogical === null) return;
          const deltaBars = Math.round(logical - state.drag.startLogical);
          const deltaPrice = price - state.drag.startPrice;
          drawing.points = state.drag.original.map((point) => {
            const base = timeToLogical(Number(point.time));
            return {
              time: base === null ? point.time : logicalToTime(base + deltaBars),
              price: Number(point.price) + deltaPrice,
            };
          });
        }
        requestUpdate();
        return;
      }

      updateCursor(pos);
    }

    function onPointerUp(event) {
      const pos = eventPosition(event);
      if (state.draft && downInfo) {
        // Press-drag-release draws a 2-point shape in one gesture.
        const dragged = Math.hypot(pos.x - downInfo.pos.x, pos.y - downInfo.pos.y) > 6;
        if (dragged && state.draft.fixed === 1) {
          const point = pointFromPosition(pos);
          if (point) startOrAdvanceDraft(point);
        }
      }
      downInfo = null;

      if (state.drag) {
        const { moved, before } = state.drag;
        state.drag = null;
        setChartInteraction(state.tool === 'cursor');
        if (moved) {
          state.undo.push(before);
          if (state.undo.length > HISTORY_LIMIT) state.undo.shift();
          state.redo = [];
          commit();
        }
        try {
          container.releasePointerCapture?.(event.pointerId);
        } catch (error) {
          // ignore
        }
      }
      updateCursor(pos);
    }

    function onDoubleClick(event) {
      if (state.tool !== 'cursor') return;
      const hit = hitTest(eventPosition(event));
      if (!hit || hit.drawing.type !== 'text' || state.locked) return;
      const text = window.prompt('Sửa chữ:', hit.drawing.text || '');
      if (text === null) return;
      pushHistory();
      hit.drawing.text = text.trim().slice(0, 120) || hit.drawing.text;
      commit();
    }

    function onKeyDown(event) {
      const target = event.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const key = event.key;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        restore(state.undo, state.redo);
      } else if (mod && (key.toLowerCase() === 'y' || (key.toLowerCase() === 'z' && event.shiftKey))) {
        event.preventDefault();
        restore(state.redo, state.undo);
      } else if ((key === 'Delete' || key === 'Backspace') && state.selectedId) {
        event.preventDefault();
        deleteSelected();
      } else if (key === 'Escape') {
        state.draft = null;
        state.selectedId = '';
        setTool('cursor');
        requestUpdate();
      }
    }

    // ---- actions -------------------------------------------------------------
    function deleteSelected() {
      if (!state.selectedId) return false;
      pushHistory();
      state.drawings = state.drawings.filter((d) => d.id !== state.selectedId);
      state.selectedId = '';
      commit();
      return true;
    }

    function clearAll() {
      if (!state.drawings.length) return;
      if (!window.confirm(`Xóa tất cả ${state.drawings.length} hình vẽ của mã này?`)) return;
      pushHistory();
      state.drawings = [];
      state.selectedId = '';
      commit();
    }

    function setTool(toolId) {
      if (!TOOLS[toolId]) return;
      state.tool = toolId;
      state.draft = null;
      if (toolId !== 'cursor') {
        state.selectedId = '';
        if (state.hidden) state.hidden = false;
      }
      setChartInteraction(toolId === 'cursor');
      container.style.cursor = toolId === 'cursor' ? '' : 'crosshair';
      syncToolbar();
      requestUpdate();
    }

    function runAction(actionId) {
      if (actionId === 'undo') restore(state.undo, state.redo);
      else if (actionId === 'redo') restore(state.redo, state.undo);
      else if (actionId === 'delete') {
        if (!deleteSelected()) clearAll();
      } else if (actionId === 'magnet' || actionId === 'lock' || actionId === 'hide') {
        const key = actionId === 'magnet' ? 'magnet' : actionId === 'lock' ? 'locked' : 'hidden';
        state[key] = !state[key];
        if (key === 'hidden' && state.hidden) state.selectedId = '';
        commit();
      }
    }

    // ---- toolbar ---------------------------------------------------------------
    let toolbar = null;
    let fab = null;

    function buildToolbar() {
      if (!host) return;
      toolbar = document.createElement('nav');
      toolbar.className = 'dt-toolbar';
      toolbar.setAttribute('aria-label', 'Công cụ vẽ');
      const sections = TOOL_GROUPS.map((group) => group
        .map((tool) => `<button type="button" class="dt-btn" data-dt-tool="${tool.id}" title="${tool.title}" aria-label="${tool.title}">${svgIcon(tool.id)}</button>`)
        .join(''));
      const actions = ACTIONS
        .map((action) => `<button type="button" class="dt-btn${action.toggle ? ' dt-toggle' : ''}" data-dt-action="${action.id}" title="${action.title}" aria-label="${action.title}">${svgIcon(action.id)}</button>`)
        .join('');
      toolbar.innerHTML = `${sections.join('<span class="dt-sep"></span>')}<span class="dt-sep"></span>${actions}`;
      toolbar.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.dtTool) setTool(button.dataset.dtTool === state.tool ? 'cursor' : button.dataset.dtTool);
        if (button.dataset.dtAction) runAction(button.dataset.dtAction);
      });
      // Keep toolbar taps from reaching the chart.
      toolbar.addEventListener('pointerdown', (event) => event.stopPropagation());

      fab = document.createElement('button');
      fab.type = 'button';
      fab.className = 'dt-fab';
      fab.title = 'Công cụ vẽ';
      fab.setAttribute('aria-label', 'Mở công cụ vẽ');
      fab.innerHTML = svgIcon('pencil');
      fab.addEventListener('pointerdown', (event) => event.stopPropagation());
      fab.addEventListener('click', () => {
        const open = !host.classList.contains('dt-open');
        host.classList.toggle('dt-open', open);
        if (!open) setTool('cursor');
      });

      host.appendChild(toolbar);
      host.appendChild(fab);
    }

    function syncToolbar() {
      if (!toolbar) return;
      for (const button of toolbar.querySelectorAll('[data-dt-tool]')) {
        button.classList.toggle('active', button.dataset.dtTool === state.tool);
      }
      const flags = { magnet: state.magnet, lock: state.locked, hide: state.hidden };
      for (const button of toolbar.querySelectorAll('[data-dt-action]')) {
        const id = button.dataset.dtAction;
        if (id in flags) button.classList.toggle('active', flags[id]);
        if (id === 'undo') button.disabled = !state.undo.length;
        if (id === 'redo') button.disabled = !state.redo.length;
        if (id === 'delete') button.disabled = !state.drawings.length;
      }
      fab?.classList.toggle('active', state.tool !== 'cursor');
    }

    // ---- wiring ------------------------------------------------------------------
    container.addEventListener('pointerdown', onPointerDown, true);
    container.addEventListener('pointermove', onPointerMove, true);
    container.addEventListener('dblclick', onDoubleClick, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
    window.addEventListener('keydown', onKeyDown);

    load();
    buildToolbar();
    syncToolbar();
    requestUpdate();

    function destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      container.removeEventListener('pointerdown', onPointerDown, true);
      container.removeEventListener('pointermove', onPointerMove, true);
      container.removeEventListener('dblclick', onDoubleClick, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
      window.removeEventListener('keydown', onKeyDown);
      container.style.cursor = '';
      toolbar?.remove();
      fab?.remove();
      try {
        series.detachPrimitive(primitive);
      } catch (error) {
        // Series already removed with its chart.
      }
    }

    return {
      destroy,
      setTool,
      runAction,
      requestUpdate,
      get drawings() {
        return state.drawings;
      },
      get tool() {
        return state.tool;
      },
    };
  }

  window.CraziiDrawingTools = { create };
})();
