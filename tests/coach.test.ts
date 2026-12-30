import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hintFor, isNew, isStill, laterTimes, LINE_PIXELS } from '../client/src/coach.js';

const drew = (painted: number, loops = 0) => ({ painted, loops, meters: painted * 15 });

test('hints: get going, then back to the start, until a loop is closed', () => {
  const newcomer = { painted: 0, loops: 0 };
  assert.equal(hintFor(newcomer, drew(0)), 'go');
  assert.equal(hintFor(newcomer, drew(LINE_PIXELS - 1)), 'go');
  assert.equal(hintFor(newcomer, drew(LINE_PIXELS)), 'back');
  assert.equal(hintFor(newcomer, drew(500)), 'back');
  assert.equal(hintFor(newcomer, drew(60, 1)), null, 'the first loop is closed');
  // The next time out they start with "go" again, if they haven't closed a loop yet...
  assert.equal(hintFor({ painted: 300, loops: 0 }, drew(2)), 'go');
  // ...and whoever has knows how it goes. So does nobody the counts aren't there for yet.
  assert.equal(hintFor({ painted: 300, loops: 1 }, drew(2)), null);
  assert.equal(hintFor(undefined, drew(2)), null);
});

test('at home: someone new, hardly getting anywhere', () => {
  assert.ok(isNew({ painted: 0, loops: 0 }));
  assert.ok(isNew({ painted: LINE_PIXELS - 1, loops: 0 }));
  assert.ok(!isNew({ painted: LINE_PIXELS, loops: 0 }));
  assert.ok(!isNew({ painted: 5, loops: 1 }), 'a small loop is a loop');
  assert.ok(!isNew(undefined), 'not known yet');
  assert.ok(isStill(drew(0)) && isStill(drew(3)), 'location wanders over a pixel or two');
  assert.ok(!isStill(drew(4)));
});

/** The times to pick from at this hour, as "label: day of the month, hour:minute". */
const times = (day: number, hour: number, minute = 0) =>
  laterTimes(new Date(2027, 0, day, hour, minute)).map(({ label, at }) => {
    const clock = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
    return `${label}: ${at.getDate()}, ${clock}`;
  });

test('reminders: times that suit the time of day', () => {
  assert.deepEqual(times(4, 7, 30), ['In an hour: 4, 8:30', 'This evening: 4, 18:00', 'Tomorrow: 5, 9:00']);
  assert.deepEqual(times(4, 13, 20), ['In an hour: 4, 14:20', 'This evening: 4, 18:00', 'Tomorrow: 5, 13:20']);
  assert.deepEqual(times(4, 19, 5), ['In an hour: 4, 20:05', 'Tomorrow morning: 5, 9:00', 'Tomorrow evening: 5, 18:00']);
  // Late at night there is no "in an hour", and after midnight "tomorrow" is once they have slept.
  assert.deepEqual(times(4, 23), ['Tomorrow morning: 5, 9:00', 'Tomorrow at noon: 5, 12:00', 'Tomorrow evening: 5, 18:00']);
  assert.deepEqual(times(5, 1), ['Tomorrow morning: 5, 9:00', 'Tomorrow at noon: 5, 12:00', 'Tomorrow evening: 5, 18:00']);
  assert.deepEqual(times(31, 22), ['Tomorrow morning: 1, 9:00', 'Tomorrow at noon: 1, 12:00', 'Tomorrow evening: 1, 18:00'], 'over the end of a month');
});

test('reminders: at any minute of the day, three times to come, one after the other, none at night', () => {
  for (let m = 0; m < 24 * 60; m++) {
    const now = new Date(2027, 0, 4, 0, m);
    const later = laterTimes(now);
    assert.equal(later.length, 3);
    for (let i = 0; i < 3; i++) {
      const { at, label } = later[i];
      assert.ok(at > (i ? later[i - 1].at : now), `${now} ${label}`);
      assert.ok(at.getHours() >= 6 && at.getHours() < 22, `${now} ${label}: ${at}`);
      assert.ok(+at - +now < 48 * 3600_000);
    }
  }
});
