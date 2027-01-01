const test = require('node:test');
const assert = require('node:assert/strict');
const { accessState, cleanMt5Id, createMt5Access, lockUser, unlockUser, youtubeId } = require('../mt5-access');

const LATER = '2099-01-01T00:00:00.000Z';

// Three accounts: An is open with an ID, Binh is under the Exness lock, Chi is new.
function setup({ exness = [], ids = [], fails = false, configured = true } = {}) {
  const store = {
    users: [
      { id: 'an', username: 'an', enabled: true, status: 'active', mt5Id: '11111111' },
      { id: 'binh', username: 'binh', displayName: 'Bình', enabled: false, lockKind: 'mt5', blockedMt5Ids: ['22222222'] },
      { id: 'chi', username: 'chi', enabled: true, status: 'pending' },
    ],
    sessions: ['an', 'binh', 'chi'].map((id) => ({
      id: `s-${id}`, userId: id, deviceId: `d-${id}`, expiresAt: LATER, revokedAt: '2027-01-01', revokedReason: 'mt5',
    })),
  };
  const state = { store, settings: { ids, videoId: '' }, asked: [], saves: 0, time: Date.parse('2027-01-01T00:00:00Z') };
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const access = createMt5Access({
    loadStore: async () => state.store,
    saveStore: async () => { state.saves += 1; },
    loadSettings: async () => copy(state.settings),
    saveSettings: async (settings) => { state.settings = copy(settings); },
    partner: {
      isConfigured: configured,
      hasAccount: async (id) => {
        state.asked.push(id);
        if (fails) throw new Error('Exness trả lời 500');
        return exness.includes(id);
      },
    },
    now: () => state.time,
    log: () => {},
  });
  return { access, state, user: (id) => store.users.find((item) => item.id === id) };
}

test('an MT5 ID is 5 to 12 digits, spaces allowed', () => {
  assert.equal(cleanMt5Id(' 1234 5678 '), '12345678');
  for (const text of ['', null, '1234', '1234567890123', 'abc12345', '<b>12345</b>']) assert.equal(cleanMt5Id(text), '');
});

test('the video id is read from any YouTube link', () => {
  const id = 'dQw4w9WgXcQ';
  for (const link of [`https://www.youtube.com/watch?v=${id}`, `https://youtube.com/watch?list=x&v=${id}&t=3`, `https://youtu.be/${id}?si=abc`, `https://m.youtube.com/shorts/${id}`, `youtube.com/live/${id}`]) {
    assert.equal(youtubeId(link), id, link);
  }
  for (const link of ['', 'https://vimeo.com/123', `https://evil.com/youtu.be/${id}`, 'javascript:alert(1)', `https://youtu.be/${id}extra`]) assert.equal(youtubeId(link), '', link);
});

test('the plain lock is for an admin only, the Exness lock opens with an ID', () => {
  const user = { enabled: true, status: 'active' };
  assert.equal(accessState(user), 'open');
  const store = { users: [user], sessions: [] };
  lockUser(store, user);
  assert.equal(accessState(user), 'closed');
  lockUser(store, user, 'mt5');
  assert.equal(accessState(user), 'locked');
  assert.equal(accessState({ enabled: false }), 'closed'); // locked before the two kinds existed
  assert.equal(accessState({ ...user, role: 'admin' }), 'closed');
  assert.equal(accessState({ ...user, status: 'rejected' }), 'closed');
  assert.equal(accessState({ status: 'pending' }), 'new');
  assert.equal(accessState(undefined), 'closed');
});

test('a lock signs out everywhere, blocks the ID, and unlocking gives it back', () => {
  const user = { id: 'an', enabled: true, mt5Id: '11111111' };
  const store = { users: [user], sessions: [{ id: 's', userId: 'an' }] };
  lockUser(store, user, 'mt5');
  assert.equal(store.sessions[0].revokedReason, 'disabled');
  assert.equal(user.mt5Id, '');
  assert.deepEqual(user.blockedMt5Ids, ['11111111']);
  lockUser(store, user); // changed to the plain lock: the ID is not forgotten
  unlockUser(store, user);
  assert.equal(accessState(user), 'open');
  assert.equal(user.mt5Id, '11111111');
  assert.deepEqual(user.blockedMt5Ids, []);
});

test('an ID Exness knows opens the locked account', async () => {
  const { access, user } = setup({ exness: ['33333333'] });
  await access.submit('s-binh', 'd-binh', '3333 3333');
  assert.equal(accessState(user('binh')), 'open');
  assert.equal(user('binh').mt5Id, '33333333');
  assert.equal(user('binh').mt5Source, 'exness');
});

test('a new account opens with an ID on the list, without asking Exness', async () => {
  const { access, state, user } = setup({ ids: ['44444444'], fails: true });
  await access.submit('s-chi', 'd-chi', '44444444');
  assert.equal(accessState(user('chi')), 'open');
  assert.equal(user('chi').approvedBy, 'mt5-list');
  assert.deepEqual(state.asked, []);
});

