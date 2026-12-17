// TradingView-style high / low labels: the highest high and lowest low of the
// candles currently on screen, each tagged with its price and a short leader line.
(function () {
  'use strict';

  const COLOR = '#b2b5be';

  function decimalsOf(text) {
    const match = String(text).match(/\.(\d+)/);
    return match ? match[1].length : 0;
  }

  function attach({ chart, series, formatPrice }) {
    const format = (value) => {
      const decimals = decimalsOf(formatPrice ? formatPrice(value) : value.toFixed(2));
      return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    };

    function findExtremes() {
      const range = chart.timeScale().getVisibleLogicalRange();
      const bars = typeof series.data === 'function' ? series.data() : [];
      if (!range || !bars.length) return null;
      const from = Math.max(0, Math.ceil(range.from));
      const to = Math.min(bars.length - 1, Math.floor(range.to));
      let high = null;
      let low = null;
      for (let i = from; i <= to; i += 1) {
        const bar = bars[i];
        if (!Number.isFinite(bar?.high) || !Number.isFinite(bar?.low)) continue;
        if (!high || bar.high > high.price) high = { index: i, price: bar.high };
        if (!low || bar.low < low.price) low = { index: i, price: bar.low };
      }
      return high && low ? { high, low } : null;
    }

    function drawLabel(ctx, mediaSize, point, isHigh) {
      const x = chart.timeScale().logicalToCoordinate(point.index);
      const y = series.priceToCoordinate(point.price);
      if (x === null || y === null) return;
      const text = format(point.price);
      ctx.font = '500 11px Inter, Arial, sans-serif';
      const textWidth = ctx.measureText(text).width;
      // Leader: a short tick off the wick tip, then a horizontal run to the text.
      const toLeft = x + 22 + textWidth > mediaSize.width - 4;
      const dir = toLeft ? -1 : 1;
      const rise = isHigh ? -6 : 6;
      const tipY = Math.round(y) + 0.5;
      const elbowX = x + dir * 3;
      const endX = elbowX + dir * 8;
      ctx.strokeStyle = COLOR;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, tipY);
      ctx.lineTo(elbowX, tipY + rise);
      ctx.lineTo(endX, tipY + rise);
      ctx.stroke();
      ctx.fillStyle = COLOR;
      ctx.textBaseline = 'middle';
      ctx.textAlign = toLeft ? 'right' : 'left';
      ctx.fillText(text, endX + dir * 3, tipY + rise);
    }

    const view = {
      zOrder: () => 'top',
      renderer: () => ({
        draw(target) {
          if (!layer.visible) return;
          const extremes = findExtremes();
          if (!extremes) return;
          target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            ctx.save();
            drawLabel(ctx, mediaSize, extremes.high, true);
            if (extremes.low.index !== extremes.high.index || extremes.low.price !== extremes.high.price) {
              drawLabel(ctx, mediaSize, extremes.low, false);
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
      paneViews: () => [view],
    };
    series.attachPrimitive(primitive);

    const layer = {
      visible: true,
      setVisible(visible) {
        layer.visible = Boolean(visible);
        requestUpdate();
      },
      destroy() {
        try {
          series.detachPrimitive(primitive);
        } catch (error) {
          // Chart already removed.
        }
      },
    };
    return layer;
  }

  window.CraziiPriceExtremes = { attach };
})();
