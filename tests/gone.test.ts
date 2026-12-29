/** When the game says that there's no connection (client/src/gone.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GONE_AFTER_MS, watchGone } from '../client/src/gone';

test('no connection: said once it has been away for a while with the game on screen', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const show = (state: 'visible' | 'hidden') => {
    page.visibilityState = state;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true });
  t.after(() => (before ? Object.defineProperty(globalThis, 'document', before) : Reflect.deleteProperty(globalThis, 'document')));

  let gone = false;
  const say = (is: boolean) => void (gone = is);

  // Back after a second, as after the phone was locked: never said.
  let back = watchGone(say);
  t.mock.timers.tick(1000);
  back();
  t.mock.timers.tick(GONE_AFTER_MS * 2);
  assert.equal(gone, false);

  // Gone for longer: said, until it's back.
  back = watchGone(say);
  t.mock.timers.tick(GONE_AFTER_MS - 1);
  assert.equal(gone, false);
  t.mock.timers.tick(1);
  assert.equal(gone, true);
  back();
  assert.equal(gone, false);

  // Lost while the phone was locked, however long that was: it starts counting when the game is back on screen.
  page.visibilityState = 'hidden';
  back = watchGone(say);
  t.mock.timers.tick(GONE_AFTER_MS * 100);
  assert.equal(gone, false);
  show('visible');
  assert.equal(gone, false);
  t.mock.timers.tick(GONE_AFTER_MS - 1);
  assert.equal(gone, false);
  t.mock.timers.tick(1);
  assert.equal(gone, true);

  // Locked and unlocked once more with it still gone: it starts again.
  show('hidden');
  show('visible');
  assert.equal(gone, false);
  t.mock.timers.tick(GONE_AFTER_MS);
  assert.equal(gone, true);
  back();
  show('visible');
  t.mock.timers.tick(GONE_AFTER_MS);
  assert.equal(gone, false);
});
