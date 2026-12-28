// Price alerts (VIP): set a price, get a push notification on the phone when
// the live quote reaches it. The server watches the price (see
// handlePriceAlertsApi in server.js), so it works with the site closed.
// Uses app.js globals: authState, authPost, isVipUser, chart, candleSeries,
// currentCandles, el, enableLockScreenPush, pushBlocker.
(function () {
  'use strict';

  const button = document.querySelector('#priceAlertButton');
  const panel = document.querySelector('#priceAlertPanel');
  if (!button || !panel) return;

  const form = panel.querySelector('#priceAlertForm');
  const priceInput = panel.querySelector('#priceAlertPrice');
  const noteInput = panel.querySelector('#priceAlertNote');
  const list = panel.querySelector('#priceAlertList');
  const errorBox = panel.querySelector('#priceAlertError');
  const symbolLabel = panel.querySelector('#priceAlertSymbol');
  const pushBox = panel.querySelector('#priceAlertPush');

  let alerts = [];
  let lines = [];
  let linesSeries = null;
  let refreshTimer = null;
  let audio = null;
  let lastTickPrice = null;

  // --- beep ---------------------------------------------------------------------
  // Browsers only allow sound after the user has touched the page, so the audio
  // context is created on the first tap and reused.
  function unlockAudio() {
    if (audio) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio = new Context();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((type) => {
    window.addEventListener(type, unlockAudio, { once: true, passive: true, capture: true });
  });

  function beep() {
    if (!audio) return;
    if (audio.state === 'suspended') audio.resume();
    const start = audio.currentTime + 0.02;
    [0, 0.22].forEach((offset) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1320;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, start + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.16);
      osc.connect(gain).connect(audio.destination);
      osc.start(start + offset);
      osc.stop(start + offset + 0.18);
    });
    if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
  }

  // Each live tick: an alert on this symbol that the price has reached beeps at
  // once; the server sends the phone notification on its own.
  function onPrice(price) {
    if (!Number.isFinite(price) || !alerts.length) return;
    const previous = lastTickPrice;
    lastTickPrice = price;
    let hit = false;
    for (const alert of alerts) {
      if (alert.symbol !== symbol() || alert.beeped) continue;
      const reached = alert.direction === 'above' ? price >= alert.price : price <= alert.price;
      if (!reached || previous === null) continue;
      alert.beeped = true;
      hit = true;
    }
    if (!hit) return;
    beep();
    if (el.status) el.status.textContent = '⏰ Giá đã chạm mức cảnh báo.';
    window.setTimeout(refresh, 1500);
  }

  const symbol = () => String(el.symbol?.value || 'XAUUSD').trim().toUpperCase();
  const lastPrice = () => Number(currentCandles?.at?.(-1)?.close);
  const digits = (value) => (Math.abs(value) >= 100 ? 2 : 5);
  const fmt = (value) => Number(value).toFixed(digits(value));

  function setError(message = '') {
    errorBox.textContent = message;
  }

  // --- lines on the chart ----------------------------------------------------
  function clearLines() {
    if (linesSeries) {
      for (const line of lines) {
        try {
          linesSeries.removePriceLine(line);
        } catch (error) {
          // the series was replaced by a new chart; nothing to remove
        }
      }
    }
    lines = [];
    linesSeries = null;
  }

  function drawLines() {
    clearLines();
    if (typeof candleSeries === 'undefined' || !candleSeries || !isVipUser()) return;
    linesSeries = candleSeries;
    for (const alert of alerts) {
      if (alert.symbol !== symbol()) continue;
      lines.push(candleSeries.createPriceLine({
        price: alert.price,
        color: '#f0b90b',
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true,
        title: `⏰ ${alert.note || 'Cảnh báo'}`,
      }));
    }
  }

  // --- list -------------------------------------------------------------------
  function renderList() {
    list.replaceChildren();
    symbolLabel.textContent = symbol();
    if (!alerts.length) {
      const empty = document.createElement('li');
      empty.className = 'price-alert-empty';
      empty.textContent = 'Chưa có cảnh báo nào.';
      list.append(empty);
      return;
    }
    for (const alert of alerts) {
      const item = document.createElement('li');
      const arrow = alert.direction === 'above' ? '▲' : '▼';
      item.innerHTML = `
        <span class="pa-dir ${alert.direction}">${arrow}</span>
        <span class="pa-main"><strong></strong><small></small></span>
        <button type="button" class="pa-remove" aria-label="Xóa cảnh báo">&times;</button>`;
      item.querySelector('strong').textContent = `${alert.symbol} ${fmt(alert.price)}`;
      item.querySelector('small').textContent = alert.note
        || (alert.direction === 'above' ? 'Báo khi giá lên tới mức này' : 'Báo khi giá xuống tới mức này');
      item.querySelector('.pa-remove').addEventListener('click', () => removeAlert(alert.id));
      list.append(item);
    }
  }

  function apply(data) {
    const previousAlerts = alerts;
    const before = new Set(alerts.map((alert) => alert.id));
    alerts = Array.isArray(data?.alerts) ? data.alerts : [];
    // An alert that vanished without being deleted here has fired.
    const now = new Set(alerts.map((alert) => alert.id));
    const fired = [...before].filter((id) => !now.has(id) && !removing.has(id));
    const beeped = new Set(previousAlerts.filter((alert) => alert.beeped).map((alert) => alert.id));
    if (fired.length && !fired.every((id) => beeped.has(id))) beep();
    if (fired.length && el.status) el.status.textContent = '⏰ Cảnh báo giá đã kích hoạt, kiểm tra thông báo trên điện thoại.';
    for (const alert of alerts) if (beeped.has(alert.id)) alert.beeped = true;
    removing.clear();
    renderList();
    drawLines();
  }

  const removing = new Set();

  async function refresh() {
    if (!authState?.sessionId || !isVipUser()) {
      alerts = [];
      clearLines();
      return;
    }
    try {
      apply(await authPost('/api/alerts/list', { sessionId: authState.sessionId }));
    } catch (error) {
      console.warn('Price alerts refresh failed:', error.message);
    }
  }

  async function removeAlert(id) {
    removing.add(id);
    try {
      apply(await authPost('/api/alerts/delete', { sessionId: authState.sessionId, id }));
    } catch (error) {
      setError(error.message);
    }
  }

  // --- push status --------------------------------------------------------------
  async function renderPushStatus() {
    pushBox.replaceChildren();
    let enabled = false;
    try {
      const registration = await navigator.serviceWorker?.getRegistration?.();
      enabled = Boolean(await registration?.pushManager?.getSubscription())
        && window.Notification?.permission === 'granted';
    } catch (error) {
      enabled = false;
    }
    if (enabled) {
      pushBox.className = 'price-alert-push on';
      pushBox.textContent = '🔔 Thiết bị này đã bật thông báo.';
      return;
    }
    pushBox.className = 'price-alert-push';
    const text = document.createElement('span');
    text.textContent = pushBlocker() || 'Thiết bị này chưa bật thông báo, cảnh báo sẽ không hiện trên màn hình.';
    const enable = document.createElement('button');
    enable.type = 'button';
    enable.textContent = 'Bật thông báo';
    enable.addEventListener('click', async () => {
      await enableLockScreenPush();
      renderPushStatus();
    });
    pushBox.append(text, enable);
  }

  // --- panel ------------------------------------------------------------------
  function open() {
    if (!isVipUser()) return;
    setError('');
    const price = lastPrice();
    if (Number.isFinite(price) && !priceInput.value) priceInput.value = price.toFixed(digits(price));
    panel.classList.remove('hidden');
    button.setAttribute('aria-expanded', 'true');
    renderList();
    renderPushStatus();
    refresh();
  }

  function close() {
    panel.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
  }

  button.addEventListener('click', () => {
    if (panel.classList.contains('hidden')) open();
    else close();
  });
  panel.querySelector('[data-alert-close]')?.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setError('');
    const price = Number(String(priceInput.value).replace(',', '.'));
    if (!Number.isFinite(price) || price <= 0) {
      setError('Nhập mức giá hợp lệ.');
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      apply(await authPost('/api/alerts/create', {
        sessionId: authState.sessionId,
        symbol: symbol(),
        price,
        currentPrice: lastPrice(),
        note: noteInput.value,
      }));
      noteInput.value = '';
      priceInput.value = '';
    } catch (error) {
      setError(error.message);
    } finally {
      submit.disabled = false;
    }
  });

  // While the panel is open, a click on the chart picks that price.
  document.querySelector('#chart')?.addEventListener('click', (event) => {
    if (panel.classList.contains('hidden') || typeof candleSeries === 'undefined' || !candleSeries) return;
    const host = event.currentTarget.getBoundingClientRect();
    const price = candleSeries.coordinateToPrice(event.clientY - host.top);
    if (!Number.isFinite(price)) return;
    priceInput.value = price.toFixed(digits(price));
    priceInput.focus();
  });

  function start() {
    window.clearInterval(refreshTimer);
    refresh();
    refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30000);
  }

  window.CraziiAlerts = {
    onPrice,
    beep,
    redraw: drawLines,
    refresh,
    start,
    close,
  };
  start();
})();
