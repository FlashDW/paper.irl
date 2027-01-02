import type { Card } from './mailLook.js';

/**
 * News for all players, by email, such as about a new version.
 *
 * To send one, add it below and put it live. The server sends it once, soon after it starts, to every
 * player with a confirmed email who hasn't stopped these (see newsMail.ts), and its log says to how many.
 * Show it to the game's owner first, as an email can't be taken back:
 *
 *   npx tsx scripts/mail-preview.mts > preview.html
 *
 * They are for news about the game, as the privacy policy says, and never for ads.
 */
export interface News {
  /** Its name in the log and the database. A new one for each: nothing is sent twice to the same people. */
  id: string;
  /** 'owner' sends it to whoever looks after the game only, to try it out ('everyone' can follow). */
  to: 'everyone' | 'owner';
  /**
   * The last day it may still go out (UTC), such as '2027-01-10', so that a new or restored database
   * never brings back old news. (More players than a day's share of emails take several days.)
   */
  until: string;
  subject: string;
  /** What mail apps show after the subject, in their list of emails. */
  preview: string;
  /** Across the top: a file in site/email/ (scripts/link-pictures.mjs draws a version's), and what it shows. */
  picture?: { file: string; shows: string };
  title: string;
  /** What comes after “Hi <name>,” (or “Hola, <name>:”) on the same line, so it begins with a small letter. */
  intro: string;
  /** The rest: paragraphs, and what's new (a card for each thing). */
  body: readonly (string | readonly Card[])[];
  button?: { text: string; url: string };
  /** A line under the button. */
  after?: string;
  /** Goes before the small print, which says why they get it and has the link to stop these. */
  note?: string;
  /** All of its words in Spanish, for those who have the game in it (not given: they get it in English). */
  es?: InSpanish;
}
type InSpanish = Pick<News, 'subject' | 'preview' | 'title' | 'intro' | 'body' | 'after' | 'note'> & { shows?: string; button?: string };

