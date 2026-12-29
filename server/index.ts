import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Settings from a .env file, if there is one (see .env.example).
if (existsSync('.env')) process.loadEnvFile('.env');
// Cross-platform setup (no shell-specific env syntax in package.json scripts).
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';
// node:sqlite prints an "experimental" warning on every start; hide just that one.
process.removeAllListeners('warning');
process.on('warning', (w) => {
  if (w.name !== 'ExperimentalWarning') console.warn(w);
});

const { config, onRailway } = await import('./config.js');
const { createApp, OWNER } = await import('./app.js');
const { overpassProvider } = await import('./neighbourhoods.js');
const { nominatim } = await import('./places.js');
const { LEGACY_DB_PATH, backupDatabase, copyDatabaseOnce, moveRenamedDatabase, oldDefaultDbPath } = await import('./storage.js');

// The game was called Colorland, and so was its database.
const oldDbPath = oldDefaultDbPath();
if (oldDbPath) {
  const db = moveRenamedDatabase(oldDbPath, config.dbPath);
  if (db.moved) console.log(`Renamed the game data: ${oldDbPath} → ${config.dbPath}`);
  else if (db.path !== config.dbPath) {
    console.warn(`The game data stays in ${oldDbPath} for now: it couldn't be renamed (is another server using it?).`);
    config.dbPath = db.path;
  }
}
if (copyDatabaseOnce(LEGACY_DB_PATH, config.dbPath)) {
  console.log(`Moved the game data to ${config.dbPath} (the old copy in ${LEGACY_DB_PATH} is kept as a backup).`);
}

