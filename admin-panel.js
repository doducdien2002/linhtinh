// "QL TK" (admins): accounts, MT5 IDs, devices and settings. Made for a phone
// first. The server side is handleAuthAdmin in server.js.
// Uses app.js globals: authState, authPost, handleAuthError.
(function () {
  'use strict';

  const openButton = document.querySelector('#adminButton');
  const panel = document.querySelector('#adminPanel');
  if (!openButton || !panel) return;

  const ONLINE_MS = 2 * 60 * 1000;
  const TITLES = { users: 'Tài khoản', ids: 'ID MT5', devices: 'Thiết bị', settings: 'Cài đặt' };
  const ICONS = {
    lock: '<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 7.500-2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    device: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
    out: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
    bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
    no: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>',
  };
  const icon = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

  const title = panel.querySelector('.am-title');
  const body = panel.querySelector('.am-body');
  const nav = panel.querySelector('.am-nav');
  const sheet = panel.querySelector('.am-sheet');
  const toast = panel.querySelector('.am-toast');

  let tab = 'users';
  let filter = 'all';
  let query = '';
  let users = [];
  let devices = [];
  let currentDevice = '';
  let mt5 = { ids: [], videoId: '', exness: false };
  let selected = ''; // id of the account in the sheet
  let toastTimer = 0;

  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  const call = (path, payload = {}) => authPost(`/api/auth/admin/${path}`, { ...payload, sessionId: authState.sessionId });
  const nameOf = (user) => user.displayName || user.username;
  const isNew = (user) => user.status === 'pending';
  const isLocked = (user) => !user.enabled || user.status === 'rejected';
  const isOnline = (user) => !isNew(user) && !isLocked(user) && Date.now() - Date.parse(user.activeAt) < ONLINE_MS;
  const FILTERS = {
    all: ['Tất cả', () => true],
    new: ['Chưa có ID', isNew],
    locked: ['Đang khóa', isLocked],
    vip: ['VIP', (user) => user.vip && !isLocked(user)],
  };

  function when(value) {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return '';
    const time = date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString() ? `${time} hôm nay` : `${time} ${date.toLocaleDateString('vi-VN')}`;
  }

  function tell(text, isError = false) {
    (sheet.open ? sheet : panel).append(toast); // above whichever is on top
    toast.textContent = text;
    toast.classList.toggle('bad', isError);
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, isError ? 7000 : 3000);
  }

  function failed(error) {
    if (error.status === 401 || error.status === 409 || error.reason === 'mt5_required') {
      panel.close();
      handleAuthError(error);
      return;
    }
    tell(error.message, true);
  }

  // --- accounts ---
  const tag = (user) => {
    if (user.status === 'rejected') return '<span class="am-tag red">Từ chối</span>';
    if (isLocked(user)) return `<span class="am-tag red">${user.lockKind === 'mt5' ? 'Khóa Exness' : 'Đã khóa'}</span>`;
    if (isNew(user)) return '<span class="am-tag blue">Chưa có ID</span>';
    if (user.role === 'admin') return '<span class="am-tag gold">Admin</span>';
    return user.vip ? '<span class="am-tag gold">VIP</span>' : '<span class="am-tag">Thường</span>';
  };
  const face = (user) => `<span class="am-face${isOnline(user) ? ' online' : ''}${isLocked(user) ? ' locked' : ''}">${escape(nameOf(user).trim().charAt(0).toUpperCase())}</span>`;

  function lineOf(user) {
    if (isNew(user)) return `Đăng ký ${when(user.createdAt)}`;
    const seen = isOnline(user) ? 'Đang mở web' : user.activeAt ? `Vào ${when(user.activeAt)}` : 'Chưa vào lần nào';
    return user.mt5Id ? `ID ${user.mt5Id} · ${seen}` : seen;
  }

  function userRows() {
    const words = query.trim().toLowerCase();
    const found = users.filter(FILTERS[filter][1]).filter((user) => (
      `${user.displayName} ${user.username} ${user.email} ${user.contact} ${user.mt5Id}`.toLowerCase().includes(words)
    ));
    if (!found.length) return '<p class="am-empty">Không có tài khoản nào ở đây.</p>';
    return found.map((user) => `
      <button type="button" class="am-row" data-user="${escape(user.id)}">${face(user)}
        <span class="am-name"><strong>${escape(nameOf(user))}</strong><small>${escape(lineOf(user))}</small></span>${tag(user)}
      </button>`).join('');
  }

  const usersView = () => `
    <label class="am-search">${icon('search', 20)}<input type="search" value="${escape(query)}" placeholder="Tìm tên, tài khoản hoặc ID" aria-label="Tìm tài khoản" autocomplete="off"></label>
    <div class="am-chips">${Object.entries(FILTERS).map(([key, [label, test]]) => `
      <button type="button" data-filter="${key}" aria-pressed="${filter === key}">${label}<i>${users.filter(test).length}</i></button>`).join('')}</div>
    <div class="am-list" data-list>${userRows()}</div>`;

  // --- MT5 IDs ---
  function idRow(id) {
    const user = users.find((item) => item.mt5Id === id);
    return `<div class="am-row"><span class="am-name"><strong class="am-number">${escape(id)}</strong><small>${user ? `${escape(nameOf(user))} đang dùng` : 'Chưa ai dùng'}</small></span>
      <button type="button" class="am-small red" data-remove-id="${escape(id)}">Gỡ</button></div>`;
  }

  const idsView = () => `
    <section class="am-card">
      <h3>Kiểm tra qua Exness</h3>
      <p>${mt5.exness
    ? 'Đang bật. Khách nhập ID thuộc hệ thống của bạn thì tự được mở.'
    : 'Chưa bật. Thêm EXNESS_API_HOST, EXNESS_API_KEY và EXNESS_PRIVATE_KEY trong phần Environment của Render. Khi chưa bật, web chỉ so với danh sách bên dưới.'}</p>
      <form data-form="test"><label class="am-field"><span>Thử một ID</span><input name="id" inputmode="numeric" maxlength="16" placeholder="Nhập dãy số ID" autocomplete="off" required></label>
        <p class="am-result" data-result role="status" hidden></p><button class="am-button">Kiểm tra</button></form>
    </section>
    <section class="am-card">
      <h3>Thêm ID bằng tay</h3>
      <p>Dành cho sàn khác hoặc khi Exness lỗi. Mỗi dòng một ID.</p>
      <form data-form="add-ids"><textarea name="ids" inputmode="numeric" rows="4" aria-label="Danh sách ID MT5" placeholder="50221001&#10;50221002" required></textarea><button class="am-button gold">Thêm ID</button></form>
    </section>
    <h3 class="am-heading">ID đã thêm tay (${mt5.ids.length})</h3>
    ${mt5.ids.length ? `<div class="am-list">${mt5.ids.slice(0, 300).map(idRow).join('')}</div>${mt5.ids.length > 300 ? '<p class="am-empty">Chỉ hiện 300 ID mới nhất.</p>' : ''}` : '<p class="am-empty">Chưa có ID nào.</p>'}`;

  // --- devices ---
  const devicesView = () => (devices.length ? devices.map((device) => `
    <section class="am-card${device.blocked ? ' blocked' : ''}" data-device="${escape(device.id)}">
      <div class="am-person"><span class="am-face">${icon('device', 20)}</span>
        <span class="am-name"><strong>${escape(device.note || device.deviceName || 'Thiết bị chưa đặt tên')}</strong><small>${device.id === currentDevice ? 'Máy này · ' : ''}${escape(when(device.lastSeenAt))} · IP ${escape(device.lastIp || '--')}</small></span>
        ${device.blocked ? '<span class="am-tag red">Đã chặn</span>' : ''}</div>
      <details><summary>Ghi chú và thông tin máy</summary><p class="am-agent">${escape(device.deviceName)} ${escape(device.lastUserAgent || '')} · ${Number(device.requestCount || 0)} lượt</p>
        <form data-form="device-note"><label class="am-field"><span>Ghi chú</span><input name="note" maxlength="240" value="${escape(device.note || '')}" placeholder="Máy nhà, VPS, điện thoại..."></label><button class="am-button">Lưu ghi chú</button></form></details>
      <div class="am-pair"><button type="button" class="am-button${device.blocked ? ' green' : ' red'}" data-device-action="${device.blocked ? 'unblock' : 'block'}">${device.blocked ? 'Bỏ chặn' : 'Chặn'}</button>
        <button type="button" class="am-button" data-device-action="delete">Xóa</button></div>
    </section>`).join('') : '<p class="am-empty">Chưa có thiết bị nào truy cập.</p>');

  // --- settings ---
  const settingsView = () => `
    <section class="am-card"><h3>Video cho người bị khóa</h3>
      ${mt5.videoId ? `<div class="am-video"><iframe src="https://www.youtube-nocookie.com/embed/${escape(mt5.videoId)}" title="Video đang dùng" allow="fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : '<p>Chưa có video. Người bị khóa chỉ thấy ô nhập ID.</p>'}
      <form data-form="video"><label class="am-field"><span>Link YouTube</span><input name="link" inputmode="url" placeholder="youtube.com/watch?v=..." value="${mt5.videoId ? `https://youtu.be/${escape(mt5.videoId)}` : ''}" autocomplete="off"></label><button class="am-button gold">Lưu video</button></form></section>
    <section class="am-card"><h3>Mở sẵn cho một Gmail</h3><p>Người này đăng nhập Google là vào được, không cần ID MT5.</p>
      <form data-form="allow-email"><label class="am-field"><span>Gmail</span><input name="email" type="email" placeholder="ten@gmail.com" required></label><button class="am-button">Mở cho Gmail này</button></form></section>
    <section class="am-card"><h3>Tạo tài khoản</h3>
      <form data-form="create-user"><label class="am-field"><span>Tên đăng nhập</span><input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="32" required></label>
        <label class="am-field"><span>Mật khẩu (từ 12 ký tự)</span><input name="password" type="password" autocomplete="new-password" minlength="12" required></label>
        <label class="am-field"><span>Quyền</span><select name="role"><option value="user">Thành viên</option><option value="admin">Admin, toàn quyền</option></select></label>
        <button class="am-button">Tạo tài khoản</button></form></section>`;

  const VIEWS = { users: usersView, ids: idsView, devices: devicesView, settings: settingsView };

  function draw() {
    title.textContent = TITLES[tab];
    body.innerHTML = VIEWS[tab]();
    for (const button of nav.children) button.setAttribute('aria-current', button.dataset.tab === tab ? 'page' : 'false');
  }

  // Draws again and keeps what is being typed.
  function redraw() {
    const fields = () => [...body.querySelectorAll('input, textarea, select')];
    const typed = fields().map((field) => ({ value: field.value, focused: field === document.activeElement }));
    draw();
    const now = fields();
    if (now.length !== typed.length) return;
    now.forEach((field, index) => {
      field.value = typed[index].value;
      if (typed[index].focused) field.focus();
    });
  }

  // --- one account ---
  const toggle = (key, label, text, on, fixed = false) => `
    <button type="button" class="am-line" role="switch" aria-checked="${on}" data-do="${key}"${fixed ? ' disabled' : ''}><span>${label}<small>${text}</small></span><i class="am-switch"></i></button>`;
  const line = (key, label, name, className = '') => `<button type="button" class="am-line ${className}" data-do="${key}">${icon(name)}<span>${label}</span></button>`;

  function drawSheet() {
    const user = users.find((item) => item.id === selected);
    if (!user) {
      if (sheet.open) sheet.close();
      return;
    }
    const isMe = user.id === authState.user?.id;
    const isAdmin = user.role === 'admin';
    const facts = [
      user.username !== nameOf(user) ? user.username : '', user.email, user.contact,
      user.mt5Id ? `ID MT5 ${user.mt5Id}` : '', isNew(user) ? '' : lineOf({ ...user, mt5Id: '' }),
      user.activeIp || user.signupIp ? `IP ${user.activeIp || user.signupIp}` : '',
    ].filter(Boolean);
    let main = '';
    if (isNew(user) || user.status === 'rejected') main = '<button type="button" class="am-button green big" data-do="approve">Mở luôn, không cần ID</button>';
    else {
      // Both locks side by side; a locked account can change to the other one.
      const canLock = (kind) => !isMe && (user.enabled || user.lockKind !== kind);
      const locks = `${canLock('') ? `<button type="button" class="am-button red" data-do="lock">${icon('lock', 20)}Khóa</button>` : ''}${canLock('mt5') && !isAdmin ? `<button type="button" class="am-button gold" data-do="lock-mt5">${icon('lock', 20)}Khóa Exness</button>` : ''}`;
      if (!user.enabled) main = `<button type="button" class="am-button green big" data-do="unlock">${icon('unlock')}Mở khóa</button>`;
      if (locks) main += `<div class="am-pair">${locks}</div>`;
      if (!isMe && !isAdmin) main += '<p class="am-hint">Khóa: chỉ admin mở lại được. Khóa Exness: khách thấy popup ID MT5 và video, nhập đúng ID thì tự mở.</p>';
    }
    sheet.querySelector('.am-sheet-body').innerHTML = `
      <div class="am-person">${face(user)}<span class="am-name"><strong>${escape(nameOf(user))}</strong><small>${user.provider === 'google' ? 'Đăng nhập Google' : 'Đăng nhập mật khẩu'}</small></span>${tag(user)}</div>
      <p class="am-facts">${facts.map(escape).join('<br>')}</p>${main}
      ${isAdmin || isNew(user) ? '' : `<div class="am-lines">${toggle('vip', 'VIP', 'Hộp kèo, báo lệnh và mọi công cụ', user.vipGranted)}${toggle('course', 'Khóa học', user.vipGranted ? 'Có sẵn trong VIP' : 'Mở toàn bộ bài học', user.vipGranted || user.courseGranted, user.vipGranted)}</div>`}
      <div class="am-lines">
        ${line('password', 'Đổi mật khẩu', 'key')}
        <form class="am-password" data-form="password" hidden><label class="am-field"><span>Mật khẩu mới (từ 12 ký tự)</span><input name="password" type="password" autocomplete="new-password" minlength="12" required></label><button class="am-button">Lưu mật khẩu</button></form>
        ${isNew(user) || isLocked(user) ? '' : line('kick', 'Đăng xuất mọi máy', 'out')}
        ${isNew(user) ? line('reject', 'Từ chối', 'no', 'red') : ''}
        ${isMe || isAdmin ? '' : line('delete', 'Xóa tài khoản', 'bin', 'red')}
      </div>`;
    if (!sheet.open) sheet.showModal();
  }

  const ACTIONS = {
    lock: ['toggle-user', { enabled: false }, 'Đã khóa'],
    'lock-mt5': ['toggle-user', { enabled: false, kind: 'mt5' }, 'Đã khóa Exness'],
    unlock: ['toggle-user', { enabled: true }, 'Đã mở khóa'],
    approve: ['approve-user', {}, 'Đã mở cho'],
    reject: ['reject-user', {}, 'Đã từ chối'],
    kick: ['kick', {}, 'Đã đăng xuất mọi máy của'],
    delete: ['delete-user', {}, 'Đã xóa'],
  };

  async function act(button) {
    const user = users.find((item) => item.id === selected);
    if (!user) return;
    const key = button.dataset.do;
    if (key === 'password') {
      const form = sheet.querySelector('.am-password');
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector('input').focus();
      return;
    }
    const isSwitch = key === 'vip' || key === 'course';
    const on = isSwitch && button.getAttribute('aria-checked') !== 'true';
    const [path, payload, done] = isSwitch
      ? [`set-${key}`, { enabled: on }, `${on ? 'Đã bật' : 'Đã tắt'} ${key === 'vip' ? 'VIP' : 'khóa học'} cho`]
      : ACTIONS[key];
    if ((key === 'delete' || key === 'reject') && !window.confirm(key === 'delete'
      ? `Xóa hẳn tài khoản ${nameOf(user)}? Không khôi phục được.` : `Từ chối ${nameOf(user)}? Người này sẽ không nhập ID MT5 được nữa.`)) return;
    button.disabled = true;
    try {
      await call(path, { userId: user.id, ...payload });
      if (!isSwitch) sheet.close();
      tell(`${done} ${nameOf(user)}`);
      await load();
    } catch (error) {
      button.disabled = false;
      failed(error);
    }
  }

  // --- what is sent ---
  const FORMS = {
    test: async (values, form) => {
      const { test } = await call('mt5', { action: 'test', id: values.id });
      const where = { list: 'có trong danh sách thêm tay', exness: 'là khách của bạn trên Exness' }[test.source];
      const result = form.querySelector('[data-result]');
      result.hidden = false;
      result.textContent = `ID ${test.id} ${where || 'chưa thuộc hệ thống của bạn'}.${test.usedBy ? ` ${test.usedBy} đang dùng.` : ''}${test.blocked ? ' ID này đang bị khóa.' : ''}`;
      result.className = `am-result ${where && !test.blocked ? 'good' : 'bad'}`;
      return '';
    },
    'add-ids': async ({ ids }) => `Đã thêm ${(await call('mt5', { action: 'add', ids })).added} ID`,
    video: async ({ link }) => ((await call('mt5', { action: 'video', link })).videoId ? 'Đã lưu video' : 'Đã bỏ video'),
    'allow-email': async ({ email }) => { await call('allow-email', { email }); return `Đã mở cho ${email}`; },
    'create-user': async (values) => { await call('create-user', values); return `Đã tạo ${values.username}`; },
    password: async ({ password }) => { await call('change-password', { userId: selected, password }); return 'Đã đổi mật khẩu'; },
    'device-note': async ({ note }, form) => { await call('set-device-note', { deviceId: form.closest('[data-device]').dataset.device, note }); return 'Đã lưu ghi chú'; },
  };

  panel.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const done = await FORMS[form.dataset.form](Object.fromEntries(new FormData(form)), form);
      if (done) {
        form.reset();
        draw();
        tell(done);
        await load();
      }
    } catch (error) {
      failed(error);
    } finally {
      button.disabled = false;
    }
  });

  async function load() {
    try {
      const [list, ids, known] = await Promise.all([
        call('list'), call('mt5'), tab === 'devices' ? call('list-devices') : null,
      ]);
      users = [...list.users].sort((left, right) => (
        Number(isNew(right)) - Number(isNew(left)) || String(right.activeAt || right.createdAt).localeCompare(String(left.activeAt || left.createdAt))
      ));
      mt5 = ids;
      if (known) {
        devices = known.devices || [];
        currentDevice = known.currentDeviceId || '';
      }
      redraw();
      if (sheet.open) drawSheet();
    } catch (error) {
      failed(error);
    }
  }

  nav.addEventListener('click', (event) => {
    const next = event.target.closest('[data-tab]')?.dataset.tab;
    if (!next || next === tab) return;
    tab = next;
    draw();
    body.scrollTop = 0;
    load();
  });

  body.addEventListener('input', (event) => {
    if (!event.target.closest('.am-search')) return;
    query = event.target.value;
    body.querySelector('[data-list]').innerHTML = userRows();
  });

  body.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const { user, filter: nextFilter, removeId, deviceAction } = button.dataset;
    if (user) {
      selected = user;
      drawSheet();
    } else if (nextFilter) {
      filter = nextFilter;
      draw();
    } else if (removeId || deviceAction) {
      const owner = removeId && users.find((item) => item.mt5Id === removeId);
      if (owner && !window.confirm(`${nameOf(owner)} đang dùng ID ${removeId}. Gỡ ID thì người này bị khóa. Tiếp tục?`)) return;
      if (deviceAction === 'delete' && !window.confirm('Xóa thiết bị này khỏi danh sách?')) return;
      button.disabled = true;
      try {
        if (removeId) {
          const { locked } = await call('mt5', { action: 'remove', id: removeId });
          tell(locked ? `Đã gỡ ID và khóa ${locked}` : `Đã gỡ ID ${removeId}`);
        } else {
          await call(`${deviceAction}-device`, { deviceId: button.closest('[data-device]').dataset.device });
          tell({ block: 'Đã chặn thiết bị', unblock: 'Đã bỏ chặn thiết bị', delete: 'Đã xóa thiết bị khỏi danh sách' }[deviceAction]);
        }
        await load();
      } catch (error) {
        button.disabled = false;
        failed(error);
      }
    }
  });

  sheet.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (event.target === sheet || button?.hasAttribute('data-close')) sheet.close();
    else if (button?.dataset.do && !button.disabled) act(button);
  });
  sheet.addEventListener('close', () => { selected = ''; });

  openButton.addEventListener('click', () => {
    tab = 'users';
    filter = 'all';
    query = '';
    draw();
    panel.showModal();
    load();
  });
  panel.addEventListener('click', (event) => {
    if (event.target === panel || event.target.closest('.am-close')) panel.close();
  });
}());
