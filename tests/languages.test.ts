import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { io as connect, type Socket } from 'socket.io-client';
import { ES } from '../client/src/es.js';
import { LandAlerts, StreakAlerts } from '../server/alerts.js';
import { createApp } from '../server/app.js';
import { Store } from '../server/db.js';
import { SERVER_ES } from '../server/es.js';
import { WORDS } from '../server/lang.js';
import type { Mail } from '../server/mail.js';
import type { News } from '../server/news.js';
import { newsMail } from '../server/newsMail.js';
import { privacyPage } from '../server/privacy.js';
import type { PushNote } from '../server/push.js';
import { supportPage } from '../server/support.js';
import { termsPage } from '../server/terms.js';
import { SHARED_ES } from '../shared/es.js';
import { gridToLngLat, type Cell } from '../shared/grid.js';
import { fill, LANGS, pickLang, pieces, translator, type Lang } from '../shared/i18n.js';
import type { Team } from '../shared/protocol.js';
import { dayNumber } from '../shared/streak.js';

// The game in Spanish: that each text says as much as its English, and that everyone is answered in
// their own language (and those whose app doesn't say one yet in English).

// ---------- the texts ----------
const root = fileURLToPath(new URL('..', import.meta.url));
const CATALOGS = { shared: SHARED_ES, app: ES, server: SERVER_ES };
/** The code in a folder, without the catalogs themselves. */
const code = (...folders: string[]): string =>
  folders
    .flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' }).map((file) => join(root, folder, file)))
    .filter((file) => ['.ts', '.tsx'].includes(extname(file)) && !/(^|[/.])es\.ts$/.test(file))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

for (const [name, catalog] of Object.entries(CATALOGS)) {
  test(`each text in Spanish has what its English has: ${name}`, () => {
    const values = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
    const names = (s: string) => new Set([...s.matchAll(/\{(\w+)/g)].map((m) => m[1]));
    const tags = (s: string) => [...s.matchAll(/<\/?\w+>/g)].map((m) => m[0]).sort();
    for (const [en, es] of Object.entries(catalog)) {
      assert.deepEqual(values(es), values(en), en);
      for (const n of names(es)) assert.ok(names(en).has(n), `${en}: there is no {${n}}`);
      assert.deepEqual(tags(es), tags(en), en);
      assert.equal(es, es.trim(), en);
      assert.doesNotMatch(es, /  |\?\?|undefined/, en);
      // What opens is closed: ¿…? ¡…! “…”.
      for (const [open, close] of ['¿?', '¡!', '“”', '()'].map((pair) => [...pair])) assert.equal(es.split(open).length, es.split(close).length, es);
    }
  });
}

test('what iOS itself asks the player is in Spanish too', () => {
  const ios = (file: string) => readFileSync(join(root, 'ios/App', file), 'utf8');
  const plist = ios('App/Info.plist');
  const asks = [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]+)<\/string>/g)].map((m) => [m[1], m[2]]);
  assert.equal(asks.length, 4);
  const es = new Map([...ios('App/es.lproj/InfoPlist.strings').matchAll(/^"(\w+)" = "([^"]+)";$/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual([...es.keys()].sort(), asks.map(([key]) => key).sort());
  for (const [key, english] of asks) {
    const spanish = es.get(key)!;
    assert.ok(spanish !== english && /^Paper\.irl .+\.$/s.test(spanish), key);
  }
  // (iOS picks the app's language from these, and the App Store lists them.)
  const said = plist.match(/<key>CFBundleLocalizations<\/key>\s*<array>([\s\S]*?)<\/array>/)![1];
  assert.deepEqual([...said.matchAll(/<string>(\w+)<\/string>/g)].map((m) => m[1]), LANGS);
  assert.match(ios('App.xcodeproj/project.pbxproj'), /path = es\.lproj\/InfoPlist\.strings;/);
});

