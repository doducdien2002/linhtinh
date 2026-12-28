// Profile pictures. A picture is asked for by a random key that changes with
// every new one, so no user id ever leaves the server and browsers can keep it.
// Server only: listed in blockedFileNames of server.js.
const crypto = require('crypto');

const MAX_AVATAR = 80000; // characters of the data URL; the page sends 192 px

function avatarError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// '' removes the picture.
function cleanAvatar(input) {
  const image = String(input || '');
  if (!image) return '';
  const data = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(image)?.[1];
  const bytes = data ? Buffer.from(data, 'base64') : null;
  if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw avatarError('Ảnh không hợp lệ. Hãy chọn ảnh khác.');
  if (image.length > MAX_AVATAR) throw avatarError('Ảnh quá nặng, hãy chọn ảnh khác.');
  return image;
}

function createAvatars({ requireDb, ownersName, imagesName }) {
  const keys = new Map(); // user id -> key, '' without a picture

  async function keyOf(userId) {
    if (!userId) return '';
    if (!keys.has(userId)) {
      const document = await requireDb().collection(ownersName).doc(userId).get();
      keys.set(userId, (document.exists && document.data().key) || '');
    }
    return keys.get(userId);
  }

  async function set(userId, input) {
    const image = cleanAvatar(input);
    const db = requireDb();
    const owner = db.collection(ownersName).doc(userId);
    const saved = await owner.get();
    const old = saved.exists ? saved.data().key : '';
    const key = image ? crypto.randomBytes(16).toString('hex') : '';
    if (key) await db.collection(imagesName).doc(key).set({ image });
    await owner.set({ key });
    keys.set(userId, key);
    if (old) await db.collection(imagesName).doc(old).delete();
    return key;
  }

  // The JPEG itself, or null.
  async function read(key) {
    if (!/^[0-9a-f]{32}$/.test(key)) return null;
    const document = await requireDb().collection(imagesName).doc(key).get();
    return document.exists ? Buffer.from(document.data().image.split(',')[1], 'base64') : null;
  }

  return { keyOf, set, read };
}

module.exports = { cleanAvatar, createAvatars };
