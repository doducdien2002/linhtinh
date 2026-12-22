const test = require('node:test');
const assert = require('node:assert/strict');
const { lessonsFor, canHearAudio } = require('../learn-access');
const data = require('../learn/lessons.json');

const locked = data.lessons.filter((lesson) => !lesson.free);
const free = data.lessons.filter((lesson) => lesson.free);

test('a course account gets every lesson in full', () => {
  assert.equal(lessonsFor(data, true), data);
});

test('a member gets the free lessons in full and only titles of the rest', () => {
  assert.ok(free.length > 0 && locked.length > 0);
  const { lessons } = lessonsFor(data, false);
  assert.equal(lessons.length, data.lessons.length);
  for (const [i, lesson] of lessons.entries()) {
    if (data.lessons[i].free) assert.deepEqual(lesson, data.lessons[i]);
    else {
      assert.deepEqual(Object.keys(lesson).sort(),
        ['frames', 'id', 'locked', 'minutes', 'no', 'part', 'subtitle', 'title']);
    }
  }
});

test('a member can only hear the narration of free lessons', () => {
  const freeIds = free.flatMap((l) => l.video.steps.map((s) => s.audio)).filter(Boolean);
  const lockedIds = locked.flatMap((l) => l.video.steps.map((s) => s.audio))
    .filter((id) => id && !freeIds.includes(id));
  assert.ok(freeIds.length > 0 && lockedIds.length > 0);
  assert.ok(freeIds.every((id) => canHearAudio(data, false, id)));
  assert.ok(lockedIds.every((id) => !canHearAudio(data, false, id) && canHearAudio(data, true, id)));
});
