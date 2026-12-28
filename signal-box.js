// Signal box ("Hộp kèo", VIP): a chat with the RT orders and what the admin
// writes. Members can react, and write too when an admin opened the chat. The
// server side is runSignalFeedAction in server.js.
// Uses app.js globals: authState, authPost, isVipUser, openLogin,
// openVipModal, currentTier, signalAlertsEnabled, toggleSignalAlerts,
// signalAlertsSilent, setSignalAlertsSilent. And readOrderText (order-text.js).
(function () {
  'use strict';

  const button = document.querySelector('#signalBoxButton');
  const panel = document.querySelector('#signalBox');
  if (!button || !panel) return;

  const list = panel.querySelector('.sb-list');
  const form = panel.querySelector('.sb-form');
  const closedNote = panel.querySelector('.sb-closed');
  const textInput = form.querySelector('textarea');
  const fileInput = form.querySelector('[type=file]');
  const notifyRow = form.querySelector('.sb-notify');
  const notifyInput = notifyRow.querySelector('input');
  const editRow = form.querySelector('.sb-changing');
  const replyRow = form.querySelector('.sb-replying');
  const preview = form.querySelector('.sb-preview');
  const send = form.querySelector('[type=submit]');
  const message = panel.querySelector('.sb-message');
  const tabs = panel.querySelector('.sb-tabs');
  const subtitle = panel.querySelector('.sb-title small');
  const menuButton = panel.querySelector('.sb-menu-button');
  const chatRow = panel.querySelector('.sb-open-chat');
  const chatSwitch = chatRow.querySelector('input');
  const settings = panel.querySelector('.sb-settings');
  const pushSwitch = panel.querySelector('.sb-push-on input');
  const soundSwitch = panel.querySelector('.sb-sound input');
  const askPush = panel.querySelector('.sb-ask-push');
  const fab = document.querySelector('#signalBoxFab');
  const viewer = document.querySelector('#signalBoxViewer');
  const newOrder = form.querySelector('.sb-new-order');
  const orderDialog = document.querySelector('#orderDialog');
  const orderForm = orderDialog.querySelector('form');
  const SEEN_KEY = 'craziiSignalBoxSeen';
  const MAX_IMAGE = 880000; // characters, just under the server's limit
  const GROUP_MS = 5 * 60 * 1000; // messages this close, by one sender, are one group
  const SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2M9 9.5v.5M15 9.5v.5"/></svg>';
  const REACTIONS = ['❤️', '👍', '🔥', '😂', '😮', '🙏'];
  const touch = matchMedia('(pointer: coarse)').matches;

  let posts = []; // oldest first
  let state = { canPost: false, isAdmin: false, membersCanChat: false };
  let picture = ''; // new picture, a data URL
  let editing = null; // { id, hasImage }: the message being changed
  let replying = ''; // id of the message being answered
  let onlyOrders = false;
  let picker = ''; // id of the message whose menu is open
  let menuOpen = false;
  const pictures = new Map(); // post id + edit time -> data URL
  const drawn = new Map(); // post id -> { key, element }
  let openWhenReady = new URLSearchParams(location.search).has('keo');
  if (openWhenReady) history.replaceState(null, '', location.pathname);

  const isOpen = () => !panel.hidden;
  const ready = () => Boolean(authState.sessionId && authState.user);
  const call = (action, payload = {}) => authPost(`/api/feed/${action}`, { sessionId: authState.sessionId, ...payload });

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function action(className, text, run) {
    const element = node('button', className, text);
    element.type = 'button';
    element.addEventListener('click', run);
    return element;
  }

  let sayTimer = 0;
  function say(text, isError = false) {
    clearTimeout(sayTimer);
    message.textContent = text;
    message.classList.toggle('error', isError);
    if (text && !isError) {
      sayTimer = setTimeout(() => {
        message.textContent = '';
      }, 5000);
    }
  }

  // --- unread badge (orders and admin messages, not the members' chat) ------
  function syncBadge() {
    const orders = posts.filter((post) => post.kind !== 'member');
    let seen = localStorage.getItem(SEEN_KEY);
    if (isOpen() && orders.length) {
      seen = orders[orders.length - 1].createdAt;
      localStorage.setItem(SEEN_KEY, seen);
    }
    const unread = orders.filter((post) => !post.mine && (!seen || post.createdAt > seen)).length;
    button.dataset.unread = unread > 9 ? '9+' : String(unread || '');
    fab.dataset.unread = button.dataset.unread;
  }

  // --- messages ---------------------------------------------------------------
  function dayName(iso) {
    const date = new Date(iso);
    if (date.toDateString() === new Date().toDateString()) return 'Hôm nay';
    if (date.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Hôm qua';
    return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function orderCard(order) {
    const card = node('div', 'sb-order');
    const price = (value) => Number(value).toFixed(1);
    const head = node('div', 'sb-order-head');
    head.append(node('b', '', order.side), node('span', '', order.number ? `XAUUSD · Lệnh ${order.number}` : 'XAUUSD'), node('em', '', order.manual ? 'Admin' : 'RT M30'));
    const levels = node('dl');
    const hits = order.tpHits || [];
    const level = (label, value, className) => {
      const cell = node('div', className);
      cell.append(node('dt', '', label), node('dd', '', value));
      levels.append(cell);
    };
    level('Entry', order.entryFar === order.entry ? price(order.entry) : `${price(order.entry)} – ${price(order.entryFar)}`, 'entry');
    level('SL', price(order.sl), order.result === 'SL' ? 'sl hit' : 'sl');
    order.tps.forEach((tp, index) => level(`TP${index + 1}`, price(tp), hits.includes(`TP${index + 1}`) ? 'tp hit' : 'tp'));
    card.append(head, levels);
    let status = `Chờ M5 đóng nến ${order.side === 'BUY' ? 'xanh' : 'đỏ'} rồi vào ${order.side}`;
    if (order.manual) status = order.pending ? 'Chờ giá tới Entry' : 'Đã khớp, đang chạy';
    if (order.result === 'CANCEL') status = 'Đã hủy';
    else if (order.result === 'SL') status = 'Đã chạm SL, lệnh đóng';
    else if (order.result === 'BE') status = `Đã ăn ${hits.at(-1)}, lệnh đóng`;
    else if (order.result) status = `Đã ăn ${order.tps.length > 1 ? `đủ ${order.tps.length} TP` : 'TP'}, lệnh xong`;
    else if (hits.length) status = `Đã ăn ${hits.at(-1)}, đang chạy tiếp`;
    card.append(node('p', '', status));
    return card;
  }

  const nearEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const toEnd = () => {
    list.scrollTop = list.scrollHeight;
  };

  // Pictures load when their message comes near the screen.
  const loader = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      loader.unobserve(entry.target);
      loadPicture(entry.target);
    }
  }, { rootMargin: '300px' });

  function showPicture(holder, source) {
    const image = node('img');
    image.alt = 'Ảnh trong tin nhắn';
    image.onload = () => {
      if (holder.dataset.end) toEnd();
    };
    image.src = source;
    holder.replaceChildren(image);
    holder.onclick = () => {
      viewer.querySelector('img').src = source;
      viewer.hidden = false;
    };
  }

  async function loadPicture(holder) {
    const { id, key } = holder.dataset;
    try {
      if (!pictures.has(key)) pictures.set(key, (await call('image', { id })).image);
      holder.dataset.end = nearEnd() ? '1' : '';
      showPicture(holder, pictures.get(key));
    } catch (error) {
      holder.textContent = 'Không tải được ảnh. Bấm để thử lại.';
      holder.onclick = () => loadPicture(holder);
    }
  }

  // Reactions, plus "Sửa" / "Xóa" for whoever may use them.
  function messageMenu(post) {
    const menu = node('div', 'sb-popup');
    const bar = node('div', 'sb-emojis');
    for (const emoji of REACTIONS) {
      const choice = action(post.myReaction === emoji ? 'mine' : '', emoji, () => react(post, emoji));
      choice.setAttribute('aria-label', `Thả ${emoji}`);
      bar.append(choice);
    }
    menu.append(bar);
    const canEdit = post.order ? false : post.kind === 'admin' ? state.isAdmin : post.kind === 'member' && post.mine && state.canPost;
    const canDelete = canEdit || state.isAdmin || post.mine;
    const links = node('div', 'sb-links');
    if (state.canPost) links.append(action('', 'Trả lời', () => startReply(post)));
    if (canEdit) links.append(action('', 'Sửa', () => startEdit(post)));
    if (canDelete) links.append(action('danger', 'Xóa', (event) => removePost(post, event.currentTarget)));
    if (state.isAdmin && post.order?.manual && post.order.pending && !post.order.result) {
      links.append(action('danger', 'Hủy lệnh', (event) => cancelOrder(post, event.currentTarget)));
    }
    if (links.childElementCount) menu.append(links);
    return menu;
  }

  const nameOf = (post) => (post.kind === 'rt' ? 'Lệnh tự động' : post.author || 'Admin');

  // One line about a message, for the quote above an answer.
  function excerpt(post) {
    if (post.order) return `${post.order.side} XAUUSD${post.order.number ? ` · Lệnh ${post.order.number}` : ''} · ${Number(post.order.entry).toFixed(1)}`;
    return post.text ? post.text.split('\n')[0].slice(0, 120) : 'Ảnh';
  }

  function quote(post) {
    const original = posts.find((item) => item.id === post.replyTo);
    const box = action('sb-quote', '', () => original && showPost(original.id));
    if (original) box.append(node('b', '', original.mine ? 'Bạn' : nameOf(original)), node('span', '', excerpt(original)));
    else box.append(node('span', '', 'Tin gốc không còn nữa'));
    return box;
  }

  function showPost(id) {
    if (onlyOrders) {
      onlyOrders = false;
      draw();
    }
    const element = drawn.get(id)?.element;
    if (!element) return;
    element.scrollIntoView({ block: 'center' });
    element.classList.remove('found');
    void element.offsetWidth; // restarts the highlight
    element.classList.add('found');
  }

  const sender = (post) => (post.mine ? 'me' : `${post.kind}:${post.author || ''}`);
  const together = (a, b) => Boolean(a && b) && sender(a) === sender(b) && a.kind !== 'rt'
    && dayName(a.createdAt) === dayName(b.createdAt)
    && Date.parse(b.createdAt) - Date.parse(a.createdAt) < GROUP_MS;

  function bubble(post, first, last) {
    const side = post.order?.side;
    const item = node('article', `sb-msg ${post.kind}${post.mine ? ' mine' : ''}${last ? ' last' : ''}`);
    if (side) item.classList.add(side === 'BUY' ? 'buy' : 'sell');
    if (!post.mine) {
      const name = nameOf(post);
      if (first) item.append(node('div', 'sb-name', name));
      const initial = post.kind === 'member' ? name.trim().charAt(0).toUpperCase() : 'KC';
      const face = node('span', `sb-avatar ${post.kind}`, last ? initial : '');
      if (last && post.avatar) {
        const image = node('img');
        image.alt = '';
        image.src = `/api/avatar/${post.avatar}`;
        face.replaceChildren(image);
      }
      item.append(face);
    }

    const body = node('div', 'sb-body');
    if (post.replyTo) body.append(quote(post));
    if (post.order) body.append(orderCard(post.order));
    // An automatic order's text says the same as its card.
    if (post.text && !(post.order && post.kind === 'rt')) body.append(node('p', post.tone ? `sb-text tone-${post.tone}` : 'sb-text', post.text));
    if (post.hasImage) {
      const holder = action('sb-picture', 'Đang tải ảnh…', () => {});
      holder.dataset.id = post.id;
      holder.dataset.key = `${post.id}:${post.editedAt || ''}`;
      if (pictures.has(holder.dataset.key)) showPicture(holder, pictures.get(holder.dataset.key));
      else loader.observe(holder);
      body.append(holder);
    }
    const counts = Object.entries(post.reactions);
    if (counts.length) {
      const pills = node('div', 'sb-pills');
      for (const [emoji, count] of counts) {
        pills.append(action(post.myReaction === emoji ? 'mine' : '', `${emoji} ${count}`, () => react(post, emoji)));
      }
      body.append(pills);
    }
    item.append(body);

    const more = action('sb-more', '', () => {
      picker = picker === post.id ? '' : post.id;
      draw();
      list.querySelector('.sb-popup')?.scrollIntoView({ block: 'nearest' });
    });
    more.innerHTML = SMILE;
    more.setAttribute('aria-label', 'Thả cảm xúc, tùy chọn');
    more.setAttribute('aria-expanded', String(picker === post.id));
    item.append(more);
    if (picker === post.id) item.append(messageMenu(post));

    if (last || post.editedAt) {
      const time = new Date(post.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      item.append(node('time', '', post.editedAt ? `${time} · đã sửa` : time));
    }
    return item;
  }

  function syncControls() {
    form.hidden = !state.canPost;
    closedNote.hidden = state.canPost;
    notifyRow.hidden = !state.isAdmin || Boolean(editing);
    const quiet = !state.isAdmin || notifyInput.checked;
    textInput.placeholder = quiet ? 'Nhắn tin…' : 'Nhắn, không báo điện thoại…';
    notifyRow.title = notifyInput.checked ? 'Đang bật: báo về điện thoại thành viên' : 'Đang tắt: chỉ nhắn trong khung này';
    settings.hidden = !menuOpen;
    menuButton.setAttribute('aria-expanded', String(menuOpen));
    chatRow.hidden = !state.isAdmin;
    newOrder.hidden = !state.isAdmin || Boolean(editing);
    chatSwitch.checked = state.membersCanChat;
    subtitle.textContent = state.membersCanChat ? 'Đang mở chat cho thành viên' : 'Lệnh RT M30 và kèo từ admin';
    tabs.hidden = !posts.some((post) => post.kind === 'member');
    if (tabs.hidden) onlyOrders = false;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(Boolean(tab.dataset.orders) === onlyOrders));
  }

  function draw() {
    syncControls();
    const shown = onlyOrders ? posts.filter((post) => post.kind !== 'member') : posts;
    const stay = nearEnd();
    const elements = [];
    const ids = new Set();
    shown.forEach((post, index) => {
      const before = shown[index - 1];
      const day = dayName(post.createdAt);
      if (!before || dayName(before.createdAt) !== day) elements.push(node('div', 'sb-day', day));
      const first = !together(before, post);
      const last = !together(post, shown[index + 1]);
      ids.add(post.id);
      // An unchanged message keeps its element, so pictures do not flicker.
      const original = post.replyTo && posts.find((item) => item.id === post.replyTo);
      const key = JSON.stringify([post, state, picker === post.id, first, last, original && excerpt(original)]);
      if (drawn.get(post.id)?.key !== key) drawn.set(post.id, { key, element: bubble(post, first, last) });
      elements.push(drawn.get(post.id).element);
    });
    for (const id of drawn.keys()) if (!ids.has(id)) drawn.delete(id);
    if (!shown.length) {
      const empty = node('div', 'sb-empty');
      empty.append(node('span', 'sb-avatar', 'KC'), node('strong', '', 'Chưa có kèo nào'), node('p', '', state.isAdmin
        ? 'Nhắn kèo hoặc plan đầu tiên ở ô bên dưới. Lệnh RT M30 sẽ tự vào đây.'
        : 'Khi giá chạm ô RT M30 hoặc admin gửi kèo, bạn sẽ thấy ở đây.'));
      elements.push(empty);
    }
    const top = list.scrollTop;
    list.replaceChildren(...elements);
    if (stay) toEnd();
    else list.scrollTop = top;
    syncBadge();
  }

  let refreshing = null;
  function refresh() {
    refreshing = refreshing || load().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function load() {
    if (!ready() || !isVipUser()) {
      posts = [];
      drawn.clear();
      list.replaceChildren();
      syncBadge();
      return;
    }
    const before = JSON.stringify([posts, state]);
    try {
      const data = await call('list');
      posts = data.posts;
      state = { canPost: data.canPost, isAdmin: data.isAdmin, membersCanChat: data.membersCanChat };
      if (JSON.stringify([posts, state]) !== before || !list.childElementCount) draw();
    } catch (error) {
      if (isOpen()) say(`Không tải được tin: ${error.message}`, true);
    }
  }

  // Asks the server again even when an older request is still on its way.
  async function refreshNow() {
    if (refreshing) await refreshing;
    await refresh();
  }

  async function react(post, emoji) {
    picker = '';
    try {
      const { post: changed } = await call('react', { id: post.id, emoji });
      posts = posts.map((item) => (item.id === changed.id ? changed : item));
    } catch (error) {
      say(error.message, true);
    }
    draw();
  }

  // Two taps: the first one asks.
  function isSure(control, question) {
    if (control.dataset.sure) return true;
    const label = control.textContent;
    control.dataset.sure = '1';
    control.textContent = question;
    setTimeout(() => {
      delete control.dataset.sure;
      control.textContent = label;
    }, 4000);
    return false;
  }

  async function cancelOrder(post, control) {
    if (!isSure(control, 'Bấm lần nữa để hủy')) return;
    control.disabled = true;
    try {
      await call('cancel-order', { id: post.id });
      say('Đã hủy lệnh và báo cho thành viên.');
    } catch (error) {
      say(error.message, true);
    }
    picker = '';
    await refreshNow();
    draw();
  }

  async function removePost(post, control) {
    if (!isSure(control, 'Bấm lần nữa để xóa')) return;
    control.disabled = true;
    try {
      await call('delete', { id: post.id });
      picker = '';
      if (editing?.id === post.id) stopEdit();
      if (replying === post.id) stopReply();
      say('');
      await refreshNow();
    } catch (error) {
      control.disabled = false;
      say(error.message, true);
    }
  }

  // --- writing --------------------------------------------------------------------
  function fitText() {
    textInput.style.height = '';
    // Measures nothing while the box is closed; the stylesheet's height stays.
    if (textInput.value && textInput.scrollHeight) textInput.style.height = `${Math.min(textInput.scrollHeight, 150)}px`;
  }

  function setPicture(data) {
    picture = data;
    preview.hidden = !data;
    preview.querySelector('img').src = data || 'data:,';
    fileInput.value = '';
  }

  function startReply(post) {
    if (editing) stopEdit();
    replying = post.id;
    replyRow.querySelector('span').textContent = `Trả lời ${post.mine ? 'chính bạn' : nameOf(post)}: ${excerpt(post)}`;
    replyRow.hidden = false;
    picker = '';
    draw();
    say('');
    textInput.focus();
  }

  function stopReply() {
    replying = '';
    replyRow.hidden = true;
  }

  function startEdit(post) {
    stopReply();
    editing = { id: post.id, hasImage: post.hasImage };
    textInput.value = post.text;
    setPicture('');
    if (post.hasImage) {
      preview.hidden = false;
      preview.querySelector('img').src = pictures.get(`${post.id}:${post.editedAt || ''}`) || 'data:,';
    }
    editRow.hidden = false;
    picker = '';
    draw();
    say('');
    fitText();
    textInput.focus();
  }

  function stopEdit() {
    editing = null;
    editRow.hidden = true;
    syncControls();
    textInput.value = '';
    setPicture('');
    fitText();
  }

  // Phone photos are several MB: shrink until the picture fits.
  async function readPicture(file) {
    // A data URL: the site's security policy does not allow blob: pictures.
    const source = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
    } catch (error) {
      throw new Error('Không đọc được ảnh này. Hãy dùng ảnh JPG hoặc PNG.');
    }
    for (const [side, quality] of [[1600, 0.85], [1600, 0.7], [1280, 0.7], [1000, 0.65], [800, 0.6]]) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= MAX_IMAGE) return data;
    }
    throw new Error('Ảnh quá nặng, hãy chọn ảnh khác.');
  }

  async function takeFile(file) {
    if (!file || send.disabled) return;
    // No sending until the picture is ready, or the message would leave without it.
    send.disabled = true;
    say('Đang xử lý ảnh…');
    try {
      setPicture(await readPicture(file));
      say('');
    } catch (error) {
      fileInput.value = '';
      say(error.message, true);
    } finally {
      send.disabled = false;
    }
  }

  fileInput.addEventListener('change', () => takeFile(fileInput.files[0]));
  form.querySelector('.sb-remove-picture').addEventListener('click', () => {
    setPicture('');
    if (editing) editing.hasImage = false;
  });
  form.querySelector('.sb-stop-edit').addEventListener('click', stopEdit);
  form.querySelector('.sb-stop-reply').addEventListener('click', stopReply);
  textInput.addEventListener('input', fitText);
  textInput.addEventListener('keydown', (event) => {
    // Enter sends on a computer; on a phone it makes a new line.
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || touch) return;
    event.preventDefault();
    form.requestSubmit();
  });
  textInput.addEventListener('paste', (event) => {
    const file = [...event.clipboardData.files].find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    takeFile(file);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    const text = textInput.value.trim();
    if (!text && !picture && !editing?.hasImage) return;
    send.disabled = true;
    say('');
    try {
      if (editing) {
        const payload = { id: editing.id, text };
        // Left out: the server keeps the picture that is there.
        if (picture || !editing.hasImage) payload.image = picture;
        await call('edit', payload);
        stopEdit();
      } else {
        const { sent } = await call('post', { text, image: picture, notify: notifyInput.checked, replyTo: replying });
        stopReply();
        textInput.value = '';
        setPicture('');
        fitText();
        if (sent?.failed) say('Đã gửi, nhưng chưa báo được về điện thoại.', true);
        else if (sent && !sent.members) say('Đã gửi. Chưa có máy nào bật 🔔 nên chưa máy nào được báo.');
        else if (sent) say(`Đã gửi và báo tới ${sent.devices} máy của ${sent.members} người bật 🔔.`);
        toEnd();
      }
      await refreshNow();
    } catch (error) {
      say(error.message, true);
    } finally {
      send.disabled = false;
    }
  });

  // --- an order written by the admin ------------------------------------------------
  const orderSay = orderDialog.querySelector('.av-message');
  const orderFile = orderForm.querySelector('[type=file]');
  const orderFileName = orderForm.querySelector('.od-picture span');
  const orderSend = orderForm.querySelector('.od-send');
  const PRICES = ['entry', 'entryFar', 'sl', 'tp1', 'tp2', 'tp3'];
  let orderPicture = '';

  function tellOrder(text, isError = false) {
    orderSay.textContent = text;
    orderSay.classList.toggle('error', isError);
  }

  // Distance of SL and TPs while typing: a wrong digit shows at once.
  function showDistances() {
    const [from, to, sl, ...tps] = PRICES.map((name) => Number(orderForm.elements[name].value.trim().replace(',', '.')) || 0);
    const side = orderForm.elements.side.value;
    // Pips count from the edge of the zone price meets first, like on the server.
    const entry = !to ? from : side === 'BUY' ? Math.max(from, to) : Math.min(from, to);
    const step = side === 'BUY' ? 1 : -1;
    const pips = (value) => `${(value - entry) * step > 0 ? '+' : ''}${Math.round((value - entry) * step * 10)} pip`;
    const parts = side && entry ? [['SL', sl], ...tps.map((tp, index) => [`TP${index + 1}`, tp])] : [];
    tellOrder(parts.filter(([, value]) => value).map(([name, value]) => `${name} ${pips(value)}`).join(' · '));
  }

  function setOrderPicture(data) {
    orderPicture = data;
    orderFile.value = '';
    orderFileName.textContent = data ? 'Đã gắn ảnh, bấm để đổi' : 'Gắn ảnh';
  }

  newOrder.addEventListener('click', () => {
    showDistances();
    orderDialog.showModal();
  });
  // A pasted order fills the fields; what it does not name keeps its value.
  function fillFromText(text) {
    const order = readOrderText(text);
    if (order.side) orderForm.elements.side.value = order.side;
    const found = { entry: order.entry, sl: order.sl, tp1: order.tps[0] };
    for (const [name, value] of Object.entries(found)) if (value) orderForm.elements[name].value = value;
    if (order.entry) orderForm.elements.entryFar.value = order.entryFar;
    if (order.tps.length) {
      orderForm.elements.tp2.value = order.tps[1] || '';
      orderForm.elements.tp3.value = order.tps[2] || '';
    }
    const missing = [['BUY hoặc SELL', order.side], ['Entry', order.entry], ['SL', order.sl], ['TP', order.tps[0]]]
      .filter(([, value]) => !value).map(([name]) => name);
    showDistances();
    if (missing.length) tellOrder(`Chưa thấy ${missing.join(', ')} trong kèo, điền giúp ở ô dưới.`, true);
    else if (order.tps.length > 3) tellOrder('Chỉ lấy 3 TP đầu.');
  }

  orderForm.addEventListener('input', (event) => {
    if (event.target.name === 'paste') {
      if (event.target.value.trim()) fillFromText(event.target.value);
      else showDistances();
    } else if (event.target.name !== 'note') showDistances();
  });
  orderDialog.querySelector('.od-cancel').addEventListener('click', () => orderDialog.close());
  // Escape closes this window only, not the box behind it.
  orderDialog.addEventListener('keydown', (event) => event.stopPropagation());
  orderFile.addEventListener('change', async (event) => {
    event.stopPropagation();
    const file = orderFile.files[0];
    if (!file) return;
    orderSend.disabled = true;
    tellOrder('Đang xử lý ảnh…');
    try {
      setOrderPicture(await readPicture(file));
      showDistances();
    } catch (error) {
      tellOrder(error.message, true);
    } finally {
      orderSend.disabled = false;
    }
  });
  orderForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (orderSend.disabled) return;
    const value = (name) => orderForm.elements[name].value;
    orderSend.disabled = true;
    tellOrder('Đang gửi…');
    try {
      const { post } = await call('order', {
        order: { side: value('side'), entry: value('entry'), entryFar: value('entryFar'), sl: value('sl'), tps: [value('tp1'), value('tp2'), value('tp3')] },
        text: value('note'),
        image: orderPicture,
      });
      orderForm.reset();
      setOrderPicture('');
      orderDialog.close();
      say(`Đã gửi Lệnh ${post.order.number}${post.order.pending ? ', chờ giá tới Entry' : ', khớp luôn'}.`);
      await refreshNow();
      toEnd();
    } catch (error) {
      tellOrder(error.message, true);
    } finally {
      orderSend.disabled = false;
    }
  });

  // The switches of this device's notifications; app.js holds the real state.
  let switching = false;
  function syncPush() {
    askPush.hidden = signalAlertsEnabled !== false || menuOpen;
    if (switching) return;
    pushSwitch.checked = signalAlertsEnabled === true;
    soundSwitch.checked = signalAlertsEnabled === true && !signalAlertsSilent;
    pushSwitch.disabled = signalAlertsEnabled === null;
    soundSwitch.disabled = signalAlertsEnabled !== true;
  }

  async function changePush(run) {
    switching = true;
    pushSwitch.disabled = true;
    soundSwitch.disabled = true;
    try {
      await run();
    } finally {
      switching = false;
      syncPush();
    }
  }

  pushSwitch.addEventListener('change', () => changePush(toggleSignalAlerts));
  soundSwitch.addEventListener('change', () => changePush(() => setSignalAlertsSilent(!soundSwitch.checked)));

  // --- header controls ---------------------------------------------------------------
  tabs.addEventListener('click', (event) => {
    const tab = event.target.closest('button');
    if (!tab) return;
    onlyOrders = Boolean(tab.dataset.orders);
    draw();
    toEnd();
  });

  menuButton.addEventListener('click', () => {
    menuOpen = !menuOpen;
    syncControls();
    syncPush();
  });

  notifyInput.addEventListener('change', syncControls);

  // A tap anywhere else closes the message menu.
  panel.addEventListener('click', (event) => {
    if (!picker || event.target.closest('.sb-popup, .sb-more')) return;
    picker = '';
    draw();
  });

  chatSwitch.addEventListener('change', async () => {
    const open = chatSwitch.checked;
    chatSwitch.disabled = true;
    try {
      await call('open-chat', { open });
      say(open ? 'Đã mở chat: thành viên VIP nhắn được.' : 'Đã tắt chat: chỉ admin nhắn được.');
      await refreshNow();
    } catch (error) {
      chatSwitch.checked = !open;
      say(error.message, true);
    } finally {
      chatSwitch.disabled = false;
    }
  });

  // --- open / close -----------------------------------------------------------------
  async function open() {
    panel.hidden = false;
    say('');
    if (posts.length) draw();
    toEnd();
    await refreshNow();
    toEnd();
  }

  function close() {
    panel.hidden = true;
    picker = '';
    menuOpen = false;
    syncControls();
  }

  button.addEventListener('click', () => (isOpen() ? close() : open()));
  fab.addEventListener('pointerdown', (event) => event.stopPropagation());
  fab.addEventListener('click', open);
  askPush.querySelector('button').addEventListener('click', async (event) => {
    const control = event.currentTarget;
    control.disabled = true;
    await toggleSignalAlerts();
    control.disabled = false;
    syncPush();
  });
  panel.querySelector('.sb-close').addEventListener('click', close);
  panel.addEventListener('click', (event) => {
    if (event.target === panel) close();
  });
  viewer.addEventListener('click', () => {
    viewer.hidden = true;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    if (!viewer.hidden) viewer.hidden = true;
    else if (picker) {
      picker = '';
      draw();
    } else if (editing) stopEdit();
    else if (replying) stopReply();
    else close();
  });

  // Opened from a notification: wait for the sign-in, then show the box.
  let lastUser = '';
  let asked = false;
  const started = Date.now();
  setInterval(() => {
    // Phones: a round button above the pencil, next to the drawing tools.
    const pencil = document.querySelector('.dt-fab');
    if (pencil && fab.parentNode !== pencil.parentNode) pencil.after(fab);
    fab.hidden = !ready() || !isVipUser();
    syncPush();
    const user = ready() ? `${authState.user.id || authState.user.username}:${currentTier()}` : '';
    if (user !== lastUser) {
      lastUser = user;
      drawn.clear();
      pictures.clear();
      posts = [];
      list.replaceChildren();
      stopEdit();
      stopReply();
      if (!user) close();
      refreshNow();
    }
    if (!openWhenReady) return;
    if (user) {
      openWhenReady = false;
      if (isVipUser()) open();
      else openVipModal();
    } else if (!asked && Date.now() - started > 5000) {
      asked = true;
      openLogin('Đăng nhập để xem kèo.');
    }
  }, 500);

  // New messages: often while the box is open, else once a minute for the badge.
  let lastCheck = Date.now();
  setInterval(() => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < (isOpen() ? 6000 : 60000)) return;
    lastCheck = Date.now();
    refresh();
  }, 2000);
  document.addEventListener('crazii-avatar', refreshNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
})();
