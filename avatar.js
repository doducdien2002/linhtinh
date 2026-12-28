// "Ảnh đại diện": everyone who signed in can set a picture. It shows in the
// account corner and next to their messages in the signal box.
// Uses app.js globals: authState, authPost. Buttons with data-avatar-open open it.
(function () {
  'use strict';

  const dialog = document.querySelector('#avatarDialog');
  const corner = document.querySelector('#accountAvatar');
  if (!dialog || !corner) return;

  const circle = dialog.querySelector('.av-circle');
  const fileInput = dialog.querySelector('[type=file]');
  const pick = dialog.querySelector('.av-pick');
  const remove = dialog.querySelector('.av-remove');
  const message = dialog.querySelector('.av-message');
  const SIZE = 192;

  let key = '';
  let owner = ''; // whose picture `key` is

  const userId = () => (authState.sessionId && authState.user ? String(authState.user.id) : '');
  const call = (payload = {}) => authPost('/api/account/avatar', { sessionId: authState.sessionId, ...payload });

  function fill(element) {
    const name = String(authState.user?.displayName || authState.user?.username || '').trim();
    if (!key) {
      element.textContent = userId() ? name.charAt(0).toUpperCase() : '';
      return;
    }
    const image = document.createElement('img');
    image.alt = '';
    image.src = `/api/avatar/${key}`;
    element.replaceChildren(image);
  }

  function draw() {
    corner.disabled = !userId();
    fill(corner);
    fill(circle);
    for (const element of document.querySelectorAll('[data-avatar-mine]')) fill(element);
    remove.hidden = !key;
  }

  async function sync() {
    const id = userId();
    if (id !== owner) {
      owner = id;
      key = '';
      if (!id) dialog.close();
      else {
        try {
          const { avatar } = await call();
          if (owner !== id) return;
          key = avatar;
        } catch (error) {
          owner = ''; // asked again at the next change
        }
      }
    }
    draw();
  }

  // The middle square of the photo, small enough to load at once.
  async function readSquare(file) {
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
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, SIZE, SIZE);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  async function save(work, done) {
    pick.classList.add('busy');
    fileInput.disabled = true;
    remove.disabled = true;
    message.classList.remove('error');
    message.textContent = 'Đang lưu…';
    try {
      key = (await call({ image: await work() })).avatar;
      message.textContent = done;
      draw();
      document.dispatchEvent(new Event('crazii-avatar'));
    } catch (error) {
      message.classList.add('error');
      message.textContent = error.message;
    } finally {
      pick.classList.remove('busy');
      fileInput.disabled = false;
      fileInput.value = '';
      remove.disabled = false;
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (file) save(() => readSquare(file), 'Đã đổi ảnh đại diện.');
  });
  remove.addEventListener('click', () => save(() => '', 'Đã xóa ảnh đại diện.'));
  dialog.querySelector('.av-done').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  // Escape closes this window only, not the signal box behind it.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-avatar-open]') || !userId()) return;
    message.textContent = '';
    draw();
    dialog.showModal();
  });
  document.addEventListener('crazii-auth', sync);
  sync();
})();
