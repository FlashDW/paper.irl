# Paper.irl

> **Disclaimer:** This project was made using AI. The code was written with Claude Code, Anthropic's AI coding assistant.

A real-world territory game for the iPhone. The whole planet is one map of pixels (each about 13 m across), and
four teams, **Red**, **Blue**, **Green** and **Yellow**, race to color it. Each new player joins the
team with the fewest players (a random one of those, if several tie), so the teams stay even. (Someone a
friend invited picks: that friend's team, or a different one. See **Friends**.)

**Drawing.** Press **Start drawing** and get moving, at any speed: on foot, by bike, or as a passenger
in a car, bus or train. Your trail, 1 pixel wide, turns your team's color, pixels other teams drew
before you included. Your teammates' pixels stay as they are. Press **Stop** when you're done.

**Loops.** Whenever your trail closes a ring of your team's color, everything inside turns your
team's color too, other teams' pixels included. The ring can be made of any of your team's pixels,
touching side by side or corner to corner: your trail on this trip or earlier ones, your teammates'
trails and land. Draw half a loop today and close it tomorrow, or finish a teammate's. Other teams'
pixels never count as part of your ring, and a ring with a gap fills nothing: get back onto your color
to close it. Going out and back the same way surrounds nothing. Loops can be any size: small ones fill in at once, big ones (more than
20,000 pixels inside) fill in the background, and the game tells you when yours is done. Filled
areas cost the server almost nothing to keep: a loop round a 50 km square (16 million pixels) fills
in about 5 seconds and takes about 1 MB on disk, history included. When a loop closes, its new
color floods out across the map from where you closed it, with a glowing edge and sparkles, then
flashes once as it settles (and "+N pixels" rises for you); everyone watching that spot sees the flood.
Your map zooms out so that you see all of it fill in, then goes back to you. Loops that closed while the
phone was locked or you were in another app fill in when you're back.

While you draw, a white line over your trail shows the part you've drawn since your last loop
closed, so you can see the ring you're making; it starts again from where you are each time a loop
closes, and goes when you press Stop. The map follows you and a dark beam from your dot shows which way you're facing,
from the phone's compass (there's no beam without one). The compass
needs permission, asked the first time you press Start drawing or the target button. The card at the bottom counts the pixels you have colored, the distance and the loops.

**Put your phone away:** drawing carries on with the screen locked or while you
use other apps, until you press Stop. The app keeps taking your location in the background meanwhile
(the iPhone shows that it does) and sends it to the server as you go, about every 10 seconds, so your
trail is drawn live, loops included, and other players see it as it happens. Without signal it keeps
the places you pass and sends them once it can, or when you open Paper.irl again, joined up as you
passed them. The lock screen shows the drawing all the while: your team, how long you've been at it,
and the pixels, distance and loops so far. Phones with a Dynamic Island show the pixels there too while you're in
another app, and tapping either opens Paper.irl. (From version 1.6. iPhones ask once whether to allow it,
and it can be turned off in Settings, under Live Activities: drawing goes on without it.)
Back in the app, the bar counts what was drawn meanwhile and a message sums it up. It
stops by itself after an hour without moving or 10 hours in the background, and says so when you're
back. (If it can't draw in the background, it keeps
the screen on and asks you to keep it open.)

**Start from the Action button** (from version 1.7): on an iPhone that has one, Settings → **Action Button** →
**Shortcut** → **Start drawing**, from Paper.irl. Holding the button then opens the game and starts drawing,
just as tapping Start drawing does, whatever was open in it. While you are drawing already, it only opens the
game. Without signal, it starts once the game is connected, unless you leave the app first. **Start drawing** is in the Shortcuts
app and with Siri too ("Start drawing in Paper.irl"), on any iPhone. Siri only takes a phrase without the
game's name from the player: **Set up** under Siri in the settings opens Apple's screen for it, with "Start drawing"
filled in.

