import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASK_AGAIN_MS, GOOD_WALK_PIXELS, ratingAsked, ratingDue } from '../client/src/rating.js';

const good = { painted: GOOD_WALK_PIXELS, meters: 900, loops: 1 };
const phone = (saved?: string) => {
  const kept = new Map(saved === undefined ? [] : [['paperirl.rating', saved]]);
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
};
const T = Date.UTC(2027, 0, 1);

test('players are asked for a rating after their second good walk, then not for months', () => {
  const p = phone();
  assert.equal(ratingDue(good, p, T), false, 'not after the first');
  assert.equal(ratingDue(good, p, T), true);
  // Not shown after all (they started drawing again, say): the next good walk is the time.
  assert.equal(ratingDue(good, p, T + 1000), true);
  ratingAsked(p, T + 1000);
  assert.equal(ratingDue(good, p, T + 2000), false);
  assert.equal(ratingDue(good, p, T + ASK_AGAIN_MS), false);
  assert.equal(ratingDue(good, p, T + 1000 + ASK_AGAIN_MS), true);
});

test('only walks that took land with a loop count', () => {
  const p = phone();
  for (let i = 0; i < 5; i++) {
    assert.equal(ratingDue({ painted: 0, meters: 0, loops: 0 }, p, T), false);
    assert.equal(ratingDue({ ...good, loops: 0 }, p, T), false, 'no loop');
    assert.equal(ratingDue({ ...good, painted: GOOD_WALK_PIXELS - 1 }, p, T), false, 'a tiny one');
  }
  assert.equal(ratingDue(good, p, T), false, 'the first good one');
  assert.equal(ratingDue(good, p, T), true);
  // ...and once they're asked, a walk that isn't a good one doesn't ask.
  assert.equal(ratingDue({ ...good, loops: 0 }, p, T), false);
});

test('what the phone kept can be damaged', () => {
  for (const bad of ['', 'null', '7', '{', '[]', '{"walks":"x","asked":{}}', '{"walks":-3,"asked":-1}']) {
    const p = phone(bad);
    assert.equal(ratingDue(good, p, T), false, bad);
    assert.equal(ratingDue(good, p, T), true, bad);
  }
});
