import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACHIEVEMENTS, GOAL_KEYS, earned, goalsFor, levelInfo, levelOf, nameOf, statText, xpFor, xpOf } from '../shared/levels.js';
import { SHARED_ES } from '../shared/es.js';
import { translator } from '../shared/i18n.js';

const en = translator(SHARED_ES, 'en', 'en-US'), es = translator(SHARED_ES, 'es', 'es-419');

test('the first six levels stay where they were, so nobody loses one', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(xpFor), [0, 100, 300, 700, 1_400, 2_400]);
  assert.deepEqual([0, 99, 100, 2_399, 2_400, 3_499].map(levelOf), [1, 1, 2, 5, 6, 6]);
});

test('levels go on for good, each taking 100 XP more than the one before', () => {
  assert.deepEqual([7, 8, 9, 10].map(xpFor), [3_500, 4_700, 6_000, 7_400]);
  for (let level = 1; level < 200; level++) {
    assert.equal(levelOf(xpFor(level)), level);
    assert.equal(levelOf(xpFor(level + 1) - 1), level);
    if (level > 6) assert.equal(xpFor(level + 1) - xpFor(level), xpFor(level) - xpFor(level - 1) + 100);
  }
});

test('past its last name, every count has a next goal, and it is worth XP', () => {
  for (const stat of GOAL_KEYS) {
    const named = ACHIEVEMENTS.filter((a) => a.stat === stat);
    const last = named.at(-1)!;
    let value = last.goal;
    for (let nth = 2; nth < 12; nth++) {
      const { won, next } = goalsFor(stat, value);
      assert.deepEqual(won.slice(0, named.length), named, `${stat}: those with a name are all earned`);
      assert.equal(won.length, named.length + nth - 2);
      assert.ok(next.goal > value && next.xp > 0, `${stat} after ${value}`);
      assert.deepEqual([next.name, next.nth], [last.name, nth]);
      assert.equal(goalsFor(stat, next.goal - 1).next.id, next.id, 'not a moment before');
      value = next.goal;
    }
  }
  const after = (stat: (typeof GOAL_KEYS)[number], n: number) => goalsFor(stat, n).next.goal;
  assert.deepEqual([after('painted', 50_000), after('painted', 100_000), after('painted', 200_000)], [100_000, 200_000, 500_000]);
  assert.deepEqual([after('captured', 2_500), after('owned', 5_000), after('loops', 50)], [5_000, 10_000, 100]);
  assert.deepEqual([after('days', 100), after('days', 150), after('streak', 100)], [150, 200, 150]);
});

test('every achievement has an id of its own, and those from before keep theirs', () => {
  const all = earned({ painted: 1e9, distance: 1e9, loops: 1e5, days: 2_000, streak: 2_000, captured: 1e9, owned: 1e9 });
  assert.equal(new Set(all.map((a) => a.id)).size, all.length);
  const ids = new Set(all.map((a) => a.id));
  assert.ok(['painted-10', 'painted-50000', 'streak-100', 'owned-5000', 'owned-10000'].every((id) => ids.has(id)));
});

test('a player past level 6 has the next one to reach', () => {
  // All there was to earn came to 5,900 XP.
  const all = Object.fromEntries(GOAL_KEYS.map((stat) => [stat, ACHIEVEMENTS.filter((a) => a.stat === stat).at(-1)!.goal]));
  assert.equal(xpOf(all), 5_900);
  assert.deepEqual(levelInfo(all), { xp: 5_900, level: 8, levelXp: 4_700, next: { level: 9, xp: 6_000 } });
  assert.equal(levelInfo({ ...all, painted: 100_000 }).level, 9);
  assert.equal(levelInfo({ ...all, friends: 1 }).level, 9, 'friends count here too');
});

test('counts that are missing or odd do no harm', () => {
  assert.deepEqual(earned({}), []);
  assert.equal(levelInfo({}).level, 1);
  assert.equal(goalsFor('painted', NaN).next.goal, 10);
});

test('the goals past the last name are numbered, in both languages', () => {
  const { won } = goalsFor('painted', 250_000);
  assert.deepEqual(won.slice(-3).map((a) => nameOf(a, en)), ['Legend', 'Legend 2', 'Legend 3']);
  assert.deepEqual(won.slice(-3).map((a) => nameOf(a, es)), ['Leyenda', 'Leyenda 2', 'Leyenda 3']);
});

test('big counts are shown short, and never as a goal that is not reached yet', () => {
  const shown = (n: number) => statText('painted', n, 'en-US');
  assert.deepEqual([262_340, 999_999, 1_000_000, 1_268_900, 1_999_999, 12_345_678].map(shown), ['262,340', '999,999', '1M', '1.26M', '1.99M', '12.3M']);
  assert.equal(statText('distance', 312_400, 'en-US'), '312.4 km');
});
