// TradingView-style last price: a dotted line across the chart at the latest
// close, and a label on the price scale showing the price with the time left
// until the current candle closes underneath it. Green when the last candle is
// up, red when it is down.
(function () {
  'use strict';

  const LABEL_FONT = '600 12px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
  const TIMER_FONT = '500 11px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
  const LINE_HEIGHT = 15;
  const PAD_Y = 2;

  function formatCountdown(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (days > 0) return `${days}d ${pad(hours)}h`;
    if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
    return `${pad(minutes)}:${pad(secs)}`;
  }

  function attach({ chart, series, getStepSeconds, getBarEnd, upColor, downColor }) {
    function lastBar() {
      const bars = typeof series.data === 'function' ? series.data() : [];
      for (let i = bars.length - 1; i >= 0; i -= 1) {
        if (Number.isFinite(bars[i]?.close)) return bars[i];
      }
      return null;
    }

    // Seconds until the current candle closes, or null when the feed is idle
    // (weekend, market closed): TradingView shows no timer then either.
    function secondsLeft(bar) {
      const step = Number(getStepSeconds?.()) || 0;
      if (!step || !Number.isFinite(bar?.time)) return null;
      const now = Date.now() / 1000;
      let end = getBarEnd ? getBarEnd(bar.time) : bar.time + step;
      if (end > now) return end - now;
      // Live ticks can lag a candle behind; keep counting the period we are in,
      // in step with the feed's own candle boundaries.
      if (step < 86400 && now - end < Math.max(step * 2, 600)) {
        while (end <= now) end += step;
        return end - now;
      }
      return null;
    }

    function current() {
      const bar = lastBar();
      if (!bar) return null;
      const y = series.priceToCoordinate(bar.close);
      if (y === null) return null;
      const color = bar.close >= bar.open ? upColor : downColor;
      const left = secondsLeft(bar);
      return {
        y,
        color,
        price: series.priceFormatter().format(bar.close),
        timer: left === null ? '' : formatCountdown(left),
      };
    }

    const lineView = {
      zOrder: () => 'top',
      renderer: () => ({
        draw(target) {
          if (!layer.visible) return;
          const info = current();
          if (!info) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            const y = Math.round(info.y) + 0.5;
            ctx.save();
            ctx.strokeStyle = info.color;
            ctx.lineWidth = 1;
            ctx.setLineDash([1, 3]);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(mediaSize.width, y);
            ctx.stroke();
            ctx.restore();
          });
        },
      }),
    };

    const axisView = {
      zOrder: () => 'top',
      renderer: () => ({
        draw(target) {
          if (!layer.visible) return;
          const info = current();
          if (!info) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            const lines = info.timer ? 2 : 1;
            const height = lines * LINE_HEIGHT + PAD_Y * 2;
            // The price sits on the line, the timer hangs below it.
            const top = Math.round(info.y - LINE_HEIGHT / 2 - PAD_Y);
            ctx.save();
            ctx.fillStyle = info.color;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(0, top, mediaSize.width, height, 2);
            else ctx.rect(0, top, mediaSize.width, height);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            const x = 6;
            ctx.font = LABEL_FONT;
            ctx.fillText(info.price, x, top + PAD_Y + LINE_HEIGHT / 2 + 0.5);
            if (info.timer) {
              ctx.font = TIMER_FONT;
              ctx.fillText(info.timer, x, top + PAD_Y + LINE_HEIGHT * 1.5 + 0.5);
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
      paneViews: () => [lineView],
      priceAxisPaneViews: () => [axisView],
    };
    series.attachPrimitive(primitive);

    // Tick once a second so the timer runs even without new prices.
    const timer = window.setInterval(() => {
      if (!document.hidden) requestUpdate();
    }, 1000);

    const layer = {
      visible: true,
      setVisible(visible) {
        layer.visible = Boolean(visible);
        requestUpdate();
      },
      destroy() {
        window.clearInterval(timer);
        try {
          series.detachPrimitive(primitive);
        } catch (error) {
          // Chart already removed.
        }
      },
    };
    return layer;
  }

  window.CraziiPriceCountdown = { attach };
})();