export const NEWS: readonly News[] = [
  {
    id: 'version-1.3',
    to: 'everyone',
    until: '2027-01-10',
    subject: 'Paper.irl 1.3 is out',
    preview: 'Change your username, see everyone’s level, and invite friends with a page of your own.',
    picture: { file: '1.3.jpg', shows: 'A map where “1.3” has just been drawn in the teams’ colors.' },
    title: 'What’s new in 1.3',
    intro: 'there’s a new version of Paper.irl on the App Store.',
    body: [
      [
        { square: 'name', title: 'Change your username', text: 'In your profile, up to twice a day.' },
        { square: 'level', title: 'Levels on the leaderboard', text: 'See what level everyone is, right next to their name.' },
        { square: 'bell', title: 'Know when drawing stops', text: 'Get a notification if it stops by itself, like when the app gets closed.' },
        { square: 'switch', title: 'Choose your notifications', text: 'Turn each one on or off with a switch in your profile.' },
        { square: 'friends', title: 'Your own invite page', text: 'Invite friends with a page in your team’s color.' },
      ],
    ],
    button: { text: 'Update Paper.irl', url: 'https://apps.apple.com/app/paper-irl/id6850892519' },
    after: 'Your iPhone may have updated it already.',
    note: 'This is the first email like this.',
  },
  {
    id: 'version-1.5',
    to: 'everyone',
    until: '2027-01-10',
    subject: 'Paper.irl 1.5 is out',
    preview: 'See your place in the neighborhood after you draw, and invite friends with just a link.',
    picture: { file: '1.5.jpg', shows: 'A map where “1.5” has just been drawn in the teams’ colors.' },
    title: 'What’s new in 1.5',
    intro: 'there’s a new version of Paper.irl on the App Store.',
    body: [
      [
        { square: 'place', title: 'Your place after you draw', text: 'When you stop, see where you rank in your neighborhood.' },
        { square: 'friends', title: 'Invite with just a link', text: 'Send it from your profile. Friends don’t have to type your username anymore: it fills itself in.' },
        { square: 'play', title: 'No sign-up to start', text: 'New players can draw right away, with a tutorial first. They sign in later to keep their account.' },
        { square: 'locate', title: 'The map finds you', text: 'Tap Start drawing, and it flies to where you are and stays with you.' },
        { square: 'online', title: 'Back from the lock screen', text: 'No more “No connection” for a moment after your phone was locked.' },
      ],
    ],
    button: { text: 'Update Paper.irl', url: 'https://apps.apple.com/app/paper-irl/id6850892519' },
    after: 'Your iPhone may have updated it already.',
    es: {
      subject: 'Ya salió Paper.irl 1.5',
      preview: 'Mira tu puesto en el barrio después de dibujar, e invita con solo un enlace.',
      shows: 'Un mapa donde se acaba de dibujar “1.5” con los colores de los equipos.',
      title: 'Novedades de la 1.5',
      intro: 'hay una nueva versión de Paper.irl en el App Store.',
      body: [
        [
          { square: 'place', title: 'Tu puesto después de dibujar', text: 'Al terminar, mira en qué puesto estás en tu barrio.' },
          { square: 'friends', title: 'Invita con solo un enlace', text: 'Envíalo desde tu perfil. Ya nadie tiene que escribir tu nombre de usuario: aparece solo.' },
          { square: 'play', title: 'Empezar sin crear una cuenta', text: 'Quien llega por primera vez ve un tutorial y dibuja enseguida. Después inicia sesión para conservar su cuenta.' },
          { square: 'locate', title: 'El mapa te encuentra', text: 'Toca Dibujar, y el mapa vuela hasta ti y te sigue.' },
          { square: 'online', title: 'Al desbloquear el iPhone', text: 'Ya no aparece “Sin conexión” por un momento después de tenerlo bloqueado.' },
        ],
      ],
      button: 'Actualizar Paper.irl',
      after: 'Puede que tu iPhone ya la haya actualizado.',
    },
  },
  {
    id: 'version-1.6',
    to: 'everyone',
    until: '2027-01-12',
    subject: 'Paper.irl 1.6 is out',
    preview: 'Add your friends, and see who’s ahead. And 1.7 is coming soon, with a brand new layout.',
    picture: { file: '1.6.jpg', shows: 'A map where “1.6” has just been drawn in the teams’ colors.' },
    title: 'What’s new in 1.6',
    intro: 'there’s a new version of Paper.irl on the App Store.',
    body: [
      [
        { square: 'friends', title: 'Play with friends', text: 'Send friend requests, find friends from your contacts, and see who’s ahead on your own leaderboard.' },
        { square: 'lock', title: 'Your drawing on the lock screen', text: 'See your time, pixels, distance and loops, live while you move.' },
        { square: 'loop', title: 'See the whole loop fill in', text: 'The map zooms out to show all of it. Loops you missed play when you come back.' },
        { square: 'play', title: 'Watch how your land was taken', text: 'Tap the notification for a replay. If it was a friend, it says who.' },
        { square: 'place', title: 'Leaderboards start fresh', text: 'Every day at midnight, every Monday, and with each new month and year.' },
      ],
      'And there’s more on the way:',
      [{ square: 'soon', title: '1.7 is coming soon', text: 'With a brand new layout.' }],
    ],
    button: { text: 'Update Paper.irl', url: 'https://apps.apple.com/app/paper-irl/id6850892519' },
    after: 'Your iPhone may have updated it already.',
    es: {
      subject: 'Ya salió Paper.irl 1.6',
      preview: 'Agrega a tus amigos y mira quién va ganando. Y pronto llega la 1.7, con un diseño totalmente nuevo.',
      shows: 'Un mapa donde se acaba de dibujar “1.6” con los colores de los equipos.',
      title: 'Novedades de la 1.6',
      intro: 'hay una nueva versión de Paper.irl en el App Store.',
      body: [
        [
          { square: 'friends', title: 'Juega con amigos', text: 'Envía solicitudes, encuentra amigos entre tus contactos y mira quién va ganando en tu propia clasificación.' },
          { square: 'lock', title: 'Tu dibujo en la pantalla bloqueada', text: 'Mira tu tiempo, tus píxeles, la distancia y tus circuitos, en vivo mientras te mueves.' },
          { square: 'loop', title: 'Mira cómo se rellena el circuito', text: 'El mapa se aleja para mostrarlo entero. Los que te perdiste se ven cuando vuelves.' },
          { square: 'play', title: 'Mira cómo te quitaron territorio', text: 'Toca la notificación para ver la repetición. Si fue alguien de tus amigos, dice quién.' },
          { square: 'place', title: 'Las clasificaciones empiezan de cero', text: 'Cada día a medianoche, cada lunes, y con cada mes y año nuevos.' },
        ],
        'Y hay más en camino:',
        [{ square: 'soon', title: 'Pronto llega la 1.7', text: 'Con un diseño totalmente nuevo.' }],
      ],
      button: 'Actualizar Paper.irl',
      after: 'Puede que tu iPhone ya la haya actualizado.',
    },
  },
];
