/**
 * The terms of use, at /terms: the rules everyone agrees to by playing (staying safe, playing fair, no
 * offensive names or drawing), and what happens to accounts that break them.
 * Served by the server like the privacy policy (see privacy.ts).
 */
import { esc } from './html.js';
import { articlePage, type Article } from './pages.js';
import type { Site } from './site.js';
import { termsInSpanish } from './terms.es.js';

const UPDATED = '2026-12-30';

/** `contact`: the address for questions (missing: there is none). */
export function termsPage({ contact, ...site }: Site & { contact?: string }): string {
  const link = contact && `<a href="mailto:${esc(contact)}">${esc(contact)}</a>`;
  return articlePage(site, '/terms', site.t.lang === 'es' ? termsInSpanish(link) : terms(link), UPDATED);
}

/** (Its Spanish is in terms.es.ts: change both.) */
function terms(contact?: string): Article {
  return {
    title: 'Terms of use',
    about: 'The rules of Paper.irl: staying safe, playing fair, and being kind.',
    body: `<p>Paper.irl is a game played outdoors: you color the map for your team by walking, running or
riding with the game open. By playing you agree to these rules. If you don't, please don't play.</p>

<h2>Stay safe</h2>
<ul>
  <li>Watch where you're going, not the screen. Keep to safe, public places, and look out for traffic.</li>
  <li>Never use the game while driving. A passenger may play.</li>
  <li>You can play on a bike. The game keeps drawing with the phone in your pocket, so leave it there
    while you ride.</li>
  <li>Don't go onto private property or anywhere you're not allowed to be, and respect closures and
    local rules.</li>
  <li>Dress for the weather, and don't put yourself at risk to take or keep land.</li>
</ul>
<p>You play at your own risk, and you're responsible for where you go and what you do while playing.</p>

<h2>Play fair, and be decent</h2>
<ul>
  <li>No offensive, hateful or sexual usernames, and none that pass for the game's own staff.</li>
  <li>Don't draw offensive words or pictures on the map.</li>
  <li>Don't fake your location (location spoofing apps, emulators), use bots, or run more than one
    account to get ahead.</li>
  <li>Don't harass, threaten or follow other players, or try to find out who they are.</li>
  <li>Don't attack or overload the game, or try to get into other people's accounts.</li>
</ul>
<p>There is no tolerance for objectionable content or abusive players. You can report a player
from their profile (tap their name on a leaderboard), and block them so their name is hidden from
you. Reports are looked at, usually within a day. Players who break these rules can have their
name changed (to one they can't change themselves) or their account removed, with what it drew,
without warning.</p>

<h2>Your account</h2>
<p>Keep your password to yourself; you're responsible for what's done with your account. As long as
you haven't added a way to log in to it, only the iPhone it was made on can open it, and it can't be
given back to you if you lose that. You can delete your account at any time, from the bottom of your
profile. Accounts may be removed if the game closes down. What the game keeps about you is explained in the
<a href="/privacy">privacy policy</a>.</p>

<h2>The game</h2>
<p>Paper.irl is free, and provided as it is, without any promise that it will always be available,
free of mistakes, or that what you've drawn will stay on the map: other players can take it, and
the map may be cleared, for example after testing. To the extent the law allows, the people who
run Paper.irl are not liable for any loss or harm from using it.</p>

<h2>Contact</h2>
<p>Questions, or something to report that the game doesn't cover? ${contact ? `Email ${contact}` : 'Contact the person who runs this game'}.</p>

<h2>Changes</h2>
<p>If these terms change, this page is updated and the date at the top changes with it. Playing
after a change means you accept the new terms.</p>`,
  };
}
