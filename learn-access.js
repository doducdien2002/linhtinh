// Which lessons an account may open. A course account gets everything; any
// other signed-in member gets the free lessons (FREE in build_lessons.py) in
// full, and only the title row of the rest, so locked content never leaves
// the server.
const lockedFields = ['id', 'no', 'part', 'title', 'subtitle', 'frames', 'minutes'];

function lessonsFor(data, hasCourse) {
  if (hasCourse) return data;
  return {
    ...data,
    lessons: data.lessons.map((lesson) => (lesson.free === true
      ? lesson
      : { ...Object.fromEntries(lockedFields.map((key) => [key, lesson[key]])), locked: true })),
  };
}

function canHearAudio(data, hasCourse, audioId) {
  if (hasCourse) return true;
  return data.lessons.some((lesson) => lesson.free === true
    && lesson.video.steps.some((step) => step.audio === audioId));
}

module.exports = { lessonsFor, canHearAudio };