test('the shortcut for the Action button and Siri is in Spanish too', () => {
  const ios = (file: string) => readFileSync(join(root, 'ios/App', file), 'utf8');
  const swift = ios('App/StartDrawingPlugin.swift');
  const spanish = (file: string) => new Map([...ios(`App/es.lproj/${file}.strings`).matchAll(/^"([^"]+)" = "([^"]+)";$/gm)].map((m) => [m[1], m[2]]));
  const shown = [...swift.matchAll(/(?:title: LocalizedStringResource = |IntentDescription\(|shortTitle: )"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(shown.length, 3);
  const texts = spanish('Localizable');
  assert.deepEqual([...texts.keys()].sort(), [...new Set(shown)].sort());
  // It goes by the same name as the game's own button.
  assert.ok(shown.includes('Start drawing'));
  assert.equal(texts.get('Start drawing'), ES['Start drawing']);
  // What Siri listens for: each has the app's name in it, or iOS leaves it out.
  const phrases = [...swift.match(/phrases: \[([^\]]+)\]/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1].replace('\\(.applicationName)', '${applicationName}'));
  const said = spanish('AppShortcuts');
  assert.deepEqual([...said.keys()], phrases);
  for (const phrase of [...phrases, ...said.values()]) assert.equal(phrase.split('${applicationName}').length, 2, phrase);
  assert.equal(new Set(said.values()).size, phrases.length);
  for (const file of ['Localizable', 'AppShortcuts']) assert.match(ios('App.xcodeproj/project.pbxproj'), new RegExp(`path = es\\.lproj/${file}\\.strings;`));
});

test('the phrase a player adds to Siri opens what the app listens for', () => {
  const ios = (file: string) => readFileSync(join(root, 'ios/App', file), 'utf8');
  const plugin = ios('App/SiriPhrasePlugin.swift');
  const activity = plugin.match(/static let activity = "([^"]+)"/)![1];
  const said = ios('App/Info.plist').match(/<key>NSUserActivityTypes<\/key>\s*<array>([\s\S]*?)<\/array>/)![1];
  assert.deepEqual([...said.matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1]), [activity]);
  // The words filled in are the ones on the game's own button, in the iPhone's language.
  assert.match(plugin, /String\(localized: "Start drawing"\)/);
});

test('every text in Spanish is still used', () => {
  const uses = { shared: code('shared', 'server', 'client/src'), app: code('shared', 'client/src'), server: code('shared', 'server') };
  const written = (text: string) => [`'${text.replaceAll("'", "\\'")}'`, `"${text}"`, `\`${text}\``];
  for (const [name, catalog] of Object.entries(CATALOGS)) {
    const unused = Object.keys(catalog).filter((en) => !(name !== 'shared' && en in SHARED_ES));
    assert.deepEqual(unused.filter((en) => !written(en).some((w) => uses[name as keyof typeof uses].includes(w)) && !new RegExp(`^\\s*'?${en}'?: `, 'm').test(uses[name as keyof typeof uses])), [], name);
  }
});

test('the app and the server say the same in the same words', () => {
  for (const [en, es] of Object.entries(SERVER_ES)) if (en in ES) assert.equal((ES as Record<string, string>)[en], es, en);
});

test('texts are filled in, in the way of the language', () => {
  const en = translator(SHARED_ES, 'en', 'en-US'), es = translator(SHARED_ES, 'es', 'es-419');
  assert.equal(en('{n} {n|pixel|pixels}', { n: 1 }), '1 pixel');
  assert.equal(es('{n} {n|pixel|pixels}', { n: 1 }), '1 píxel');
  assert.equal(en('{n} {n|pixel|pixels}', { n: 0 }), '0 pixels');
  assert.equal(es('{n} {n|pixel|pixels}', { n: 12345 }), '12,345 píxeles');
  assert.equal(translator(SHARED_ES, 'es', 'es-ES')('{n} {n|pixel|pixels}', { n: 12345 }), '12.345 píxeles');
  assert.equal(es('Team {team}', { team: es('Yellow') }), 'Equipo Amarillo');
  // What is filled in isn't read as a text itself.
  assert.equal(fill('{a} {b}', { a: '{b}', b: '$&' }), '{b} $&');
  assert.deepEqual(pieces('Tap <b>Start <i>now</i></b>, or <x>not</x>.'), ['Tap ', { tag: 'b', inside: ['Start ', { tag: 'i', inside: ['now'] }] }, ', or ', { tag: 'x', inside: ['not'] }, '.']);
  assert.deepEqual(['es-MX', 'es', 'ES-419'].map((l) => pickLang([l])), ['es', 'es', 'es']);
  assert.deepEqual([pickLang(['fr-CA', 'es-US', 'en']), pickLang(['de']), pickLang([]), pickLang(['*']), pickLang(['est'])], ['es', 'en', 'en', 'en', 'en']);
});

