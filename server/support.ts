/**
 * The help page, at /support: answers to the usual questions (location, account, other players) and
 * how to reach the person who runs the game. It's the app's Support URL in the App Store. Served by
 * the server like the privacy policy (see privacy.ts).
 */
import { everyStore, joinLink } from '../shared/links.js';
import { esc } from './html.js';
import { articlePage, type Article } from './pages.js';
import type { Site } from './site.js';
import { supportInSpanish } from './support.es.js';
import { FRIEND_XP, INVITE_PIXELS } from '../shared/levels.js';

export interface SupportFacts {
  /** A link to the address for questions (missing: there is none). */
  contact?: string;
  /**
   * Whether this server sends email. Without, the log-in screen has no "Forgot password?": the owner
   * sends a link instead (Owner tools on the player's profile).
   */
  email: boolean;
  /** The app's App Store page. */
  store?: string;
  /** Where the players' own pages are (paperirl.com/join/). */
  join?: string;
}

export function supportPage({ contact, email, ...site }: Site & Pick<SupportFacts, 'contact' | 'email'>): string {
  const facts = {
    email,
    contact: contact && `<a href="mailto:${esc(contact)}">${esc(contact)}</a>`,
    store: site.appStoreUrl && esc(everyStore(site.appStoreUrl)),
    join: site.site ? esc(joinLink(site.site, '').replace(/^https?:\/\//, '')) : undefined,
  };
  return articlePage(site, '/support', site.t.lang === 'es' ? supportInSpanish(facts) : support(facts));
}

/** (Its Spanish is in support.es.ts: change both.) */
function support({ contact, email, store, join }: SupportFacts): Article {
  const forgot = email
    ? `If your account has a confirmed email, use “Forgot password?” on the log-in screen. If it
    doesn't, get in touch (below): once it's clear the account is yours, you'll get a link to set a
    new password.`
    : `If you joined with Google or Apple, or connected them, log in with that and set a new password
    in your profile. Otherwise get in touch (below): once it's clear the account is yours, you'll get
    a link to set a new password.`;
  const app = store
    ? `
<p>Paper.irl is a free app for iPhone: <a href="${store}">get it on the App Store</a>.</p>`
    : '';
  const page = join
    ? ` You also have a page of your own to
send people to: <strong>${join}</strong> and your username.`
    : '';
  return {
    title: 'Help',
    about: 'How to play Paper.irl, and answers about your location, your account, and other players.',
    body: `<h2>How to play</h2>
<p>You're on one of four teams. Tap <strong>Start drawing</strong> and walk, run or ride (as a
passenger): your path is drawn on the map in your team's color. Come back to your own trail to close
a loop, and everything inside it becomes your team's. You can lock your phone and put it away while
you move (see below).</p>${app}

<h2>Drawing with the phone locked</h2>
<p>Drawing goes on when you lock your phone or switch to another app, until you
tap <strong>Stop</strong>. Meanwhile your iPhone shows that Paper.irl is using your location (a blue
bubble or a location arrow at the top of the screen). From version 1.6, the lock screen also shows how your
drawing is going: the time, your pixels, the distance and your loops. (To turn that off: Settings → Apps →
Paper.irl → Live Activities.) Your trail is drawn as you go, every 10
seconds or so, and other players see it as it happens. Where you have no signal, it's drawn once you
do, or when you open Paper.irl again; back in the app, the bar counts what you drew meanwhile. It
stops by itself after an hour without moving or after 10 hours, and if you swipe Paper.irl away in
the app switcher. From version 1.3, a notification tells you when it does: there's a switch for it in
your <a href="#settings">settings</a>. Location allowed <strong>While Using the App</strong> is all it needs.</p>

<h2>Start with the Action button</h2>
<p>From version 1.7, the Action button on the side of your iPhone can start a drawing (the iPhone 15 Pro has
one, and so do most iPhones since). In your iPhone's Settings, tap <strong>Action Button</strong>, swipe to
<strong>Shortcut</strong>, and choose <strong>Start drawing</strong> from Paper.irl. From then on, hold the button:
Paper.irl opens and starts drawing. To stop, tap <strong>Stop</strong> in the app. On any iPhone,
<strong>Start drawing</strong> is also in the Shortcuts app, and you can ask Siri to “Start drawing in Paper.irl”.</p>
<p>To say only “Start drawing”, open your <a href="#settings">settings</a> in Paper.irl, tap <strong>Set up</strong> under
Siri, and add the phrase on the screen that comes up. It can be any words you like.</p>

<h2>Streaks</h2>
<p>Draw on days in a row, and the flame at the bottom of the map counts them. A day counts as soon as you've
drawn something, or have moved along with drawing on over your own team's land. It ends at midnight
where you are. In your <a href="#settings">settings</a>, you can turn on a reminder for the evening your streak is about to
end. From version 1.6, tap a player on a leaderboard to see theirs.</p>

<h2>Playing with friends</h2>
<p>From version 1.6, you can have friends in the game. Tap <strong>Friends</strong> in your profile and enter
someone's username, or tap a player on a leaderboard and then <strong>Add friend</strong>. They find your request
under Friends, and once they accept it, the <strong>Friends</strong> tab of the leaderboard shows both of you who's
ahead, wherever you each play. If a friend on another team takes your pixels, the notification says who it was. From
version 1.6, tap a notification about your land to watch how it was taken. To remove a friend, open their profile. They aren't told.</p>
<p>To find friends who play already, turn on <strong>Friends from your contacts</strong> there. It shows the
players whose email is in your contacts, once they have turned it on too, and lets them find you. For that,
your account needs the email your friends know: check it in your <a href="#settings">settings</a>. (If you hid
your email when you signed in with Apple, they can't find you by it.)</p>
<p>To bring someone new to the game, tap <strong>Invite</strong> under Friends (before version 1.6, right in your
profile) and send them a link.${page} They get the app
with the button there, open it and tap “Invited by a friend?”. From version 1.5, your username fills
itself in (their iPhone may ask whether the app may paste: that's your invitation), and if they have the
app already, your link opens it. Otherwise they enter your username. From version 1.6, they then pick your
team or a different one (the smallest of the other three); before, they join your team. Either way, once
they've drawn ${INVITE_PIXELS} pixels, you both get ${FRIEND_XP} XP, and you're friends in the game from the start.
If they forgot, they can still do it in their profile (from version 1.6, under Friends) until they start drawing.</p>

<h2>Sharing what you drew</h2>
<p>After you tap <strong>Stop</strong>, a card shows what you drew. Tap <strong>Share</strong> to send a
picture of it, or save it to your photos. It has the shape, your username and how much you drew, without a
map or place names. Someone who knows the area well might still recognize the shape, so think twice before
posting one that starts at your door.</p>

<h2 id="settings">Settings</h2>
<p>From version 1.6, the gear at the top of your profile opens your settings: notifications, color-blind
mode, the language, your ways to log in, logging out and deleting your account. In earlier versions, all of
that is further down in your profile.</p>

<h2>Telling the teams' colors apart</h2>
<p>From version 1.4, there's a <strong>Color-blind mode</strong> under Display in your <a href="#settings">settings</a>. It uses
colors that are easier to tell apart, and gives each team a shape too, in the lists and on the map:
a triangle for Red, a square for Blue, a circle for Green and a diamond for Yellow. It's on from the
start if your iPhone is set to Differentiate Without Color. On the website, the switch is at the bottom
of the leaderboard.</p>

<h2>Language</h2>
<p>From version 1.4, Paper.irl comes in English and in Spanish. It goes by your iPhone's language, and you
can pick another one under Display in your <a href="#settings">settings</a>. On the website, it goes by your browser's.</p>

<h2>My location isn't working</h2>
<ul>
  <li>Settings → Privacy &amp; Security → Location Services: on.</li>
  <li>Settings → Apps → Paper.irl → Location (on older iOS, Settings → Paper.irl → Location):
    <strong>While Using the App</strong>, with <strong>Precise Location</strong> on.</li>
  <li>Go outside or near a window: indoors, your position can be off by a lot.</li>
</ul>
<p>When the game can't find you, tap its location message for step-by-step help.</p>

<h2>My account</h2>
<ul>
  <li><strong>Keep it:</strong> from version 1.5 of the app, you can play right away, with an account and
    a username the game makes up for you. Until you sign in, only your iPhone can open it. Tap
    <strong>Sign in</strong> in your profile, and it's yours on any iPhone: with Apple or Google, or with a
    username and password you pick.</li>
  <li><strong>You had an account already?</strong> Tap “I have an account” when the app opens. If you've
    started drawing without it, sign in the way you did before: the game takes you back to your account, and
    what you've drawn comes along.</li>
  <li><strong>Forgot your password?</strong> ${forgot}</li>
  <li><strong>Change your username:</strong> from version 1.3 of the app, open your profile and tap
    “Change username” under your name. You can do that twice a day, and pick any name that no other
    player has. Your old one isn't kept for you: someone else can take it. Until they do, you can still
    log in with it, and invitations you sent with it still work. If the game's owner gave you a plain
    name because yours broke the
    <a href="/terms">rules</a>, you can't change it yourself; get in touch (below).</li>
  <li><strong>Delete your account:</strong> open your profile, tap the gear at the top (from version 1.6) and then
    “Delete account…”, near the bottom.
    Your account and everything it drew are removed right away.</li>
</ul>

<h2>Someone is being offensive</h2>
<p>Tap their name on a leaderboard to open their profile. There you can <strong>Report</strong>
them (reports are looked at, usually within a day) or <strong>Block</strong> them, which hides their
name from you. From version 1.6, someone you've blocked can't send you friend requests either.</p>

<h2>Contact</h2>
<p>${
      contact ? `Email ${contact} and say which username it's about.` : 'Contact the person who runs this game, and say which username it’s about.'
    }</p>`,
  };
}
