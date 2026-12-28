const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanAvatar, createAvatars } = require('../avatars');
const { createLocalFirestore } = require('../local-firestore');

const jpeg = (text) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from(text)]).toString('base64')}`;

test('only real JPEG data of a small size is taken', () => {
  assert.equal(cleanAvatar(''), '');
  assert.equal(cleanAvatar(jpeg('a')), jpeg('a'));
  for (const bad of ['https://x.vn/a.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,PHN2Zz4=', `${jpeg('a')}"`]) {
    assert.throws(() => cleanAvatar(bad), /không hợp lệ/);
  }
  assert.throws(() => cleanAvatar(jpeg('a'.repeat(70000))), /quá nặng/);
});

test('a new picture gets a new key, the old one is gone, and it can be removed', async () => {
  const db = createLocalFirestore();
  const make = () => createAvatars({ requireDb: () => db, ownersName: 'o', imagesName: 'i' });
  const avatars = make();
  assert.equal(await avatars.keyOf('u1'), '');
  const first = await avatars.set('u1', jpeg('một'));
  const second = await avatars.set('u1', jpeg('hai'));
  assert.notEqual(first, second);
  assert.equal(await avatars.read(first), null);
  assert.equal((await avatars.read(second)).subarray(2).toString(), 'hai');
  assert.equal(await make().keyOf('u1'), second);
  assert.equal(await avatars.keyOf('u2'), '');
  assert.equal(await avatars.read('../u1'), null);
  assert.equal(await avatars.set('u1', ''), '');
  assert.equal(await avatars.read(second), null);
});