**No signal on the way?** Keep going: the places you pass are kept on the phone and drawn in as
soon as the connection is back (up to a day later), joined up as you passed them, loops
included. **The page reloaded, or the app was closed?** Phones sometimes reload a page that was put
away, and iOS can close an app in the background. Coming back within 30 minutes, a card offers to
**Resume** the trip, with its count so far (in the app, after drawing in what it recorded until it
closed); the line carries on from where it stopped. If only the app's page was reloaded while it
went on recording, drawing simply carries on. **Location off?** The notice at the top opens step-by-step help
(iPhones don't ask a second time once location was refused); once it is allowed, the game
picks it up by itself.

A few rules keep trails honest:

- a rough location (worse than ±40 m, e.g. indoors) draws nothing until a precise one comes;
- after more than two minutes without a location, or a jump of more than 1 km, the trail starts
  again where you are, with no line across (and no loop through the gap).

Other players never see your dot or which pixels are yours: tapping a pixel shows only its team.
Pixels change color on everyone's map as they're drawn, with no names. The leaderboards say how
many pixels each player holds.

**Starting out.** The app opens on the live map, the whole globe, with one button: **Start drawing**.
The first tap asks for your location, makes you an account with a made-up username (nothing to fill in)
and shows which team you're on. **Show me how** goes on to the tour (below), which ends with Start drawing;
**Skip**, there or at any step, goes straight to drawing where you are. While you draw,
a bubble says what to do next: get going, then get back to where you started, until you've closed your
first loop (`client/src/coach.ts`). After the first drawing worth keeping (10 pixels, or a loop), and each
one after it until you do, a card asks you to keep your pixels by signing in (see **Accounts**).

Not out right now? If you don't get anywhere for 40 seconds, or say so, the app offers a reminder at a time
you pick: a notification your iPhone sends by itself (`ios/App/App/ReminderPlugin.swift`). It's called off
once you've drawn something.

**The tour.** It comes up by itself once, when someone new starts playing, and the **?** at the top of your
profile shows it again. It shows how to play on the map around you: the map dives
down to where you are and a demo walk draws a trail, cuts through another team's pixels and closes a loop
that floods in, before the leaderboard, safety tips and the Start drawing button are pointed out. The demo is
only on your screen (nothing is drawn for real) and is gone when the tour ends; without a location yet it
plays on an example street. Arrows step through it and Esc skips it.

**Levels.** Achievements give XP, and XP raises your level, a badge on your profile. Levels begin at 0, 100,
300, 700, 1,400 and 2,400 XP, and from there they never end: level 7 takes 1,100 XP more, level 8 another
1,200, and so on. Everyone draws the same 1-pixel trail whatever their level.

Achievements come in tiers for: pixels drawn (10 to 50,000), distance travelled while drawing (1 to
1,000 km), loops closed that took pixels (1 to 50), different days you drew on (2 to 100), days in a row
(3 to 100), pixels taken from other teams (25 to 2,500) and the most pixels held at once (100 to 5,000).
After the last one the goals keep growing (100,000 pixels, 200,000, 500,000, 1,000,000, …; every 50 days for
the two that count days) under the same name with a number: Legend, Legend 2, Legend 3. Only pixels that
actually change count. Your profile shows your level, the XP to the next one and your progress toward each
next achievement; a message pops up when you earn one. Other players see your level on your profile and next
to your name on the leaderboards. The list, XP and levels are in `shared/levels.ts`.

Versions of the app from before 1.7 carry a list that ends: there, your own profile page stops at level 6.
The badge on your picture, the leaderboards and the message for a new level go by the server everywhere.

**Streaks.** Draw on days in a row, and a flame next to Start drawing counts them; your profile shows how
to keep it going and the longest you've had, and there are achievements for 3, 7, 30 and 100 days. A day
counts once you've drawn something, or moved along with drawing on over your own team's land. It is the
day on the calendar where your phone is, also for what is drawn in later because you had no signal.
Other players see how many days it is on your profile (from version 1.6 of the app, and on the website), but not
the day you last drew.

**Friends** (from version 1.6 of the app). **Friends** in your profile has the requests you got and sent, all
your friends, and a box to ask someone by username; **Add friend** is on every other player's profile too
(`client/src/FriendList.tsx`). Once they accept, you're friends, also if they had asked you meanwhile. The
**Friends** tab of the leaderboard then ranks you and your friends, wherever each of you plays, also at 0
pixels. A number on your profile button says how many requests wait, and a notification tells of a new one, or
of a yes. Saying no is quiet: the other one goes on seeing the request as sent, and asking again brings no news.
Blocking someone ends the friendship and keeps their requests away. Only you see who your friends are.
On the server: `/api/friends` (`server/app.ts`), and the `friends` table.

**Friends from your contacts**, a switch under **Friends** (`client/src/ContactFriends.tsx`), suggests players
whose confirmed email is in the iPhone's contacts. It works both ways or not at all: only players who have
turned it on are found, and only by others who have too, as knowing someone's email would otherwise be enough
to learn their username, and with it the neighborhood they play in. (Apple asks for this as well: guideline
5.1.2 says an email given for signing in can't be used for something else without asking.) Each time **Friends**
is opened, the app reads the contacts (`ios/App/App/ContactFriendsPlugin.swift`, `client/src/contacts.ts`), makes
a code from each address (`shared/contacts.ts`) and sends only those; the names to show are matched on the
phone. `POST /api/friends/contacts` compares them with the players in the `findable` table and keeps nothing.
Someone there is anything between already (friends, a request, a no or a block) isn't suggested. Phone numbers
aren't used: the game has none, and checking them by text message would cost money.

**Inviting someone new.** **Invite**, at the bottom of **Friends**, opens the iPhone's share sheet with a message and a
link to a page of your own, `paperirl.com/join/` and your username. The page is in your team's color,
says who wants them on which team, and leads to the App Store. Its button there also copies the link: on the
app's first screen, **Invited by a friend?** pastes it (iOS asks first), and your username is filled in. With
the app already installed, the link opens it, with your username filled in as well. (Both from version 1.5;
older ones take the username typed in, or the link pasted.) It can still be done in their profile as long as
they haven't drawn. Then they pick (`client/src/TeamChoice.tsx`): your team, whatever its size, or a different one,
which is the smallest of the other three (or the one they're on, if they have started already). Older versions
don't ask, and put them on your team. Either way, once they've drawn 100 pixels you both get 100 XP, and you
are friends from the start. (Those who had joined by an invitation before there were friends became friends
when the server first started with them.)

**Sharing.** After **Stop**, a card shows the shape of what you drew, with the pixels, distance and
loops, and your place in the neighborhood you ended in ("You're #2 in your neighborhood"; where none is
known, around there). It's on the card that offers to keep your pixels too. **Share** makes a picture of it to send or save: the shape in your team's color on graph paper,
your username and the numbers, with no map and no place names. It's made on the phone
(`client/src/drawingPicture.tsx`) and goes nowhere but where you send it.

The refresh button at the bottom right asks your device for a fresh location, and the target button
takes the map back to you (and, while drawing, makes it follow you again after you've moved it).
Zoomed out, the map is a globe you can spin (places at their true size), which flattens into the
usual flat map as you zoom in to a city, and a heat map shows where people have been drawing.

Leaderboards rank the pixels each player holds right now, for your **neighbourhood**, **city**,
**country** and the **world**: the ones drawn this **day**, **week**, **month** or **year**, or of **all
time**, with each team's total above. A day begins at midnight, a week on Monday, a month on the 1st and a
year on January 1, by the time zone of the phone or browser that asks (`periodStart` in `server/zones.ts`).
Up to version 1.5, the app doesn't say its time zone and calls it "the past day", so it still gets the past 24
hours, 7, 30 or 365 days. The world's
leaderboard also lists players with no pixels, at 0, while there is room in its 50 places (an area's
can't: without pixels, they aren't anywhere on the map). Neighbourhoods are real boundaries from
OpenStreetMap; where a place has no neighbourhoods, its town, borough or township is used, and where
OpenStreetMap has neither, the area within about 13 km. Cities come from OpenStreetMap too, and
country borders from [Natural Earth](https://www.naturalearthdata.com/) (public domain). While the
leaderboard is open, the map shows the borders of every neighbourhood, city or country (whichever
tab is open), each filled with the color of the team holding the most pixels there: tap one to see
its leaderboard. The **World** tab zooms out to the globe, turned toward where you are and tinted
the color of the team holding the most pixels; leaving it flies back to where you were.
Tapping a player opens their profile without moving the map, so it never seems to show where they are.
Neighbourhood borders come from a free, shared map server, so the first look at a brand-new place
can take a minute or two (the panel says when it is still loading); the server looks them up ahead
of time wherever players have been or drawn, and after that they are kept and appear at once. The
**time-lapse** button replays how the area on screen was colored, in the order it was drawn: trails pixel by
pixel, and each filled-in loop as one flood from where it closed. For players' privacy, it tells the time to
the hour only. It works at any zoom, up to the whole globe, where it plays in bigger squares, and the map
can be moved and zoomed while it's open.

**Settings** are behind the gear at the top of your profile (`client/src/Settings.tsx`): notifications,
color-blind mode, the language, your ways to log in, logging out, deleting the account, and the links to the
privacy policy, the terms and the help. (Before version 1.6 of the app, all of that is in the profile itself.)

**Color-blind mode** (your settings, under **Display**) swaps the teams' colors for shades that every
kind of color blindness can tell apart, and gives each team a shape: a triangle for Red, a square for
Blue, a circle for Green and a diamond for Yellow, in the lists and inside the pixels on the map. It's on by
itself if the iPhone is set to Differentiate Without Color, and it's offered with your team, in the tour,
and on the website's leaderboard. The choice stays on the phone; the server isn't told.

**Languages.** The game, its notifications, its emails and the website are in English and in Spanish. The app goes
by the iPhone's language (or the one picked for Paper.irl in iOS's settings), and your settings have a choice of their own,
under **Display**. The website goes by the browser's language, and a button with a flag on it switches to the other
one. What only the owner sees (their tools, their emails, the log) is in English.

**Accounts.** The account you get on starting has no login yet: only your iPhone can open it. The app keeps
its login in the iPhone's Keychain too, so it's still there after deleting the app and installing it again
(`ios/App/App/KeptLoginPlugin.swift`). **Sign in**, on the card after drawing or in your profile, makes it
yours for good: with **Continue with Apple**, **Continue with Google**, or a username and password (each
time, you can pick the username other players see). If that login opens an account you had before, the game
offers to take you back to it, and what you've drawn moves over, turning its team's color. **I have an
account** on the first screen logs in, or makes an account the usual way.

Adding an email (when making the account, or later in your settings) lets you **reset a forgotten password**:
"Forgot password?" on the Log in tab emails a link, good for an hour, to set a new one. You can also log in with that
email instead of your username. The **Logging in** part of your settings shows your email, connects or
disconnects Google and Apple, and sets or changes your password; the last way in can't be removed.
Signing in with Google or Apple whose email is already confirmed on an account opens that account.
Each of these needs setting up on the server first (see [Sign-in](#sign-in-email-google-apple)).

**Change username** under your name in your profile gives you a new one, up to 2 times a day, unless
another player has it. Your old one isn't kept for you: anyone can take it. Until somebody does, it still
works for logging in, for invitations you've sent and for friends who type it. Only the names that give
rights on the server (the owner's, `ADMINS`, `LOCATION_TESTERS`) stay with the account that had them.

**Upgrading from the two-canvas version** starts the game afresh: accounts, passwords and signed-in
devices are kept (everyone is dealt out evenly to the four teams, at random), while all pixels, history,
levels and achievements are erased. A copy of the old database is saved first, in the `backups`
folder next to it (`paperirl-before-four-teams.db`).

**Upgrading from the four-team version before compact storage** keeps everything: every pixel, the
time-lapse history, leaderboards, levels and achievements are converted to the new storage the first
time the new server starts (a few seconds for a big map). A copy of the old database is saved first,
in the `backups` folder (`paperirl-before-blocks.db`). Browser tabs left open from before need a
reload to show pixels.

## Try it on a computer

Players use the iPhone app (see [iPhone app](#iphone-app)). To try changes out, the game also runs in
a web browser from your own computer, with a separate map and accounts: see [Develop](#develop).

### Testing tools

In development (`npm run dev`), the game has a **Simulate location** panel (top-left, marked
TEST) to teleport to the map centre and step one pixel at a time (with drawing on, each step draws,
so you can try the game without going outside), and it accepts the rough Wi-Fi locations laptops
report. On the live server players need a real, precise location (±150 m to be located, ±40 m to
draw).

The accounts listed in `LOCATION_TESTERS` (usernames, comma-separated; set it empty to turn this
off) get the Simulate location panel everywhere, the iPhone app included, to set their
location by hand. If it is not set, only the owner's account `wbk2011` gets it, and only the one
made before 16 December 2026 (so a new server's `wbk2011` is an ordinary player). They keep it when
they change their username. Their real GPS fixes keep the normal precision rules. Pixels drawn this way
count like any others.

### Where the game data lives

On Windows: `%LOCALAPPDATA%\paper.irl\paperirl.db` (kept out of OneDrive, whose syncing can damage
a database that is in use). Elsewhere: `data/paperirl.db` in the project folder. Set `DB_PATH` to
choose another place. The server prints the location when it starts. Each day it also saves a copy
in a `backups` folder next to the database and keeps the newest 3 (`BACKUPS=0` turns this off,
`BACKUPS=7` keeps a week).

**Clearing the map** (say, after test drawing on the live map): raise `MAP_RESET` in
`server/db.ts` and deploy. The next time the server starts it erases every pixel, trail, loop,
leaderboard count, time-lapse stroke, level and achievement, once; accounts, teams, signed-in devices
and the looked-up places and borders are kept. A copy of the map as it was is saved first, in
`backups` (`paperirl-before-map-reset-N.db`); to undo the reset, stop the server and put that copy
in the database's place (it is marked so it is not cleared again). Reset 1 (December 2026) cleared
the drawing made while trying out the location simulator; reset 2 (December 2026) cleared it again.

## The live server

The app plays on a server that is always on, hosted on [Railway](https://railway.com); it updates
itself whenever `main` changes.
It needs a server that stays running and a disk that keeps the database, so free "static site"
hosts will not work. Railway's Hobby plan is $5 a month, which covers a game this size.

1. Sign up at railway.com with your GitHub account and pick the Hobby plan.
2. **New Project → Deploy from GitHub repo**, and choose this repository (allow Railway to see it
   if asked). It builds with the `Dockerfile`, which takes a few minutes the first time.
3. **Add a volume, or the game data is wiped on every update:** right-click the service on the
   project canvas → **Attach volume**, and set the mount path to `/data`. The server finds it by
   itself (the log shows `Game data: /data/paperirl.db`; without a volume it prints a WARNING).
4. **Settings → Networking → Generate Domain** gives the server an address such as
   `https://paper-irl.up.railway.app`. The app is built to use it (`client/.env.app`).

**The website** shows the live map, to look at: anyone can zoom in on what's been drawn, play the
time-lapse, and see the leaderboards of countries and the world (the country tab starts with the one
the browser's time zone is in or, if nobody holds pixels there, the one with the most: `client/src/homeCountry.ts`). To play, they need the app: there is no
way to sign up, log in or draw there. It doesn't ask for their location and keeps nothing in their
browser. (It's the app's own code, which sees that it's the website: `viewOnly` in
`client/src/native.ts`.) The same address has:

- `/join/` and a username: that player's invitation (`server/invite.ts`).
- `/.well-known/apple-app-site-association`: tells iPhones that invitations open in the app (with
  `APPLE_TEAM_ID` set).
- `/privacy`, `/terms` and `/support`, and the pages behind password reset and email links
  (`server/pages.ts`).

Links to it show a picture, a title and what it is in messages and on social media
(`server/site.ts`). The pictures are in `site/`, made by `scripts/link-pictures.mjs`. Set
`APP_STORE_URL` for the buttons to the App Store, and `PUBLIC_URL` for the links and pictures. `WEBSITE`
in Railway's Variables changes what people get: `off` is only a page that says Paper.irl is an iPhone app,
and `on` lets them play in a web browser.

From then on every push to `main` redeploys the server, and nothing needs to be running at home.

**The domain** is `paperirl.com`, bought at Cloudflare, which also keeps its DNS records. In Railway
it's under **Settings → Networking**, next to the `up.railway.app` address, which has to stay: the
apps people have installed talk to it. Cloudflare's **Email Routing** forwards mail for
`hello@paperirl.com` to the owner's inbox. (Another domain works the same way: **Custom Domain** in
Railway, then the DNS records it shows, at the registrar. Railway sets up HTTPS by itself.)

### Sign-in: email, Google, Apple

The game's privacy policy is at `/privacy` (linked from the app's first screen and the settings; Google
asks for it). Add `CONTACT_EMAIL` in Railway with the address players should write to about their
data; it is shown on that page. If what the game stores changes, update `server/privacy.ts` to match.

Players delete their own account in their settings (**Delete account…**, confirmed
with their password, or their username for accounts without one). It is erased straight away:
the account, its sign-ins, email, devices, counts and achievements, its pixels on the map (what
others drew over since stays theirs) and its strokes in the time-lapse. The daily backups age out
in `BACKUPS` days, and the copies saved before upgrades and map resets after 30 days, so nothing
of it is kept longer than that. (The App Store requires deleting an account in the app.)

**Keeping it friendly** (the App Store asks this of any game where players see each other's
names). The terms of use are at `/terms`, next to the privacy policy. Plainly offensive usernames,
and ones passing for the game's staff (`admin`, `paperirl_team`…), can't be picked (the short list
is in `server/names.ts`). On another player's profile, anyone can **Block** them (their name then
shows as "Blocked player" on that device, and from version 1.6 the server keeps their friend requests away;
they aren't told) and players who are logged in can
**Report…** them (an offensive username, cheating, or something else, with a note).

Whoever looks after the game sees the reports at the bottom of their own profile (with
**Dismiss** for each player, and a box to open any player by username), and on any other player's
profile gets **Owner tools**: **Give a plain name…** (`player` and 4 digits; the player is told and
stays logged in. Nobody else can have the old name any more, and they can't change the new one until you tap
**Let them change it** there; then they can also go back to the old one), **Dismiss reports**, **Password reset link** and **Remove player…** (their
account is deleted, as if they had deleted it themselves). They also show the names a player had before,
and the box finds players by those too, while nobody else has them. Look at reports at least once a day:
the terms promise that. These are the accounts in `ADMINS` (usernames, comma-separated); if it is not
set, only the owner's account `wbk2011` (the one made before 16 December 2026). They keep the tools when
they change their username. The tools don't work on those accounts themselves.

**Emails about the game** go to the same accounts, once email is set up (below): one when a player is
reported, and on Monday mornings a summary of the week, with who joined, how far new players got (opened
the app, drew, closed a loop, came back another day, signed in), how much was drawn and by whom, and what
each team holds (`server/ownerMail.ts`). They go to the confirmed email of the
account, or without one to `CONTACT_EMAIL`. If many reports come in, they share an email.
`OWNER_EMAILS=off` stops both.

**How the emails look:** like the app (`server/mailLook.ts`): the logo and the player's own square on top,
then a picture of the map, a title, cards with a square each, and the black button. That goes for all of
them: news, confirming an address, a new password, and those to you. Their pictures are in `site/email/`
(`node scripts/link-pictures.mjs emails` makes them), and `npx tsx scripts/mail-preview.mts confirm >
preview.html` writes one to look at in a browser (or `password`, or `taken`: the address is another
account's).

**Emailing all players**, such as about a new version: the emails are written in `server/news.ts`, and
the server sends each one by itself, half a minute after it starts with it (`server/newsMail.ts`). The
steps:

1. Add it to `server/news.ts` and run the tests (`npm test`). Its `es` part is for the players who have the
   game in Spanish; without one, they get the English. `node scripts/link-pictures.mjs 1.4` draws
   the picture for version 1.4: its number, on the map.
2. Look at it (`npx tsx scripts/mail-preview.mts > preview.html`, with `es` before the `>` for the Spanish) and show
   it to the owner: once it is
   out it can't be taken back. With `to: 'owner'` it is sent to whoever looks after the game only, to
   try it out, and with `'everyone'` after that to all.
3. Put it live once they say so. The log then says to how many players it goes, and when it's done
   (`[news] …`), and at every start how many get news at all.

It goes to every player with a confirmed email who had an account when it began, once each, however
often the server restarts: at most 70 a day (Resend's free plan sends 100, and links to reset a
password need some of them), and the rest on the days after, up to the last day set for it (`until`).
Each has a link to stop these emails, which mail apps also show as their Unsubscribe button; links to
confirm an address or reset a password still come. They are for news about the game only, such as what
changes in it, as the privacy policy says and players are told when they confirm their address. Never
put ads in them: those are a different matter by law (in the US they have to show a postal address).

**To see everyone who has an account**, even past the 50 the leaderboard lists, set
`LIST_PLAYERS=on` in Railway's Variables: the server writes the newest 200 usernames to its log when
it starts. Delete the variable afterwards.

**A player who forgot their password** and has no confirmed email (or when email isn't set up)
can't get back in by themselves, so the help page tells them to get in touch. Once you're sure the
account is theirs (they can tell you when they joined, their team, where they play…), open their
profile, tap **Password reset link** and send them the link: it opens a page where they pick a new
password, to log in to the app with. It works once, within a day, and logs them out everywhere.

Usernames and passwords always work. The rest turn on when their settings are in Railway's
**Variables** tab (the server log's `Sign-in:` line says which are on); any can be left out.

**Email** (for confirming addresses and "Forgot password?"), with [Resend](https://resend.com)
(free for 3,000 emails a month):

1. Sign up at resend.com, **Domains → Add domain**, and add its DNS records with **Sign in to
   Cloudflare** (a domain of your own is needed: emails can't come from `railway.app`).
2. **API Keys → Create API key** (sending access is enough).
3. In Railway add `RESEND_API_KEY` (the key), `MAIL_FROM` = `Paper.irl <hello@paperirl.com>` (an
   address on that domain) and `PUBLIC_URL` = `https://paperirl.com`, where the links in the emails go
   (without it: the server's Railway address).

In development, without Resend, the links are printed in the server window instead of being sent.

**Google and Apple** in the app: `GOOGLE_IOS_CLIENT_ID`, and `APPLE_TEAM_ID`, `APPLE_KEY_ID` and
`APPLE_PRIVATE_KEY`; step 8b of [docs/APP_STORE.md](docs/APP_STORE.md) says where to get them.
Apple's key is also what tells Apple to disconnect a player who deletes their account (Apple asks for
that; see `server/apple.ts`). When the server starts it checks that Apple takes the key, and leaves
the Apple button off if it doesn't; the `Sign-in:` line in the log says which buttons are on, and
`/api/config` too (`app`). People who choose "Hide My Email" get an `@privaterelay.appleid.com`
address, and Apple sends back emails to those from domains it hasn't been told about. So add yours at
developer.apple.com: **Certificates, Identifiers & Profiles → Services → Sign in with Apple for Email
Communication → Configure**, the **(+)** at Email Sources, and enter `paperirl.com, send.paperirl.com`
(the second is where Resend sends them from). (In a web browser, with `WEBSITE=on`, the two buttons have
client IDs of their own, `GOOGLE_CLIENT_ID` and `APPLE_CLIENT_ID`: see `.env.example`.)

**Notifications** on players' iPhones, when another team takes their land, when their streak is about
to end and for friend requests: `APNS_KEY_ID` and `APNS_PRIVATE_KEY`, with the same `APPLE_TEAM_ID`; step 8c of
[docs/APP_STORE.md](docs/APP_STORE.md) says where to get them. Players turn each kind on in their
settings, or on the card shown after drawing. The one about a streak (of 2 days or more) comes between
18:00 and 21:00 on a day they haven't drawn. For land, the server adds up what each team took and tells it in one go ("Red took 312 of your pixels"): from 10
pixels, once nothing more was taken for 5 minutes (or after half an hour), at most every 3 hours,
and only between 8:00 and 22:00 where the phone is (`server/alerts.ts`). An alert is about one team, the one that
took the most: others that took 10 or more get one of their own after it. A friend who took some is named
("maple_fox took 312 of your pixels", or "maple_fox and Red took…" if others on that team did too), and that alert waits
until an hour after they last took some: it leads to the place, and nobody is to be followed with it. Apple gets that text, never
the place: the app asks the server for it when the alert is tapped. From version 1.6, it then plays how the land
was taken: the pixels are yours again, and change color in the order they did, a loop's in one flood. The server
keeps which they were (`lost_pixels`) until the next alert, and tells the order but no times
(`client/src/lossReplay.ts`). `/api/config` says whether
alerts are on (`app.alerts`). The ones for friend requests are on without a tap once the iPhone lets the app
send notifications at all (from version 1.6), with a switch to turn them off; they come at once, but wait for
the morning between 22:00 and 8:00. (One more kind, when drawing stops by itself, is made on the phone and
needs nothing here.) Whoever looks after the game has a switch of their own for new accounts: a
notification with the username as soon as someone makes one, at any hour. After 10 in an hour, the
next ones come together in one.

**Other hosts:** the `Dockerfile` runs anywhere that keeps a disk (Fly.io, Render with a paid
instance and a disk, a VPS). Point `DB_PATH` at the disk, run a single instance (the database is
one SQLite file), and set `CLIENT_IP_HEADER` to the header your host's proxy sets to the visitor's
real IP (Fly.io is recognised automatically), so sign-up and log-in limits apply per visitor.

## iPhone app

`ios/` is the game as an iPhone app: the same pages, inside [Capacitor](https://capacitorjs.com),
playing on the live server, with the phone's own location, a buzz when a loop closes, and the
screen kept on while drawing. GitHub builds it on a Mac for every change (**Actions → iOS app**);
run that workflow by hand with **upload** ticked to send a signed build to TestFlight. Getting it
onto the App Store, all from Windows, is in [docs/APP_STORE.md](docs/APP_STORE.md): the Apple
account, the keys GitHub needs (`npm run ios:key` makes the signing key), the store page, App
Store screenshots from your own (`npm run ios:screenshots`), and what to tell Apple's reviewers.
`npm run app:build` builds the app's pages into `dist-app/` and copies them into `ios/`.

The app keeps its own copy of the game's pages, so a player can go on using an old version for a
long time. If a change to the server would stop older versions working, set `MIN_APP_VERSION` in
Railway to the oldest version that still works with it (like `1.1`): older apps then say *This
version of Paper.irl is out of date* and send the player to the App Store instead of starting the
game (one already open switches over when it reconnects, as it does when the server restarts with
the new setting). `APP_STORE_URL` (the app's `https://apps.apple.com/…` address) gives that screen its button.
Each upload builds its own version number into the app.

**Its look.** Everything is in one stylesheet, `client/src/styles.css`, with its sizes and colors at the top.
Controls are solid white and float over the map: nothing blurs or lets the map through, since an iPhone
would have to redo that for every frame of the map. A panel (`client/src/Sheet.tsx`) opens over the lower half
of the screen when the map matters to it, and as high as the screen when it doesn't; you drag it from one to the
other, or down to close it. What belongs together is one white block (`.group`) with its name above it. The
phone's clock turns white over the dark space around the globe (`client/src/statusBar.ts`).

## Develop

Requires [Node.js](https://nodejs.org) 22.13 or newer (it uses the built-in `node:sqlite`).

```bash
npm install
npm run dev        # server on :3001 with auto-reload, client on http://localhost:5173
npm test           # server tests: drawing rules, teams, levels, accounts, upgrades, realtime, leaderboards
npm run typecheck
```

In development everyone gets the testing tools. Production: `npm run build`, then `npm start` (the
server on :3001, testing tools off, with the built game to look at; to play it there, `WEBSITE=on`).
Geolocation only works on `localhost` or over HTTPS, so deploy behind TLS for phones. Settings are
listed in `.env.example`.

## How it works

- **Grid** (`shared/grid.ts`): a fixed Web-Mercator grid of 2^`GRID_LEVEL` × 2^`GRID_LEVEL` cells
  (default 21 ≈ 19 m at the equator, ≈13 m at 45°). Cells are integer `(x, y)` pairs, independent of
  zoom and screen, and render as perfect squares. Change the size with `GRID_LEVEL`; the client reads
  it from `/api/config`.
- **Server** (`server/`): Express + Socket.IO + SQLite. The client reports its location (`location`)
  and turns drawing on and off (`draw`); the server is the only authority on what is drawn. With
  drawing on, each fix colors the 4-connected line of cells from the previous fix (`lineCells`), in
  one transaction, skipping cells that are already the player's team's. Each cell that turns the
  team's color may close a ring of the team's cells, however and whenever they were drawn
  (`server/enclose.ts`): if the open ground round it falls into separate groups (a cheap check of its
  eight neighbours), the edge between the team's cells and each group is followed from there, all
  groups in turn, until each comes back round; the way an edge goes round says whether the ground
  beside it is surrounded. Following edges costs their length, not the area inside, so any size of
  loop is found at once (a 50 km loop in a few milliseconds), and what it surrounds comes out row by
  row from the edge. Land that is surrounded already can be drawn in by other teams who begin inside it;
  that fills in when someone of the team draws along it or onto it, as each move also looks whether the
  ground beside it is surrounded (`holesAlong`). Up to 20,000 cells are painted in the same transaction;
  more are painted in the background, 16,000 cells a turn, taking turns between loops, and the player is
  sent `loopFilled`.
  Each loop's fill is announced with `fill` (its rows of cells and the cell that closed it, at most
  4,096 rows) just before its pixels, to whoever watches those chunks and to the player; a big one
  sends `fillDone` when the background fill is finished. The map floods it in on a canvas over the
  map (`client/src/fillFx.ts`), holding the affected pixels at their old look until the flood
  reaches them, and fades once the map has drawn the new pixels (zoomed out: the new overview tiles).
  The player who closed it sees it whole (`CanvasMap.showLoops`): the map zooms out, or moves, until all
  of it is in the free part of the screen, floods it in and goes back to where it was; moving the map
  ends that. Theirs says what was drawn in there before (`server/before.ts`), to show until the flood
  comes. The server keeps the loops of a trip (`trip_loops`) as long as its shape, and the app asks for
  those it hasn't shown when it's back from the background or a locked phone (`GET /api/loops?trip=…&after=…`).
  The map then goes to each of them, one after another as they were closed, big or small, and floods it in
  there (`client/src/useLoops.ts`). Loops closed while you look share a view if they are near each other, at
  most four views, and tiny ones just fill in (`client/src/loops.ts`). Until its turn, a missed loop is taken back out of
  what the map shows, pixels and overview tiles alike. A phone that wakes up often connects anew just
  then, or has had to open the page again: a flood goes on through that, and what can't be shown yet is
  tried again until it can.
  It rejects imprecise (`MAX_ACCURACY_M`, 150 m) and
  implausible fixes (faster than `MAX_SPEED_MPS`, 120 m/s, over more than 250 m), draws nothing from
  fixes worse than `DRAW_ACCURACY_M` (40 m), and starts a new stretch after a 2-minute or 1 km gap.
  A fix may say how long ago it was taken (`age`, up to a day): the client holds fixes taken
  while the connection is down (or whose answer timed out) and sends them once it is back, starting
  with the last one the server had, so gaps are timed by when they were passed; a fix older than
  the last one the connection had draws nothing (`client/src/trip.ts`). The game says that there is
  no connection only once it has been gone for 4 seconds (`client/src/gone.ts`), as iOS cuts it off
  whenever the phone is locked and it's back about a second after that. The trip in progress is also
  saved on the device, so it can be resumed after a reload. In the iPhone app, a recorder
  (`ios/App/App/BackgroundTripPlugin.swift`, used from `client/src/backgroundTrip.ts`) takes the
  fixes while the app is in the background and drawing is on, and sends them itself as it goes
  (`POST /api/trip` with the player's login: `{ trip, fixes }`, each fix with its `age`, every 10
  seconds or so, 250 at a time, from the last one the server has, retrying with backoff), so the
  trip is drawn live. The answer says what each fix drew, which the recorder keeps for the page to
  count when it is back, with the fixes it couldn't send, which the page sends the same way as
  held ones. Going into the background, the page hands the recorder what it hadn't sent. `draw`
  carries the trip's id (`trip`), so a trip turned on again on a later connection goes on with the
  same trail, and a loop closes across the gap. A trip's trail is shared by the page's connections
  and the recorder's uploads: the line goes on from its last point whichever sent it, and a fix
  taken before that point (sent twice, by both) draws nothing. Uploads for a trip the player has
  moved on from since (another device started a new one) are refused (409). The lock screen's count
  (`ios/App/App/DrawingOnLockScreen.swift`) is the page's own, plus what those answers say was drawn
  since; big loops, which fill in later, are in it once the page is back. The shape a trip draws is
  kept with it (`shared/drawing.ts`: at most 128 by 128 blocks, which double in width as it grows, so
  16 KB whatever its size), and for an hour after Stop: `GET /api/drawing?trip=…`
  gives it to the player who drew it, for the picture they can share, without saying where it is. It is
  saved as it grows (the table `trips`), as the app leaves the picture out if a piece is missing, and
  every update of the live server restarts it: without that, whoever was drawing then got no picture. Simulated locations and Wi-Fi-grade precision (`RELAXED_ACCURACY_M`, 5 km) are allowed only in
  development; simulated locations also for the accounts in `LOCATION_TESTERS`. Locations are kept in memory per connection (and a trip's last point for up to a day, so it can carry on) and never sent to other players;
  changes go out per 256×256 chunk, only to chunks someone is looking at (`runs`: runs of cells of
  one team, `shared/runs.ts`), with their team only, never who drew them.
- **Accounts**: everything belongs to the account's number, never to its username, which can change.
  Leaderboards and profiles carry a short code made from that number (`playerKey`), which stays the
  same, so that a blocked player stays blocked. Passwords are hashed with scrypt; each device gets its own session token, stored
  only as a SHA-256 hash. Log-in and sign-up attempts are rate-limited; changing a password signs out
  your other devices. Google and Apple sign-in happen in their own windows (Google's button and
  Apple's JS); the ID token they give is checked on the server (`server/oauth.ts`): its RS256
  signature against the provider's published keys (cached, refetched for a new key), issuer,
  audience (the client ID) and expiry. An account is found by the provider's account ID; an email
  is used only if the provider says it is verified, and links an account only when it matches that
  account's confirmed email. A first sign-in gets a 15-minute ticket to pick a username with.
  Emails (`server/mail.ts`, sent through Resend's HTTP API) carry single-use links, stored as
  SHA-256 hashes: confirming an address (a day) and resetting a password (an hour, which signs out
  every device). "Forgot password?" answers the same whether or not the account exists, and sending
  is rate-limited per account and per IP.
- **Playing first, signing in later**: `POST /api/start` makes an account without a login and gives its token
  (20 an hour per IP); its name is made up from two words (`server/names.ts`). What the app shows someone who
  hasn't signed in goes by `isUnsaved` (`shared/protocol.ts`). Logging in with such an account's token
  (`from`) to one from before moves its pixels there (`mergePlayer` in `server/db.ts`), in that account's team
  color, closing any loops that makes (`holesAlong` in `server/enclose.ts`), and deletes the empty one. The app
  calls `POST /api/opened` the first time it's opened, which adds one to a count and keeps nothing else.
- **Storage** (`server/db.ts`, schema version 5): `players` (scrypt-hashed passwords, team),
  `former_names` (each change of a username: the name before it, and whether the owner took it away),
  `name_locks` (who can't change the name they were given), `sessions` (one per device), `emails` (each account's confirmed address), `logins` (Google and
  Apple account IDs), `email_links` (hashed links waiting to be opened), `push_devices`, `losses`, `friend_losses`, `lost_pixels` and `alerts` (phones that
  get alerts, pixels taken that aren't told yet, how many of them friends took, which ones they were, and each player's last alert), `progress` and `progress_marks` (each player's counts for
  achievements, and the different days and places behind two of them), `streaks` (the first and last of
  each player's days in a row, `shared/streak.ts`), `invites` (who invited whom), `friends` (who asked whom to be friends, the
  answer, and who blocked whom), `findable` (who looks for friends in their contacts), the caches of neighbourhood,
  city and country lookups, and the map itself in three compact tables, all updated in the same
  transaction as each change:
  - `blocks`: the map in blocks of 64×64 cells (`server/blocks.ts`). Each block is one row holding
    every drawn cell's team, who drew it and the minute they did, run-length encoded (cells in a row
    that share all three are one run), plus a summary (pixel count, centre, newest team and time)
    for zoomed-out tiles and the heat map. Undrawn blocks are absent. A filled-in area is a few bytes
    per block; a walked trail about 5 bytes a pixel.
  - `held`: running counts of the pixels each player holds per place tile (about 1 km) and hour they
    drew them, which is all the city, country and world leaderboards need (pixels still held that were
    drawn since the period began; where midnight isn't on the hour in UTC, as in India, since the start
    of the hour it is in). Counts older than 400 days are merged into one row per player and
    tile once a day.
  - `strokes`: the time-lapse history, per player and 256×256 chunk: trails as steps from one
    cell to the next with the time between (merged over up to 10 minutes or 2,000 cells), and filled
    loops as their rows of cells (first and last cell per row). These have the exact times, which never
    leave the server: `/api/edits` sends all versions of the app the order, and of the time only the hour
    (`toHours` in `server/lapse.ts`). It marks a loop's pixels, and the time-lapse (`shared/replay.ts`)
    plays each loop as one flood rather than row by row.
    Zoomed out, the app asks for squares of `step` pixels a side, as on the overview tiles, and gets
    each change of a square's color (`server/lapse.ts`), in bigger squares still if that's more than
    50,000. All of the history may have to be read for that, so it goes a slice at a time, one time-lapse
    after another, and the game carries on meanwhile. Versions before 1.6 don't say `step`, and are
    refused more than 4,096 pixels a side.

  A walked trail costs about 12 bytes a pixel in all (it was about 150 before version 5); a filled
  loop, a few bytes per 64×64 block. Older databases are upgraded automatically on start (see
  "Upgrading" above).
- **Neighbourhoods** (`server/neighbourhoods.ts`): boundaries are fetched from the free Overpass API
  the first time an area is asked about (by a player's location, or by looking at it on the map with
  the local leaderboard open), then cached in the database. The public servers take 10–40 s to
  answer even a tiny query, so each query covers a whole lookup area (grid level 10, about 30 km
  across), split into quarters if a server says it is too big. Lookups run on several servers at
  once (two on overpass-api.de, one on each mirror), each going to the free server that has been
  answering fastest; a busy server rests for 5, 15, then 45 s while the others carry on. Map views
  ask for the areas nearest the middle first, at most four at a time, and the areas around each
  player are looked up in the background as soon as their location arrives, so their own
  surroundings are usually ready before they open the map. Borders are also prepared ahead of time:
  half a minute after the server starts and every six hours, it goes through every lookup area where
  players have drawn or been located (busiest first), then the areas next to those, one lookup at a
  time and only while nothing else is being looked up (`PREPARE_BORDERS=off` stops this). A city or town is used only where it
  has no neighbourhoods of its own. A failed area waits from one minute up to 30 minutes before it
  is asked about again. Set `NEIGHBOURHOODS=off` to disable lookups; `OVERPASS_URL` (one URL or a
  comma-separated list) replaces the public servers. All SQL lives in one class to ease a move to
  PostgreSQL/PostGIS. `/api/areas` returns the simplified outlines in the map view (zoom in to about
  0.8° across), skipping areas that are almost entirely split into smaller ones.
- **Cities and countries** (`server/places.ts`): the map is cut into tiles of about 1 km; the first
  time a player stands in one (or it holds pixels), its centre is looked up once with OpenStreetMap's
  Nominatim (at most one request a second) and cached in the database. The held counts are kept per
  tile, so a city's or country's leaderboard adds up its tiles' counts; tiles holding pixels that are
  not looked up yet are looked up every couple of minutes, and count from then on. Each new city's outline is fetched once from Nominatim and
  cached (`area_shapes`) for the city borders on the map; looking at the map also looks up a few
  tiles across the view, so nearby cities appear over time. `PLACES=off` turns lookups off;
  `NOMINATIM_URL` picks another server (its base URL, e.g. `https://nominatim.openstreetmap.org`).
- **Countries** (`shared/countries.json`): Natural Earth 1:50m country borders, simplified, built
  with `node scripts/build-countries.mjs ne_50m_admin_0_countries.geojson`. The client draws them;
  the server only sends each country's team counts.
- **Map** (`client/src/canvasMap.ts`): MapLibre GL with the free OpenFreeMap Positron style (no API key),
  in MapLibre's `globe` projection (a globe zoomed out, the flat web-mercator map from zoom 12; the
  pixel grid is the same either way).
  Zoomed out, the map comes from server-rendered PNG tiles (one tile pixel = one cell at z13,
  nearest-neighbour overzoom; an edit re-renders only the tiles that contain it). Zoomed in, the client loads 256×256-cell chunks for the viewport only,
  subscribes to them over Socket.IO and renders live vector pixels, joining cells of one team into
  rectangles (`chunkRects`), so a filled area is a handful of shapes however many pixels it covers.
  A heat map, built from the blocks' pixel counts (`/api/heat`), shows where people draw: a wide glow
  on the globe, fading out between z7.5 and z11 as the pixels themselves come into view. Your
  own position is a dot in your team's color with the pixel you're on outlined (dashed while drawing
  is off) and a dark beam turned to the compass heading (`client/src/useHeading.ts`), shown once the
  globe has flattened into the flat map (from zoom 12). Locations come about once a second, so the dot
  glides from each to the next at an even pace, and the map with it while it follows you; the pixels
  the server says you drew grow in as the dot gets to them, and the trail's line with them
  (`client/src/glide.ts`, `CanvasMap.setMe`). Moves too small to count (under 10 m) move the dot too,
  but draw nothing. Close up, the outer corners of what is drawn are round: only a look, a pixel is
  still a square (the overview tiles beneath, with their square corners, are hidden there once the
  pixels have loaded).
  iOS may take an app's graphics away while it is in the background. MapLibre gets them back and sets
  the map up as it was, but has no sources or layers until then, so everything that changes those goes
  through `client/src/mapParts.ts`, which holds the changes back meanwhile. The map's small pictures
  are worked out pixel by pixel (`client/src/mapPictures.ts`), as a phone short of graphics can't read
  one back from a canvas.
- **Color-blind mode** (`client/src/teamColors.ts`, `client/src/teamMarks.ts`): the server only knows
  the usual colors, so the phone recolors its zoomed-out tiles itself (a `recolor://` address in
  MapLibre), and live pixels carry their team rather than a color. The shapes are fill patterns, lined
  up with the pixel grid from zoom 15.5 on. The shades are `CLEAR_COLORS` in `shared/protocol.ts` and
  `:root.color-blind` in `client/src/styles.css`; `tests/colors.test.ts` works out how far apart they
  look with each kind of color blindness.
- **Languages** (`shared/i18n.ts`, `client/src/lang.ts`, `server/lang.ts`): every text stands in the code in English,
  and that English is its key in the lists with the Spanish: `client/src/es.ts` for the app and the website's map,
  `server/es.ts` for what the server says, its emails and small pages, `shared/es.ts` for what both use, and whole pages
  in `server/privacy.es.ts`, `terms.es.ts` and `support.es.ts`. To change a text, change it in the code and in its list;
  one that isn't in a list doesn't compile, and `tests/languages.test.ts` checks that both have the same blanks and
  that the long pages match part by part. The app tells the server its language (`?lang=es` with a request, `lang` when
  it connects); if it says none, as versions before 1.4 do, the server answers in English. The database keeps a language
  only with an email address and with a phone that gets notifications. What iOS itself asks (location, photos) is in
  `ios/App/App/es.lproj/InfoPlist.strings`.
- **Tour** (`client/src/Tutorial.tsx`, `client/src/tutorialDemo.ts`): the demo is a made-up
  time-lapse plan (trail pixels, then one fill) played with the time-lapse's own layer and flood
  effect, with your dot moved along it; the card's steps play their stretch of it.
- **Phones** (`client/src/pageFix.ts`): the page itself is pinned and never scrolls or zooms (the map
  pans and zooms on its own), and it is put back in place whenever the keyboard closes, the phone
  turns or the browser comes back from the background. Mobile Safari can otherwise leave it shifted,
  with taps landing on the map behind the buttons. If a tap still reaches the map where a button is
  drawn, that button is pressed.
