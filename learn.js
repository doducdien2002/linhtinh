// Learning area ("Học"): lesson list, lesson pages with an animated chart
// video, checklist, and a "guess the trade" quiz. Lessons come from
// /api/learn/lessons, which only answers accounts granted the course.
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
  // Draws candles [from, upto] of a spec on a canvas, with EMAs and marks.
  function drawChart(canvas, spec, upto, marks = []) {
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

    const candles = spec.candles;
    const from = Math.max(0, (spec.warmup || 0) - (spec.ema?.length ? 24 : 0));
    const last = candles.length - 1;
    const axisW = 52;
    const plotW = width - axisW - 8;
    const top = 14;
    const axisBottom = height - 24;
    // Volume pane: a strip under the candles when the spec has volume.
    const volume = Array.isArray(spec.volume) && spec.volume.length === candles.length ? spec.volume : null;
    const volH = volume ? Math.max(28, Math.round((axisBottom - top) * 0.2)) : 0;
    const bottom = axisBottom - (volume ? volH + 8 : 0);

    let lo = Infinity;
    let hi = -Infinity;
    for (let i = from; i <= last; i += 1) {
      lo = Math.min(lo, candles[i][2]);
      hi = Math.max(hi, candles[i][1]);
    }
    const emaLines = (spec.ema || []).map((period) => ema(candles.map((c) => c[3]), period));
    for (const values of emaLines) {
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
    lo -= pad;
    hi += pad;
    const y = (p) => top + (hi - p) / (hi - lo) * (bottom - top);
    const slot = plotW / (last - from + 2);
    const x = (i) => 8 + (i - from + 0.5) * slot;
    const bodyW = Math.max(1.5, Math.min(12, slot * 0.62));

    // Grid + price axis.
    ctx.font = '11px Inter, Arial, sans-serif';
    ctx.textBaseline = 'middle';
    const stepP = niceStep((hi - lo) / 5);
    for (let p = Math.ceil(lo / stepP) * stepP; p <= hi; p += stepP) {
      const yy = Math.round(y(p)) + 0.5;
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
      ctx.beginPath();
      ctx.moveTo(0, vy0 - volH - 4 + 0.5);
      ctx.lineTo(width - axisW, vy0 - volH - 4 + 0.5);
      ctx.stroke();
      ctx.fillStyle = '#787b86';
      ctx.textAlign = 'left';
      ctx.font = '10px Inter, Arial, sans-serif';
      ctx.fillText('Vol', width - axisW + 6, vy0 - volH / 2);
      const volMarks = marks.filter((m) => m.type === 'vol');
      for (let i = from; i <= upto && i <= last; i += 1) {
        const [o, , , c] = candles[i];
        const hgt = Math.max(1, (volume[i] / vmax) * volH);
        ctx.globalAlpha = volMarks.some((m) => m.i === i) ? 0.95 : 0.45;
        ctx.fillStyle = c >= o ? COLORS.up : COLORS.down;
        ctx.fillRect(Math.round(x(i)) + 0.5 - bodyW / 2, vy0 - hgt, bodyW, hgt);
      }
      ctx.globalAlpha = 1;
      for (const m of volMarks) {
        if (m.i > upto) continue;
        const hgt = Math.max(1, (volume[m.i] / vmax) * volH);
        ctx.strokeStyle = m.color || '#f0b90b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(Math.round(x(m.i)) - bodyW / 2 - 2, vy0 - hgt - 2, bodyW + 4, hgt + 2);
        if (m.label) label(ctx, m.label, x(m.i), vy0 - hgt - 10, m.color || '#f0b90b', 'center');
      }
      ctx.font = '11px Inter, Arial, sans-serif';
    }

    // Zones under the candles.
    for (const m of marks) if (m.type === 'zone') drawZone(ctx, m, x, y, upto, slot, width - axisW);

    // EMAs.
    if (emaLines.length) {
      emaLines.forEach((values, n) => {
        ctx.strokeStyle = COLORS.ema[n % COLORS.ema.length];
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = from; i <= upto; i += 1) {
          if (i === from) ctx.moveTo(x(i), y(values[i]));
          else ctx.lineTo(x(i), y(values[i]));
        }
        ctx.stroke();
      });
    }

    // Candles.
    for (let i = from; i <= upto && i <= last; i += 1) {
      const [o, h, l, c] = candles[i];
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
    for (const m of marks) {
      if (m.type === 'hline') drawHLine(ctx, m, x, y, width - axisW, axisW, width);
      if (m.type === 'dot') drawDot(ctx, m, x, y);
      if (m.type === 'arrow') drawArrow(ctx, m, x, y);
      if (m.type === 'box') drawBox(ctx, m, x, y, candles, slot);
      if (m.type === 'line') drawLine(ctx, m, x, y);
    }

    // Last price tag.
    if (upto >= from) {
      const c = candles[Math.min(upto, last)];
      const yy = y(c[3]);
      ctx.fillStyle = c[3] >= c[0] ? COLORS.up : COLORS.down;
      ctx.fillRect(width - axisW, yy - 9, axisW, 18);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.font = '600 11px Inter, Arial, sans-serif';
      ctx.fillText(c[3].toFixed(2), width - axisW + 4, yy);
    }
    return { x, y };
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

  function label(ctx, text, px, py, color, align = 'left', base = 'middle') {
    if (!text) return;
    ctx.font = '600 11px Inter, Arial, sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = base;
    const w = ctx.measureText(text).width;
    const bx = align === 'left' ? px : align === 'right' ? px - w : px - w / 2;
    const by = base === 'bottom' ? py - 14 : base === 'top' ? py : py - 7;
    ctx.fillStyle = 'rgba(19, 23, 34, 0.82)';
    ctx.fillRect(bx - 3, by - 1, w + 6, 16);
    ctx.fillStyle = color;
    ctx.fillText(text, px, py + (base === 'middle' ? 1 : 0));
  }

  function drawZone(ctx, m, x, y, upto, slot, right) {
    const x0 = x(m.start) - slot / 2;
    const x1 = m.end != null ? x(m.end) + slot / 2 : Math.max(x0 + slot, Math.min(right - 2, x(upto) + slot * 3));
    const y0 = y(m.top);
    const y1 = y(m.bottom);
    ctx.fillStyle = withAlpha(m.color, 0.18);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = withAlpha(m.color, 0.6);
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0);
    label(ctx, m.label, x1 - 4, y0 + 8, m.color, 'right');
  }

  function drawHLine(ctx, m, x, y, right, axisW, width) {
    const yy = Math.round(y(m.price)) + 0.5;
    const x0 = m.start != null ? x(m.start) : 0;
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.2;
    ctx.setLineDash(m.dash === false ? [] : [6, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, yy);
    ctx.lineTo(right, yy);
    ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, m.label, x0 + 4, yy - 9, m.color, 'left');
    ctx.fillStyle = m.color;
    ctx.fillRect(right, yy - 8, axisW, 16);
    ctx.fillStyle = '#131722';
    ctx.font = '600 10px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(m.price.toFixed(2), right + 4, yy + 1);
  }

  function drawDot(ctx, m, x, y) {
    const px = x(m.i);
    const py = y(m.price);
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, m.label, px, m.pos === 'below' ? py + 8 : py - 8, m.color, 'center', m.pos === 'below' ? 'top' : 'bottom');
  }

  function drawArrow(ctx, m, x, y) {
    const px = x(m.i);
    const up = m.dir === 'up';
    const py = y(m.price) + (up ? 10 : -10);
    const len = 18;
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
    label(ctx, m.label, px, py + (up ? len + 4 : -len - 4), m.color, 'center', up ? 'top' : 'bottom');
  }

  function drawBox(ctx, m, x, y, candles, slot) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = m.from; i <= m.to; i += 1) {
      lo = Math.min(lo, candles[i][2]);
      hi = Math.max(hi, candles[i][1]);
    }
    const x0 = x(m.from) - slot * 0.7;
    const x1 = x(m.to) + slot * 0.7;
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(x0, y(hi) - 4, x1 - x0, y(lo) - y(hi) + 8);
    ctx.setLineDash([]);
    label(ctx, m.label, (x0 + x1) / 2, y(hi) - 8, m.color, 'center', 'bottom');
  }

  function drawLine(ctx, m, x, y) {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    m.points.forEach(([i, p], n) => (n ? ctx.lineTo(x(i), y(p)) : ctx.moveTo(x(i), y(p))));
    ctx.stroke();
    const [li, lp] = m.points.at(-1);
    label(ctx, m.label, x(li) + 6, y(lp), m.color, 'left');
  }

  // ---------------------------------------------------------------- narration
  const speech = {
    supported: 'speechSynthesis' in window,
    voice: null,
    pickVoice() {
      if (!this.supported) return null;
      const voices = window.speechSynthesis.getVoices();
      this.voice = voices.find((v) => /^vi/i.test(v.lang)) || null;
      return this.voice;
    },
    say(text, onEnd) {
      if (!this.supported) return false;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'vi-VN';
      if (this.voice || this.pickVoice()) u.voice = this.voice;
      u.rate = 1.05;
      u.onend = onEnd;
      u.onerror = onEnd;
      window.speechSynthesis.speak(u);
      return true;
    },
    stop() {
      if (this.supported) window.speechSynthesis.cancel();
    },
  };
  if (speech.supported) window.speechSynthesis.onvoiceschanged = () => speech.pickVoice();

  // ------------------------------------------------------------------ player
  function createPlayer(root, spec, onFinish) {
    const canvas = $('canvas', root);
    const caption = $('.lv-caption', root);
    const playBtn = $('[data-lv="play"]', root);
    const bar = $('.lv-progress', root);
    const speedBtn = $('[data-lv="speed"]', root);
    const voiceBtn = $('[data-lv="voice"]', root);
    const steps = spec.steps;
    const first = Math.max(0, (spec.warmup || 0) - 1);
    const p = {
      upto: first,
      stepIndex: -1,
      playing: false,
      speed: 1,
      // Narration is on by default when the device has a Vietnamese voice.
      voice: window.localStorage.getItem('craziiLearn.voice') !== '0',
      timer: null,
      holdUntil: 0,
      waitingSpeech: false,
    };

    bar.innerHTML = steps.map((_, n) => `<button type="button" data-step="${n}" aria-label="Bước ${n + 1}"></button>`).join('');
    const syncVoiceButton = () => { voiceBtn.hidden = !speech.pickVoice(); };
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

    function render() {
      drawChart(canvas, spec, p.upto, marks());
      [...bar.children].forEach((b, n) => {
        b.classList.toggle('done', n < p.stepIndex);
        b.classList.toggle('active', n === p.stepIndex);
      });
      playBtn.textContent = p.playing ? '❚❚' : (p.stepIndex === steps.length - 1 && p.upto >= spec.candles.length - 1 ? '↻' : '▶');
      speedBtn.textContent = `${p.speed}x`;
      voiceBtn.classList.toggle('on', p.voice);
      voiceBtn.title = p.voice ? 'Tắt đọc lời giảng' : 'Bật đọc lời giảng';
    }

    function showStep(n) {
      p.stepIndex = n;
      const s = steps[n];
      caption.textContent = s.text;
      caption.classList.add('show');
      const readMs = Math.max(2600, s.text.length * 55) + (s.hold ? s.hold * 400 : 0);
      p.holdUntil = Date.now() + readMs / p.speed;
      p.waitingSpeech = false;
      if (p.voice && p.playing && speech.voice) {
        p.waitingSpeech = speech.say(s.text, () => { p.waitingSpeech = false; });
        // Some browsers never fire onend: stop waiting after a generous read time.
        const guard = Date.now() + s.text.length * 110 + 2000;
        p.speechGuard = guard;
      }
      render();
    }

    function tick() {
      if (!p.playing) return;
      const next = steps[p.stepIndex + 1];
      if (p.waitingSpeech && Date.now() > (p.speechGuard || 0)) p.waitingSpeech = false;
      if (Date.now() < p.holdUntil || p.waitingSpeech) {
        p.timer = window.setTimeout(tick, 120);
        return;
      }
      if (next && p.upto >= next.at) {
        showStep(p.stepIndex + 1);
        p.timer = window.setTimeout(tick, 120);
        return;
      }
      if (p.upto < spec.candles.length - 1) {
        p.upto += 1;
        render();
        p.timer = window.setTimeout(tick, 150 / p.speed);
        return;
      }
      p.playing = false;
      render();
      onFinish?.();
    }

    function play() {
      if (p.stepIndex === steps.length - 1 && p.upto >= spec.candles.length - 1) {
        p.upto = first;
        p.stepIndex = -1;
        caption.classList.remove('show');
      }
      p.playing = true;
      p.holdUntil = 0;
      window.clearTimeout(p.timer);
      tick();
    }

    function pause() {
      p.playing = false;
      window.clearTimeout(p.timer);
      speech.stop();
      p.waitingSpeech = false;
      render();
    }

    function seek(n) {
      window.clearTimeout(p.timer);
      speech.stop();
      p.upto = steps[n].at;
      showStep(n);
      if (p.playing) p.timer = window.setTimeout(tick, 120);
    }

    playBtn.addEventListener('click', () => (p.playing ? pause() : play()));
    bar.addEventListener('click', (event) => {
      const b = event.target.closest('[data-step]');
      if (b) seek(Number(b.dataset.step));
    });
    speedBtn.addEventListener('click', () => {
      p.speed = p.speed === 1 ? 1.5 : p.speed === 1.5 ? 2 : 1;
      render();
    });
    voiceBtn.addEventListener('click', () => {
      p.voice = !p.voice;
      window.localStorage.setItem('craziiLearn.voice', p.voice ? '1' : '0');
      if (!p.voice) speech.stop();
      render();
    });
    canvas.addEventListener('click', () => (p.playing ? pause() : play()));

    const resize = () => render();
    window.addEventListener('resize', resize);
    render();
    caption.textContent = 'Video đang bắt đầu…';
    caption.classList.add('show');

    // Pause when the tab is hidden, like a real video player.
    const onVisibility = () => { if (document.hidden && p.playing) pause(); };
    document.addEventListener('visibilitychange', onVisibility);

    return {
      play,
      destroy() {
        pause();
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', onVisibility);
      },
      redraw: render,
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
    const next = lessons.find((l) => lessonStatus(l).key !== 'done') || lessons[0];
    const doneCount = lessons.filter((l) => lessonStatus(l).key === 'done').length;
    $('.learn-title', panel()).textContent = 'Tài liệu học';
    $('.learn-sub', panel()).textContent = `${lessons.length} bài · ${doneCount} xong`;
    $('[data-learn="back"]', panel()).hidden = true;
    body.innerHTML = `
      <p class="learn-kicker">TÀI LIỆU HỌC · ${lessons.length} BÀI</p>
      <h2 class="learn-h2">${escapeHtml(course.title)}</h2>
      <p class="learn-lead">${escapeHtml(course.subtitle)}</p>
      <button type="button" class="learn-hero" data-open="${lessons.indexOf(next)}">
        <span class="learn-hero-play">▶</span>
        <span class="learn-hero-text">
          <small>${doneCount ? 'HỌC TIẾP' : 'BẮT ĐẦU'} · BÀI ${next.no}</small>
          <strong>${escapeHtml(next.title)}</strong>
          <em>Checklist ${(lessonProgress(next).checks || []).filter(Boolean).length}/${next.checklist.length} · ${next.minutes} phút · có video</em>
        </span>
        <span class="learn-hero-bar"><i style="width:${Math.round(doneCount / lessons.length * 100)}%"></i></span>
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
          return `${head}<button type="button" class="learn-row" role="listitem" data-open="${n}">
            <span class="learn-no">${String(l.no).padStart(2, '0')}</span>
            <span class="learn-name"><strong>${escapeHtml(l.title)}</strong><small>${escapeHtml(l.subtitle)}</small></span>
            <span class="learn-frames">${escapeHtml(l.frames)}</span>
            <span class="learn-status ${st.key}">${st.label}</span>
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
        <div class="lv-caption"></div>
        <div class="lv-controls">
          <button type="button" data-lv="play" aria-label="Phát / dừng">▶</button>
          <div class="lv-progress"></div>
          <button type="button" data-lv="speed" aria-label="Tốc độ">1x</button>
          <button type="button" data-lv="voice" aria-label="Đọc lời giảng">🔊</button>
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
        ${index > 0 ? `<button type="button" data-open="${index - 1}">← Bài ${lessons[index - 1].no}</button>` : '<span></span>'}
        <button type="button" data-learn="list">Danh sách bài</button>
        ${index < lessons.length - 1 ? `<button type="button" data-open="${index + 1}">Bài ${lessons[index + 1].no} →</button>` : '<span></span>'}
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

    const player = createPlayer($('.learn-video', body), lesson.video, () => {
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
    const changed = (user?.id || '') !== (state.user?.id || '');
    state.user = user || null;
    const allowed = Boolean(user?.courseAccess);
    document.querySelectorAll('[data-learn-open]').forEach((b) => { b.hidden = !allowed; });
    if (changed || !allowed) {
      state.data = null;
      state.view = 'list';
      if (!allowed) close();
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
      if (event.key === 'Escape' && !el.hidden) close();
    });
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
