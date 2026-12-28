// Phone layout, TradingView-app style: the top bar keeps only the symbol, the
// timeframes, TIN HIỆU and a ☰ button; every other control moves into a bottom
// sheet. The same DOM nodes are moved (listeners stay), and put back when the
// screen gets wide again.
(function () {
  'use strict';

  const query = window.matchMedia('(max-width: 620px)');
  const toolbar = document.querySelector('.toolbar');
  const actions = document.querySelector('.chart-actions');
  if (!toolbar || !actions) return;

  const sections = [
    {
      title: 'Tài khoản',
      pick: () => [document.querySelector('.account-actions')],
    },
    {
      title: 'Kèo',
      pick: () => [document.querySelector('#signalBoxButton'), document.querySelector('#pushNotificationButton')],
    },
    {
      title: 'Khóa học',
      pick: () => [document.querySelector('#learnButton')],
    },
    {
      title: 'Chỉ báo',
      pick: () => [
        document.querySelector('.signal-filter'),
        ...[...actions.querySelectorAll('.rt-control')],
      ],
    },
    {
      title: 'Biểu đồ',
      pick: () => [
        ...[...actions.querySelectorAll('.icon-button[data-action]')],
        document.querySelector('#reloadButton'),
        document.querySelector('#priceAlertButton'),
        document.querySelector('#advancedControlsButton'),
      ],
    },
    {
      title: 'Nguồn dữ liệu',
      pick: () => [document.querySelector('#tokenInput')],
    },
  ];

  // Sheet + backdrop + ☰ button.
  const backdrop = document.createElement('div');
  backdrop.className = 'm-backdrop hidden';
  const sheet = document.createElement('div');
  sheet.className = 'm-sheet hidden';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Công cụ');
  sheet.innerHTML = '<div class="m-sheet-head"><span class="m-sheet-handle"></span><strong>Công cụ</strong><button type="button" class="m-sheet-close" aria-label="Đóng">✕</button></div><div class="m-sheet-body"></div>';
  const body = sheet.querySelector('.m-sheet-body');
  const groups = sections.map((section) => {
    const group = document.createElement('section');
    group.className = 'm-sheet-group';
    group.innerHTML = `<h3>${section.title}</h3><div class="m-sheet-row"></div>`;
    body.appendChild(group);
    return { ...section, row: group.querySelector('.m-sheet-row') };
  });
  document.body.append(backdrop, sheet);

  const menuButton = document.createElement('button');
  menuButton.type = 'button';
  menuButton.className = 'icon-button m-menu-button';
  menuButton.setAttribute('aria-label', 'Mở công cụ');
  menuButton.innerHTML = '<span></span><span></span><span></span>';
  actions.appendChild(menuButton);

  // Where each moved node came from, so it can go back.
  const homes = new Map();

  function moveIn() {
    for (const group of groups) {
      for (const node of group.pick()) {
        if (!node || homes.has(node)) continue;
        const marker = document.createComment('m-home');
        node.parentNode.insertBefore(marker, node);
        homes.set(node, marker);
        group.row.appendChild(node);
      }
    }
  }

  function moveOut() {
    for (const [node, marker] of homes) {
      marker.parentNode?.insertBefore(node, marker);
      marker.remove();
    }
    homes.clear();
    close();
  }

  function open() {
    sheet.classList.remove('hidden');
    backdrop.classList.remove('hidden');
    requestAnimationFrame(() => {
      sheet.classList.add('open');
      backdrop.classList.add('open');
    });
  }

  function close() {
    sheet.classList.remove('open');
    backdrop.classList.remove('open');
    window.setTimeout(() => {
      if (!sheet.classList.contains('open')) {
        sheet.classList.add('hidden');
        backdrop.classList.add('hidden');
      }
    }, 220);
  }

  menuButton.addEventListener('click', open);
  backdrop.addEventListener('click', close);
  sheet.querySelector('.m-sheet-close').addEventListener('click', close);
  // Settings panels (⚙ of Xu hướng / RT, the advanced panel) open on top of
  // the chart; close the sheet so they are not hidden behind it.
  body.addEventListener('click', (event) => {
    if (event.target.closest('.rt-gear, #advancedControlsButton, #priceAlertButton, #signalBoxButton, #logoutButton, #adminButton, [data-action]')) close();
  });

  function apply() {
    document.body.classList.toggle('m-layout', query.matches);
    if (query.matches) moveIn();
    else moveOut();
  }

  query.addEventListener('change', apply);
  apply();
})();