// ---------- the long pages ----------
test('the privacy policy, the terms and the help say the same in both languages', () => {
  const at = (lang: Lang) => ({ t: WORDS[lang], asked: true, site: 'https://paperirl.test', appStoreUrl: 'https://apps.apple.com/app/id1' });
  const yesNo = [true, false];
  const versions: ((lang: Lang) => string)[] = [
    ...yesNo.flatMap((alerts) => yesNo.flatMap((ownerMail) => yesNo.map((news) => (lang: Lang) => privacyPage({ ...at(lang), alerts, ownerMail, news, contact: alerts ? 'hello@paperirl.test' : undefined })))),
    ...[undefined, 'hello@paperirl.test'].map((contact) => (lang: Lang) => termsPage({ ...at(lang), contact })),
    ...yesNo.flatMap((email) => [undefined, 'hello@paperirl.test'].map((contact) => (lang: Lang) => supportPage({ ...at(lang), email, contact }))),
    (lang) => supportPage({ t: WORDS[lang], email: true }),
  ];
  for (const version of versions) {
    const [en, es] = LANGS.map((lang) => {
      const html = version(lang);
      assert.match(html, new RegExp(`<html lang="${lang}">`));
      assert.doesNotMatch(html, /undefined|null|\[object/);
      // (Only a translation says that it is one, and in dates the numbers come in another order.)
      return html.slice(html.indexOf('<h1>'), html.indexOf('</main>')).replace(/<p class="(?:translated|updated|links)">[^]*?<\/p>/g, '');
    });
    const tags = (html: string) => [...html.matchAll(/<\/?(?:h1|h2|ul|li|p)\b/g)].map((m) => m[0]).join(' ');
    assert.equal(tags(es), tags(en));
    const parts = (html: string) => html.split(/(?=<(?:h1|h2|li|p)\b)/);
    for (const [i, part] of parts(en).entries()) {
      const same = parts(es)[i];
      const counts = (html: string) => [...html.matchAll(/<(?:strong|a)\b/g)].map((m) => m[0]).sort().join(' ');
      assert.equal(counts(same), counts(part), `${part}\n${same}`);
      const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/\?lang=\w+$/, ''));
      assert.deepEqual(links(same), links(part), part);
      const numbers = (html: string) => (html.replace(/<[^>]+>/g, '').match(/\d+(?:\.\d+)?/g) ?? []).sort();
      assert.deepEqual(numbers(same), numbers(part), `${part}\n${same}`);
      // Neither much shorter nor much longer, as when something new is in one of them only.
      const long = (html: string) => html.replace(/<[^>]+>|\s+/g, ' ').length;
      if (long(part) > 80) assert.ok(long(same) / long(part) > 0.8 && long(same) / long(part) < 1.55, `${long(same) / long(part)}\n${part}\n${same}`);
    }
  }
});

