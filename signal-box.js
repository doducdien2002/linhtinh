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
  const rebuildButton = panel.querySelector('.sb-rebuild');
  const settings = panel.querySelector('.sb-settings');
  const pushSwitch = panel.querySelector('.sb-push-on input');
  const soundSwitch = panel.querySelector('.sb-sound input');
  const askPush = panel.querySelector('.sb-ask-push');
  const jump = panel.querySelector('.sb-jump');
  const today = panel.querySelector('.sb-today');
  const fab = document.querySelector('#signalBoxFab');
  const viewer = document.querySelector('#signalBoxViewer');
  const newOrder = form.querySelector('.sb-new-order');
  const orderDialog = document.querySelector('#orderDialog');
  const orderForm = orderDialog.querySelector('form');
  const SEEN_KEY = 'craziiSignalBoxSeen';
  const MAX_IMAGE = 880000; // characters, just under the server's limit
  const GROUP_MS = 5 * 60 * 1000; // messages this close, by one sender, are one group
  const SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2M9 9.5v.5M15 9.5v.5"/></svg>';
  const EVENT_ICONS = {
    win: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    loss: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    fill: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 7l5 5-5 5"/></svg>',
  };
  const REACTIONS = ['❤️', '👍', '🔥', '😂', '😮', '🙏'];
  const touch = matchMedia('(pointer: coarse)').matches;

  let posts = []; // oldest first
  let loaded = false; // the first list has come
  let state = { canPost: false, isAdmin: false, membersCanChat: false };
  let picture = ''; // new picture, a data URL
  let editing = null; // { id, hasImage }: the message being changed
  let replying = ''; // id of the message being answered
  let onlyOrders = false;
  let picker = ''; // id of the message whose menu is open
  let menuOpen = false;
  const pictures = new Map(); // post id + edit time -> data URL
  const drawn = new Map(); // post id -> { key, element }
  const known = new Set(); // ids already shown: only others slide in
  let outbox = []; // my messages on their way: shown at once, like a sent one
  let popup = null; // the open message menu
  let missed = 0; // messages that came while reading further up
  let glideUntil = 0; // a smooth scroll to the end runs until then
  let openWhenReady = new URLSearchParams(location.search).has('keo');
  if (openWhenReady) history.replaceState(null, '', location.pathname);

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const isOpen = () => !panel.hidden && !panel.classList.contains('closing');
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
    head.append(node('b', '', order.side), node('span', '', order.number ? `Lệnh ${order.number}` : 'XAUUSD'), node('em', '', order.manual ? 'Admin' : `RT ${order.frame || 'M30'}${order.rebuilt ? ' · tính lại' : order.frame ? ' · thuận H1' : ''}`));
    const levels = node('dl');
    const steps = node('ol');
    const hits = order.tpHits || [];
    const level = (label, value, className) => {
      const cell = node('div', className);
      cell.append(node('dt', '', label), node('dd', '', value));
      levels.append(cell);
    };
    const entry = order.avgEntry || order.entry; // pips count from here
    level(order.avgEntry ? `Entry · khớp ${price(entry)}` : 'Entry', order.entryFar === order.entry ? price(order.entry) : `${price(order.entry)} – ${price(order.entryFar)}`, 'entry');
    level('SL', price(order.sl), order.result === 'SL' ? 'sl hit' : 'sl');
    order.tps.forEach((tp, index) => {
      const name = `TP${index + 1}`;
      const step = node('li', hits.includes(name) ? 'hit' : '', hits.includes(name) ? `${name} ✓` : name);
      step.append(node('b', '', price(tp)), `+${Math.round(Math.abs(tp - entry) * 10)}`);
      steps.append(step);
    });
    card.append(head, levels, steps);
    let status = `Chờ M5 đóng nến ${order.side === 'BUY' ? 'xanh' : 'đỏ'} rồi vào ${order.side}`;
    if (order.frame) status = 'Đã chạm Entry, đang chạy';
    if (order.manual) status = order.pending ? 'Chờ giá tới Entry' : 'Đã khớp, đang chạy';
    if (order.result === 'CANCEL') status = 'Đã hủy';
    else if (order.result === 'SL') status = hits.length ? `Đã ăn ${hits.at(-1)}, lệnh đóng` : 'Đã chạm SL, lệnh đóng';
    else if (order.result === 'BE') status = `Đã ăn ${hits.at(-1)}, lệnh đóng`;
    else if (order.result) status = `Đã ăn ${order.tps.length > 1 ? `đủ ${order.tps.length} TP` : 'TP'}, lệnh xong`;
    else if (hits.length) status = `Đã ăn ${hits.at(-1)}, đang chạy tiếp`;
    const mood = order.result === 'SL' && !hits.length ? 'loss' : order.result === 'CANCEL' ? 'off' : hits.length ? 'win' : 'wait';
    card.append(node('p', mood, status));
    return card;
  }

  // "✅ LỆNH 4 BUY · TP1 +50 pip" and the lines under it, as one row.
  function eventRow(post) {
    const [title, ...lines] = post.text.split('\n');
    const match = title.match(/LỆNH (\d+(?: \(\d\d\/\d\d\))?) (BUY|SELL) · (.+?)(?: ([+-]\d+) pip)?$/);
    if (!match || !EVENT_ICONS[post.tone]) return null;
    const [, number, side, what, pips] = match;
    const row = action(`sb-event ${post.tone}`, '', () => post.replyTo && showPost(post.replyTo));
    const icon = node('i');
    icon.innerHTML = EVENT_ICONS[post.tone];
    const words = node('span');
    words.append(node('b', '', `Lệnh ${number} ${side} · ${what}`), node('small', '', lines.join('\n')));
    row.append(icon, words);
    if (pips) row.append(node('strong', '', pips));
    return row;
  }

  // Wins, losses and pips of today's orders, counted like the 23:00 summary:
  // the furthest TP reached, or the SL.
  function syncToday() {
    const orders = posts.filter((post) => post.order && post.order.result !== 'CANCEL' && dayName(post.createdAt) === 'Hôm nay').map((post) => post.order);
    let pips = 0;
    let won = 0;
    let lost = 0;
    for (const order of orders) {
      const hits = (order.tpHits || []).length;
      if (hits) {
        won += 1;
        pips += Math.abs(order.tps[hits - 1] - (order.avgEntry || order.entry)) * 10;
      } else if (order.result === 'SL') {
        lost += 1;
        pips -= Math.abs(order.sl - (order.avgEntry || order.entry)) * 10;
      }
    }
    const count = (value, label) => {
      const part = node('span');
      part.append(node('b', '', String(value)), ` ${label}`);
      return part;
    };
    today.hidden = !orders.length;
    today.replaceChildren(
      count(won, 'thắng'), count(lost, 'thua'), count(orders.length - won - lost, 'đang mở'),
      node('strong', pips < 0 ? 'loss' : '', `${pips < 0 ? '' : '+'}${Math.round(pips)} pip`),
    );
  }

  const nearEnd = () => Date.now() < glideUntil || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  function toEnd(smooth = false) {
    const glide = smooth === true && !calm.matches;
    glideUntil = glide ? Date.now() + 500 : 0;
    list.scrollTo({ top: list.scrollHeight, behavior: glide ? 'smooth' : 'auto' });
  }

  function syncJump() {
    const away = !nearEnd();
    if (!away) missed = 0;
    jump.classList.toggle('shown', away);
    jump.tabIndex = away ? 0 : -1;
    jump.dataset.count = missed > 9 ? '9+' : String(missed || '');
  }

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
    if (post.text && !post.order) links.append(action('', 'Sao chép', () => copyText(post)));
    if (state.canPost) links.append(action('', 'Trả lời', () => startReply(post)));
    if (canEdit) links.append(action('', 'Sửa', () => startEdit(post)));
    if (canDelete) links.append(action('danger', 'Xóa', (event) => removePost(post, event.currentTarget)));
    if (state.isAdmin && post.order?.manual && post.order.pending && !post.order.result) {
      links.append(action('danger', 'Hủy lệnh', (event) => cancelOrder(post, event.currentTarget)));
    }
    if (links.childElementCount) menu.append(links);
    return menu;
  }

  // The server's messages: a new order, what became of one, or the day summary.
  function nameOf(post) {
    if (post.kind !== 'rt') return post.author || 'Admin';
    if (post.order) return 'Lệnh tự động';
    return post.tone === 'summary' ? 'Tổng kết' : 'Cập nhật lệnh';
  }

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
    glideUntil = 0;
    element.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
    element.classList.remove('found');
    void element.offsetWidth; // restarts the highlight
    element.classList.add('found');
  }

  const sender = (post) => (post.mine ? 'me' : `${post.kind}:${nameOf(post)}`);
  const together = (a, b) => Boolean(a && b) && sender(a) === sender(b) && !(a.kind === 'rt' && (a.order || b.order))
    && dayName(a.createdAt) === dayName(b.createdAt)
    && Date.parse(b.createdAt) - Date.parse(a.createdAt) < GROUP_MS;

  function bubble(post, first, last) {
    const side = post.order?.side;
    const item = node('article', `sb-msg ${post.kind}${post.mine ? ' mine' : ''}${first ? ' first' : ''}${last ? ' last' : ''}${post.sending ? ' sending' : ''}${post.failed ? ' failed' : ''}`);
    item.dataset.id = post.id;
    const event = post.kind === 'rt' && !post.order && post.text ? eventRow(post) : null;
    if (side) item.classList.add(side === 'BUY' ? 'buy' : 'sell');
    if (!post.mine) {
      const name = nameOf(post);
      if (first && !event) item.append(node('div', 'sb-name', name));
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
    if (event) body.append(event);
    else if (post.replyTo) body.append(quote(post));
    if (post.order) body.append(orderCard(post.order));
    // An automatic order's text says the same as its card.
    if (post.text && !event && !(post.order && post.kind === 'rt')) body.append(node('p', post.tone ? `sb-text tone-${post.tone}` : 'sb-text', post.text));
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

    if (post.sending || post.failed) {
      if (post.failed) item.append(action('sb-retry', 'Chưa gửi được. Bấm để gửi lại', () => deliver(post)));
      else item.append(node('time', '', 'Đang gửi…'));
      return item;
    }
    const more = action('sb-more', '', () => {
      picker = picker === post.id ? '' : post.id;
      syncMenu();
    });
    more.innerHTML = SMILE;
    more.setAttribute('aria-label', 'Thả cảm xúc, tùy chọn');
    more.setAttribute('aria-expanded', 'false');
    item.append(more);

    if (last || post.editedAt) {
      const time = new Date(post.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      item.append(node('time', '', post.editedAt ? `${time} · đã sửa` : time));
    }
    return item;
  }

  // The menu floats over its message, so opening it moves and redraws nothing.
  function syncMenu() {
    const element = picker && drawn.get(picker)?.element;
    if (popup && popup.parentNode === element) return;
    if (popup) {
      popup.parentNode?.querySelector('.sb-more')?.setAttribute('aria-expanded', 'false');
      popup.parentNode?.classList.remove('picked');
      popup.remove();
      popup = null;
    }
    const post = element && posts.find((item) => item.id === picker);
    if (!post) return;
    popup = messageMenu(post);
    element.append(popup);
    element.classList.add('picked');
    element.querySelector('.sb-more')?.setAttribute('aria-expanded', 'true');
    // Above the message, or below it where there is no room.
    if (popup.getBoundingClientRect().top < list.getBoundingClientRect().top) popup.classList.add('below');
    popup.scrollIntoView({ block: 'nearest' });
  }

  // Puts the messages in the list and leaves those already in place alone.
  function place(elements) {
    const wanted = new Set(elements);
    for (const child of [...list.children]) if (!wanted.has(child)) child.remove();
    elements.forEach((element, index) => {
      if (list.children[index] !== element) list.insertBefore(element, list.children[index] || null);
    });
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
    rebuildButton.hidden = !state.isAdmin;
    newOrder.hidden = !state.isAdmin || Boolean(editing);
    chatSwitch.checked = state.membersCanChat;
    subtitle.textContent = state.membersCanChat ? 'Đang mở chat cho thành viên' : 'XAUUSD · RT M30 và kèo admin';
    tabs.hidden = !posts.some((post) => post.kind === 'member');
    if (tabs.hidden) onlyOrders = false;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(Boolean(tab.dataset.orders) === onlyOrders));
  }

  function draw() {
    syncControls();
    const shown = [...(onlyOrders ? posts.filter((post) => post.kind !== 'member') : posts), ...outbox];
    const stay = nearEnd();
    // Reading further up: the message at the top edge stays where it is.
    const edge = list.getBoundingClientRect().top;
    const anchor = stay ? null : [...drawn].find(([, { element }]) => element.getBoundingClientRect().bottom > edge);
    const anchorTop = anchor?.[1].element.getBoundingClientRect().top;
    const arrived = known.size ? shown.filter((post) => !known.has(post.id)) : [];
    const elements = [];
    const ids = new Set();
    shown.forEach((post, index) => {
      const before = shown[index - 1];
      const day = dayName(post.createdAt);
      if (!before || dayName(before.createdAt) !== day) {
        elements.push([...list.children].find((item) => item.className === 'sb-day' && item.textContent === day) || node('div', 'sb-day', day));
      }
      const first = !together(before, post);
      const last = !together(post, shown[index + 1]);
      ids.add(post.id);
      // An unchanged message keeps its element, so pictures do not flicker.
      const original = post.replyTo && posts.find((item) => item.id === post.replyTo);
      const key = JSON.stringify([post, state, first, last, original && excerpt(original)]);
      if (drawn.get(post.id)?.key !== key) drawn.set(post.id, { key, element: bubble(post, first, last) });
      const { element } = drawn.get(post.id);
      if (arrived.includes(post)) {
        element.classList.add('fresh');
        element.addEventListener('animationend', () => element.classList.remove('fresh'), { once: true });
      }
      known.add(post.id);
      elements.push(element);
    });
    for (const id of drawn.keys()) if (!ids.has(id)) drawn.delete(id);
    if (!shown.length && !loaded) {
      const waiting = node('div', 'sb-loading');
      waiting.append(node('i'), node('i'));
      elements.push(waiting);
    } else if (!shown.length) {
      const empty = node('div', 'sb-empty');
      empty.append(node('span', 'sb-avatar', 'KC'), node('strong', '', 'Chưa có kèo nào'), node('p', '', state.isAdmin
        ? 'Nhắn kèo hoặc plan đầu tiên ở ô bên dưới. Lệnh RT M30 sẽ tự vào đây.'
        : 'Khi giá chạm ô RT M30 thuận xu hướng H1 hoặc admin gửi kèo, bạn sẽ thấy ở đây.'));
      elements.push(empty);
    }
    place(elements);
    if (stay) toEnd(arrived.length > 0);
    else {
      const element = anchor && drawn.get(anchor[0])?.element;
      if (element) list.scrollTop += element.getBoundingClientRect().top - anchorTop;
      missed += arrived.filter((post) => !post.mine).length;
    }
    syncMenu();
    syncJump();
    syncToday();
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
      // My message may be in this answer already: the next one brings it.
      if (outbox.some((post) => post.sending)) return;
      posts = data.posts;
      state = { canPost: data.canPost, isAdmin: data.isAdmin, membersCanChat: data.membersCanChat };
      const wasLoaded = loaded;
      loaded = true;
      if (!wasLoaded || JSON.stringify([posts, state]) !== before || !list.childElementCount) draw();
    } catch (error) {
      if (isOpen()) say(`Không tải được tin: ${error.message}`, true);
    }
  }

  // Asks the server again even when an older request is still on its way.
  async function refreshNow() {
    if (refreshing) await refreshing;
    await refresh();
  }

  const swapPost = (changed) => {
    posts = posts.map((item) => (item.id === changed.id ? changed : item));
    draw();
  };

  // Shown at once; the server's answer follows.
  async function react(post, emoji) {
    picker = '';
    const reactions = { ...post.reactions };
    const add = (name, step) => {
      reactions[name] = (reactions[name] || 0) + step;
      if (reactions[name] < 1) delete reactions[name];
    };
    if (post.myReaction) add(post.myReaction, -1);
    const myReaction = post.myReaction === emoji ? '' : emoji;
    if (myReaction) add(myReaction, 1);
    swapPost({ ...post, reactions, myReaction });
    if (myReaction) drawn.get(post.id)?.element.querySelector('.sb-pills .mine')?.classList.add('pop');
    try {
      const { post: changed } = await call('react', { id: post.id, emoji });
      swapPost(changed);
    } catch (error) {
      swapPost(post);
      say(error.message, true);
    }
  }

  async function copyText(post) {
    picker = '';
    syncMenu();
    try {
      await navigator.clipboard.writeText(post.text);
      say('Đã sao chép.');
    } catch (error) {
      say('Trình duyệt không cho sao chép.', true);
    }
  }

  // Messages leave one after the other, in the order they were written.
  let sending = Promise.resolve();
  let sentCount = 0;
  function deliver(post) {
    Object.assign(post, { sending: true, failed: false });
    say('');
    draw();
    sending = sending.then(async () => {
      try {
        const { post: saved, sent } = await call('post', { text: post.text, image: post.picture, notify: post.notify, replyTo: post.replyTo });
        known.add(saved.id); // it is on screen already
        if (post.picture) pictures.set(`${saved.id}:`, post.picture);
        outbox = outbox.filter((item) => item !== post);
        if (!posts.some((item) => item.id === saved.id)) posts = [...posts, saved];
        if (sent?.failed) say('Đã gửi, nhưng chưa báo được về điện thoại.', true);
        else if (sent && !sent.members) say('Đã gửi. Chưa có máy nào bật 🔔 nên chưa máy nào được báo.');
        else if (sent) say(`Đã gửi và báo tới ${sent.devices} máy của ${sent.members} người bật 🔔.`);
      } catch (error) {
        Object.assign(post, { sending: false, failed: true });
        say(error.message, true);
      }
      draw();
    });
    return sending;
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
    if (!editing) {
      sentCount += 1;
      const post = {
        id: `sending-${sentCount}`, kind: state.isAdmin ? 'admin' : 'member', mine: true, text, picture, hasImage: Boolean(picture),
        notify: notifyInput.checked, replyTo: replying, reactions: {}, myReaction: '', createdAt: new Date().toISOString(),
      };
      if (picture) pictures.set(`${post.id}:`, picture);
      outbox.push(post);
      stopReply();
      textInput.value = '';
      setPicture('');
      fitText();
      say('');
      deliver(post);
      toEnd(true);
      if (touch) textInput.focus(); // keeps the keyboard up
      return;
    }
    send.disabled = true;
    say('');
    try {
      const payload = { id: editing.id, text };
      // Left out: the server keeps the picture that is there.
      if (picture || !editing.hasImage) payload.image = picture;
      await call('edit', payload);
      stopEdit();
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
    syncMenu();
  });

  // --- gestures ---------------------------------------------------------------------
  // Double tap: ❤️. On a touch screen also: hold for the menu, pull a message to
  // the right to answer it, pull the header down to close.
  const HOLD_MS = 380;
  const PULL = 56; // pixels that count as a pull
  let gesture = null;
  let lastTap = { id: '', at: 0 };
  let swallowClick = false;
  const postOf = (element) => posts.find((item) => item.id === element?.dataset.id);

  function endGesture() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    gesture.element.classList.remove('pulling');
    gesture.element.style.removeProperty('--pull');
    gesture = null;
  }

  list.addEventListener('pointerdown', (event) => {
    glideUntil = 0;
    endGesture();
    const element = event.target.closest('.sb-msg');
    if (!postOf(element) || event.button || event.target.closest('.sb-popup, .sb-more')) return;
    gesture = { element, x: event.clientX, y: event.clientY, pull: 0, finger: event.pointerType !== 'mouse', button: Boolean(event.target.closest('button')) };
    if (!gesture.finger) return;
    gesture.timer = setTimeout(() => {
      swallowClick = true;
      picker = element.dataset.id;
      navigator.vibrate?.(12);
      endGesture();
      syncMenu();
    }, HOLD_MS);
  });
  list.addEventListener('pointermove', (event) => {
    if (!gesture) return;
    const x = event.clientX - gesture.x;
    const y = event.clientY - gesture.y;
    if (Math.hypot(x, y) < 9 && !gesture.pull) return;
    clearTimeout(gesture.timer);
    gesture.moved = true;
    if (!gesture.finger || !state.canPost || (!gesture.pull && Math.abs(y) > Math.abs(x))) return;
    gesture.pull = Math.max(1, Math.min(PULL + 16, x * 0.8));
    gesture.element.classList.add('pulling');
    gesture.element.style.setProperty('--pull', gesture.pull);
  });
  list.addEventListener('pointerup', (event) => {
    if (!gesture) return;
    const { element, pull, moved, button: onButton } = gesture;
    endGesture();
    const post = postOf(element);
    if (pull) swallowClick = true;
    if (pull >= PULL) startReply(post);
    if (moved || onButton || picker) return;
    const now = Date.now();
    if (lastTap.id === post.id && now - lastTap.at < 320) {
      event.preventDefault();
      getSelection()?.removeAllRanges();
      lastTap = { id: '', at: 0 };
      react(post, '❤️');
    } else lastTap = { id: post.id, at: now };
  });
  list.addEventListener('pointercancel', endGesture);
  list.addEventListener('contextmenu', (event) => {
    if (touch) event.preventDefault();
  });
  // The click that ends a hold or a pull is not a tap on what is under it. Not
  // every browser sends one, so the next touch anywhere starts afresh.
  panel.addEventListener('pointerdown', () => {
    swallowClick = false;
  }, true);
  panel.addEventListener('click', (event) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  list.addEventListener('wheel', () => {
    glideUntil = 0;
  }, { passive: true });
  list.addEventListener('scroll', syncJump, { passive: true });
  jump.addEventListener('click', () => {
    toEnd(true);
    syncJump();
  });

  const head = panel.querySelector('.sb-head');
  const box = panel.querySelector('.sb-window');
  let headStart = null;
  head.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' && !event.target.closest('button')) headStart = event.clientY;
  });
  const headMove = (event) => {
    if (headStart === null) return;
    box.style.transition = 'none';
    box.style.transform = `translateY(${Math.max(0, event.clientY - headStart)}px)`;
  };
  const headEnd = (event) => {
    if (headStart === null) return;
    const far = event.type === 'pointerup' && event.clientY - headStart > 110;
    headStart = null;
    box.style.transition = '';
    if (far) close();
    else box.style.transform = '';
  };
  window.addEventListener('pointermove', headMove);
  window.addEventListener('pointerup', headEnd);
  window.addEventListener('pointercancel', headEnd);

  // The phone's keyboard covers the page: keep the text field above it.
  window.visualViewport?.addEventListener('resize', () => {
    if (!touch) return;
    const stay = nearEnd();
    const { height, offsetTop } = window.visualViewport;
    panel.style.bottom = `${Math.max(0, Math.round(window.innerHeight - height - offsetTop))}px`;
    if (stay && isOpen()) toEnd();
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

  rebuildButton.addEventListener('click', async () => {
    if (!isSure(rebuildButton, 'Bấm lần nữa: xóa kèo cũ và dựng lại')) return;
    rebuildButton.disabled = true;
    say('Đang dựng lại kho kèo, chờ một chút…');
    try {
      const { orders, manual, removed } = await call('rebuild-orders');
      menuOpen = false;
      await refreshNow();
      draw();
      toEnd();
      say(`Xong: ${orders} lệnh RT và ${manual} lệnh admin, đã xóa ${removed} tin cũ.`);
    } catch (error) {
      say(error.message, true);
    } finally {
      rebuildButton.disabled = false;
    }
  });

  // --- open / close -----------------------------------------------------------------
  let closing = 0;
  async function open() {
    clearTimeout(closing);
    panel.classList.remove('closing');
    box.style.transform = '';
    panel.hidden = false;
    say('');
    if (posts.length) draw();
    toEnd();
    await refreshNow();
    toEnd();
  }

  function close() {
    if (panel.hidden) return;
    picker = '';
    menuOpen = false;
    syncMenu();
    syncControls();
    panel.classList.add('closing');
    clearTimeout(closing);
    closing = setTimeout(() => {
      panel.hidden = true;
      panel.classList.remove('closing');
      box.style.transform = '';
    }, calm.matches ? 0 : 190);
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
      syncMenu();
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
      known.clear();
      pictures.clear();
      outbox = [];
      posts = [];
      loaded = false;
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
