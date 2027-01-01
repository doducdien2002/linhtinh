// "ID MT5 không hợp lệ": the dialog for an account an admin locked, and for a
// new one that has not given its MT5 ID yet. A valid ID opens the account at
// once (mt5-access.js on the server).
// app.js calls openMt5Gate() with the id of the session that was ended; it is
// kept, so a reload shows the dialog again.
// Uses app.js globals: authPost, enterApp, openLogin, MT5_GATE_KEY.
(function () {
  'use strict';

  const dialog = document.querySelector('#mt5Gate');
  if (!dialog) return;
  const part = (name) => dialog.querySelector(`[data-gate="${name}"]`);
  const form = part('form');
  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const answer = part('answer');

  let sessionId = '';
  let opened = null; // what the server sent when the ID was accepted

  const call = (payload = {}) => authPost('/api/auth/mt5', { sessionId, ...payload });

  function tell(text, isError = false) {
    answer.textContent = text;
    form.classList.toggle('bad', isError);
    input.setAttribute('aria-invalid', String(isError));
  }

  function leave() {
    sessionId = '';
    window.localStorage.removeItem(MT5_GATE_KEY);
    part('video').replaceChildren(); // stops it
    dialog.close();
  }

  function showVideo(videoId) {
    const holder = part('video');
    holder.hidden = !videoId;
    if (!videoId || holder.dataset.id === videoId && holder.firstChild) return;
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&playsinline=1`;
    frame.title = 'Video hướng dẫn đăng ký';
    frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    // YouTube refuses to play without knowing which site it is on.
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    holder.dataset.id = videoId;
    holder.replaceChildren(frame);
  }

  async function load() {
    const asked = sessionId;
    try {
      const { state, username, videoId } = await call();
      if (asked !== sessionId) return;
      if (state === 'open') {
        leave();
        openLogin('Tài khoản đã được mở. Đăng nhập lại để vào.');
        return;
      }
      part('title').textContent = state === 'new' ? 'Nhập ID MT5 để sử dụng' : 'ID MT5 không hợp lệ';
      part('name').textContent = `Tài khoản ${username}`;
      showVideo(videoId);
      if (!dialog.open) dialog.showModal();
    } catch (error) {
      if (asked !== sessionId) return;
      if (error.status === 401) leave(); // too long ago: signing in shows it again
      else if (!dialog.open) dialog.showModal();
    }
  }

  window.openMt5Gate = (id) => {
    sessionId = id;
    opened = null;
    window.localStorage.setItem(MT5_GATE_KEY, id);
    input.value = '';
    tell('');
    part('ask').hidden = false;
    part('done').hidden = true;
    load();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    if (!input.value.trim()) {
      tell('Nhập ID MT5 của bạn.', true);
      input.focus();
      return;
    }
    button.disabled = true;
    tell('Đang kiểm tra…');
    try {
      opened = await call({ mt5Id: input.value });
      part('accepted').textContent = `Tài khoản đã dùng được với ID ${input.value.replace(/\D/g, '')}.`;
      part('ask').hidden = true;
      part('video').replaceChildren();
      part('done').hidden = false;
      part('enter').focus();
    } catch (error) {
      if (error.status === 401) {
        leave();
        openLogin(error.message);
        return;
      }
      tell(error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  function enter() {
    const data = opened;
    leave();
    enterApp(data);
  }
  part('enter').addEventListener('click', enter);
  part('other').addEventListener('click', () => {
    leave();
    openLogin();
  });

  // It stays until there is a valid ID or another account.
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  dialog.addEventListener('close', () => {
    if (!sessionId) return;
    if (opened) enter();
    else dialog.showModal(); // a browser closes it at the second Escape
  });
  // An admin may have opened the account meanwhile.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sessionId && !opened) load();
  });

  const saved = window.localStorage.getItem(MT5_GATE_KEY);
  if (saved && !window.localStorage.getItem('craziiSessionId')) window.openMt5Gate(saved);
}());