const { logMailer, resendMailer } = await import('./mail.js');
const { NEWS } = await import('./news.js');
// Email goes through Resend when it is set up; in development the links are written to this log.
const mailer = config.resendApiKey && config.mailFrom ? resendMailer(config.resendApiKey, config.mailFrom) : config.isProd ? null : logMailer;
// Apple sign-in in the app: on once Apple takes the key (waiting for its answer a few seconds at most).
const { APP_BUNDLE_ID, AppleAccess } = await import('./apple.js');
let appleAccess = config.appleKey ? new AppleAccess(config.appleKey) : null;
if (appleAccess) {
  const answer = await Promise.race([appleAccess.works(APP_BUNDLE_ID), new Promise<true>((r) => setTimeout(() => r(true), 5000).unref())]);
  if (!answer) {
    appleAccess = null;
    console.warn(
      "Apple doesn't take the Sign in with Apple key, so Apple sign-in is off in the app. Check that APPLE_TEAM_ID, " +
        'APPLE_KEY_ID and APPLE_PRIVATE_KEY belong together, that the key was made for Sign in with Apple (not the App ' +
        `Store Connect one), and that Sign in with Apple is ticked for ${APP_BUNDLE_ID} at developer.apple.com.`,
    );
  }
}
// Alerts when land is taken: on once Apple takes their key (asked below, and again until it does: a
// new key takes Apple a while to know).
const { ApplePush } = await import('./push.js');
const push = config.pushKey ? new ApplePush(config.pushKey, APP_BUNDLE_ID) : null;
const app = createApp({
  ...config,
  mailer,
  appleAccess,
  push,
  news: NEWS,
  hoodProvider: config.neighbourhoods ? overpassProvider() : null,
  ...(config.places && (({ place, shape }) => ({ placeProvider: place, shapeProvider: shape }))(nominatim())),
  staticDir: config.website === 'off' ? undefined : 'dist',
  viewOnly: config.website === 'view',
});
const port = await app.listen();
console.log(
  `paper.irl server on http://localhost:${port}  (grid level ${config.gridLevel}, ` +
    `${config.isProd ? 'production' : 'development'}, testing tools ${
      config.devLocationAllowed ? 'ON' : config.localTools ? 'on this computer only' : 'OFF'
    })`,
);
console.log(`Game data: ${resolve(config.dbPath)}`);
console.log(
  `Sign-in: email ${
    mailer && (config.publicUrl || !config.isProd)
      ? `on (${config.resendApiKey ? 'Resend' : 'links written to this log'})`
      : config.resendApiKey && config.mailFrom
        ? 'off (set PUBLIC_URL, for the links in emails)'
        : 'off (set RESEND_API_KEY and MAIL_FROM)'
  }; in the iPhone app: Google ${config.googleIosClientId ? 'on' : 'off'}, Apple ${appleAccess ? 'on' : 'off'}` +
    (config.website === 'on' ? `; in a browser: Google ${config.googleClientId ? 'on' : 'off'}, Apple ${config.appleClientId ? 'on' : 'off'}` : ''),
);
console.log(
  `In a web browser: ${
    config.website === 'on'
      ? 'the game, to play'
      : config.website === 'view'
        ? 'the live map, to look at (playing takes the iPhone app)'
        : 'a page that says paper.irl is an iPhone app'
  }`,
);
if (config.googleIosClientId && !config.googleIosClientId.endsWith('.apps.googleusercontent.com')) {
  console.warn('GOOGLE_IOS_CLIENT_ID should end in .apps.googleusercontent.com: Google sign-in in the app may not work.');
}
if (!config.appleKey && (process.env.APPLE_TEAM_ID || process.env.APPLE_KEY_ID || process.env.APPLE_PRIVATE_KEY)) {
  console.warn(
    'Apple sign-in in the app is off: it needs APPLE_TEAM_ID and APPLE_KEY_ID (10 letters and digits each) and ' +
      "APPLE_PRIVATE_KEY (the whole text of the key's .p8 file).",
  );
}
if (push) {
  let said: string | null = null;
  const check = async () => {
    const no = await push.check();
    if (no === null) return console.log('Alerts when land is taken: on');
    if (no !== said) {
      console.warn(
        no === ''
          ? "Alerts when land is taken: off for now (Apple can't be reached). Trying again every 10 minutes."
          : `Alerts when land is taken: off, as Apple doesn't take their key (${no}). A new key can take 15 minutes to work; if ` +
              'it stays off, check that APPLE_TEAM_ID, APNS_KEY_ID and APNS_PRIVATE_KEY belong together, and that the key is for ' +
              'the Apple Push Notifications service, for production. Trying again every 10 minutes.',
      );
      said = no;
    }
    setTimeout(check, 10 * 60_000).unref();
  };
  void check();
} else if (process.env.APNS_KEY_ID || process.env.APNS_PRIVATE_KEY) {
  console.warn(
    'Alerts when land is taken are off: they need APPLE_TEAM_ID and APNS_KEY_ID (10 letters and digits each) and ' +
      "APNS_PRIVATE_KEY (the whole text of the key's .p8 file).",
  );
}
const testers = config.locationTesters?.map((u) => u.trim()).filter(Boolean) ?? [`${OWNER.username} (the owner's account)`];
if (testers.length) console.log(`Setting the location by hand is allowed for: ${testers.join(', ')}`);
const admins = config.admins?.map((u) => u.trim()).filter(Boolean) ?? [`${OWNER.username} (the owner's account)`];
if (admins.length) console.log(`Looking after the game (reports, renaming, removing players): ${admins.join(', ')}`);
const mailTo = app.ownerMailTo();
console.log(
  `Emails about the game (a summary every week, and when a player is reported): ${
    mailTo === 'account'
      ? 'on, to the confirmed email of whoever looks after it'
      : mailTo === 'contact'
        ? 'on, to CONTACT_EMAIL (nobody who looks after it has a confirmed email)'
        : !config.ownerEmails
          ? 'off (OWNER_EMAILS=off)'
          : mailer
            ? 'off (nobody who looks after it has a confirmed email, and CONTACT_EMAIL is not set)'
            : 'off (email is off)'
  }`,
);
const readers = app.newsReaders();
console.log(
  `News by email to all players (server/news.ts): ${
    readers === null ? 'off (email is off)' : `on, ${readers} of ${app.store.playerCount()} players get it`
  }`,
);
if (config.listPlayers) {
  const all = app.store.newestPlayers(200);
  console.log(`Players, the newest first (LIST_PLAYERS is on): ${all.length}${all.length === 200 ? ' shown' : ''}`);
  for (const p of all) {
    console.log(`  Player: ${p.username} (${p.team}, ${p.owned} pixels, joined ${new Date(p.joined).toISOString().slice(0, 10)})`);
  }
}
const rawMin = process.env.MIN_APP_VERSION?.trim();
if (rawMin && !config.minAppVersion) console.warn(`MIN_APP_VERSION should be a version like 1.1, not "${rawMin}": every app version plays.`);
if (process.env.APP_STORE_URL?.trim() && !config.appStoreUrl) console.warn('APP_STORE_URL should be an https:// address: left out.');
if (config.minAppVersion) {
  console.log(
    `iPhone apps older than ${config.minAppVersion} ask the player to update` +
      (config.appStoreUrl ? ', with a button to the App Store.' : ' (set APP_STORE_URL for a button to the App Store).'),
  );
}
if (onRailway && !process.env.RAILWAY_VOLUME_MOUNT_PATH && !process.env.DB_PATH) {
  console.warn(
    '\n*** WARNING: this Railway service has no volume, so the game data is wiped every time the ' +
      'site updates or restarts.\n*** In Railway, attach a volume to this service (mount path /data).\n',
  );
}
// A copy of the database each day (kept next to it, in "backups"), checked hourly.
const backup = () => {
  try {
    const file = backupDatabase(config.dbPath, config.backups);
    if (file) console.log(`Saved today's backup of the game data: ${resolve(file)}`);
  } catch (e) {
    console.warn(`[backup] could not save a backup: ${(e as Error).message}`);
  }
};
backup();
setInterval(backup, 3600_000).unref();
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => app.close().then(() => process.exit(0)));
}
