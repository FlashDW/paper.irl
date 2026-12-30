/** The country the website's country leaderboard starts with (client/src/homeCountry.ts). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeCountry } from '../client/src/homeCountry.js';

const DRAWN_IN = ['us', 'es', 'gb', 'mx', 'in'];
/** A time zone as this browser (here: Node) calls it. */
const zone = (timeZone: string) => new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;

test('the time zone gives the country, out of those drawn in', () => {
  for (const [z, country] of [
    ['America/New_York', 'us'],
    ['Pacific/Honolulu', 'us'],
    ['Europe/Madrid', 'es'],
    ['Atlantic/Canary', 'es'],
    ['Europe/London', 'gb'],
    ['America/Mexico_City', 'mx'],
    ['Asia/Kolkata', 'in'],
    ['Europe/Paris', null],
    ['UTC', null],
  ] as const) {
    assert.equal(homeCountry(DRAWN_IN, zone(z)), country, z);
  }
  assert.equal(homeCountry([], zone('Europe/Madrid')), null);
});

test('a browser that does not know countries’ time zones gives none', () => {
  const intl = Intl as { Locale: unknown };
  const real = intl.Locale;
  try {
    intl.Locale = class {};
    assert.equal(homeCountry(DRAWN_IN, 'Europe/Madrid'), null);
    intl.Locale = class { timeZones = ['Europe/Madrid']; };
    assert.equal(homeCountry(['es'], 'Europe/Madrid'), 'es', 'as a property, in older browsers');
  } finally {
    intl.Locale = real;
  }
});
