# Putting Paper.irl on the App Store

Everything here is done in a web browser, on Windows: GitHub builds the app on one of its Macs. It
costs Apple's **$99 a year** for the Apple Developer Program; GitHub's Macs are free for this
(public) repository. Plan an evening for steps 1 to 8, then a day or two for Apple's review.

## What's ready

- **The app** (`ios/`): the game's own pages inside an iPhone app ([Capacitor](https://capacitorjs.com)),
  talking to the live server. iPhone only (iOS 16.4 or later), upright only. It uses the phone's location directly,
  buzzes when a loop closes, and goes on drawing with the screen locked (or in another app) until
  you tap Stop, sending where you go to the server as you go, so it's drawn live. Its icon and launch
  screen are the Paper.irl logo.
- **What Apple asks of every app like this**, already in the game: deleting your account in the
  app; a filter for offensive usernames, reporting and blocking players, and tools for you to deal
  with reports; the [privacy policy](https://paperirl.com/privacy),
  [terms of use](https://paperirl.com/terms) and
  [help page](https://paperirl.com/support); the privacy manifest; the text
  iPhones show when asking for location; and the export answer (the app uses no encryption beyond
  HTTPS, so you're never asked about it).
- **Playing before signing in** (from version 1.5): the app opens on the live map, and Start drawing makes an
  account with a made-up name. Signing in to keep it is offered after a drawing.
- **Sign-in** in the app: a username and password, **Continue with Apple** and **Continue with
  Google**. The last two show once you've set them up (step 8b). Turn both on or neither: Apple's
  rules (4.8) want an app with Google sign-in to offer an option as private as Apple's own.
- **The drawing on the lock screen** (from version 1.6), one of Apple's Live Activities: the player's team, the
  time, and the pixels, distance and loops so far, beside the Dynamic Island too. It needs nothing set up
  (step 8e).
- **The Start drawing shortcut** (from version 1.7) for the iPhone's Action button, Siri and the Shortcuts app. iOS
  finds it in the app by itself: there's nothing to set up at Apple.
- **Alerts** when another team takes a player's land (versions after 1.0) and when their streak is
  about to end (after 1.1), once you've set them up (step 8c). Each player turns them on themselves.
- **Sharing** (versions after 1.1): a picture of what a player drew, and invitations to friends, go
  through the iPhone's own share sheet. Neither the game nor you see who gets them.
- **Apple's rating pop-up** ("Enjoying Paper.irl?", versions after 1.1): a few seconds after a
  drawing that took land with a loop, from a player's second one on, and at most every four months (it
  waits a little longer while the card to share the drawing is there). iOS
  decides whether it really shows (never more than 3 times a year), and never shows it in TestFlight.
- **The build** (`.github/workflows/ios.yml`): every change to the game is built for the iPhone
  simulator on GitHub's Macs and opened there on the biggest iPhone, so an app that doesn't build,
  closes by itself, never finishes drawing its map or doesn't show its first card shows up as a
  red ✗ on GitHub. Each run keeps two screenshots of the app's first screen (open the run →
  **Artifacts** → `simulator`). GitHub's Macs are virtual, with no real GPU, and the simulator's
  graphics often give out there as soon as the map starts drawing; the run then says so in a
  yellow warning and the screenshots come out blank or half drawn. That's GitHub's Mac, not the
  app: older versions of the app do just the same there. Run by hand with **upload** ticked, it
  builds the real, signed app and sends it to Apple.

## 1. Join the Apple Developer Program

Enroll at [developer.apple.com/programs/enroll](https://developer.apple.com/programs/enroll/)
(or in the **Apple Developer** app on an iPhone) as an **Individual**, with your Apple ID (it needs
two-factor authentication). Apple needs the person who enrolls to be an adult (18 in most
countries); if you're younger, a parent or guardian enrolls and the app is published under their
name. The name on the membership is shown as the app's seller. Approval takes from minutes to a
couple of days.

## 2. Register the app's ID

[Certificates, Identifiers & Profiles → Identifiers](https://developer.apple.com/account/resources/identifiers/list)
→ **+** → **App IDs** → **App** → Continue:

- Description: `paper irl`, with a space (Apple allows no full stop or other symbols in this box; players
  never see it)
- Bundle ID: **Explicit**, `io.github.flashdw.paperirl`
- Capabilities: tick **Sign in with Apple** and leave the rest off.

Continue → Register. (This ID can't change once the app is uploaded. To use another one, change
`appId` in `capacitor.config.json` and all four `PRODUCT_BUNDLE_IDENTIFIER` lines in
`ios/App/App.xcodeproj/project.pbxproj` first.)

## 3. Create the app in App Store Connect

[App Store Connect → Apps](https://appstoreconnect.apple.com/apps) → **+** → **New App**:

- Platforms: **iOS**
- Name: `Paper.irl` (names are unique across the whole store; if it's taken, try something like
  `Paper.irl: Paint the Map`. The name under the icon on the phone stays "Paper.irl".)
- Primary language: English (U.S.)
- Bundle ID: `io.github.flashdw.paperirl` (from step 2)
- SKU: `paperirl` (any code you like; players never see it)
- User access: Full Access

## 4. Make an App Store Connect API key

This lets GitHub sign the app in your name and upload it.
[Users and Access → Integrations → App Store Connect API](https://appstoreconnect.apple.com/access/integrations/api)
→ **Team Keys** (the first time, click **Request Access** and accept) → **Generate API Key** (or **+**):

- Name: `GitHub`
- Access: **App Manager**

Then **Download** the key: a file called `AuthKey_XXXXXXXXXX.p8`. It can only be downloaded once,
so keep it somewhere safe. Note the **Key ID** (in the table) and the **Issuer ID** (above it).

## 5. Make the signing key

On your computer, in the game's folder:

```
npm run ios:key
```

It saves `paper.irl app signing key.txt` in your user folder (`C:\Users\<you>`) and opens it in
Notepad. GitHub uses it to make the app's distribution certificate with Apple the first time it
uploads, and every time after. Keep the file private.

## 6. Give GitHub the keys

[github.com/FlashDW/paper.irl → Settings → Secrets and variables → Actions](https://github.com/FlashDW/paper.irl/settings/secrets/actions)
→ **New repository secret**, four times:

| Name              | Secret                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `ASC_KEY_ID`      | the Key ID from step 4                                                                                   |
| `ASC_ISSUER_ID`   | the Issuer ID from step 4                                                                                |
| `ASC_KEY`         | everything in the `.p8` file (open it with Notepad), from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----` |
| `IOS_SIGNING_KEY` | everything in `paper.irl app signing key.txt`, from `-----BEGIN RSA PRIVATE KEY-----` to the end          |

Secrets can't be read back, even by you (only replaced), never show in the build logs, and copies
of the repository on other accounts don't get them.

## 7. Build and upload

[Actions → iOS app](https://github.com/FlashDW/paper.irl/actions/workflows/ios.yml) → **Run workflow**:

- Branch: `main`
- Tick **Build for real and upload to TestFlight**
- Version: `1.0`
- Which Mac: `intel`

Then **Run workflow**. It takes about 10 minutes. The first time, it registers a distribution
certificate and an App Store profile for Paper.irl in your Apple account (you'll see them under
Certificates, Identifiers & Profiles); later runs reuse them. Each run gets a higher build number
on its own.

When it's green, the build appears in App Store Connect under **Paper.irl → TestFlight** once Apple
has processed it (5 to 30 minutes; Apple emails you). If it's red, click the run, then the step
with the ✗: the red lines say what went wrong.

- *Add these secrets first* → step 6.
- *403*, *FORBIDDEN* or *not allowed* → the API key needs **App Manager** (or Admin) access: make a
  new key in step 4 and replace `ASC_KEY_ID` and `ASC_KEY`.
- *No suitable application records were found* or *bundle* errors → step 3 isn't done, or its
  Bundle ID isn't `io.github.flashdw.paperirl`.
- *maximum number of certificates* → in Certificates, Identifiers & Profiles, revoke an old
  **Apple Distribution** certificate you don't use, and run it again.
- *The version should look like…* → type a version like `1.0` or `1.0.1`.
- Still *Queued* after 10 minutes, or red with *The job was not acquired by Runner…* → GitHub had no
  Mac free and gives up after 15 minutes. Nothing is wrong: **Run workflow** again with **intel** as
  the Mac if it wasn't (the newer ones are often all busy; both are free and make the same app), or
  try again later.

## 8. Try it on your iPhone

App Store Connect → Paper.irl → **TestFlight** → **Internal Testing** → **+** → a group called
`Me` → add yourself → add the build to the group. Install **TestFlight** from the App Store on your
iPhone and open the invitation (by email, or it shows in TestFlight). Internal testing needs no
review.

Check: starting as someone new (**log out first**: deleting the app isn't enough from version 1.5, since the
iPhone keeps the login), the location question, the tutorial that comes up by itself, drawing outside, closing a loop (the phone
buzzes), signing in to keep the account, the leaderboard, Privacy policy / Terms / Help (they open in
Safari), and deleting a test account. Then **drawing with the phone locked**: tap Start drawing, lock the phone and walk for a
few minutes with it in your pocket (the time at the top of the lock screen turns into a blue
bubble or shows a location arrow while Paper.irl draws). Your trail is drawn as you go, every 10
seconds or so. Then unlock the phone: the bar counts
what was drawn meanwhile, and a message sums it up. Tap Stop: the blue bubble goes. Do this once
before submitting, and record it (see the review notes in step 9).

## 8b. Google and Apple sign-in

Until this is done the app has only usernames and passwords. Do both, then upload again.

**Google.** In your Google Cloud project (the one you already have: accounts made with Google open only with
clients of the same project), open
[Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients) → **Create client**:

- Application type: **iOS**
- Name: `paper.irl app`
- Bundle ID: `io.github.flashdw.paperirl` (leave the App Store ID and Team ID empty)

Copy its **Client ID** (it ends in `.apps.googleusercontent.com`). Under
[Audience](https://console.cloud.google.com/auth/audience), the publishing status should be **In
production**; while it says *Testing*, only the test users listed there can sign in.

**Apple.** Three things from your developer account:

1. [Identifiers](https://developer.apple.com/account/resources/identifiers/list) → **paper irl** →
   tick **Sign in with Apple** → **Save** → Confirm. (It warns that profiles stop working. That's
   fine: the next upload makes a new one.)
2. [Keys](https://developer.apple.com/account/resources/authkeys/list) → **+** → name `paper irl
   sign in` → tick **Sign in with Apple** → **Configure** → primary App ID **paper irl** → Save →
   Continue → Register → **Download** the `.p8` file (you can only do that once) and copy the **Key
   ID**. This is a different key from step 4's, though both files are called `AuthKey_….p8`: the Key
   ID is in the name.
3. Your **Team ID**: 10 letters and digits, under **Membership details** on
   [your account page](https://developer.apple.com/account).

**Railway.** Your service → **Variables** → **New Variable**, four times, then **Deploy**:

| Name                   | Value                                                      |
| ---------------------- | ---------------------------------------------------------- |
| `GOOGLE_IOS_CLIENT_ID` | the iOS client ID from Google                              |
| `APPLE_TEAM_ID`        | your Team ID                                               |
| `APPLE_KEY_ID`         | the new key's Key ID                                       |
| `APPLE_PRIVATE_KEY`    | everything in the new key's `.p8` file (open with Notepad) |

Never put the `.p8` file's text anywhere else. The server tries the key when it starts: if Apple
doesn't take it, the app has no Apple button, and the deploy's log says what to check.

Then **upload again** (step 7, same version) and update the app in TestFlight. Check: making an
account with each button, logging out and in again, connecting one to an account you already have
(profile → the gear → Logging in), and deleting a test account made with Apple: Paper.irl should then be gone
from your iPhone's **Settings → your name → Sign in with Apple**.

## 8c. Alerts when land is taken

For the first version after 1.0. Until this is done, the app doesn't mention alerts, and the upload
stops at the first step below if that one is missing.

1. [Identifiers](https://developer.apple.com/account/resources/identifiers/list) → **paper irl** →
   tick **Push Notifications** (nothing to configure there) → **Save** → Confirm. (It warns that
   profiles stop working. That's fine: the next upload makes a new one.)
2. [Keys](https://developer.apple.com/account/resources/authkeys/list) → **+** → name `paper irl
   alerts` → tick **Apple Push Notifications service (APNs)** → **Configure** → environment
   **Sandbox & Production**, key restriction **Team Scoped** → Save → Continue → Register →
   **Download** the `.p8` file (you can only do that once) and copy the **Key ID**. (A new key can
   take 15 minutes to start working.)
3. Railway → your service → **Variables** → **New Variable**, twice, then **Deploy** (it also uses
   the `APPLE_TEAM_ID` from step 8b):

| Name               | Value                                                      |
| ------------------ | ---------------------------------------------------------- |
| `APNS_KEY_ID`      | this key's Key ID                                          |
| `APNS_PRIVATE_KEY` | everything in this key's `.p8` file (open with Notepad)    |

The deploy's log then says `Alerts when land is taken: on`, or what to check. **Upload** the new
version (step 7), update the app in TestFlight, and try it: profile → the gear → **Notifications** → turn a switch
on → **Send a test notification** (only you see that one), then lock your phone. It comes about 5
seconds later.

From version 1.3 you also have a switch no other player has, **A new account is made**: a notification
with the username each time someone signs up. Tapping it opens their profile. (Logging out on your
iPhone ends your notifications there, so to try it, sign up on another phone.)

Before you submit that version, add **Device ID** to App Privacy (step 9).

## 8d. Invitation links that open the app

From version 1.5. The app has to be allowed to open links to paperirl.com (**Associated Domains**). The
upload turns that on by itself. If it stops and says it couldn't:
[Identifiers](https://developer.apple.com/account/resources/identifiers/list) → **paper irl** → tick
**Associated Domains** → **Save** → Confirm, and upload again. The server also needs the `APPLE_TEAM_ID`
from step 8b, and has to be live with this change first: iPhones look up which links open the app when
they install it.

To try it with a TestFlight version: send yourself an invitation link and tap it in Messages. It should
open the app. (Typing the address in Safari doesn't: that shows the page.)

## 8e. The drawing on the lock screen

From version 1.6. To Apple, what an app shows on the lock screen is a small program of its own inside it,
with its own ID (`io.github.flashdw.paperirl.LockScreen`) and its own profile. The upload makes both the
first time, with the key from step 4. If it stops and says it couldn't:
[Identifiers](https://developer.apple.com/account/resources/identifiers/list) → **+** → **App IDs** → **App** →
Continue → Description `paper irl lock screen`, Bundle ID **Explicit**,
`io.github.flashdw.paperirl.LockScreen`, no capabilities → Continue → **Register**, and upload again.

To try it with a TestFlight version: tap Start drawing, lock the phone and look at the lock screen. The first
time, iOS asks under the card whether to allow it. The numbers go up every 10 seconds or so as you move. Then:

- unlock it and open another app: on an iPhone with a Dynamic Island, your pixels are beside the camera;
- back in Paper.irl, tap Stop: the card is gone from the lock screen;
- start again, and swipe Paper.irl away in the app switcher: the card says it was closed.

To try the Action button with a TestFlight version (from 1.7; an iPhone 15 Pro, or most since): Settings →
**Action Button** → swipe to **Shortcut** → **Start drawing**, from Paper.irl. Then hold the button: with Paper.irl
closed (swiped away in the app switcher), with it open, and with the phone locked (it asks to unlock first).
Each time, the game opens and draws. Without that button: the Shortcuts app → Paper.irl → **Start drawing**.
For Siri without the game's name: your profile → the gear → **Set up** under Siri → add the phrase. Then say
"Start drawing" to Siri, with the game open and closed.

## 9. The App Store page

App Store Connect → Paper.irl → the **1.0 Prepare for Submission** page (and **App Information**,
**Pricing and Availability**, **App Privacy** on the left).

**Screenshots** (up to 10, upright): Apple needs them in exact sizes, **1206 × 2622** pixels
([required](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/),
*iPhone with Dynamic Island, medium display*) and 1320 × 2868 for the biggest iPhones (*large
display*). Take screenshots on your iPhone while playing (side button + volume up), copy them to
your computer into one folder, and run (in the game's folder; `npm install` is only needed once)

```
git pull
npm install
npm run ios:screenshots -- "C:\path\to\the\folder"
```

It makes copies of every `.png` in that folder in both sizes, in a `For the App Store` folder next to
them: drop the pictures of its `medium` and `large` folders on the matching sizes in App Store
Connect. Good ones: your trail on a walk, a loop filling in, the leaderboard, your profile with
levels and achievements. Leave out any that show where you live, someone else's name, or the
**Simulate location** box (your own account has it; to take one without it, set `LOCATION_TESTERS`
to `AppReview` only, see below, and reopen the app).

**Text.** Apple's search looks at the name, the subtitle, the keywords and the category
([Apple](https://developer.apple.com/app-store/search/)), not at the description or the promotional
text. A new game shows up for the words in its own name, and only where the big ones aren't: for
*claim territory* or *territory run*, not for *walk* or *map game* (looked up in December 2026). All of
these but the promotional text can only be changed together with a new version.

- Name (**App Information**): `Paper.irl: Claim Territory` (under the icon it stays *Paper.irl*)
- Subtitle (**App Information**): `Walk, run & capture real land`
- Keywords: `conquer,gps,map,walking,running,draw,world,city,location,based,explore,outdoor,irl,color,art,pixel`
  (at most 100 characters, commas without spaces. Don't repeat words of the name, the subtitle or the
  category. Except *irl*: Apple's search doesn't seem to see it in *Paper.irl*, since the game was missing
  from the list for *irl game*. Never the names of other games.)
- Promotional text: `The map is still wide open. Be the first to claim your neighborhood: walk, run, or ride to color it in, and close loops to take all the land inside.`
- Description. Copy it as it is: every paragraph is one line, because the App Store shows a line break
  wherever there is one.

  ```
  Take over your neighborhood by moving through it. Walk, run, or ride, and your trail colors a live map of the real world for your team.

  Come back to your own trail to close a loop, and everything inside fills in. The bigger the loop, the more land you take. But hold on to it: other teams can take it back by drawing over it.

  HOW TO PLAY
  1. Tap Start drawing: you're put on one of four teams, no sign-up needed.
  2. Get moving. It keeps drawing with your phone in your pocket.
  3. Close loops of any size to claim the land inside.

  WHAT'S IN THE GAME
  • One live map, shared by everyone in the world
  • Leaderboards for your neighborhood, city, country, the world, and your friends
  • Streaks for drawing day after day
  • Invite friends to play with you or against you: you both earn XP
  • Pictures of your drawings to share
  • Alerts when another team takes your land
  • Levels, achievements, and a time-lapse of how the map has changed
  • In English and Spanish, with a color-blind mode

  Nobody sees your name on the map: it only shows which team colored each pixel.

  Play safely: watch where you're going, keep to public places, and never play while driving.
  ```

- Support URL: `https://paperirl.com/support`
- Marketing URL: `https://paperirl.com`
- Copyright: `2026 ` and your name
- **App Information**: Category **Games**, subcategories **Adventure** and **Casual** (or Strategy).
  Privacy Policy URL (**App Privacy** → Privacy Policy → **Edit**): `https://paperirl.com/privacy`. A
  change to it goes out with the next version, so make it before you submit one.
- **Pricing and Availability**: Free. Untick **China mainland**: games there need a government
  license.

**Age rating** (App Information → Age Ratings → **Set Up Age Ratings**): answer honestly. For
Paper.irl:

- **Yes**: User-Generated Content (usernames and drawings), Shared Location (trails show up live for
  everyone, though without a name)
- **No**: Parental Controls, Age Assurance, Unrestricted Web Access, Social Media (there's no feed),
  Messaging and Chat, Advertising, Gambling, Loot Boxes
- **Contests: Frequent** (the leaderboards never stop)
- **None** for everything else (violence, mature themes, medical and so on)

It should come to **13+**, which fits the privacy policy (not for children under 13). If it comes out
lower, choose **Override to Higher Age Rating** → 13+.

**European Union** (**Business** → Agreements → Compliance → Digital Services Act → **Complete
Compliance Requirements**): Apple asks every developer whether they're a *trader*, and new apps can't
be submitted without an answer. Only you can decide; Apple says a hobbyist who isn't making money
from the app may well not be one. A non-trader has nothing more to fill in; a trader's address, phone
number and email are shown on the App Store in the EU.

**App Privacy** (Get Started / Edit). Data is collected; nothing is used for tracking. For each
type below, the use is **App Functionality**, it **is linked** to the player, and it's **not used
for tracking**:

- Location → **Precise Location** (drawing where you go)
- Contact Info → **Email Address** (only if a player adds one, or signs in with Google or Apple:
  sign-in and password reset). Before the first email with news goes out to players (*Emailing all
  players* in the README), tick **Developer's Advertising or Marketing** for it as well: Apple counts
  emails you send to your players there. You can change these answers at any time, without a new version.
- Contacts → **Contacts**, from version 1.6 (who a player's friends in the game are: Apple counts a "social
  graph" as contacts. **Friends from your contacts** needs nothing more here: it sends codes made from the
  email addresses in the iPhone's contacts, and the server drops them once it has answered)
- Identifiers → **User ID** (the account), and **Device ID** from the first version with alerts on
  (step 8c: the address Apple gives a phone for them)
- User Content → **Gameplay Content** (what you draw, your scores) and **Other User Content**
  (reports about players). For Gameplay Content, tick **Analytics** as well from version 1.5: the weekly
  email counts how many new players draw, close a loop and come back.
- Other Data → **Other Data Types**, from version 1.4 (a player's language, kept with their email and with a
  phone that gets notifications, and that phone's time zone: Apple has no type of their own for them)

One type is different, from version 1.5: Usage Data → **Product Interaction** (how many people open the app
for the first time). Its use is **Analytics** only, it is **not linked** to the player, and it's **not used for
tracking**.

**App Review Information**:

- Sign-in required: yes (from version 1.5 the game can be played without, but with this account they can
  draw from their desk). Apple's rule 2.1 asks for a working account from any app with a login. Make
  one for them in the app (log out, then **I have an account** → **Create account**), for example `AppReview`
  with a long random password, and enter them here.
- Let that account set its location by hand: in Railway → Variables, set
  `LOCATION_TESTERS` to `wbk2011,AppReview` (a list replaces the default, so keep your own name in
  it). It then gets the **Simulate location** panel described in the README.
- **A video of drawing with the phone locked.** The app uses location in the background (only
  while drawing is on), and Apple looks closely at apps that do: reviewers often ask to see it.
  Record one on your walk from step 8: start a screen recording (Control Center → the record
  button), open Paper.irl, tap Start drawing, lock the phone, walk for a minute or two, unlock it
  (the recording shows the trail drawn meanwhile), tap Stop, and stop the recording. Some iPhones
  stop a screen recording when they lock, so try it at home first: start one, lock the phone for ten
  seconds, unlock it, and see if it's still recording. If it isn't, open another app instead of
  locking the phone (that's background location too), or have someone film the phone. Add it under
  **App Review Information → Attachment**, or upload it somewhere and put the link in the notes.
- Notes:

  ```
  Paper.irl is played outdoors: the player's trail is drawn on a shared world map as they walk,
  and closing a loop fills it in for their team.

  Background location: when the player taps Start drawing, drawing carries on with the screen
  locked or in another app, so they can walk with the phone in their pocket, the way a run tracker
  records a run, and their trail appears on the shared map as they go. The app uses the "While
  Using" permission (it never asks for Always), iOS shows
  the location indicator the whole time, and it stops as soon as the player taps Stop (or by
  itself after an hour without moving, or 10 hours). When drawing is off, location is used only
  while the app is open. A video of this is attached.

  To log in with the demo account, tap "I have an account" on the first screen. It can draw without
  walking: it has a "Simulate location" panel (top left, marked TEST). Tick it, tap "Move here" to put yourself at the center of the map, tap Start drawing, then
  use the arrows to walk one pixel at a time. Going around a square and back to the start closes a
  loop and fills it in.

  Players can start without signing in: "Start drawing" on the first screen makes an account with a
  made-up username. To keep it, they add Sign in with Apple, Google, or a username and password.
  Deleting an account made with Apple also revokes its Sign in with Apple token.

  Players can report or block another player from their profile (tap a name on the leaderboard).
  The account owner reviews reports daily and can rename or remove players. Account deletion is in
  the settings: the button at the top right opens the profile, and the gear there opens Settings, with
  "Delete account..." near the bottom.
  ```

  For an update, put what is new on top (Apple's rule 2.3.1). For 1.2:

  ```
  New in 1.2:
  - Share: after the player taps Stop, a card shows what they drew. Its Share button opens the iOS share sheet with a picture of the drawing (no map or place names). "Save Image" asks for permission to add to Photos and only adds that picture.
  - Streaks: a flame next to the team name, and a card in the profile, count the days in a row with a drawing. A reminder notification is off until the player turns it on in their profile.
  - Invite friends: Profile > Invite opens the share sheet with a message and our App Store link. A new player can enter a friend's username when signing up, or in their profile. Both get 100 XP, which only raises their level in the game.
  - After a good drawing, the app may ask iOS to show Apple's own rating prompt.
  ```

  For 1.3, instead of that:

  ```
  New in 1.3:
  - Players can change their username, up to twice a day: tap the button at the top right (your initial and pixel count) to open your profile, then "Change username" under your name. Names another player has are refused, and so are offensive ones. A player whose offensive name we replaced can't change it.
  - If drawing stops by itself while the app is in the background (an hour without moving, 10 hours, location access turned off, or the app was closed), the app shows a local notification. It only comes with notifications allowed, and has a switch in the profile.
  - Notifications in the profile are now on/off switches. The game's owner has one more there, for new sign-ups, which no other account sees.
  - The leaderboard shows each player's level.
  - Invite friends now shares a page of our website (paperirl.com/join/ and the player's username), which leads to the App Store.
  ```

  For 1.4, instead of that:

  ```
  New in 1.4:
  - Spanish: on an iPhone set to Spanish, the whole app is in Spanish, with its permission questions and notifications. The language can also be picked in the app: tap the button at the top right (your initial and pixel count) to open your profile, then Display > Language. The App Store page is in Spanish too.
  - Color-blind mode, also under Display: team colors that are easier to tell apart, and a shape for each team, on the map and in the lists. It is on from the start if Differentiate Without Color is on in the iPhone's settings.
  - The app uses location exactly as before.
  ```

  For 1.5, instead of that:

  ```
  New in 1.5:
  - Players no longer have to sign up first. The app opens on the live map: "Start drawing" asks for location access and makes an account with a made-up username, and a short tutorial comes up by itself. "Skip" goes straight to drawing.
  - To log in with the demo account instead, tap "I have an account" on the first screen. If the app opens with the account of an earlier review, it can be used as it is.
  - After a drawing, a card asks a player who hasn't signed in to keep the account: with Sign in with Apple, Google, or a username and password. "Later" closes it. It is also in the profile.
  - While a new player draws, a bubble above the bar explains what to do next. The tutorial can be seen again from the profile, under the "?".
  - If a new player doesn't get anywhere for 40 seconds, the app offers a reminder: one local notification at a time they pick. Only then does it ask to send notifications. It is called off once they have drawn something.
  - Invitations: a friend's link (paperirl.com/join/ and their username) opens the app if it is installed. If not, its page leads to the App Store and copies the link; "Invited by a friend?" on the first screen then pastes it (only when tapped), so nobody has to type the friend's username.
  - The card after a drawing says the player's place on the neighborhood leaderboard.
  - Deleting the account is at the bottom of the profile as before, also for players who haven't signed in.
  - The app uses location exactly as before.
  ```

  For 1.6, instead of that:

  ```
  New in 1.6:
  - Settings have a screen of their own: tap the button at the top right (your initial and pixel count) to open your profile, then the gear. Notifications, color-blind mode, the language, the ways to log in, logging out, "Delete account..." and the links to the privacy policy, terms and help moved there from the profile.
  - Friends: on another player's profile (tap a name on the leaderboard), "Add friend" sends a request, which that player can accept or decline. "Friends" in the profile has the requests, the friends and a box to ask by username, and the leaderboard has a Friends tab. Players can't write to each other. Blocking a player also ends a friendship and keeps their requests away.
  - A notification tells of a friend request. It only comes with notifications allowed, and has a switch in Settings.
  - The notification about land another team took says the username if it was a friend. That one comes an hour or more later. Tapping it plays on the map how the player's own pixels changed color, without any times.
  - Friends from your contacts (Profile > Friends) is off until the player turns it on, and iOS then asks for access to the contacts. The app sends one-way codes (SHA-256) of the contacts' email addresses to our server, which compares them with players who have turned it on too and doesn't store them. Names and phone numbers stay on the phone, and nobody is contacted: the player sends a friend request in the game to one person at a time. To try it, two accounts with confirmed emails both have to turn it on, with the other's email in the contacts.
  - App Privacy now lists Contacts because of the friends list in the game.
  - While the player draws, a Live Activity shows it on the lock screen and in the Dynamic Island: their team, the time, and the pixels, distance and loops so far. It starts with "Start drawing" and ends with "Stop". It shows no places, and doesn't use push notifications.
  - When a loop fills in, the map zooms out to show all of it, then goes back to the player. Loops closed while the phone was locked are shown when the player comes back.
  - A player who was invited picks a team: their friend's, or a different one.
  - Another player's profile also shows their streak: how many days in a row they have drawn.
  - The app uses location exactly as before.
  ```

  For 1.7, instead of that (the field takes 4000 characters, with the notes above):

  ```
  New in 1.7:
  - A new look. The button at the top right (your initial and pixel count) still opens your profile, and the gear there opens Settings. The teams' scores at the top open the leaderboard. Panels can be dragged and swiped down to close.
  - A "Start drawing" shortcut for the Action button, Siri and the Shortcuts app. It opens the app and starts drawing, as tapping "Start drawing" in the app does. Without an account, it opens the first screen. To try it without an Action button: Shortcuts app > Paper.irl > Start drawing.
  - Settings > Siri > Set up opens Apple's "Add to Siri" screen, so a player can start drawing with a phrase of their own.
  - Levels go on past 6, and achievements past the last one. They are only a badge: nothing is bought or unlocked with them.
  - The app uses location exactly as before.

  As in 1.6: Friends from your contacts (Profile > Friends) is off until the player turns it on, and iOS then asks for access to the contacts. The app sends one-way codes (SHA-256) of the contacts' email addresses to our server, which compares them with players who have turned it on too and doesn't store them. Nobody is contacted.
  ```

- **What's New in This Version** (players see it). For 1.7:

  ```
  • A new look: every team's pixels at the top of the map, one big Start drawing button, and big numbers while you draw.
  • Pull the leaderboard up to see more, and swipe any panel down to close it.
  • Start drawing with the Action button: in your iPhone's Settings, tap Action Button, then Shortcut, and choose Start drawing.
  • Or just tell Siri "Start drawing". Set it up once in the game's settings, under Siri.
  • Levels no longer end: go past level 6, with goals that keep growing.
  • A notification about lost land names only the team that took it.
  ```

  For 1.6:

  ```
  • Friends: send requests, and see who's ahead on your own friends leaderboard.
  • Find friends who play already, from your contacts.
  • Tap the notification about lost land to watch how it was taken. If it was a friend, it says who.
  • See your drawing on the lock screen: the time, your pixels, the distance and your loops, live while you move.
  • Close a loop, and the map zooms out to show all of it filling in. Loops you missed play when you come back.
  • Drawing is smoother: the map and your trail glide along with you.
  • Invited by a friend? Join their team, or play against them.
  • Tap a player to see their streak.
  • Leaderboards start fresh: every day at midnight, every Monday, and with each new month and year.
  • The time-lapse works at any zoom, up to the whole globe. For your privacy, it's only precise to the hour.
  • Settings have a screen of their own.
  ```

  For 1.5:

  ```
  • Start drawing right away: no sign-up first. Sign in when you like, to keep your account for good.
  • A tutorial when you start, hints on the way to your first loop, and a reminder if you can't go out right now.
  • Invite a friend with your link: your username fills itself in for them.
  • See your place in the neighborhood right after you draw.
  • The map flies to you and stays with you as soon as you start drawing.
  • No more "No connection" for a moment after your phone was locked.
  ```

**The page in Spanish** (from version 1.4). Two Spanish pages are possible: **Spanish (Mexico)** is the one
people see in most of Latin America, and [in the US](https://developer.apple.com/help/app-store-connect/reference/app-information/app-store-localizations/)
if their iPhone is in Spanish (its keywords are said to count in searches there too). **Spanish (Spain)** is
Spain's. The texts below are for both.

A language [can only be added](https://developer.apple.com/help/app-store-connect/manage-app-information/localize-app-information/)
while a new version is being prepared, and goes out with it:

1. On the version's page, click the language at the top right, **English (U.S.)**, then the **+** next to
   **Spanish (Mexico)**. Fill in the texts below, and **Save**.
2. The same on **App Information**, for the name and the subtitle.
3. Back on the version's page, with Spanish picked at the top right: under **App Previews and Screenshots**,
   replace the English pictures it starts with.
   [**Header and Search Results**](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-your-app-store-assets/)
   has the two wide pictures: only the one for search results has words in it.
4. All of it again for **Spanish (Spain)**, if you like.

- Name (**App Information**): `Paper.irl: Conquista tu barrio`
- Subtitle (**App Information**): `Camina, corre, gana territorio`
- Privacy Policy URL (**App Privacy**): `https://paperirl.com/privacy?lang=es`
- Keywords: `conquistar,capturar,mapa,gps,caminar,correr,ciudad,mundo,real,vida,zonas,pasos,explorar,pintar,irl`
- Promotional text: `El mapa sigue casi vacío. Conquista tu barrio antes que nadie: camina, corre o viaja para colorearlo, y cierra circuitos para quedarte con todo lo de dentro.`
- Description:

  ```
  Conquista tu barrio moviéndote por él. Camina, corre o viaja, y tu rastro colorea un mapa en vivo del mundo real para tu equipo.

  Vuelve a tu propio rastro para cerrar un circuito, y todo lo que quede dentro se rellena. Cuanto más grande sea el circuito, más territorio ganas. Pero defiéndelo: los otros equipos pueden quitártelo si dibujan encima.

  CÓMO SE JUEGA
  1. Toca Dibujar: entras en uno de cuatro equipos, sin tener que crear una cuenta.
  2. Ponte en marcha. El dibujo sigue con el teléfono en el bolsillo.
  3. Cierra circuitos de cualquier tamaño para quedarte con el territorio de dentro.

  QUÉ TRAE EL JUEGO
  • Un solo mapa en vivo, el mismo para todo el mundo
  • Clasificaciones de tu barrio, tu ciudad, tu país, el mundo y tus amigos
  • Rachas por dibujar día tras día
  • Invita a tus amigos a jugar contigo o contra ti: los dos ganan XP
  • Imágenes de tus dibujos para compartir
  • Avisos cuando otro equipo te quita territorio
  • Niveles, logros y una cámara rápida de cómo ha cambiado el mapa
  • En español y en inglés, y con un modo para daltonismo

  Nadie ve tu nombre en el mapa: solo se ve qué equipo coloreó cada píxel.

  Juega con cuidado: mira por dónde vas, quédate en lugares públicos y nunca juegues mientras conduces.
  ```

- Support URL: `https://paperirl.com/support?lang=es`
- Marketing URL: `https://paperirl.com/?lang=es`
- What's New in This Version. For 1.7:

  ```
  • Un nuevo diseño: los píxeles de cada equipo arriba en el mapa, un botón grande para dibujar y números grandes mientras dibujas.
  • Desliza la clasificación hacia arriba para ver más, y cualquier panel hacia abajo para cerrarlo.
  • Empieza a dibujar con el botón de acción: en la Configuración de tu iPhone, toca Botón de acción, luego Atajo, y elige Dibujar.
  • O dile a Siri solo “Dibujar”. Configúralo una vez en la configuración del juego, en Siri.
  • Los niveles ya no terminan: pasa del nivel 6, con metas cada vez más grandes.
  • La notificación de que te quitaron territorio nombra solo al equipo que lo hizo.
  ```

  For 1.6:

  ```
  • Amigos: envía solicitudes y mira quién va ganando en tu propia clasificación de amigos.
  • Encuentra entre tus contactos a amigos que ya juegan.
  • Toca la notificación de que te quitaron territorio para ver cómo pasó. Si fue alguien de tus amigos, dice quién.
  • Mira tu dibujo en la pantalla bloqueada: el tiempo, tus píxeles, la distancia y tus circuitos, en vivo mientras te mueves.
  • Cierra un circuito y el mapa se aleja para mostrar cómo se rellena entero. Los que te perdiste se ven cuando vuelves.
  • Dibujar es más fluido: el mapa y tu rastro se deslizan contigo.
  • ¿Te invitó alguien? Entra en su equipo o juega en su contra.
  • Toca a un jugador para ver su racha.
  • Las clasificaciones empiezan de cero: cada día a medianoche, cada lunes, y con cada mes y año nuevos.
  • La cámara rápida funciona con cualquier zoom, hasta el globo entero. Por tu privacidad, solo tiene precisión de una hora.
  • La configuración tiene su propia pantalla.
  ```

  For 1.5:

  ```
  • Empieza a dibujar enseguida, sin crear una cuenta antes. Inicia sesión cuando quieras, para conservar la tuya.
  • Un tutorial al empezar, pistas hasta que cierres tu primer circuito, y un recordatorio si ahora no puedes salir.
  • Invita con tu enlace: tu nombre de usuario aparece solo.
  • Mira tu puesto en el barrio justo después de dibujar.
  • El mapa vuela hasta ti y te sigue en cuanto empiezas a dibujar.
  • Ya no aparece “Sin conexión” por un momento después de tener el iPhone bloqueado.
  ```

**Accessibility** (optional, from version 1.4, once it is out): the App Store page can say that the game doesn't
need colors to be told apart. **App Accessibility** → **Get Started** (or **Add iPhone Support**) → **Yes** → tick
**Differentiate Without Color Alone** only → **Publish**. That is true with color-blind mode: each team has its shape
in the lists and on the map up close, and tapping a pixel names its team. Apple's own example for it is
[a game that tells teams apart by symbols](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/differentiate-without-color-alone-evaluation-criteria).
Leave the others unticked: the game hasn't been checked for them.

Then choose the build (**Build → +**, the one from step 7), pick under **App Store Version Release**
whether it goes out by itself once approved or when you say so, **Save**, **Add for Review**, and
**Submit for Review**. Apple usually answers within one or two days. If they reject it, their message says
which rule and why; reply in App Store Connect or fix it and send a new build (step 7 with the same
version).

## After it's out

- **The server must stay up:** the app plays on it, and Apple needs its `/privacy` and `/support`
  pages. (Its address shows the live map to look at, and sends people to the app to play.)
- **Reports:** look at the reports in your profile at least once a day (the terms promise that,
  and Apple expects it). You also get an email when a player is reported (see the README).
- **Forgotten passwords:** with no email set up, a player who forgets their password writes to
  you (the help page says to). Once you're sure the account is theirs, type their username into
  the box under Reports in your profile, open them and tap **Password reset link**, then send them
  the link.
- **Updates to the game:** changes to the server go live when Railway deploys, as now. The app
  keeps its own copy of the game's pages, so to bring a change to the app, run step 7 again with a
  higher version (`1.0.1`, `1.1`…), then make that version in App Store Connect (**+** next to
  iOS App), pick the build and submit it. Old versions of the app stay on people's phones for a
  while, so changes to the server should keep working with them.
- **When an old version can't keep up:** if a change to the server would stop older versions of
  the app working, set `MIN_APP_VERSION` in Railway → Variables to the oldest version that works
  with it (for example `1.1`) once that version is out on the App Store. Older apps then show *This
  version of Paper.irl is out of date* and send the player to update, instead of starting the game
  (one already open switches over when it reconnects, as it does when the server restarts with the
  new setting).
  Set `APP_STORE_URL` too, to the app's address on the App Store (App Store Connect → Paper.irl →
  App Information → **View on App Store**, starting `https://apps.apple.com/`), so that screen has
  a button to it. Without `MIN_APP_VERSION`, every version plays.
- **Changing the icon or name:** the icon is
  `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (1024 × 1024, no
  transparency); the name under it is `CFBundleDisplayName` in `ios/App/App/Info.plist`.
- **If the signing key is lost or leaked:** revoke the Apple Distribution certificate in
  Certificates, Identifiers & Profiles, make a new key with `npm run ios:key -- --new`, and replace
  `IOS_SIGNING_KEY`. The next upload makes a new certificate.

## For developers

- `npm run app:build` builds the pages for the app (`client/.env.app` points them at the live
  server) into `dist-app/` and copies them into the iOS project (`npx cap sync ios`). Opening
  `ios/App/App.xcodeproj` in Xcode on a Mac runs it in the simulator or on a phone.
- In the app (`client/src/native.ts`), location comes from `@capacitor/geolocation`, the buzz from
  `@capacitor/haptics`, and keeping the screen on (only if it can't draw in the background) from
  `@capacitor-community/keep-awake`; in a web browser (only for trying changes out) the browser's own.
- **Drawing in the background** is the app's own plugin, `ios/App/App/BackgroundTripPlugin.swift`
  (registered in `PaperIRLViewController.swift`, which the scene delegate and storyboard use). It
  runs only between Start drawing and Stop: a `CLLocationManager` with background updates and the
  blue indicator (`UIBackgroundModes` `location` in `Info.plist`, under the "While Using"
  permission), recording fixes to a file only while the app is in the background, since iOS pauses
  the web page then. It sends them to the server itself every 10 seconds or so (`POST /api/trip`,
  with the login the page gave it, kept in memory only; a `URLSession` request in a background
  task, retried with backoff without signal), so the trip is drawn live, and keeps what each upload
  drew. The page takes what's left when it is back (`client/src/backgroundTrip.ts`): what was drawn
  counts toward the trip, and the fixes it couldn't send go as late fixes; after the app was closed
  meanwhile, opening it draws them in and offers to carry on. It stops by itself after an hour
  within about 50 m, 10 hours in the background, or if location access is taken away, and the page
  then says why.
- **The notification that drawing stopped** comes from that plugin as well, with the page's texts
  (`setNotices`; `STOPPED_NOTICE` in `client/src/trip.ts`), and works without a signal. The plugin says
  so itself when it stops recording. For the app being closed, it keeps one waiting at iOS that would
  come 5 minutes from now, and puts it off every minute: when iOS closes the app without a word, nothing
  does any more. When the player swipes the app away, iOS tells the app first, which sets it to come a
  second later. Opening the app takes it back.
- **The lock screen while drawing** is a Live Activity (Apple's ActivityKit), in the project's second target,
  `ios/App/LockScreen/` (a widget extension): `DrawingCard.swift` is what it looks like, `DrawingNow.swift` all it
  is told, words included, so it needs no texts of its own. That plugin starts, updates and ends it
  (`ios/App/App/DrawingOnLockScreen.swift`), all on the phone, without push notifications. The page says its count
  while it is on screen (`showOnLockScreen` in `client/src/backgroundTrip.ts`; the words are `LOCK_SCREEN` in
  `client/src/trip.ts`); in the background, the plugin adds what its uploads drew. iOS only lets it start
  while the app is on screen, ends it after 8 hours (a new one starts when the player opens the app), and
  cuts off anything taller than 160 points. If nothing comes from the app for 5 minutes, iOS has closed it,
  and the card says so by itself. The run on GitHub makes pictures of the card in every state
  (`ios/checks/lockscreen.swift`), and starts one with made-up numbers in the simulator.
- **The Start drawing shortcut** is an App Intent (`ios/App/App/StartDrawingPlugin.swift`), which iOS reads from the
  built app: nothing registers it. It brings the app on screen and notes that it was asked; the page takes that
  when it has loaded, or at once (`client/src/startShortcut.ts`), and starts as its own button does, as soon as
  it is connected and has in what an earlier drawing recorded (`startAsked` in `client/src/App.tsx`). Its
  Spanish is in `es.lproj/Localizable.strings`, and in `AppShortcuts.strings` what Siri listens for.
  `INAlternativeAppNames` in `Info.plist` tells Siri how people say the game's name. The run on GitHub checks that
  the shortcut is in the app, in both languages, and that the page hears of it; pressing a real button takes an iPhone.
- **Saying only "Start drawing" to Siri:** [Apple wants the app's name](https://developer.apple.com/forums/thread/799864)
  in everything an app gives Siri by itself, and an alternative name may only be one the game goes by, so "Start
  drawing" can't be one. A phrase the player adds needs no name: the game's settings open Apple's own "Add to
  Siri" screen with the words filled in (`ios/App/App/SiriPhrasePlugin.swift`, `SiriSettings` in
  `client/src/Settings.tsx`). iOS keeps the phrase, and gives the app an activity (`NSUserActivityTypes` in
  `Info.plist`) when it is said, which `SceneDelegate.swift` turns into the same start.
- **Alerts** are sent by the server (`server/alerts.ts`: when; `server/push.ts`: to Apple, over
  HTTP/2) to phones that turned them on (`client/src/alerts.ts`, with `@capacitor/push-notifications`).
  The `aps-environment` in `App.entitlements` is `production`, right for TestFlight and the App
  Store; an app run from Xcode gets addresses for Apple's sandbox, which this server doesn't use.
- **The share sheet** is Apple's too (`ios/App/App/ShareSheetPlugin.swift`; `share` in
  `client/src/native.ts`), given one thing at a time: a picture alone (some apps don't take a picture
  with a text), or a text with the link at its end. **Save Image** in it needs
  `NSPhotoLibraryAddUsageDescription` in `Info.plist`: without it, tapping that closes the app.
- **The rating pop-up** is Apple's (`ios/App/App/RatingPlugin.swift`, `AppStore.requestReview`), as
  its rules want (5.6.1: no pop-ups of your own asking for reviews). `client/src/rating.ts` says when.
  The app isn't told whether it came up, or what the player answered.
- **The login** is kept in the page's storage and in the iPhone's Keychain (`ios/App/App/KeptLoginPlugin.swift`,
  `client/src/keptLogin.ts`): iOS deletes the first with the app, and may clear it when the phone is full, but
  not the second. If the page has none, it takes the one from the Keychain before the game starts. Logging
  out clears both. (The simulator only has a Keychain for signed apps, so the build there is signed to run
  locally, and the run on GitHub tries it out.)
- **The contacts** (`ios/App/App/ContactFriendsPlugin.swift`, `client/src/contacts.ts`) are read with Apple's
  Contacts framework, once the player has turned on **Friends from your contacts** and iOS has asked them. It
  needs `NSContactsUsageDescription` in `Info.plist`: without it, asking closes the app. From iOS 18, players can
  let the app see only some of them. Apple's rules for this are 5.1.1 (iii) and 5.1.2 (iv, v): no database of
  anyone's contacts, and no messages to them, with no "add all" button either.
- **The reminder** for someone new who can't go out (`ios/App/App/ReminderPlugin.swift`, `client/src/reminder.ts`)
  is a local notification, one at most, called off once they've drawn something or logged out.
- A Capacitor plugin answers to any method name, `then` too, so a promise must never resolve to one
  (it never settles): use `import('@capacitor/geolocation').then(({ Geolocation }) => …)`, not
  `.then((m) => m.Geolocation)`.
- The server answers the app's origin (`capacitor://localhost`) with CORS headers (`APP_ORIGINS`
  in `server/app.ts`).
- The upload uses [Codemagic's open-source CLI tools](https://github.com/codemagic-ci-cd/cli-tools):
  `app-store-connect fetch-signing-files --create` makes or finds the certificate and profile
  through the API, `xcode-project use-profiles` and `build-ipa` build the signed app, and
  `app-store-connect publish` uploads it. (Xcode's own automatic signing makes a new development
  certificate on every fresh build machine and fails from the second run, so it isn't used.)