test('unknown, blocked and used IDs leave the account locked', async () => {
  const { access, user } = setup({ exness: ['11111111', '22222222'] });
  await assert.rejects(access.submit('s-binh', 'd-binh', '99999999'), { status: 422, reason: 'mt5_invalid' });
  await assert.rejects(access.submit('s-binh', 'd-binh', '22222222'), { status: 422, reason: 'mt5_invalid' });
  await assert.rejects(access.submit('s-chi', 'd-chi', '22222222'), { status: 422, reason: 'mt5_invalid' });
  await assert.rejects(access.submit('s-binh', 'd-binh', '11111111'), { status: 422, reason: 'mt5_taken' });
  await assert.rejects(access.submit('s-binh', 'd-binh', 'abc'), { status: 400 });
  assert.equal(accessState(user('binh')), 'locked');
});

test('two accounts sending the same ID at once: one gets it', async () => {
  const { access, state } = setup({ exness: ['33333333'] });
  const results = await Promise.allSettled([access.submit('s-binh', 'd-binh', '33333333'), access.submit('s-chi', 'd-chi', '33333333')]);
  assert.deepEqual(results.map((item) => item.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(state.store.users.filter((user) => user.mt5Id === '33333333').length, 1);
});

test('no answer from Exness is not "invalid"', async () => {
  const { access, user } = setup({ fails: true });
  await assert.rejects(access.submit('s-binh', 'd-binh', '33333333'), { status: 503, reason: 'mt5_unavailable' });
  assert.equal(accessState(user('binh')), 'locked');
});

test('without an Exness key only the list counts', async () => {
  const { access, state } = setup({ configured: false, exness: ['33333333'] });
  await assert.rejects(access.submit('s-binh', 'd-binh', '33333333'), { status: 422 });
  assert.deepEqual(state.asked, []);
});

test('ten tries in ten minutes', async () => {
  const { access, state } = setup({ exness: ['33333333'] });
  for (let count = 0; count < 10; count += 1) await assert.rejects(access.submit('s-binh', 'd-binh', '99999999'), { status: 422 });
  await assert.rejects(access.submit('s-binh', 'd-binh', '33333333'), { status: 429 });
  state.time += 11 * 60 * 1000;
  await access.submit('s-binh', 'd-binh', '33333333');
});

test('only an ended session of a locked or new account, on its own device, may send an ID', async () => {
  const { access, state, user } = setup({ exness: ['33333333'] });
  await assert.rejects(access.submit('nothing', 'd-binh', '33333333'), { status: 401 });
  await assert.rejects(access.submit('s-binh', 'other-device', '33333333'), { status: 401 });
  await assert.rejects(access.submit('s-an', 'd-an', '33333333'), { status: 401, reason: 'reopened' }); // no way in without a password
  state.store.sessions[1].revokedReason = 'logout';
  await assert.rejects(access.submit('s-binh', 'd-binh', '33333333'), { status: 401 });
  state.store.sessions[1].revokedReason = 'disabled';
  lockUser(state.store, user('binh')); // the plain lock
  await assert.rejects(access.submit('s-binh', 'd-binh', '33333333'), { status: 401 });
});

test('the dialog is told the state and the video', async () => {
  const { access } = setup();
  await access.setVideo('https://youtu.be/dQw4w9WgXcQ');
  assert.deepEqual(await access.status('s-binh', 'd-binh'), { state: 'locked', username: 'Bình', videoId: 'dQw4w9WgXcQ' });
  assert.equal((await access.status('s-chi', 'd-chi')).state, 'new');
  assert.equal((await access.status('s-an', 'd-an')).state, 'open');
  await assert.rejects(access.setVideo('https://vimeo.com/1'), { status: 400 });
  assert.equal(await access.setVideo(''), '');
});

test('the admin list: only new IDs are added, and an added ID works again', async () => {
  const { access, state, user } = setup({ ids: ['44444444'] });
  assert.equal(await access.addIds('44444444\n55555555, 55555555; 22222222 abc'), 2);
  assert.deepEqual(state.settings.ids, ['55555555', '22222222', '44444444']);
  await assert.rejects(access.addIds('44444444'), { status: 400 });
  await access.submit('s-binh', 'd-binh', '22222222'); // was blocked
  assert.equal(user('binh').mt5Id, '22222222');
});

test('removing an ID puts its user under the Exness lock', async () => {
  const { access, state, user } = setup({ ids: ['11111111'] });
  assert.equal(await access.removeId('11111111'), 'an');
  assert.equal(accessState(user('an')), 'locked');
  assert.deepEqual(state.settings.ids, []);
  assert.equal(await access.removeId('77777777'), '');
});

test('the admin can test an ID and sees what Exness answered', async () => {
  const { access } = setup({ exness: ['11111111'] });
  assert.deepEqual(await access.test('11111111'), { id: '11111111', source: 'exness', usedBy: 'an', blocked: false });
  assert.deepEqual(await access.test('22222222'), { id: '22222222', source: '', usedBy: '', blocked: true });
  await assert.rejects(setup({ fails: true }).access.test('33333333'), /Exness trả lời 500/);
});
