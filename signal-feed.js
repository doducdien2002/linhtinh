// "Hộp kèo": the messages in the site's signal box. RT orders are added by the
// server, the rest is written by admins (and by members when an admin opened the
// chat). Pictures are kept apart from the messages so the list stays light.
const FEED_LIMIT = 100;
const RELOAD_MS = 10 * 60 * 1000;
const MAX_TEXT = 2000;
const MAX_IMAGE = 900000; // characters; a Firestore document holds 1 MB
const REACTIONS = ['❤️', '👍', '🔥', '😂', '😮', '🙏'];

function feedError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Checks what somebody wrote and returns the clean message. When editing, a
// missing `image` keeps the picture (`keepsImage`) and an empty one removes it.
function cleanPost(input, keepsImage = false) {
  const text = String(input?.text || '').trim();
  const image = String(input?.image || '');
  if (text.length > MAX_TEXT) throw feedError(`Nội dung dài quá ${MAX_TEXT} ký tự.`);
  if (image) {
    if (image.length > MAX_IMAGE) throw feedError('Ảnh quá nặng, hãy chọn ảnh nhỏ hơn.');
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(image)) throw feedError('Ảnh không hợp lệ. Dùng ảnh JPG, PNG hoặc WebP.');
  }
  if (!text && !image && !keepsImage) throw feedError('Hãy nhập nội dung hoặc chọn ảnh.');
  return { text, image };
}

// What one reader gets: reaction counts and their own, never other people's ids.
function viewPost(post, userId) {
  const { reactions = {}, authorId, ...rest } = post;
  const counts = {};
  for (const emoji of Object.values(reactions)) {
    if (emoji) counts[emoji] = (counts[emoji] || 0) + 1;
  }
  return { ...rest, mine: Boolean(authorId) && authorId === userId, reactions: counts, myReaction: reactions[userId] || '' };
}

function createFeed({ requireDb, postsName, imagesName, now = Date.now }) {
  let posts = null; // newest first
  let loadedAt = 0;

  async function list() {
    if (!posts || now() - loadedAt > RELOAD_MS) {
      const snapshot = await requireDb().collection(postsName).orderBy('createdAt', 'desc').limit(FEED_LIMIT).get();
      posts = snapshot.docs.map((document) => document.data());
      loadedAt = now();
    }
    return posts;
  }

  async function find(id) {
    const post = (await list()).find((item) => item.id === id);
    if (!post) throw feedError('Tin này không còn nữa.', 404);
    return post;
  }

  const save = (id, changes) => requireDb().collection(postsName).doc(id).set(changes, { merge: true });

  // Returns the saved post, or null when that id is already there.
  async function add(post, image = '') {
    const db = requireDb();
    const ref = db.collection(postsName).doc(post.id);
    if ((await ref.get()).exists) return null;
    const saved = { ...post, hasImage: Boolean(image), createdAt: new Date(now()).toISOString() };
    if (image) await db.collection(imagesName).doc(post.id).set({ image });
    await ref.set(saved);
    const current = await list();
    if (!current.some((item) => item.id === saved.id)) current.unshift(saved);
    current.length = Math.min(current.length, FEED_LIMIT);
    return saved;
  }

  // Changes made by the server itself; nothing to do when the message is gone.
  async function update(id, changes) {
    if (!(await requireDb().collection(postsName).doc(id).get()).exists) return;
    await save(id, changes);
    const post = (await list()).find((item) => item.id === id);
    if (post) Object.assign(post, changes);
  }

  async function edit(id, input) {
    const post = await find(id);
    const keeps = input.image === undefined && post.hasImage;
    const { text, image } = cleanPost(input, keeps);
    const ref = requireDb().collection(imagesName).doc(id);
    if (image) await ref.set({ image });
    else if (post.hasImage && !keeps) await ref.delete();
    const changes = { text, hasImage: keeps || Boolean(image), editedAt: new Date(now()).toISOString() };
    await save(id, changes);
    return Object.assign(post, changes);
  }

  // One reaction per person, like Messenger; the same one again takes it back.
  async function react(id, userId, emoji) {
    if (!REACTIONS.includes(emoji)) throw feedError('Cảm xúc không hợp lệ.');
    const post = await find(id);
    // '' rather than a missing key: a merge cannot delete.
    post.reactions = { ...post.reactions, [userId]: post.reactions?.[userId] === emoji ? '' : emoji };
    await save(id, { reactions: post.reactions });
    return post;
  }

  async function image(id) {
    const document = await requireDb().collection(imagesName).doc(id).get();
    return document.exists ? document.data().image : '';
  }

  async function remove(id) {
    const db = requireDb();
    await db.collection(postsName).doc(id).delete();
    await db.collection(imagesName).doc(id).delete();
    if (posts) posts = posts.filter((item) => item.id !== id);
  }

  // The saved messages were changed by somebody else: read them again.
  function reload() {
    posts = null;
  }

  return { list, find, add, update, edit, react, image, remove, reload };
}

// At most `max` messages per person in `windowMs`.
function createRateLimit(max, windowMs, now = Date.now) {
  const sent = new Map();
  return (userId) => {
    const recent = (sent.get(userId) || []).filter((time) => now() - time < windowMs);
    if (recent.length >= max) throw feedError('Bạn nhắn hơi nhanh, chờ một chút nhé.', 429);
    sent.set(userId, [...recent, now()]);
  };
}

module.exports = { cleanPost, createFeed, createRateLimit, viewPost };