// ---------- the server ----------
const dir = mkdtempSync(join(tmpdir(), 'paperirl-languages-'));
const built = join(dir, 'dist');
mkdirSync(built);
writeFileSync(join(built, 'index.html'), readFileSync(join(root, 'client/index.html'), 'utf8'));
const mails: Mail[] = [];
const sent: PushNote[] = [];
let now = Date.UTC(2027, 0, 5, 15, 0);
let app: ReturnType<typeof createApp>;
let url = '';
const sockets: Socket[] = [];
before(async () => {
  app = createApp({
    port: 0, dbPath: join(dir, 'server.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120,
    devLocationAllowed: true, nearbyRadius: 1024, hoodProvider: null, boardCacheMs: 0, now: () => now,
    contactEmail: 'help@paperirl.test', publicUrl: 'https://paperirl.test', appStoreUrl: 'https://apps.apple.com/us/app/paper-irl/id6850892519',
    admins: ['Boss'], staticDir: built, viewOnly: true, alertTimings: { quietMs: 1000, testMs: 0 },
    mailer: async (m) => void mails.push(m),
    push: { ready: true, send: async (_device, note) => (sent.push(note), 'sent') },
  });
  url = `http://localhost:${await app.listen()}`;
});
after(async () => {
  for (const s of sockets) s.close();
  await app.close();
});

const ask = async (path: string, token?: string, body?: object) => {
  const r = await fetch(url + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json()) as any };
};
const signUp = async (username: string, more: object = {}, lang = '') => (await ask(`/api/register${lang}`, undefined, { username, password: 'secret123', ...more })).body.token as string;
const page = async (path: string, wants = 'en-US,en;q=0.9') => {
  const r = await fetch(url + path, { headers: { 'accept-language': wants } });
  return { status: r.status, text: await r.text(), headers: r.headers };
};
const online = async (auth: object) => {
  const s = connect(url, { auth, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
  return s;
};
const visible = (s: string) => s.replace(/\u200b/g, '');

test('the app is answered in the language it asks for, and in English if it says none', async () => {
  await signUp('Ann');
  const wrong = { username: 'Ann', password: 'nope' };
  assert.equal((await ask('/api/login?lang=es', undefined, wrong)).body.error, 'El nombre de usuario o la contraseña no son correctos.');
  for (const lang of ['', '?lang=en', '?lang=fr', '?lang=', '?lang=es&lang=es', '?lang[x]=es', '?lang=constructor']) {
    assert.equal((await ask(`/api/login${lang}`, undefined, wrong)).body.error, 'Wrong username or password.', lang);
  }
  // (The browser's language says nothing about the app: it may be set to another one.)
  const r = await fetch(`${url}/api/me`, { headers: { 'accept-language': 'es-MX' } });
  assert.deepEqual([r.status, await r.json()], [401, { error: 'Unknown player' }], 'what versions before 1.4 know they are logged out by');
  assert.deepEqual(await ask('/api/me?lang=es', 'nobody'), { status: 401, body: { error: SERVER_ES['Unknown player'] } });
  assert.equal((await ask('/api/register?lang=es', undefined, { username: 'Ann', password: 'secret123' })).body.error, 'Ese nombre ya está en uso.');
  assert.match((await ask('/api/register?lang=es', undefined, { username: 'Señor', password: 'secret123' })).body.error, /sin acentos ni ñ/);
  assert.equal((await ask('/api/register?lang=es', undefined, { username: 'Eva', password: 'abc' })).body.error, 'Usa una contraseña de al menos 6 caracteres.');
  assert.deepEqual((await ask('/api/register?lang=es', undefined, { username: 'Eva', password: 'secret123', friend: 'nadie' })).body, {
    error: 'No hay ninguna cuenta con el nombre nadie. Revisa cómo se escribe.',
    field: 'friend',
  });
});

test('what is said while drawing is in the language of the connection', async () => {
  const token = await signUp('Bea');
  const bad = { lat: 1, lng: 1, accuracy: 9999, simulated: false };
  const [en, es] = [await online({ token }), await online({ token, lang: 'es' })];
  assert.equal((await en.emitWithAck('location', { ...bad, lat: 'x' })).reason, 'Invalid location.');
  assert.equal((await es.emitWithAck('location', { ...bad, lat: 'x' })).reason, 'Ubicación no válida.');
  assert.match((await es.emitWithAck('location', bad)).reason, /^Ubicación demasiado imprecisa \(±9,999 m\)\.$/);
  const visitor = await online({ lang: 'es' });
  assert.equal((await visitor.emitWithAck('draw', { on: true })).error, 'Crea una cuenta o inicia sesión para dibujar.');
});

test('web pages go by the browser, and by their address before that', async () => {
  for (const [path, en, es] of [
    ['/', 'Four teams are coloring in the real world', 'Cuatro equipos están coloreando el mundo real'],
    ['/privacy', '<h1>Privacy policy</h1>', '<h1>Política de privacidad</h1>'],
    ['/terms', '<h1>Terms of use</h1>', '<h1>Términos de uso</h1>'],
    ['/support', '<h1>Help</h1>', '<h1>Ayuda</h1>'],
    ['/join/Ann', 'Ann wants you on Team', 'Ann te quiere en el equipo'],
    ['/join/nobody', 'This invitation doesn’t work any more', 'Esta invitación ya no funciona'],
    ['/nothing', 'There’s nothing at this address', 'No hay nada en esta dirección'],
    ['/?reset=abc', 'Set a new password', 'Crea una contraseña nueva'],
    ['/?confirm=abc', 'Confirming your email…', 'Confirmando tu correo…'],
  ]) {
    const to = (lang: string) => `${path}${path.includes('?') ? '&' : '?'}lang=${lang}`;
    for (const [from, wants, has, not, lang] of [
      [path, 'en-US,en;q=0.9', en, es, 'en'],
      [path, 'es-MX,es;q=0.9,en;q=0.8', es, en, 'es'],
      [path, 'fr-FR,fr;q=0.9', en, es, 'en'],
      [to('es'), 'en-US', es, en, 'es'],
      [to('en'), 'es-MX', en, es, 'en'],
      [to('fr'), 'es-MX', es, en, 'es'],
    ]) {
      const { text, headers } = await page(from, wants);
      assert.ok(text.includes(has) && !text.includes(not), `${from} for ${wants}`);
      assert.match(text, new RegExp(`<html lang="${lang}">`), from);
      assert.match(headers.get('vary')!, /Accept-Language/i);
      assert.doesNotMatch(text, /undefined|\[object|\{\w+[|}]/, from);
    }
  }
});

test('a page in Spanish leads to others in Spanish, and to itself in English', async () => {
  const es = (await page('/support?lang=es')).text;
  for (const path of ['/', '/privacy', '/terms', '/support']) assert.ok(es.includes(`href="${path}?lang=es"`), path);
  assert.doesNotMatch(es, /href="\/(?:privacy|terms|support)?"/);
  assert.ok(es.includes('<a href="/support?lang=en" hreflang="en" lang="en">English</a>'));
  // Asked for by the browser only, the links need nothing.
  const own = (await page('/support', 'es')).text;
  assert.ok(own.includes('<a href="/privacy">Política de privacidad</a>') && own.includes('href="/support?lang=en"'));
  const en = (await page('/privacy')).text;
  assert.ok(en.includes('<a href="/privacy?lang=es" hreflang="es" lang="es">Español</a>'));
  // Search engines get one address for each.
  const canonical = (html: string) => html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  assert.deepEqual([canonical(en), canonical(es), canonical(own)], ['https://paperirl.test/privacy', 'https://paperirl.test/support?lang=es', 'https://paperirl.test/support?lang=es']);
  for (const html of [es, own]) {
    assert.ok(html.includes('<link rel="alternate" hreflang="en" href="https://paperirl.test/support">'));
    assert.ok(html.includes('<link rel="alternate" hreflang="es" href="https://paperirl.test/support?lang=es">'));
  }
  // The links in emails don't offer it: the secret in them is gone from the address by then.
  assert.doesNotMatch((await page('/?reset=abc&lang=es')).text, /hreflang/);
  assert.match((await page('/?reset=abc&lang=es')).text, /send\('\/api\/password\/reset\?lang=es'/);
});

test('an invitation in Spanish: its card, its picture and its steps', async () => {
  app.store.setTeam(app.store.playerByName('Ann')!.id, 'yellow');
  const { text } = await page('/join/Ann?lang=es');
  const meta = (name: string) => text.match(new RegExp(`<meta property="${name}" content="([^"]*)">`))?.[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  assert.equal(meta('og:title'), 'Ann te quiere en el equipo Amarillo');
  assert.equal(meta('og:url'), 'https://paperirl.test/join/Ann?lang=es');
  assert.match(meta('og:image')!, /^https:\/\/paperirl\.test\/invite-yellow-es\.jpg\?v=\d+$/);
  for (const picture of ['preview', 'invite-red', 'invite-blue', 'invite-green', 'invite-yellow']) {
    const r = await fetch(`${url}/${picture}-es.jpg`);
    const jpg = Buffer.from(await r.arrayBuffer());
    assert.ok(jpg.length > 50_000 && jpg.length < 300_000, picture);
    const at = jpg.indexOf(Buffer.from([0xff, 0xc0]));
    assert.deepEqual([jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)], [1200, 630], picture);
  }
  // The button has the words it has in the app.
  assert.ok(text.includes(`<b>${ES['Invited by a friend?']}</b>`));
  assert.ok(text.includes(`“${ES['Invited by a friend?']}”`) === false && (await page('/support?lang=es')).text.includes(`“${ES['Invited by a friend?']}”`));
});

test('the help page has the words that are on the app’s buttons', async () => {
  const { text } = await page('/support?lang=es');
  const flat = text.replace(/\s+/g, ' ');
  for (const word of ['Start drawing', 'Stop', 'Friends', 'Add friend', 'Invite', 'Share', 'Color-blind mode'] as const) assert.ok(flat.includes(`<strong>${ES[word]}</strong>`), word);
  for (const word of ['Forgot password?', 'Change username', 'Delete account…'] as const) assert.ok(flat.includes(`“${ES[word]}”`), word);
  assert.ok(flat.includes(`en ${ES.Display}.`));
});

test('emails come in the language of whoever asks for them, and news in the one they have the game in', async () => {
  mails.length = 0;
  const token = await signUp('Cleo', { email: 'cleo@example.com' }, '?lang=es');
  const [confirm] = mails.splice(0);
  assert.equal(confirm.subject, 'Confirma tu correo para Paper.irl');
  assert.match(confirm.html, /<html lang="es">/);
  const link = confirm.text.match(/https:\/\/paperirl\.test\/\?confirm=([\w-]+)&lang=es/)!;
  assert.match(visible(confirm.text), /^Hola, Cleo: confirma esta dirección [^]*Confirmar mi correo: https/);
  const kept = () => app.store.nextNewsReader(0, 1000)?.lang;
  assert.equal((await ask('/api/email/confirm?lang=es', undefined, { token: link[1] })).body.email, 'cleo@example.com');
  assert.equal(kept(), 'es');

  await ask('/api/password/forgot?lang=es', undefined, { login: 'Cleo' });
  assert.equal(mails[0].subject, 'Restablece tu contraseña de Paper.irl');
  assert.match(mails.splice(0)[0].text, /\?reset=[\w-]+&lang=es/);
  // Someone else uses her address: she hears of it in her language, whatever theirs is.
  await signUp('Dan', { email: 'cleo@example.com' });
  assert.equal(mails.splice(0)[0].subject, 'Tu correo y Paper.irl');
  await ask('/api/password/forgot', undefined, { login: 'Cleo' });
  assert.match(mails.splice(0)[0].text, /\?reset=[\w-]+$/m, 'asked for in English');

  // It changes when she has the game in another language, but not by an app that says none.
  await online({ token });
  assert.equal(kept(), 'es');
  await online({ token, lang: 'en' });
  assert.equal(kept(), 'en');
  await online({ token, lang: 'nonsense' });
  assert.equal(kept(), 'en');
  await online({ token, lang: 'es' });
  assert.equal(kept(), 'es');
});

test('news has a version in Spanish, or comes in English as a whole', () => {
  const news: News = {
    id: 'x', to: 'everyone', until: '2027-01-10', subject: 'New', preview: 'More.', title: 'What’s new', intro: 'it is out.', body: ['Have fun!'],
    picture: { file: '1.3.jpg', shows: 'A number.' }, button: { text: 'Update', url: 'https://apps.apple.com/app/id1' }, note: 'Not yet for all.',
    es: { subject: 'Nueva', preview: 'Más.', title: 'Novedades', intro: 'ya salió.', body: ['¡A jugar!'], shows: 'Un número.', button: 'Actualizar', note: 'Todavía no para todos.' },
  };
  const reader = { email: 'eva@example.com', username: 'Eva', team: 'red' } as const;
  const [es, en, none] = [newsMail(news, { ...reader, lang: 'es' }, 'https://paperirl.test', 'https://paperirl.test/stop-emails/k'), newsMail(news, reader, 'https://paperirl.test', 'https://paperirl.test/stop-emails/k'), newsMail({ ...news, es: undefined }, { ...reader, lang: 'es' }, 'https://paperirl.test', 'https://paperirl.test/stop-emails/k')];
  assert.equal(
    visible(es.text),
    `Novedades

Hola, Eva: ya salió.

¡A jugar!

Actualizar: https://apps.apple.com/app/id1

— Paper.irl

Todavía no para todos. Recibes novedades de Paper.irl porque esta dirección está en tu cuenta, Eva.
Dejar de recibir estos correos: https://paperirl.test/stop-emails/k?lang=es`,
  );
  assert.equal(es.subject, 'Nueva');
  assert.match(es.html, /<html lang="es">[^]*alt="Un número\."/);
  assert.match(es.html, /href="https:\/\/paperirl\.test\/\?lang=es"/);
  assert.equal(es.headers!['List-Unsubscribe'], '<https://paperirl.test/stop-emails/k?lang=es>');
  assert.match(en.text, /^What’s new[^]*Hi Eva, it is out\.[^]*Not yet for all\. You get news[^]*\/stop-emails\/k$/);
  assert.deepEqual([none.text, none.html, none.subject], [en.text, en.html, en.subject], 'not half of it');
});

test('notifications come in the language each phone has the game in', async () => {
  const store = new Store(join(dir, 'alerts.db'), 21);
  let clock = Date.UTC(2027, 0, 5, 15, 0);
  const eva = store.createPlayer('Eva', null), bob = store.createPlayer('Bob', null);
  store.setTeam(eva.id, 'green');
  store.setTeam(bob.id, 'red');
  const told: [string, string, string][] = [];
  const push = { ready: true, send: async (device: string, note: PushNote) => (told.push([device[0], note.title, note.body]), 'sent' as const) };
  const second = store.createSession(eva.id);
  store.addPushDevice(eva.token, 'a'.repeat(64), eva.id, 'UTC', ['land', 'streak'], 'es');
  store.addPushDevice(second, 'b'.repeat(64), eva.id, 'UTC', ['land', 'streak'], 'en');
  const land = new LandAlerts(store, push, {}, () => clock);
  const row = (n: number): Cell[] => Array.from({ length: n }, (_, i) => ({ x: 1000 + i, y: 1 }));
  const take = (cells: Cell[], team: Team, id: number) => land.taken(store.paintCells(cells, team, id), team, id);
  take(row(60), 'green', eva.id);
  take(row(1200), 'red', bob.id);
  clock += 10 * 60_000;
  await land.tick();
  assert.deepEqual(told.splice(0).sort(), [
    ['a', 'Rojo te quitó 60 píxeles', 'Toca para ver dónde y ve a recuperarlos.'],
    ['b', 'Red took 60 of your pixels', 'Tap to see where, and go take them back.'],
  ]);
  // A friend goes by their username, an hour after.
  store.askFriend(eva.id, bob.id);
  store.askFriend(bob.id, eva.id);
  clock += 3 * 3600_000;
  take(row(70).slice(60), 'green', eva.id);
  take(row(70), 'red', bob.id);
  clock += 3600_000;
  await land.tick();
  assert.deepEqual(told.splice(0).map((n) => n[1]).sort(), ['Bob te quitó 10 píxeles', 'Bob took 10 of your pixels']);
  // Changed on one of them: only there.
  store.speaks(eva.id, second, 'es');
  assert.deepEqual(store.pushDevices(eva.id).map((d) => d.lang), ['es', 'es']);
  store.speaks(eva.id, eva.token, 'en');
  assert.deepEqual(store.pushDevices(eva.id).map((d) => [d.device[0], d.lang]).sort(), [['a', 'en'], ['b', 'es']]);
  // The reminder of a streak: at 6 in the evening, after two days of drawing.
  for (const day of [5, 6]) store.recordProgress(eva.id, { painted: 1 }, dayNumber(2027, 1, day));
  clock = Date.UTC(2027, 0, 7, 18, 0);
  await new StreakAlerts(store, push, {}, () => clock).tick();
  assert.deepEqual(told.splice(0).sort(), [
    ['a', 'Your 2-day streak ends at midnight', 'Draw something today to make it 3 days.'],
    ['b', 'Tu racha de 2 días termina a medianoche', 'Dibuja algo hoy para llegar a 3 días.'],
  ]);
  store.close();
});

test('the whole way: turned on in Spanish, a test and one about taken land arrive in Spanish', async () => {
  const boss = await signUp('Boss'), eva = await signUp('Eva2');
  assert.equal((await ask('/api/alerts?lang=es', boss, { device: 'c'.repeat(64), zone: 'UTC' })).status, 200);
  assert.equal((await ask('/api/alerts/test?lang=es', boss, {})).status, 200);
  assert.deepEqual([sent.at(-1)!.title, sent.at(-1)!.body], ['Las notificaciones funcionan', 'Así se ven en tu iPhone.']);
  app.store.setTeam(app.store.playerByName('Boss')!.id, 'green');
  app.store.setTeam(app.store.playerByName('Eva2')!.id, 'blue');
  const walk = async (token: string, from: number, to: number) => {
    const s = await online({ token, lang: token === boss ? 'es' : 'en' });
    assert.equal((await s.emitWithAck('draw', { on: true })).ok, true);
    for (let x = from; x <= to; x += 5) {
      now += 5000;
      const [lng, lat] = gridToLngLat(x + 0.5, 700_000.5, 21);
      assert.equal((await s.emitWithAck('location', { lat, lng, accuracy: 5, simulated: true })).ok, true);
    }
    await s.emitWithAck('draw', { on: false });
  };
  await walk(boss, 600_000, 600_050);
  await walk(eva, 600_010, 600_030);
  now += 2000;
  await app.sendAlerts();
  assert.equal(sent.at(-1)!.title, 'Azul te quitó 21 píxeles');
});

test('a leaderboard’s own name is in the language asked for', async () => {
  const near = async (lang: string) => (await ask(`/api/leaderboard?scope=hood&period=all&x=600000&y=700000${lang}`)).body.area.name;
  assert.match(await near(''), /^Within ~\d+(\.\d+)? km$/);
  assert.match(await near('&lang=es'), /^A unos \d+(\.\d+)? km a la redonda$/);
});

test('a database from before has everyone in English, and earlier versions of the server still work with this one', () => {
  const file = join(dir, 'before.db');
  const store = new Store(file, 21);
  const gus = store.createPlayer('Gus', null);
  store.setEmail(gus.id, 'gus@example.com', 'es');
  store.addPushDevice(gus.token, 'd'.repeat(64), gus.id, 'UTC', ['land'], 'es');
  store.close();
  const db = new DatabaseSync(file);
  for (const table of ['emails', 'push_devices']) db.exec(`ALTER TABLE ${table} DROP COLUMN lang`);
  db.close();
  const again = new Store(file, 21);
  assert.equal(again.nextNewsReader(0, 100)!.lang, 'en');
  assert.equal(again.pushDevices(gus.id)[0].lang, 'en');
  again.close();
  // What 1.3's server writes, which knows nothing of languages.
  const old = new DatabaseSync(file);
  old.prepare('INSERT INTO emails (player_id, email, confirmed_at) VALUES (?, ?, ?) ON CONFLICT (player_id) DO UPDATE SET email = excluded.email').run(gus.id, 'new@example.com', 1);
  old.prepare('INSERT OR REPLACE INTO push_devices (session, device, player_id, zone, created_at, kinds) SELECT session, device, player_id, zone, 1, kinds FROM push_devices').run();
  old.close();
  const last = new Store(file, 21);
  assert.deepEqual([last.nextNewsReader(0, 100)!.email, last.nextNewsReader(0, 100)!.lang, last.pushDevices(gus.id)[0].lang], ['new@example.com', 'en', 'en']);
  last.close();
});
