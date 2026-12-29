/**
 * Usernames other players see (on the leaderboards and profiles): names that are plainly offensive,
 * or that pass for the game's own staff, can't be picked. A short list, not a complete one: the
 * game's owner can rename anyone, and players can report names (see the reports in app.ts).
 */
import type { Lang } from '../shared/i18n.js';
import type { PlainKey } from './lang.js';

/** Offensive however they are joined to other letters (none is part of an ordinary word or name). */
const ANYWHERE = [
  'fuck', 'cunt', 'nigger', 'nigga', 'faggot', 'retard', 'whore', 'bitch', 'hitler', 'pedophil', 'paedophil',
  'porno', 'pornstar', 'pornhub', 'jizz', 'wanker', 'twat', 'asshole', 'dickhead', 'cocksuck', 'blowjob',
  'handjob', 'dildo', 'penis', 'vagina', 'nazis', 'siegheil', 'gaschamber', 'tranny', 'shithead', 'shitface',
  'bullshit', 'motherf', 'slut', 'cumshot',
];
/**
 * Offensive as a whole name or one part of it (between separators, digits or a capital letter):
 * they are inside ordinary words and names too (Dickens, Sussex, therapist, Pornchai…).
 */
const WHOLE = [
  'shit', 'cock', 'dick', 'sex', 'anal', 'cum', 'tits', 'titty', 'boobs', 'pussy', 'nazi', 'chink', 'spic',
  'fag', 'ass', 'arse', 'piss', 'rape', 'raped', 'rapist', 'coon', 'gook', 'wetback', 'porn', 'wank', 'kkk',
];
/** Passing for the game's own staff. */
const STAFF = ['admin', 'administrator', 'moderator', 'mod', 'paperirl', 'official', 'support', 'staff', 'system', 'owner'];
const STAFF_START = ['admin', 'moderator', 'paperirl', 'official'];

// Letters and digits players use to spell around a list (n1gger, 4ss).
const LOOKALIKE: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };

/** Why a username can't be used (null: it can). */
export function nameProblem(username: string): PlainKey | null {
  const lower = username.toLowerCase();
  // The parts between separators, digits and capitals (BigDick99), and the whole name's letters
  // (digits read as the letters they look like).
  const parts = username
    .split(/[^A-Za-z]+|(?<=[a-z])(?=[A-Z])/)
    .map((p) => p.toLowerCase())
    .filter(Boolean);
  const letters = [...lower].map((c) => LOOKALIKE[c] ?? c).join('').replace(/[^a-z]/g, '');
  const squeezed = letters.replace(/(.)\1+/g, '$1'); // fuuuck
  // (Places whose names have a word of the list inside.)
  const forms = [letters, squeezed].map((f) => f.replace(/scunthorpe|penistone/g, ''));
  const offensive =
    ANYWHERE.some((w) => forms.some((f) => f.includes(w))) ||
    WHOLE.some((w) => forms.includes(w) || parts.includes(w));
  if (offensive) return 'Please pick a different name: that one is not allowed.';
  if (STAFF.some((w) => forms.includes(w)) || STAFF_START.some((w) => letters.startsWith(w))) {
    return 'Please pick a different name: that one looks like the game’s own staff.';
  }
  return null;
}

// ---------- made-up names ----------
/**
 * The name a new player goes by until they pick their own (see /api/start in app.ts): "brave_otter", or
 * on a phone in Spanish "zorro_veloz". None of the words is a color (a team's, that would be), and the
 * Spanish adjectives fit any noun, without an accent (usernames have none).
 */
const words = (list: string) => list.trim().split(/\s+/);
const FIRST: Record<Lang, string[]> = {
  en: words(`
    brave bright brisk calm cheery clever cosmic curious daring dashing eager early fancy fearless friendly gentle
    happy humble jolly keen kind lively lucky mellow merry mighty nimble noble patient peppy plucky polite proud
    quick quiet roaming snappy speedy spry steady sunny swift tidy tiny trusty wandering wild wise witty zippy`),
  es: words(`
    alce alpaca ardilla armadillo bisonte caballo cangrejo capibara caracol castor cebra ciervo cisne cuervo erizo
    gacela garza gato gaviota guepardo iguana jaguar jirafa koala lechuza leopardo lince llama lobo loro mapache
    marmota nutria oso panda pantera puma quetzal rana tapir tigre tortuga zorro`),
};
const SECOND: Record<Lang, string[]> = {
  en: words(`
    badger bear bison bobcat crane deer dolphin eagle falcon ferret finch fox gazelle gecko giraffe hare hawk hedgehog
    heron ibex jaguar kiwi koala lemur leopard llama lynx magpie marmot marten moose newt ocelot orca osprey otter owl
    panda panther parrot pelican penguin puffin puma quail rabbit raven robin seal sparrow squirrel starling swan tapir
    tiger toucan turtle wolf wombat wren zebra`),
  es: words(`
    alegre amable audaz boreal brillante cordial elegante errante feliz fuerte fugaz genial jovial leal libre lunar
    noble paciente polar radiante sagaz salvaje silvestre solar sonriente tenaz tropical valiente veloz`),
};
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/** A made-up name that is `free`: two words, and a number too once that is getting hard to find. */
export function madeUpName(lang: Lang, free: (name: string) => boolean): string {
  for (let tries = 0; tries < 400; tries++) {
    const number = tries < 40 ? '' : 2 + Math.floor(Math.random() * (tries < 80 ? 98 : 998));
    const name = `${pick(FIRST[lang])}_${pick(SECOND[lang])}${number}`;
    if (name.length <= 20 && free(name)) return name;
  }
  // (Nearly a million of them are taken.)
  for (;;) {
    const name = `player${Math.floor(Math.random() * 1e12)}`;
    if (free(name)) return name;
  }
}

/** Whether a username is one of those (or just like one: a player may like the kind). */
export function isMadeUp(username: string): boolean {
  const [, first, second] = /^([a-z]+)_([a-z]+)\d{0,3}$/.exec(username) ?? [];
  return !!first && (['en', 'es'] as const).some((lang) => FIRST[lang].includes(first) && SECOND[lang].includes(second));
}
