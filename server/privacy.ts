/**
 * The privacy policy, at /privacy: what the game keeps about players, why, and who else sees it.
 * Served by the server (not the built client) so it works on its own, and so it can name the
 * contact address set in CONTACT_EMAIL. Keep it true to what the code does when that changes.
 */
import { esc } from './html.js';
import { articlePage, type Article } from './pages.js';
import { privacyInSpanish } from './privacy.es.js';
import type { Site } from './site.js';

const UPDATED = '2026-12-31';

export interface PrivacyFacts {
  /** A link to the address for questions (missing: there is none). */
  contact?: string;
  /** This server can send alerts (land taken, a streak about to end). */
  alerts?: boolean;
  /** It emails whoever looks after the game about reports, and a summary every week. */
  ownerMail?: boolean;
  /** It emails players news about the game (newsMail.ts). */
  news?: boolean;
}

export function privacyPage({ contact, alerts, ownerMail, news, ...site }: Site & PrivacyFacts): string {
  const facts = { contact: contact && `<a href="mailto:${esc(contact)}">${esc(contact)}</a>`, alerts, ownerMail, news };
  return articlePage(site, '/privacy', site.t.lang === 'es' ? privacyInSpanish(facts) : privacy(facts), UPDATED);
}

/** (Its Spanish is in privacy.es.ts: change both.) */
function privacy({ contact, alerts, ownerMail, news }: PrivacyFacts): Article {
  const reach = contact ? `email ${contact}` : 'contact the person who runs this game';
  return {
    title: 'Privacy policy',
    about: 'What Paper.irl keeps about its players, why, and who else sees it.',
    body: `<p>Paper.irl is an iPhone game played on a map of the whole world: with drawing on, the places you go turn
your team's color. This page explains what the game and its website keep about you, why, and who else sees it.
There are no ads and no tracking, and nothing about you is sold or shared for marketing.</p>

<h2>What others see</h2>
<ul>
  <li>Your username, team and level, and how many pixels you hold (on the leaderboards and your profile).
    Your profile also shows your streak: how many days in a row you've drawn on, not at what times.
    If you change your username, the new one shows everywhere, with the same team, level, pixels and streak,
    so players who know you may still recognize you.</li>
  <li>The map shows each pixel's team, never who colored it. The time-lapse replays how an area was
    colored, in team colors, without names, and only to the hour: what was drawn within the same hour comes
    without its time or the order it was drawn in.</li>
  <li>Other players never see your dot or your name on the map. While you draw, the pixels you pass
    turn your team's color on everyone's map as you go, so someone looking at that place sees them
    change, but not who changed them.</li>
  <li>If you say that a friend invited you, that friend sees that you joined, you are each other's friends
    in the game, and you both see when you get the XP for it. Nobody else sees who invited whom.</li>
  <li>From version 1.6 of the app, you can ask another player to be your friend. They see that it's you,
    with your username, team and level, and if they say yes, you both see that. Your friends then have you on
    their friends leaderboard. Nobody else sees who your friends are.</li>
  <li>If you turn on <strong>Friends from your contacts</strong> (from version 1.6), players who have turned it
    on too and have your email in their contacts see your username, team and level, and can tell that they're
    yours. Until you turn it on, and once you turn it off, nobody can find you by your email.</li>
</ul>
<p>The map, the time-lapse, the leaderboards and players' profiles can be seen by anyone, with or without
an account: in the app, and on the website.</p>

<h2>The website</h2>
<p>paperirl.com shows the live map to look at. You can't draw or log in there. It doesn't ask for your
location, and keeps nothing in your browser. Every player also has a page there to invite friends with
(paperirl.com/join/ and their username), which shows anyone who opens it their username, team, level and
how many pixels they hold. Search engines are asked not to list those pages.</p>

<h2>Your location</h2>
<p>While the game is open and you've allowed location, your device sends its location to the game's
server. It is used to show the leaderboards for where you are and, while drawing is on, to color the
pixels you pass. It is kept only in the server's memory, while the game is connected and, while you
draw, the last place drawn for up to a day after, so the trip can carry on from there: it is never
saved and never shown to anyone. If the connection drops while you draw, the places you pass are kept
on your device until it's back (for up to a day), so they can still be drawn.</p>
<p>The server also keeps the shape of what you're drawing, and the loops you close while you draw it, with
where they are, so that the app can show them to you afterwards. The loops are kept in its memory. The shape
is saved too, so that it isn't lost if the server restarts while you draw. Both are deleted an hour after you
stop, or after a day if you lose the connection before that. Nobody else can see them there.</p>
<p>Drawing also carries on with the screen locked or while you use other apps.
While drawing is on, the app keeps using your location in the background (your iPhone shows that it
does) and sends the places you pass to the game's server as you go, about every 10 seconds, where
they are used the same way: the pixels you pass are colored as you go. Without a connection, it
keeps them on your phone and sends them once it can, or when you open Paper.irl again. It stops when
you tap Stop, after an hour without moving, or after 10 hours in the background. With drawing off,
the app doesn't use your location in the background.</p>

<h2>What the game keeps</h2>
<ul>
  <li><strong>Your account:</strong> username, team, when you joined, and your password if you set one,
    stored only as a scrambled hash (scrypt), never the password itself. From version 1.5 of the app you can
    play without signing in: the game then makes you an account with a made-up username, which only your
    iPhone can open until you add a way to log in. If you sign in to an account you had before instead,
    what you've drawn moves to it, and the one made for you is deleted.</li>
  <li><strong>The last few usernames you had before, if you change yours:</strong> until another player
    takes one, it still works for logging in and for invitations you've sent. Other players don't see
    them (except on an invitation you sent with one); whoever looks after the game does.</li>
  <li><strong>Your email, if you add one:</strong> once you confirm it, so you can log in with it and
    reset a forgotten password, and the language to write to you in. The links we email for that are stored only as hashes and stop working
    after a day (confirming) or an hour (resetting a password).${
      news
        ? ` Now and then we also email you news
    about the game, such as what's in a new version. Each of those emails has a link to stop them, and if
    you use it, the game remembers that.`
        : ''
    }</li>
  <li><strong>Google or Apple, if you sign in with them:</strong> the ID they give your account, so
    they can open it again, and the email they say is verified (which becomes your account's email if
    it doesn't have one). The name they share is only used to suggest a username, and isn't kept.
    If you sign in with Apple, also a token Apple gives the game for ending that
    connection, which is used when you delete your account or disconnect Apple.</li>
  <li><strong>Your devices:</strong> one login token per device, stored only as a hash.</li>
  <li><strong>What you draw:</strong> the pixels you color, with your account and the time, and how
    many pixels you hold in each area of about 1 km by the hour you colored them. This is how your
    pixels are counted for the leaderboards and the time-lapse; it means the game's records include
    the trails you drew while drawing was on. They aren't shown to anyone with your name${alerts ? `, except when
    you take pixels from a friend (see Your friends in the game)` : ''}.</li>
  <li><strong>Your progress:</strong> counts for levels and achievements, such as pixels colored,
    distance, loops closed and the days you played, and when your streak began and last went on. Your
    days begin and end by your phone's time zone, which the server keeps only in memory${alerts ? ' (unless you turn on alerts)' : ''}.</li>
  <li><strong>Who invited you, if you say so,</strong> when, and whether you've both had the XP for it.</li>
  <li><strong>Your friends in the game:</strong> who you asked, who asked you, what the answer was, and when.
    From version 1.6, also which players you've blocked, so that they can't ask you. They aren't told.${
      alerts
        ? ` If you take
    pixels from a friend who has the alert for their land on, that alert says your username, how many pixels, and
    where on the map it was. It comes an hour or more after you last took some from them.`
        : ''
    }</li>
  <li><strong>Whether you've turned on Friends from your contacts,</strong> and since when. Nothing from your
    contacts is kept.</li>
  <li><strong>Reports:</strong> if you report a player, who you reported, why, your note and when,
    for whoever looks after the game to read${ownerMail ? ', who also gets an email about it' : ''}. The player you report
    isn't told who sent it. The game deletes reports once they have been dealt with, or with either account.</li>${
    alerts
      ? `
  <li><strong>Alerts, if you turn them on:</strong> the address Apple gives your iPhone for
    notifications, which alerts you want, and your language and time zone, so that they come in the
    right one and at the right time of day.
    With the alert for your land on, also how many of your pixels other teams took since the last one, how many of
    those each of your friends took, when, which pixels they were and in what order they were taken, and the spot on
    the map where they took the most, so the app can show it to you. From version 1.6, it plays that on the map,
    without the times or the name of who took them (other than a friend's, as above). Likewise, players whose pixels
    you take can see them change color in the order you took them. Also from version 1.6,
    the ones about friend requests are on once you let the app send notifications, until you turn them off. Turning
    alerts off or logging out deletes your iPhone's address, language and time zone.</li>`
      : ''
  }
</ul>
<p>To see how new players get on, the game also counts how many people open the app for the first time
(from version 1.5), and how many new players draw, close a loop, come back another day and sign in. Those are
totals for each week. Someone who opens the app and doesn't play is only counted: nothing about them or
their iPhone is kept.</p>
<p>Your IP address is used briefly, in memory, to limit repeated sign-up, log-in and email attempts.
It isn't saved with your account.</p>

<h2>What you share yourself</h2>
<p>Nothing is shared unless you do it. After drawing, you can share a picture of what you drew: its
shape, your username and team, how many pixels, how far and how many loops. It has no map and no place
names, though someone who knows the area well might recognize the shape. An invitation is a message with
your username in a link. Both are made on your iPhone and go straight to the app or person
you pick: the game isn't told who that was.</p>
<p>If you go to the App Store from a friend's invitation page, that page copies the invitation's link, so
that you don't have to type their username. The app can tell that you've copied a link, but not which.
It reads it only if you tap “Invited by a friend?”, your iPhone may ask you first, and it only uses it if
it's an invitation: nothing else you've copied is kept or sent anywhere.</p>

<h2>Your contacts</h2>
<p>The app only looks at your iPhone's contacts if you turn on Friends from your contacts, and your iPhone
asks you first. When you open Friends after that, the app makes a code from each email address in your
contacts and sends the codes to the game's server. The address can't be read from its code, but the same
address always gives the same code, so the server can tell which ones belong to players who have turned this
on too. It answers with those players, and forgets the codes: they aren't stored, used for anything else or
given to anyone. Names, phone numbers and everything else in your contacts stay on your iPhone, and nobody in
your contacts gets a message. You can turn it off under Friends at any time. (If you only take the permission
away in your iPhone's settings, the app stops looking, but others can find you until you turn it off there.)</p>

<h2>On your device</h2>
<p>The app keeps your login token, a few settings, the players you've blocked and the drawing trip in
progress on your phone. From version 1.5, it also keeps the login token in your iPhone's Keychain, where
iPhones keep passwords, so that you're still logged in if you delete the app and install it again. Logging
out or deleting your account takes it out. While you draw with the screen locked, the app keeps the places
you pass in a file on your phone, until it sends them. The notification that drawing has stopped by itself
is made on your phone too, and so is the reminder to go out and draw, if you ask for one: nothing is sent to
anyone for them. The app sets no tracking cookies.</p>

<h2>Other services the game uses</h2>
<ul>
  <li><strong>Railway</strong> hosts the game and stores its database.</li>
  <li><strong>Cloudflare</strong> runs the web address paperirl.com: visits to the website (the live map,
    invitations, this page, or the one for choosing a new password) and emails you send to the game's
    contact address pass through it. It may set a cookie of its own there to tell people from bots. The
    app talks to the game directly, not through Cloudflare.</li>
  <li><strong>Google and Apple</strong>, only if you choose to sign in with them: the app
    loads nothing from them until you tap one. Google's page opens in the iPhone's own browser sheet,
    where Google may set its own cookies.
    Their privacy policies apply to what they handle.</li>
${
    alerts
      ? `  <li><strong>Apple</strong> also delivers alerts, if you turn them on: it gets their text (such as
    "Red took 312 of your pixels", with a friend's username if it was one, or who wants to be your friend), never where that was. When you start playing, whoever looks after
    the game may get one too, with your username and team in it.</li>
`
      : ''
  }  <li><strong>Resend</strong> sends the game's emails, so it handles your email address and those emails.${
    ownerMail
      ? ` It also
    sends the ones to whoever looks after the game: about reports, and every week a summary with the new
    players' usernames, who drew the most, and how far new players got (the totals above).`
      : ''
  }</li>
  <li><strong>OpenStreetMap</strong> (Nominatim and Overpass): the server asks it for the names and
    borders of neighborhoods, cities and countries where players have been or drawn. These requests
    contain map coordinates, never who you are.</li>
  <li><strong>OpenFreeMap</strong> provides the background map, so the app and the website load map
    images from it, like anything that shows a map.</li>
</ul>

<h2>Keeping and deleting your data</h2>
<p>Your account and what you've drawn are kept while your account exists, also if you delete the app. You
can remove your email and disconnect Google or Apple at any time in your profile, under Logging in.</p>
<p>You can delete your account yourself in the app, from your profile ("Delete account"). That erases
it straight away: your username (and earlier ones), password, email, Google and Apple sign-ins (if you signed in with
Apple, Apple is told to disconnect the game from your account), signed-in devices${alerts ? ', alerts' : ''},
achievements, counts, streak, friends and invitations are deleted, your pixels come off the map (pixels other players have drawn
over since are theirs), and your trips leave the time-lapse. The game's backup copies of its data
are replaced as they age: what was deleted is gone from them within 30 days. To ask about your data,
${reach}.</p>

<h2>Children</h2>
<p>Paper.irl is not meant for children under 13, and doesn't knowingly keep data about them. If you
think a child under 13 is playing, ${reach} and their account will be deleted.</p>

<h2>Changes</h2>
<p>If this policy changes, this page is updated and the date at the top changes with it.</p>`,
  };
}
