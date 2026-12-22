// Learning area ("Học"): lesson list, lesson pages with an animated chart
// video, checklist, and a "guess the trade" quiz. Lessons come from
// /api/learn/lessons; without the course only the free lessons come in full,
// the others arrive as a title row with `locked: true`.
(function () {
  'use strict';

  const COLORS = {
    bg: '#131722',
    grid: 'rgba(42, 46, 57, 0.6)',
    text: '#b2b5be',
    up: '#26a69a',
    down: '#ef5350',
    ema: ['#f0b90b', '#9c7bff', '#26c6da'],
  };
  const FRAME_SECONDS = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400 };

  const state = {
    user: null,
    data: null,
    loading: null,
    view: 'list',
    lessonIndex: 0,
    player: null,
    quiz: null,
  };

  // ---------------------------------------------------------------- helpers
  const $ = (selector, root = document) => root.querySelector(selector);

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
  }

  function progressKey() {
    return `craziiLearn.v1:${state.user?.id || 'anon'}`;
  }

  function loadProgress() {
    try {
      return JSON.parse(window.localStorage.getItem(progressKey()) || '{}') || {};
    } catch (error) {
      return {};
    }
  }

  function saveProgress(progress) {
    window.localStorage.setItem(progressKey(), JSON.stringify(progress));
  }

  function lessonProgress(lesson) {
    const all = loadProgress();
    return all[lesson.id] || { checks: [], quiz: '', watched: false };
  }

  function updateLessonProgress(lesson, patch) {
    const all = loadProgress();
    all[lesson.id] = { ...lessonProgress(lesson), ...patch };
    saveProgress(all);
  }

  function lessonStatus(lesson) {
    if (lesson.locked) return { key: 'locked', label: '🔒 VIP' };
    const p = lessonProgress(lesson);
    const checked = (p.checks || []).filter(Boolean).length;
    const total = lesson.checklist.length;
    if (checked === total && p.quiz === 'right') return { key: 'done', label: 'Hoàn thành' };
    if (checked || p.quiz || p.watched) return { key: 'doing', label: `Đang học · ${checked}/${total}` };
    return { key: 'new', label: 'Chưa học' };
  }

  function ema(values, period) {
    const k = 2 / (period + 1);
    let prev = null;
    return values.map((v) => {
      prev = prev === null ? v : v * k + prev * (1 - k);
      return prev;
    });
  }

  function formatTime(spec, index) {
    const step = FRAME_SECONDS[spec.frame] || 300;
    const start = Date.parse(`${spec.start}:00Z`);
    const d = new Date(start + (index - (spec.warmup || 0)) * step * 1000);
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  }

  // ------------------------------------------------------------- renderer
  // Draws candles of a spec on a canvas, with EMAs, volume and marks.
  // opts (all optional, used by the video player for smooth animation):
  //   frac   0..1, how far candle `upto` has formed (a live candle)
  //   range  {lo, hi} price range to use (the player eases it)
  //   markT  (mark) => 0..1, how far each drawing has been sketched in
  //   pulse  marks to give a pulsing ring; now: time in ms for the pulse
  //   overlay(ctx, width, height) drawn last (intro / outro cards)
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3;
  const easeInOut = (t) => {
    const v = clamp01(t);
    return v < 0.5 ? 4 * v * v * v : 1 - ((-2 * v + 2) ** 3) / 2;
  };
  const easeBack = (t) => {
    const v = clamp01(t);
    const c1 = 1.70158;
    return 1 + (c1 + 1) * (v - 1) ** 3 + c1 * (v - 1) ** 2;
  };

  function chartFrom(spec) {
    return Math.max(0, (spec.warmup || 0) - (spec.ema?.length ? 24 : 0));
  }

  function emaLinesOf(spec) {
    if (!spec._emaLines) {
      const closes = spec.candles.map((c) => c[3]);
      spec._emaLines = (spec.ema || []).map((period) => ema(closes, period));
    }
    return spec._emaLines;
  }

  // Price range that fits every candle, the EMAs and the marks: it stays
  // put while candles appear, and only eases when a drawing needs more room.
  function chartRange(spec, marks) {
    const candles = spec.candles;
    const from = chartFrom(spec);
    const last = candles.length - 1;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = from; i <= last; i += 1) {
      lo = Math.min(lo, candles[i][2]);
      hi = Math.max(hi, candles[i][1]);
    }
    for (const values of emaLinesOf(spec)) {
      for (let i = from; i <= last; i += 1) {
        lo = Math.min(lo, values[i]);
        hi = Math.max(hi, values[i]);
      }
    }
    for (const m of marks) {
      if (m.type === 'hline') { lo = Math.min(lo, m.price); hi = Math.max(hi, m.price); }
      if (m.type === 'zone') { lo = Math.min(lo, m.bottom); hi = Math.max(hi, m.top); }
    }
    const pad = (hi - lo) * 0.08 || 1;
    return { lo: lo - pad, hi: hi + pad };
  }

  // A candle that is still forming: price travels open -> one extreme ->
  // the other extreme -> close, like a real live bar.
  function formingCandle(candle, frac) {
    const [o, h, l, c] = candle;
    if (frac >= 1) return candle;
    const path = c >= o ? [o, l, h, c] : [o, h, l, c];
    const at = [0, 0.3, 0.72, 1];
    const t = clamp01(frac);
    let k = 1;
    while (k < at.length - 1 && t > at[k]) k += 1;
    const f = (t - at[k - 1]) / (at[k] - at[k - 1]);
    const price = path[k - 1] + (path[k] - path[k - 1]) * easeInOut(f);
    let hi = Math.max(o, price);
    let lo = Math.min(o, price);
    for (let n = 1; n < k; n += 1) {
      hi = Math.max(hi, path[n]);
      lo = Math.min(lo, path[n]);
    }
    return [o, hi, lo, price];
  }

  function drawChart(canvas, spec, upto, marks = [], opts = {}) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(200, rect.width);
    const height = Math.max(160, rect.height);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, width, height);

    const frac = opts.frac ?? 1;
    const markT = opts.markT || (() => 1);
    const now = opts.now ?? performance.now();
    const candles = spec.candles;
    const from = chartFrom(spec);
    const last = candles.length - 1;
    const axisW = 52;
    const plotW = width - axisW - 8;
    const top = 14;
    const axisBottom = height - 24;
    // Volume pane: a strip under the candles when the spec has volume.
    const volume = Array.isArray(spec.volume) && spec.volume.length === candles.length ? spec.volume : null;
    const volH = volume ? Math.max(28, Math.round((axisBottom - top) * 0.2)) : 0;
    const bottom = axisBottom - (volume ? volH + 8 : 0);

    const target = chartRange(spec, marks);
    const { lo, hi } = opts.range || target;
    const y = (p) => top + (hi - p) / (hi - lo) * (bottom - top);
    const slot = plotW / (last - from + 2);
    const x = (i) => 8 + (i - from + 0.5) * slot;
    const bodyW = Math.max(1.5, Math.min(12, slot * 0.62));
    const bar = (i) => (i === upto ? formingCandle(candles[i], frac) : candles[i]);

    // Grid + price axis.
    ctx.font = '11px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    const stepP = niceStep((hi - lo) / 5);
    for (let p = Math.ceil(lo / stepP) * stepP; p <= hi; p += stepP) {
      const yy = Math.round(y(p)) + 0.5;
      if (yy > bottom) continue;
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(width - axisW, yy);
      ctx.stroke();
      ctx.fillStyle = '#787b86';
      ctx.textAlign = 'left';
      ctx.fillText(p.toFixed(stepP < 1 ? 1 : 0), width - axisW + 6, yy);
    }
    // Time axis.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#787b86';
    const every = Math.max(1, Math.round(70 / slot));
    for (let i = Math.max(from, spec.warmup || 0); i <= last; i += every) {
      ctx.fillText(formatTime(spec, i), x(i), height - 10);
    }

    // Volume bars.
    if (volume) {
      let vmax = 1;
      for (let i = from; i <= last; i += 1) vmax = Math.max(vmax, volume[i]);
      const vy0 = axisBottom;
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, vy0 - volH - 4 + 0.5);
      ctx.lineTo(width - axisW, vy0 - volH - 4 + 0.5);
      ctx.stroke();
      ctx.fillStyle = '#787b86';
      ctx.textAlign = 'left';
      ctx.font = '10px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
      ctx.fillText('Vol', width - axisW + 6, vy0 - volH / 2);
      const volMarks = marks.filter((m) => m.type === 'vol');
      for (let i = from; i <= upto && i <= last; i += 1) {
        const [o, , , c] = bar(i);
        const grow = i === upto ? easeOut(frac) : 1;
        const hgt = Math.max(1, (volume[i] / vmax) * volH * grow);
        const lit = volMarks.find((m) => m.i === i);
        ctx.globalAlpha = lit ? 0.45 + 0.5 * markT(lit) : 0.45;
        ctx.fillStyle = c >= o ? COLORS.up : COLORS.down;
        ctx.fillRect(Math.round(x(i)) + 0.5 - bodyW / 2, vy0 - hgt, bodyW, hgt);
      }
      ctx.globalAlpha = 1;
      for (const m of volMarks) {
        if (m.i > upto) continue;
        const t = markT(m);
        const hgt = Math.max(1, (volume[m.i] / vmax) * volH);
        const color = m.color || '#f0b90b';
        const x0 = Math.round(x(m.i)) - bodyW / 2 - 3;
        const y0 = vy0 - hgt - 3;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        sketchPath(ctx, rectPoints(x0, y0, bodyW + 6, hgt + 3), t, m.i);
        if (m.label) label(ctx, m.label, x(m.i), y0 - 9, color, 'center', 'middle', clamp01((t - 0.5) * 2));
      }
      ctx.font = '11px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    }

    // Zones under the candles.
    for (const m of marks) if (m.type === 'zone') drawZone(ctx, m, x, y, upto, slot, width - axisW, markT(m));

    // EMAs.
    emaLinesOf(spec).forEach((values, n) => {
      ctx.strokeStyle = COLORS.ema[n % COLORS.ema.length];
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = from; i <= upto && i <= last; i += 1) {
        const v = i === upto && frac < 1 ? values[i - 1] + (values[i] - values[i - 1]) * frac : values[i];
        if (i === from) ctx.moveTo(x(i), y(v));
        else ctx.lineTo(x(i), y(v));
      }
      ctx.stroke();
    });

    // Candles.
    for (let i = from; i <= upto && i <= last; i += 1) {
      const [o, h, l, c] = bar(i);
      const color = c >= o ? COLORS.up : COLORS.down;
      const cx = Math.round(x(i)) + 0.5;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, y(h));
      ctx.lineTo(cx, y(l));
      ctx.stroke();
      const yo = y(o);
      const yc = y(c);
      ctx.fillRect(cx - bodyW / 2, Math.min(yo, yc), bodyW, Math.max(1, Math.abs(yc - yo)));
    }

    // Other marks on top.
    const pulse = opts.pulse || [];
    for (const m of marks) {
      const t = markT(m);
      if (t <= 0) continue;
      if (m.type === 'hline') drawHLine(ctx, m, x, y, width - axisW, axisW, t);
      if (m.type === 'dot') drawDot(ctx, m, x, y, t, pulse.includes(m) ? now : null);
      if (m.type === 'arrow') drawArrow(ctx, m, x, y, t);
      if (m.type === 'box') drawBox(ctx, m, x, y, candles, slot, t);
      if (m.type === 'line') drawLine(ctx, m, x, y, t);
    }

    // Live price line + tag, like the main chart.
    if (upto >= from) {
      const c = bar(Math.min(upto, last));
      const yy = Math.round(y(c[3])) + 0.5;
      const color = c[3] >= c[0] ? COLORS.up : COLORS.down;
      ctx.strokeStyle = withAlpha(color, 0.7);
      ctx.lineWidth = 1;
      ctx.setLineDash([1, 3]);
      ctx.beginPath();
      ctx.moveTo(x(Math.min(upto, last)) + bodyW, yy);
      ctx.lineTo(width - axisW, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.fillRect(width - axisW, yy - 9, axisW, 18);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.font = '600 11px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
      ctx.fillText(c[3].toFixed(2), width - axisW + 4, yy);
    }

    opts.overlay?.(ctx, width, height);
    return { x, y, range: target };
  }

  function niceStep(raw) {
    const pow = 10 ** Math.floor(Math.log10(raw || 1));
    const n = raw / pow;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * pow;
  }

  function withAlpha(hex, alpha) {
    const v = hex.replace('#', '');
    const r = parseInt(v.slice(0, 2), 16);
    const g = parseInt(v.slice(2, 4), 16);
    const b = parseInt(v.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function label(ctx, text, px, py, color, align = 'left', base = 'middle', alpha = 1) {
    if (!text || alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 11px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = base;
    const w = ctx.measureText(text).width;
    const bx = align === 'left' ? px : align === 'right' ? px - w : px - w / 2;
    const by = base === 'bottom' ? py - 14 : base === 'top' ? py : py - 7;
    ctx.fillStyle = 'rgba(19, 23, 34, 0.82)';
    ctx.fillRect(bx - 3, by - 1, w + 6, 16);
    ctx.fillStyle = color;
    ctx.fillText(text, px, py + (base === 'middle' ? 1 : 0));
    ctx.restore();
  }

  const labelAlpha = (t) => clamp01((t - 0.55) / 0.45);

  function rectPoints(x0, y0, w, h) {
    return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0, y0]];
  }

  // Strokes the first `t` of a polyline with a light hand-drawn wobble, and
  // a glowing pen tip at the head while it is still being drawn.
  function sketchPath(ctx, pts, t, seed = 1) {
    const lens = [];
    let total = 0;
    for (let k = 1; k < pts.length; k += 1) {
      const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      lens.push(d);
      total += d;
    }
    let remain = total * clamp01(t);
    if (remain <= 0) return;
    let head = pts[0];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length && remain > 0; k += 1) {
      const [ax, ay] = pts[k - 1];
      const [bx, by] = pts[k];
      const d = lens[k - 1] || 1;
      const use = Math.min(d, remain);
      remain -= use;
      const nx = -(by - ay) / d;
      const ny = (bx - ax) / d;
      const n = Math.max(1, Math.ceil(use / 8));
      for (let j = 1; j <= n; j += 1) {
        const f = (use * j) / n / d;
        const end = j === n && use === d;
        const w = end ? 0 : Math.sin(seed * 1.9 + k * 2.3 + j * 0.9) * 0.7;
        head = [ax + (bx - ax) * f + nx * w, ay + (by - ay) * f + ny * w];
        ctx.lineTo(head[0], head[1]);
      }
    }
    ctx.stroke();
    if (t < 1) {
      const color = ctx.strokeStyle;
      ctx.save();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(head[0], head[1], 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(head[0], head[1], 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawZone(ctx, m, x, y, upto, slot, right, t = 1) {
    const x0 = x(m.start) - slot / 2;
    const x1 = m.end != null ? x(m.end) + slot / 2 : Math.max(x0 + slot, Math.min(right - 2, x(upto) + slot * 3));
    const y0 = y(m.top);
    const y1 = y(m.bottom);
    const grow = easeOut(t);
    ctx.fillStyle = withAlpha(m.color, 0.18 * grow);
    ctx.fillRect(x0, y0, (x1 - x0) * grow, y1 - y0);
    ctx.strokeStyle = withAlpha(m.color, 0.75);
    ctx.lineWidth = 1.2;
    sketchPath(ctx, rectPoints(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0), t, m.start);
    label(ctx, m.label, x1 - 4, y0 + 8, m.color, 'right', 'middle', labelAlpha(t));
  }

  function drawHLine(ctx, m, x, y, right, axisW, t = 1) {
    const yy = Math.round(y(m.price)) + 0.5;
    const x0 = m.start != null ? x(m.start) : 0;
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.3;
    ctx.setLineDash(m.dash === false ? [] : [6, 4]);
    sketchPath(ctx, [[x0, yy], [right, yy]], t, m.price);
    ctx.setLineDash([]);
    const a = labelAlpha(t);
    label(ctx, m.label, x0 + 4, yy - 9, m.color, 'left', 'middle', a);
    if (a > 0) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = m.color;
      ctx.fillRect(right, yy - 8, axisW, 16);
      ctx.fillStyle = '#131722';
      ctx.font = '600 10px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.price.toFixed(2), right + 4, yy + 1);
      ctx.restore();
    }
  }

  function drawDot(ctx, m, x, y, t = 1, pulseAt = null) {
    const px = x(m.i);
    const py = y(m.price);
    if (pulseAt != null) {
      const phase = (pulseAt % 1400) / 1400;
      ctx.strokeStyle = withAlpha(m.color, 0.7 * (1 - phase));
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 5 + phase * 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0, 3.8 * easeBack(t)), 0, Math.PI * 2);
    ctx.fill();
    label(ctx, m.label, px, m.pos === 'below' ? py + 8 : py - 8, m.color, 'center', m.pos === 'below' ? 'top' : 'bottom', labelAlpha(t));
  }

  function drawArrow(ctx, m, x, y, t = 1) {
    const px = x(m.i);
    const up = m.dir === 'up';
    const drop = (1 - easeOut(t)) * 16;
    const py = y(m.price) + (up ? 10 + drop : -10 - drop);
    const len = 18;
    ctx.save();
    ctx.globalAlpha = clamp01(t * 2);
    ctx.strokeStyle = m.color;
    ctx.fillStyle = m.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py + (up ? len : -len));
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, py + (up ? -2 : 2));
    ctx.lineTo(px - 5, py + (up ? 6 : -6));
    ctx.lineTo(px + 5, py + (up ? 6 : -6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    label(ctx, m.label, px, py + (up ? len + 4 : -len - 4), m.color, 'center', up ? 'top' : 'bottom', labelAlpha(t));
  }

  function drawBox(ctx, m, x, y, candles, slot, t = 1) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = m.from; i <= m.to; i += 1) {
      lo = Math.min(lo, candles[i][2]);
      hi = Math.max(hi, candles[i][1]);
    }
    const x0 = x(m.from) - slot * 0.7;
    const x1 = x(m.to) + slot * 0.7;
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    sketchPath(ctx, rectPoints(x0, y(hi) - 4, x1 - x0, y(lo) - y(hi) + 8), t, m.from);
    ctx.setLineDash([]);
    label(ctx, m.label, (x0 + x1) / 2, y(hi) - 8, m.color, 'center', 'bottom', labelAlpha(t));
  }

  function drawLine(ctx, m, x, y, t = 1) {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.8;
    sketchPath(ctx, m.points.map(([i, p]) => [x(i), y(p)]), t, m.points[0][0]);
    const [li, lp] = m.points.at(-1);
    label(ctx, m.label, x(li) + 6, y(lp), m.color, 'left', 'middle', labelAlpha(t));
  }

  // Wraps text into lines that fit maxWidth (canvas has no text wrapping).
  function wrapLines(ctx, text, maxWidth) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  // ---------------------------------------------------------------- narration
  const speech = {
    supported: 'speechSynthesis' in window,
    voice: null,
    pickVoice() {
      if (!this.supported) return null;
      // Prefer a natural female Vietnamese voice: Edge "HoaiMy (Natural)",
      // iOS "Linh", Android "Google tiếng Việt"; the offline Windows voice
      // "Microsoft An" sounds robotic, so it is the last resort.
      const score = (v) => {
        const name = v.name || '';
        let s = 0;
        if (/HoaiMy/i.test(name)) s += 100;
        if (/Linh/i.test(name)) s += 80;
        if (/Natural|Online|Neural|Enhanced|Premium/i.test(name)) s += 50;
        if (/Google/i.test(name)) s += 40;
        if (/NamMinh/i.test(name)) s += 10;
        if (/\bAn\b/.test(name) && v.localService) s -= 20;
        return s;
      };
      const voices = window.speechSynthesis.getVoices().filter((v) => /^vi/i.test(v.lang));
      voices.sort((a, b) => score(b) - score(a));
      this.voice = voices[0] || null;
      return this.voice;
    },
    // A step with a recording plays it; the device voice is the fallback.
    canSay(step) {
      return Boolean(step.audio) || Boolean(this.voice);
    },
    sayStep(step, rate, onEnd) {
      this.stop();
      if (!step.audio) return this.say(step.text, onEnd);
      const token = {};
      this.current = token;
      const fallback = () => {
        if (this.current !== token) return;
        if (!this.voice || !this.say(step.text, onEnd)) onEnd();
      };
      this.load(step.audio).then((src) => {
        if (this.current !== token) return;
        const audio = this.player;
        audio.onended = () => { if (this.current === token) onEnd(); };
        audio.onerror = fallback;
        audio.src = src;
        audio.playbackRate = rate;
        audio.play().catch(fallback);
      }).catch(fallback);
      return true;
    },
    player: new Audio(),
    clips: new Map(),
    load(id) {
      if (!this.clips.has(id)) {
        const clip = window.fetch(`/api/learn/audio?id=${id}`).then(async (res) => {
          if (!res.ok) throw new Error(`audio ${res.status}`);
          return URL.createObjectURL(await res.blob());
        });
        clip.catch(() => this.clips.delete(id));
        this.clips.set(id, clip);
      }
      return this.clips.get(id);
    },
    say(text, onEnd) {
      if (!this.supported) return false;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'vi-VN';
      if (this.voice || this.pickVoice()) u.voice = this.voice;
      u.rate = 1;
      u.pitch = 1;
      u.onend = onEnd;
      u.onerror = onEnd;
      window.speechSynthesis.speak(u);
      return true;
    },
    stop() {
      this.current = null;
      this.player.pause();
      if (this.supported) window.speechSynthesis.cancel();
    },
  };
  if (speech.supported) window.speechSynthesis.onvoiceschanged = () => speech.pickVoice();

  // ------------------------------------------------------------------ player
  // A frame-by-frame player: candles form live, each step's drawings are
  // sketched in one after another, the price range eases, and the video
  // opens with a title card and ends with a summary card.
  function createPlayer(root, spec, info, onFinish) {
    const canvas = $('canvas', root);
    const caption = $('.lv-caption', root);
    const captionStep = $('.lv-step', root);
    const captionText = $('.lv-text', root);
    const playBtn = $('[data-lv="play"]', root);
    const track = $('.lv-track', root);
    const fill = $('.lv-fill', root);
    const counter = $('.lv-count', root);
    const speedBtn = $('[data-lv="speed"]', root);
    const voiceBtn = $('[data-lv="voice"]', root);
    const fullBtn = $('[data-lv="full"]', root);
    const steps = spec.steps;
    const first = Math.max(0, (spec.warmup || 0) - 1);
    const last = spec.candles.length - 1;
    const CANDLE_MS = 320; // time for one candle to form at 1x
    const INTRO_MS = 2800;
    const MARK_MS = 850; // time to sketch one drawing
    const MARK_GAP = 260; // delay between drawings of the same step
    const p = {
      upto: first,
      frac: 1,
      stepIndex: -1,
      stepStart: 0,
      holdUntil: 0,
      inStep: false,
      playing: false,
      phase: 'intro',
      phaseStart: performance.now(),
      speed: 1,
      // Narration is on by default when the device has a Vietnamese voice.
      voice: window.localStorage.getItem('craziiLearn.voice') !== '0',
      waitingSpeech: false,
      speechGuard: 0,
      range: null,
      lastFrame: 0,
      raf: 0,
      ui: {},
    };

    track.insertAdjacentHTML('beforeend', steps.map((s, n) => {
      const left = ((s.at - first) / Math.max(1, last - first)) * 100;
      return `<button type="button" class="lv-tick" data-step="${n}" style="left:${left.toFixed(2)}%" aria-label="Bước ${n + 1}"></button>`;
    }).join(''));
    const ticks = [...track.querySelectorAll('.lv-tick')];
    const syncVoiceButton = () => { voiceBtn.hidden = !speech.pickVoice() && !steps.some((s) => s.audio); };
    syncVoiceButton();
    if (speech.supported) window.speechSynthesis.addEventListener?.('voiceschanged', syncVoiceButton);

    // The current step's drawings, plus the swing points (dots) marked in
    // earlier steps so the chain of highs and lows stays on screen.
    function marks() {
      if (p.stepIndex < 0) return [];
      const current = steps[p.stepIndex].marks;
      if (spec.keepDots === false) return current;
      const same = (a, b) => a.i === b.i && a.label === b.label;
      const kept = [];
      for (let n = 0; n < p.stepIndex; n += 1) {
        for (const m of steps[n].marks) {
          if (m.type === 'dot' && !current.some((c) => same(c, m)) && !kept.some((k) => same(k, m))) kept.push(m);
        }
      }
      return [...kept, ...current];
    }

    function markT(now) {
      const current = p.stepIndex >= 0 ? steps[p.stepIndex].marks : [];
      return (m) => {
        const k = current.indexOf(m);
        if (k < 0) return 1;
        return clamp01((now - p.stepStart - k * MARK_GAP) / MARK_MS);
      };
    }

    function stepMarksDuration(n) {
      const count = steps[n].marks.length;
      return count ? (count - 1) * MARK_GAP + MARK_MS : 0;
    }

    // --- title and summary cards drawn over the chart
    function introOverlay(now) {
      // Before playback starts the card just waits, fully shown.
      const t = p.playing ? (now - p.phaseStart) / INTRO_MS : 0.5;
      const fade = t < 0.78 ? 1 : 1 - easeInOut((t - 0.78) / 0.22);
      return (ctx, w, h) => {
        if (fade <= 0) return;
        ctx.save();
        ctx.globalAlpha = fade;
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(13, 16, 24, 0.94)');
        g.addColorStop(1, 'rgba(13, 16, 24, 0.82)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        const rise = (1 - easeOut(t * 2.2)) * 14;
        const cx = w / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f0b90b';
        ctx.font = '700 12px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
        ctx.fillText(`BÀI ${info.no} · KIM CHỈ VÀNG`, cx, h / 2 - 46 + rise);
        ctx.fillStyle = '#fff';
        ctx.font = `800 ${w < 420 ? 20 : 26}px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif`;
        const lines = wrapLines(ctx, info.title, w - 48).slice(0, 2);
        lines.forEach((line, n) => ctx.fillText(line, cx, h / 2 - 12 + n * 30 + rise));
        const afterTitle = h / 2 - 12 + (lines.length - 1) * 30;
        ctx.fillStyle = '#b2b5be';
        ctx.font = '500 13px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
        ctx.fillText(info.subtitle || '', cx, afterTitle + 30 + rise);
        // A gold stroke sketched under the title.
        ctx.strokeStyle = '#f0b90b';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        sketchPath(ctx, [[cx - 60, afterTitle + 52], [cx + 60, afterTitle + 52]], easeInOut((t - 0.15) / 0.35), 7);
        ctx.lineCap = 'butt';
        ctx.restore();
      };
    }

    function outroOverlay(now) {
      const t = easeOut((now - p.phaseStart) / 700);
      return (ctx, w, h) => {
        ctx.save();
        ctx.globalAlpha = t;
        ctx.fillStyle = 'rgba(13, 16, 24, 0.9)';
        ctx.fillRect(0, 0, w, h);
        const pad = Math.max(22, Math.min(60, w * 0.08));
        const maxW = w - pad * 2;
        let yy = Math.max(28, h * 0.14);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#f0b90b';
        ctx.font = '700 12px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
        ctx.fillText('TÓM TẮT BÀI HỌC', pad, yy);
        yy += 24;
        ctx.font = `600 ${w < 420 ? 13 : 15}px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif`;
        const lineH = w < 420 ? 19 : 22;
        (info.summary || []).forEach((item, n) => {
          const show = clamp01(((now - p.phaseStart) - 300 - n * 350) / 500);
          if (show <= 0) return;
          ctx.globalAlpha = t * show;
          ctx.fillStyle = '#26a69a';
          ctx.fillText('✓', pad, yy + (1 - show) * 6);
          ctx.fillStyle = '#fff';
          const lines = wrapLines(ctx, item, maxW - 22);
          lines.forEach((line, k) => ctx.fillText(line, pad + 22, yy + k * lineH + (1 - show) * 6));
          yy += lines.length * lineH + 10;
        });
        ctx.globalAlpha = t;
        ctx.fillStyle = '#787b86';
        ctx.font = '500 12px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
        ctx.fillText('Bấm ↻ để xem lại · Kéo xuống làm checklist và câu hỏi', pad, h - 30);
        ctx.restore();
      };
    }

    // --- one animation frame
    function render(now) {
      const list = marks();
      const target = chartRange(spec, list);
      if (!p.range) p.range = { ...target };
      p.range.lo += (target.lo - p.range.lo) * 0.12;
      p.range.hi += (target.hi - p.range.hi) * 0.12;
      const current = p.stepIndex >= 0 ? steps[p.stepIndex].marks : [];
      const overlay = p.phase === 'intro' ? introOverlay(now) : p.phase === 'end' ? outroOverlay(now) : null;
      drawChart(canvas, spec, p.upto, list, {
        frac: p.frac,
        range: p.range,
        markT: markT(now),
        now,
        pulse: current.filter((m) => m.type === 'dot'),
        overlay,
      });
      syncControls();
    }

    // Only touch the DOM when something it shows has changed.
    function setUi(key, value, apply) {
      if (p.ui[key] === value) return;
      p.ui[key] = value;
      apply(value);
    }

    function syncControls() {
      const done = (p.upto + p.frac - 1 - first) / Math.max(1, last - first);
      setUi('fill', Math.round(clamp01(done) * 1000), (v) => { fill.style.width = `${v / 10}%`; });
      const ended = p.phase === 'end';
      setUi('play', p.playing ? 'pause' : ended ? 'again' : 'play', (v) => {
        playBtn.textContent = v === 'pause' ? '❚❚' : v === 'again' ? '↻' : '▶';
        playBtn.setAttribute('aria-label', v === 'pause' ? 'Dừng' : 'Phát');
      });
      setUi('count', `${Math.max(0, p.stepIndex + 1)}/${steps.length}`, (v) => { counter.textContent = v; });
      setUi('step', p.stepIndex, (v) => ticks.forEach((b, n) => {
        b.classList.toggle('done', n < v);
        b.classList.toggle('active', n === v);
      }));
      setUi('speed', p.speed, (v) => { speedBtn.textContent = `${v}x`; });
      setUi('voice', p.voice, (v) => {
        voiceBtn.classList.toggle('on', v);
        voiceBtn.title = v ? 'Tắt đọc lời giảng' : 'Bật đọc lời giảng';
      });
    }

    function setCaption(n) {
      if (n < 0) {
        captionStep.textContent = '';
        captionText.textContent = info.title;
        return;
      }
      captionStep.textContent = `Bước ${n + 1}/${steps.length}`;
      captionText.textContent = steps[n].text;
      caption.classList.remove('enter');
      void caption.offsetWidth; // restart the entrance animation
      caption.classList.add('enter');
    }

    function showStep(n, now, animate = true) {
      p.stepIndex = n;
      p.stepStart = animate ? now : now - 60000;
      const s = steps[n];
      setCaption(n);
      const readMs = Math.max(2600, s.text.length * 55) + (s.hold ? s.hold * 400 : 0);
      p.holdUntil = now + Math.max(readMs / p.speed, stepMarksDuration(n) + 600);
      p.inStep = true;
      p.waitingSpeech = false;
      if (p.voice && p.playing && speech.canSay(s)) {
        p.waitingSpeech = speech.sayStep(s, p.speed, () => { p.waitingSpeech = false; });
        if (steps[n + 1]?.audio) speech.load(steps[n + 1].audio).catch(() => {});
        // Some browsers never fire onend: stop waiting after a generous read time.
        p.speechGuard = now + s.text.length * 110 + 2000;
      }
    }

    function advance(now, dt) {
      if (p.phase === 'intro') {
        if (now - p.phaseStart >= INTRO_MS) {
          p.phase = 'run';
          p.phaseStart = now;
        }
        return;
      }
      if (p.phase === 'end') return;
      if (p.inStep) {
        if (p.waitingSpeech && now > p.speechGuard) p.waitingSpeech = false;
        if (now < p.holdUntil || p.waitingSpeech) return;
        p.inStep = false;
      }
      const next = steps[p.stepIndex + 1];
      if (p.frac >= 1 && next && p.upto >= next.at) {
        showStep(p.stepIndex + 1, now);
        return;
      }
      if (p.frac < 1) {
        p.frac = Math.min(1, p.frac + (dt * p.speed) / CANDLE_MS);
        return;
      }
      if (p.upto < last) {
        p.upto += 1;
        p.frac = 0;
        return;
      }
      p.phase = 'end';
      p.phaseStart = now;
      p.playing = false;
      onFinish?.();
    }

    function frame(now) {
      const dt = Math.min(64, now - (p.lastFrame || now));
      p.lastFrame = now;
      if (p.playing) advance(now, dt);
      if (!document.hidden) render(now);
      p.raf = window.requestAnimationFrame(frame);
    }

    function restart(now) {
      p.upto = first;
      p.frac = 1;
      p.stepIndex = -1;
      p.inStep = false;
      p.phase = 'intro';
      p.phaseStart = now;
      setCaption(-1);
    }

    function play() {
      const now = performance.now();
      if (p.phase === 'end') restart(now);
      if (p.phase === 'intro' && p.stepIndex < 0) p.phaseStart = now;
      p.playing = true;
      // Re-read the current step when resuming in the middle of it.
      if (p.inStep && p.stepIndex >= 0 && p.voice && speech.canSay(steps[p.stepIndex])) {
        p.holdUntil = Math.max(p.holdUntil, now + 1200);
        p.waitingSpeech = speech.sayStep(steps[p.stepIndex], p.speed, () => { p.waitingSpeech = false; });
        p.speechGuard = now + steps[p.stepIndex].text.length * 110 + 2000;
      }
    }

    function pause() {
      p.playing = false;
      speech.stop();
      p.waitingSpeech = false;
    }

    // Jump to a step: its drawings are sketched in again.
    function seekStep(n) {
      const now = performance.now();
      speech.stop();
      p.phase = 'run';
      p.upto = steps[n].at;
      p.frac = 1;
      showStep(n, now);
    }

    // Scrub to a point on the track: drawings appear already finished.
    function seekRatio(ratio) {
      const now = performance.now();
      speech.stop();
      p.waitingSpeech = false;
      p.phase = 'run';
      p.upto = Math.round(first + clamp01(ratio) * (last - first));
      p.frac = 1;
      let n = -1;
      steps.forEach((s, k) => { if (s.at <= p.upto) n = k; });
      if (n >= 0) {
        showStep(n, now, false);
        p.holdUntil = now;
        p.inStep = false;
      } else {
        p.stepIndex = -1;
        setCaption(-1);
      }
    }

    playBtn.addEventListener('click', () => (p.playing ? pause() : play()));
    canvas.addEventListener('click', () => (p.playing ? pause() : play()));
    let dragging = false;
    const ratioAt = (event) => {
      const r = track.getBoundingClientRect();
      return (event.clientX - r.left) / r.width;
    };
    track.addEventListener('pointerdown', (event) => {
      const tick = event.target.closest('[data-step]');
      if (tick) {
        seekStep(Number(tick.dataset.step));
        return;
      }
      dragging = true;
      track.setPointerCapture?.(event.pointerId);
      seekRatio(ratioAt(event));
    });
    track.addEventListener('pointermove', (event) => { if (dragging) seekRatio(ratioAt(event)); });
    const endDrag = () => { dragging = false; };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    speedBtn.addEventListener('click', () => {
      p.speed = p.speed === 1 ? 1.5 : p.speed === 1.5 ? 2 : 1;
      speech.player.playbackRate = p.speed;
    });
    voiceBtn.addEventListener('click', () => {
      p.voice = !p.voice;
      window.localStorage.setItem('craziiLearn.voice', p.voice ? '1' : '0');
      if (!p.voice) {
        speech.stop();
        p.waitingSpeech = false;
      }
    });
    fullBtn.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else root.requestFullscreen?.();
    });
    if (!root.requestFullscreen) fullBtn.hidden = true;

    // Pause when the tab is hidden, like a real video player.
    const onVisibility = () => { if (document.hidden && p.playing) pause(); };
    document.addEventListener('visibilitychange', onVisibility);

    setCaption(-1);
    p.raf = window.requestAnimationFrame(frame);

    return {
      play,
      destroy() {
        pause();
        window.cancelAnimationFrame(p.raf);
        document.removeEventListener('visibilitychange', onVisibility);
        if (document.fullscreenElement === root) document.exitFullscreen?.();
      },
      redraw: () => render(performance.now()),
    };
  }

  // -------------------------------------------------------------------- quiz
  // Trade quizzes answer Mua / Bán / Đứng ngoài; knowledge quizzes list their own options.
  function quizOptions(spec) {
    if (Array.isArray(spec.options) && spec.options.length) return spec.options;
    return [
      { id: 'buy', label: 'Mua' },
      { id: 'sell', label: 'Bán' },
      { id: 'wait', label: 'Đứng ngoài' },
    ];
  }

  function createQuiz(root, spec, lesson) {
    const canvas = $('canvas', root);
    const result = $('.lq-result', root);
    const buttons = [...root.querySelectorAll('[data-answer]')];
    let upto = spec.stopAt;
    let answered = false;
    let timer = null;
    const render = () => drawChart(canvas, spec, upto, answered ? spec.marks : []);

    const names = Object.fromEntries(quizOptions(spec).map((o) => [o.id, o.label]));
    function answer(choice) {
      if (answered) return;
      answered = true;
      const right = choice === spec.answer;
      updateLessonProgress(lesson, { quiz: right ? 'right' : (lessonProgress(lesson).quiz === 'right' ? 'right' : 'wrong') });
      buttons.forEach((b) => {
        b.disabled = true;
        b.classList.toggle('right', b.dataset.answer === spec.answer);
        b.classList.toggle('wrong', b.dataset.answer === choice && !right);
      });
      result.innerHTML = `<strong class="${right ? 'ok' : 'bad'}">${right ? 'Chính xác!' : `Chưa đúng, đáp án: ${names[spec.answer]}.`}</strong> ${escapeHtml(spec.explain)}
        <button type="button" class="lq-retry">Làm lại</button>`;
      result.hidden = false;
      const reveal = () => {
        if (upto >= spec.candles.length - 1) return;
        upto += 1;
        render();
        timer = window.setTimeout(reveal, 140);
      };
      reveal();
      refreshHeaderStatus();
    }
    buttons.forEach((b) => b.addEventListener('click', () => answer(b.dataset.answer)));
    result.addEventListener('click', (event) => {
      if (!event.target.closest('.lq-retry')) return;
      window.clearTimeout(timer);
      answered = false;
      upto = spec.stopAt;
      result.hidden = true;
      buttons.forEach((b) => { b.disabled = false; b.classList.remove('right', 'wrong'); });
      render();
    });
    const resize = () => render();
    window.addEventListener('resize', resize);
    render();
    return {
      destroy() {
        window.clearTimeout(timer);
        window.removeEventListener('resize', resize);
      },
      redraw: render,
    };
  }

  // ------------------------------------------------------------------- views
  const panel = () => $('#learnPanel');

  function teardown() {
    state.player?.destroy();
    state.quiz?.destroy();
    state.player = null;
    state.quiz = null;
    speech.stop();
  }

  function renderList() {
    teardown();
    state.view = 'list';
    const { course, lessons } = state.data;
    const body = $('.learn-body', panel());
    const open = lessons.filter((l) => !l.locked);
    const limited = open.length < lessons.length;
    const next = open.find((l) => lessonStatus(l).key !== 'done') || open[0];
    const doneCount = lessons.filter((l) => lessonStatus(l).key === 'done').length;
    $('.learn-title', panel()).textContent = 'Tài liệu học';
    $('.learn-sub', panel()).textContent = `${lessons.length} bài · ${doneCount} xong`;
    $('[data-learn="back"]', panel()).hidden = true;
    body.innerHTML = `
      <p class="learn-kicker">TÀI LIỆU HỌC · ${lessons.length} BÀI</p>
      <h2 class="learn-h2">${escapeHtml(course.title)}</h2>
      <p class="learn-lead">${escapeHtml(course.subtitle)}</p>
      ${limited ? `<div class="learn-free"><span>Bạn đang học miễn phí <strong>${open.length}/${lessons.length} bài</strong>. Lên VIP để mở các bài còn lại.</span>
        <button type="button" data-vip-lock>Mở khóa tất cả</button></div>` : ''}
      <button type="button" class="learn-hero" data-open="${lessons.indexOf(next)}">
        <span class="learn-hero-play">▶</span>
        <span class="learn-hero-text">
          <small>${doneCount ? 'HỌC TIẾP' : 'BẮT ĐẦU'} · BÀI ${next.no}</small>
          <strong>${escapeHtml(next.title)}</strong>
          <em>Checklist ${(lessonProgress(next).checks || []).filter(Boolean).length}/${next.checklist.length} · ${next.minutes} phút · có video</em>
        </span>
        <span class="learn-hero-bar"><i style="width:${Math.round(doneCount / open.length * 100)}%"></i></span>
      </button>
      <div class="learn-table" role="list">
        <div class="learn-row learn-row-head"><span>#</span><span>BÀI</span><span>KHUNG</span><span>TIẾN ĐỘ</span></div>
        ${lessons.map((l, n) => {
          const st = lessonStatus(l);
          const part = course.parts?.[l.part];
          const partDone = lessons.filter((x) => x.part === l.part && lessonStatus(x).key === 'done').length;
          const partTotal = lessons.filter((x) => x.part === l.part).length;
          const head = part && (n === 0 || lessons[n - 1].part !== l.part)
            ? `<div class="learn-part"><strong>${escapeHtml(part.title)}</strong><small>${escapeHtml(part.subtitle)}</small><em>${partDone}/${partTotal}</em></div>`
            : '';
          return `${head}<button type="button" class="learn-row${l.locked ? ' locked' : ''}" role="listitem" ${l.locked ? 'data-vip-lock' : `data-open="${n}"`}>
            <span class="learn-no">${String(l.no).padStart(2, '0')}</span>
            <span class="learn-name"><strong>${escapeHtml(l.title)}</strong><small>${escapeHtml(l.subtitle)}</small></span>
            <span class="learn-frames">${escapeHtml(l.frames)}</span>
            <span class="learn-status ${st.key}">${limited && st.key === 'new' ? 'Miễn phí' : st.label}</span>
          </button>`;
        }).join('')}
      </div>
      <p class="learn-disclaimer">${escapeHtml(course.disclaimer)}</p>`;
    body.scrollTop = 0;
  }

  function youtubeEmbed(url) {
    const match = String(url || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
    return match ? `https://www.youtube-nocookie.com/embed/${match[1]}` : '';
  }

  function navButton(index, text) {
    const lesson = state.data.lessons[index];
    if (!lesson) return '<span></span>';
    return lesson.locked
      ? `<button type="button" data-vip-lock>🔒 ${text(lesson.no)}</button>`
      : `<button type="button" data-open="${index}">${text(lesson.no)}</button>`;
  }

  function renderLesson(index) {
    teardown();
    state.view = 'lesson';
    state.lessonIndex = index;
    const lessons = state.data.lessons;
    const lesson = lessons[index];
    const prog = lessonProgress(lesson);
    const body = $('.learn-body', panel());
    $('.learn-title', panel()).textContent = `Bài ${lesson.no} · ${lesson.title}`;
    $('[data-learn="back"]', panel()).hidden = false;
    const yt = youtubeEmbed(lesson.videoUrl);
    body.innerHTML = `
      <p class="learn-kicker">BÀI ${lesson.no} · ${escapeHtml(lesson.frames)} · ${lesson.minutes} PHÚT</p>
      <h2 class="learn-h2">${escapeHtml(lesson.title)}</h2>
      <p class="learn-lead">${escapeHtml(lesson.subtitle)}</p>

      <section class="learn-video">
        <div class="lv-head"><strong>XAUUSD · ${escapeHtml(lesson.video.frame)}</strong>
          ${lesson.video.ema.map((p, n) => `<span class="lv-ema" style="color:${COLORS.ema[n]}">EMA ${p}</span>`).join('')}
          <span class="lv-tag">Video minh họa</span></div>
        <div class="lv-stage"><canvas></canvas></div>
        <div class="lv-caption"><span class="lv-step"></span><span class="lv-text"></span></div>
        <div class="lv-controls">
          <button type="button" data-lv="play" aria-label="Phát">▶</button>
          <div class="lv-track"><div class="lv-fill"></div></div>
          <span class="lv-count">0/0</span>
          <button type="button" data-lv="speed" aria-label="Tốc độ">1x</button>
          <button type="button" data-lv="voice" aria-label="Đọc lời giảng">🔊</button>
          <button type="button" data-lv="full" aria-label="Toàn màn hình" title="Toàn màn hình">⛶</button>
        </div>
      </section>
      ${yt ? `<section class="learn-card"><h3>Video bài giảng</h3><div class="learn-yt"><iframe src="${yt}" title="Video bài ${lesson.no}" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div></section>` : ''}

      <section class="learn-card">
        <h3>Tóm tắt nhanh</h3>
        <ul class="learn-summary">${lesson.summary.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
      </section>

      ${lesson.sections.map((s) => `<section class="learn-card"><h3>${escapeHtml(s.heading)}</h3>${s.body.map((t) => `<p>${escapeHtml(t)}</p>`).join('')}</section>`).join('')}

      <section class="learn-card learn-mistakes">
        <h3>Lỗi hay gặp</h3>
        <ul>${lesson.mistakes.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
      </section>

      <section class="learn-card">
        <h3>Checklist trước khi vào lệnh <small class="learn-check-count"></small></h3>
        <div class="learn-checklist">${lesson.checklist.map((c, n) => `
          <label><input type="checkbox" data-check="${n}" ${prog.checks?.[n] ? 'checked' : ''}><span>${escapeHtml(c)}</span></label>`).join('')}</div>
      </section>

      <section class="learn-card learn-quiz">
        <h3>${lesson.quiz.options ? 'Câu hỏi thực hành' : 'Thử đoán một lệnh <small>chart dừng ngay cây tín hiệu</small>'}</h3>
        <p class="lq-question">${escapeHtml(lesson.quiz.question)}</p>
        <div class="lq-stage"><canvas></canvas></div>
        <div class="lq-actions${lesson.quiz.options ? ' lq-options' : ''}">
          ${quizOptions(lesson.quiz).map((o) => `<button type="button" data-answer="${escapeHtml(o.id)}" class="${escapeHtml(o.id)}">${escapeHtml(o.label)}</button>`).join('')}
        </div>
        <div class="lq-result" hidden></div>
      </section>

      <nav class="learn-nav">
        ${navButton(index - 1, (no) => `← Bài ${no}`)}
        <button type="button" data-learn="list">Danh sách bài</button>
        ${navButton(index + 1, (no) => `Bài ${no} →`)}
      </nav>`;
    body.scrollTop = 0;

    const checks = [...body.querySelectorAll('[data-check]')];
    const syncCount = () => {
      const n = checks.filter((c) => c.checked).length;
      $('.learn-check-count', body).textContent = `${n}/${checks.length}`;
    };
    checks.forEach((c) => c.addEventListener('change', () => {
      updateLessonProgress(lesson, { checks: checks.map((x) => x.checked) });
      syncCount();
      refreshHeaderStatus();
    }));
    syncCount();

    const player = createPlayer($('.learn-video', body), lesson.video, lesson, () => {
      updateLessonProgress(lesson, { watched: true });
      refreshHeaderStatus();
    });
    state.player = player;
    state.quiz = createQuiz($('.learn-quiz', body), lesson.quiz, lesson);
    refreshHeaderStatus();
    // Autoplay: opening a lesson starts its video (the click that opened the
    // lesson also lets the browser speak the narration).
    window.setTimeout(() => {
      if (state.player === player) player.play();
    }, 500);
  }

  function refreshHeaderStatus() {
    if (!state.data) return;
    const lessons = state.data.lessons;
    const done = lessons.filter((l) => lessonStatus(l).key === 'done').length;
    if (state.view === 'lesson') {
      const st = lessonStatus(lessons[state.lessonIndex]);
      $('.learn-sub', panel()).textContent = st.label;
    } else {
      $('.learn-sub', panel()).textContent = `${lessons.length} bài · ${done} xong`;
    }
  }

  async function fetchLessons() {
    if (state.data) return state.data;
    if (!state.loading) {
      state.loading = window.fetch('/api/learn/lessons', { cache: 'no-store' })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `Không tải được bài học (${res.status}).`);
          state.data = data;
          return data;
        })
        .finally(() => { state.loading = null; });
    }
    return state.loading;
  }

  async function open() {
    const el = panel();
    if (!el) return;
    el.hidden = false;
    document.body.classList.add('learn-open');
    const body = $('.learn-body', el);
    if (!state.data) body.innerHTML = '<p class="learn-loading">Đang tải bài học…</p>';
    try {
      await fetchLessons();
      if (state.view === 'lesson') renderLesson(state.lessonIndex);
      else renderList();
    } catch (error) {
      body.innerHTML = `<p class="learn-error">${escapeHtml(error.message)}</p>`;
    }
  }

  function close() {
    teardown();
    const el = panel();
    if (el) el.hidden = true;
    document.body.classList.remove('learn-open');
  }

  function setUser(user) {
    const changed = (user?.id || '') !== (state.user?.id || '')
      || Boolean(user?.courseAccess) !== Boolean(state.user?.courseAccess);
    state.user = user || null;
    const allowed = Boolean(user);
    document.querySelectorAll('[data-learn-open]').forEach((b) => { b.hidden = !allowed; });
    if (changed || !allowed) {
      state.data = null;
      state.view = 'list';
      if (!allowed) close();
      else if (panel() && !panel().hidden) open();
    }
  }

  function init() {
    const el = panel();
    if (!el) return;
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-learn-open]')) {
        event.preventDefault();
        open();
      }
    });
    el.addEventListener('click', (event) => {
      const opener = event.target.closest('[data-open]');
      if (opener) {
        renderLesson(Number(opener.dataset.open));
        return;
      }
      if (event.target.closest('[data-learn="list"], [data-learn="back"]')) {
        renderList();
        return;
      }
      if (event.target.closest('[data-learn="close"]')) close();
    });
    document.addEventListener('keydown', (event) => {
      // The VIP dialog sits on top: Escape closes that one first.
      const dialog = $('#vipModal');
      if (dialog && !dialog.classList.contains('hidden')) return;
      if (event.key === 'Escape' && !el.hidden) close();
    }, true);
  }

  window.CraziiLearn = { open, close, setUser };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  // app.js may have restored the session before this file loaded.
  try {
    // eslint-disable-next-line no-undef
    if (typeof authState !== 'undefined' && authState?.sessionId) setUser(authState.user);
  } catch (error) {
    // No session yet.
  }
})();
