const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanPost, createFeed, createRateLimit, viewPost } = require('../signal-feed');
const { createLocalFirestore } = require('../local-firestore');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('a post needs text or a picture, and only real picture types', () => {
  assert.throws(() => cleanPost({ text: '  ' }), /Hãy nhập/);
  assert.throws(() => cleanPost({ image: 'data:image/svg+xml;base64,PHN2Zz4=' }), /không hợp lệ/);
  assert.throws(() => cleanPost({ image: 'https://example.com/a.png' }), /không hợp lệ/);
  assert.throws(() => cleanPost({ image: `data:image/png;base64,${'A'.repeat(900001)}` }), /quá nặng/);
  assert.throws(() => cleanPost({ text: 'a'.repeat(2001) }), /dài quá/);
  assert.deepEqual(cleanPost({ text: ' BUY 3600 ' }), { text: 'BUY 3600', image: '' });
  assert.equal(cleanPost({ image: PNG }).image, PNG);
});

test('posts are listed newest first, once each, and can be deleted', async () => {
  let clock = Date.UTC(2026, 11, 28);
  const db = createLocalFirestore();
  const make = () => createFeed({ requireDb: () => db, postsName: 'p', imagesName: 'i', now: () => clock });
  const feed = make();
  await feed.add({ id: 'a', text: 'một' });
  clock += 1000;
  await feed.add({ id: 'b', text: 'hai' }, PNG);
  assert.equal(await feed.add({ id: 'a', text: 'lặp' }), null);
  assert.deepEqual((await feed.list()).map((post) => [post.id, post.hasImage]), [['b', true], ['a', false]]);
  assert.equal(await feed.image('b'), PNG);
  assert.equal(JSON.stringify(await feed.list()).includes('base64'), false);
  // After a restart they are read back in the same order.
  assert.deepEqual((await make().list()).map((post) => post.id), ['b', 'a']);
  await feed.remove('b');
  assert.deepEqual((await feed.list()).map((post) => post.id), ['a']);
  assert.equal(await feed.image('b'), '');
});

test('editing keeps, replaces or removes the picture and marks the message', async () => {
  const feed = createFeed({ requireDb: ((db) => () => db)(createLocalFirestore()), postsName: 'p', imagesName: 'i' });
  await feed.add({ id: 'a', text: 'một' }, PNG);
  const kept = await feed.edit('a', { text: 'hai' });
  assert.deepEqual([kept.text, kept.hasImage, Boolean(kept.editedAt)], ['hai', true, true]);
  assert.equal(await feed.image('a'), PNG);
  assert.equal((await feed.edit('a', { text: 'ba', image: '' })).hasImage, false);
  assert.equal(await feed.image('a'), '');
  await assert.rejects(feed.edit('a', { text: '' }), /Hãy nhập/);
  await assert.rejects(feed.edit('gone', { text: 'x' }), /không còn/);
});

test('one reaction per person, taken back by a second tap, ids never shown', async () => {
  const feed = createFeed({ requireDb: ((db) => () => db)(createLocalFirestore()), postsName: 'p', imagesName: 'i' });
  await feed.add({ id: 'a', text: 'một', authorId: 'boss' });
  await feed.react('a', 'u1', '👍');
  await feed.react('a', 'u2', '👍');
  const post = await feed.react('a', 'u1', '🔥');
  assert.deepEqual(viewPost(post, 'u1').reactions, { '👍': 1, '🔥': 1 });
  assert.equal(viewPost(post, 'u1').myReaction, '🔥');
  assert.equal(/u2|boss/.test(JSON.stringify(viewPost(post, 'u1'))), false);
  assert.equal(viewPost(post, 'boss').mine, true);
  assert.deepEqual(viewPost(await feed.react('a', 'u1', '🔥'), 'u1').reactions, { '👍': 1 });
  await assert.rejects(feed.react('a', 'u1', '<b>'), /không hợp lệ/);
});

test('members cannot flood the chat', () => {
  let clock = 0;
  const limit = createRateLimit(2, 1000, () => clock);
  limit('a');
  limit('a');
  assert.throws(() => limit('a'), /hơi nhanh/);
  limit('b');
  clock = 1001;
  limit('a');
});
