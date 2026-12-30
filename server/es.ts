import { SHARED_ES } from '../shared/es.js';
import type { Catalog } from '../shared/i18n.js';

/**
 * The server's texts in Spanish, by their English (see lang.ts, and client/src/es.ts for the kind of
 * Spanish it is). In the web pages' texts, <b>…</b> is HTML. The long pages are whole ones of their own:
 * privacy.es.ts, terms.es.ts and support.es.ts.
 */
export const SERVER_ES = {
  ...SHARED_ES,

  // What the app is told (app.ts), about accounts.
  'Unknown player': 'Esta sesión ya no está abierta. Vuelve a iniciar sesión.',
  'Too many attempts. Try again in {n} min.': 'Demasiados intentos. Vuelve a intentarlo en {n} min.',
  'Use 3–20 letters, numbers, dots, dashes or underscores.': 'Usa de 3 a 20 letras (sin acentos ni ñ), números, puntos o guiones.',
  'Please pick a different name: that one is not allowed.': 'Elige otro nombre: ese no está permitido.',
  'Please pick a different name: that one looks like the game’s own staff.': 'Elige otro nombre: ese parece de quienes administran el juego.',
  'That name is taken.': 'Ese nombre ya está en uso.',
  "The game's owner gave you this username, so you can't change it.": 'Quien administra el juego te puso este nombre de usuario, así que no puedes cambiarlo.',
  'You can change your username {times} times a day. Try again in {n} {n|hour|hours}.':
    'Puedes cambiar tu nombre de usuario {times} veces al día. Vuelve a intentarlo en {n} {n|hora|horas}.',
  'Use a password of at least {n} characters.': 'Usa una contraseña de al menos {n} caracteres.',
  'Wrong username or password.': 'El nombre de usuario o la contraseña no son correctos.',
  'Wrong email or password.': 'El correo o la contraseña no son correctos.',
  'Your current password is wrong.': 'La contraseña actual no es correcta.',
  'Your password is wrong.': 'La contraseña no es correcta.',
  'Type your username, {name}, to confirm.': 'Escribe tu nombre de usuario, {name}, para confirmar.',
  "Couldn't make the account just now. Try again.": 'No se pudo crear la cuenta en este momento. Inténtalo de nuevo.',
  'Set a password first, so you can still log in.': 'Primero crea una contraseña, para que puedas seguir iniciando sesión.',

  // Email.
  "That email address doesn't look right.": 'Esa dirección de correo no parece correcta.',
  "That's already your email, and it's confirmed.": 'Ese ya es tu correo, y está confirmado.',
  'That email is already used by another account.': 'Otra cuenta ya usa ese correo.',
  "Couldn't send the email. Try again later.": 'No se pudo enviar el correo. Inténtalo más tarde.',
  'Email is not set up on this server.': 'Este servidor no tiene el correo configurado.',
  'Resetting a password by email is not set up on this server.': 'Este servidor no tiene configurado el correo para restablecer contraseñas.',
  'This link has expired or was already used. Ask for a new one.': 'Este enlace caducó o ya se usó. Pide uno nuevo.',
  'This link has expired or was already used. Ask for a new one in your profile.': 'Este enlace caducó o ya se usó. Pide uno nuevo en tu perfil.',

  // Google and Apple (oauth.ts).
  'That sign-in is not set up here.': 'Esa forma de iniciar sesión no está configurada aquí.',
  'That sign-in is not valid.': 'Ese inicio de sesión no es válido.',
  'That sign-in is not for this game.': 'Ese inicio de sesión no es para este juego.',
  'That sign-in has expired. Try again.': 'Ese inicio de sesión caducó. Inténtalo de nuevo.',
  'Could not check that sign-in right now. Try again in a moment.': 'No se pudo comprobar ese inicio de sesión. Inténtalo de nuevo en un momento.',
  'Sign-in failed.': 'No se pudo iniciar sesión.',
  'That took too long. Sign in again.': 'Pasó demasiado tiempo. Inicia sesión de nuevo.',
  'That {provider} account already opens another paper.irl account.': 'Esa cuenta de {provider} ya abre otra cuenta de paper.irl.',

  // Friends.
  'There’s no player called {name}. Check the spelling.': 'No hay ninguna cuenta con el nombre {name}. Revisa cómo se escribe.',
  'Enter your friend’s username.': 'Escribe el nombre de usuario de quien te invitó.',
  'That’s your own username.': 'Ese es tu propio nombre de usuario.',
  'You can only join a friend’s team before you’ve drawn anything.': 'Solo puedes pasarte al equipo de quien te invitó si todavía no has dibujado nada.',
  '{name} joined by your invitation already.': '{name} ya entró con tu invitación.',

  // Reporting a player.
  'Log in to report a player.': 'Inicia sesión para reportar una cuenta.',
  'No such player.': 'Esa cuenta no existe.',
  "You can't report yourself.": 'No puedes reportar tu propia cuenta.',
  'Pick a reason.': 'Elige un motivo.',

  // Drawing, and the map.
  'Something went wrong on the server. Try again.': 'Algo falló en el servidor. Inténtalo de nuevo.',
  'Sign up or log in to draw.': 'Crea una cuenta o inicia sesión para dibujar.',
  'Waiting for a more precise location to draw (now ±{m} m).': 'Esperando una ubicación más precisa para dibujar (ahora ±{m} m).',
  'Invalid location.': 'Ubicación no válida.',
  'Location too old.': 'La ubicación es demasiado antigua.',
  'Location too imprecise (±{m} m).': 'Ubicación demasiado imprecisa (±{m} m).',
  'Location jump rejected.': 'Se descartó un salto de la ubicación.',
  'Simulated locations are disabled.': 'Las ubicaciones simuladas están desactivadas.',
  'Zoom in further to replay this area.': 'Acércate más para ver esta zona en cámara rápida.',
  'Your city': 'Tu ciudad',
  'Your country': 'Tu país',
  'Within ~{km} km': 'A unos {km} km a la redonda',

  // Notifications (alerts.ts).
  'Tap to see where, and go take them back.': 'Toca para ver dónde y ve a recuperarlos.',
  'Notifications are working': 'Las notificaciones funcionan',
  'This is how they look on your iPhone.': 'Así se ven en tu iPhone.',
  "Alerts aren't available right now.": 'Las notificaciones no están disponibles en este momento.',
  'Alerts are off on this phone.': 'Las notificaciones están desactivadas en este teléfono.',
  "Apple doesn't know this phone's address. Turn alerts off and on again.": 'Apple no reconoce este teléfono. Desactiva las notificaciones y vuelve a activarlas.',
  "Apple didn't take the alert. Try again later.": 'Apple no aceptó la notificación. Inténtalo más tarde.',

  // Emails (mail.ts, newsMail.ts).
  'Confirm your email for paper.irl': 'Confirma tu correo para paper.irl',
  'Then you can log in with it, and reset your password if you forget it.': 'Así podrás iniciar sesión con él y restablecer tu contraseña si la olvidas.',
  'A map where a check mark has just been drawn.': 'Un mapa donde se acaba de dibujar una marca de verificación.',
  'Confirm your email': 'Confirma tu correo',
  'Hi {name}, confirm this address to log in with it and to reset your password if you forget it.':
    'Hola, {name}: confirma esta dirección para iniciar sesión con ella y para restablecer tu contraseña si la olvidas.',
  'Confirm my email': 'Confirmar mi correo',
  'The link works for a day.': 'El enlace funciona durante un día.',
  'News about the game': 'Novedades del juego',
  'Now and then we also email you what’s new. Each of those emails has a link to stop them.':
    'De vez en cuando también te contamos por correo qué hay de nuevo. Cada uno de esos correos tiene un enlace para dejar de recibirlos.',
  'If you didn’t ask for this, ignore this email.': 'Si no pediste esto, ignora este correo.',
  'Your email and paper.irl': 'Tu correo y paper.irl',
  'This address already belongs to your account.': 'Esta dirección ya es de tu cuenta.',
  'You already have an account': 'Ya tienes una cuenta',
  'Someone asked to use this email address for a paper.irl account, but it already belongs to your account, so nothing changed.':
    'Alguien pidió usar esta dirección de correo para una cuenta de paper.irl, pero ya es de tu cuenta, así que no cambió nada.',
  'If that was you, log in to your account instead. Forgot your password? Use “Forgot password?” on the Log in tab.':
    'Si fuiste tú, inicia sesión en tu cuenta. ¿No recuerdas la contraseña? Toca “¿Olvidaste tu contraseña?” en la pestaña Iniciar sesión.',
  'Go to paper.irl': 'Ir a paper.irl',
  'If it wasn’t you, you can ignore this email.': 'Si no fuiste tú, puedes ignorar este correo.',
  'Reset your paper.irl password': 'Restablece tu contraseña de paper.irl',
  'Choose a new one. The link works for an hour.': 'Elige una nueva. El enlace funciona durante una hora.',
  'A map where a key has just been drawn.': 'Un mapa donde se acaba de dibujar una llave.',
  'Reset your password': 'Restablece tu contraseña',
  'Hi {name}, someone (hopefully you) asked to reset the password of your paper.irl account.':
    'Hola, {name}: alguien (esperamos que tú) pidió restablecer la contraseña de tu cuenta de paper.irl.',
  'Choose a new password': 'Elegir una contraseña nueva',
  'The link works for an hour.': 'El enlace funciona durante una hora.',
  'If you didn’t ask for this, ignore this email: your password stays as it is.': 'Si no pediste esto, ignora este correo: tu contraseña sigue igual.',
  'Hi {name}, {news}': 'Hola, {name}: {news}',
  'You get news about paper.irl because this address is on your account, {name}.':
    'Recibes novedades de paper.irl porque esta dirección está en tu cuenta, {name}.',
  'Stop these emails': 'Dejar de recibir estos correos',

  // On every web page (pages.ts, site.ts).
  Help: 'Ayuda',
  'Privacy policy': 'Política de privacidad',
  'Terms of use': 'Términos de uso',
  'paper.irl: color in the real world': 'paper.irl: colorea el mundo real',
  'Four teams are coloring in the real world. Walk, run, or ride to draw your color, and close a loop to fill it in.':
    'Cuatro equipos están coloreando el mundo real. Dibuja con tu color a pie, corriendo o sobre ruedas, y cierra un circuito para rellenarlo.',
  'See the live map, and get the iPhone app to play.': 'Mira el mapa en vivo y descarga la app para iPhone para jugar.',
  'Get the iPhone app to play.': 'Descarga la app para iPhone para jugar.',
  'Color in the real world: a map colored in by four teams, with a loop filling in with blue.':
    'Colorea el mundo real: un mapa coloreado por cuatro equipos, con un circuito que se rellena de azul.',
  'The map needs JavaScript.': 'El mapa necesita JavaScript.',
  'Get it on the App Store': 'Descargar en el App Store',
  'It’s coming to the App Store.': 'Pronto en el App Store.',
  'Last updated {day}': 'Última actualización: {day}',

  // The home page without a map, and where there is nothing.
  'paper.irl is an iPhone app': 'paper.irl es una app para iPhone',
  'The whole world is the map: move around to color it for your team, and close loops to fill them in.':
    'El mapa es el mundo entero: muévete para colorearlo para tu equipo, y cierra circuitos para rellenarlos.',
  'Already have an account? Log in to the app with it: everything is still there.': '¿Ya tienes una cuenta? Inicia sesión con ella en la app: todo sigue ahí.',
  'Nothing here': 'Aquí no hay nada',
  'There’s nothing at this address': 'No hay nada en esta dirección',
  'Check the link for a typing mistake.': 'Revisa que el enlace esté bien escrito.',
  'Play paper.irl': 'Juega en paper.irl',
  'This invitation doesn’t work any more': 'Esta invitación ya no funciona',
  'Whoever sent it may have a new username by now: ask them for a new link. You can also start playing, and join their team before you draw your first pixel.':
    'Puede que quien la envió haya cambiado de nombre de usuario: pídele un enlace nuevo. También puedes empezar a jugar y entrar en su equipo antes de dibujar tu primer píxel.',

  // Behind the links in emails.
  'Something went wrong. Try again.': 'Algo salió mal. Inténtalo de nuevo.',
  "Couldn't reach paper.irl. Check your connection and try again.": 'No se pudo conectar con paper.irl. Revisa tu conexión e inténtalo de nuevo.',
  'Set a new password': 'Crea una contraseña nueva',
  'Set a new password for your paper.irl account.': 'Crea una contraseña nueva para tu cuenta de paper.irl.',
  'Then log in to the app with it. You’ll be logged out on your devices until you do.':
    'Después, inicia sesión con ella en la app. Hasta entonces, tu sesión quedará cerrada en tus dispositivos.',
  'New password': 'Contraseña nueva',
  'At least 6 characters': 'Al menos 6 caracteres',
  Save: 'Guardar',
  'Your new password is saved': 'Tu contraseña nueva está guardada',
  'Open the paper.irl app and log in as {name}.': 'Abre la app de paper.irl e inicia sesión como {name}.',
  'This page needs JavaScript to save your new password.': 'Esta página necesita JavaScript para guardar tu contraseña nueva.',
  'Confirm the email of your paper.irl account.': 'Confirma el correo de tu cuenta de paper.irl.',
  'Confirming your email…': 'Confirmando tu correo…',
  'You can now log in to the paper.irl app with {email}, and use it to reset your password if you forget it.':
    'Ya puedes iniciar sesión en la app de paper.irl con {email}, y usarlo para restablecer tu contraseña si la olvidas.',
  'This page needs JavaScript to confirm your email.': 'Esta página necesita JavaScript para confirmar tu correo.',
  'Your email is confirmed': 'Tu correo está confirmado',
  'Your email isn’t confirmed': 'Tu correo no se confirmó',
  'News by email': 'Novedades por correo',
  'Stop emails with news about paper.irl.': 'Deja de recibir correos con novedades de paper.irl.',
  'This link doesn’t work': 'Este enlace no funciona',
  'Part of it may be missing, or the account it was for is gone. To stop emails with news about paper.irl, use the link in the newest one.':
    'Puede que le falte una parte, o que la cuenta ya no exista. Para dejar de recibir novedades de paper.irl, usa el enlace del correo más reciente.',
  'Part of it may be missing, or the account it was for is gone. To stop emails with news about paper.irl, use the link in the newest one, or email {contact}.':
    'Puede que le falte una parte, o que la cuenta ya no exista. Para dejar de recibir novedades de paper.irl, usa el enlace del correo más reciente o escribe a {contact}.',
  'You won’t get news by email any more': 'Ya no recibirás novedades por correo',
  'Emails you ask for, like a link to reset your password, still come.': 'Los correos que pidas, como un enlace para restablecer tu contraseña, seguirán llegando.',
  'Get news again': 'Volver a recibir novedades',
  'You’ll get news by email again': 'Volverás a recibir novedades por correo',
  'Such as when there is a new version of paper.irl.': 'Por ejemplo, cuando haya una versión nueva de paper.irl.',
  'Stop news by email?': '¿Dejar de recibir novedades por correo?',
  'You won’t hear about new versions of paper.irl and other news any more.': 'Ya no te contaremos cuándo hay versiones nuevas de paper.irl ni otras novedades.',

  // Invitations (invite.ts).
  '{name} wants you on Team {team}': '{name} te quiere en el equipo {team}',
  'Join {name} on paper.irl, the game where you color in the real world by moving around it. You both get {xp} XP.':
    'Juega con {name} en paper.irl, el juego donde coloreas el mundo real moviéndote por él. Los dos ganan {xp} XP.',
  'Join me on Team {team}: a map with a loop filling in with its color.': 'Únete al equipo {team}: un mapa con un circuito que se rellena de su color.',
  'Level {level} · holds {n} {n|pixel|pixels}': 'Nivel {level} · tiene {n} {n|píxel|píxeles}',
  'Color in the real world: walk, run, or ride to draw, and close a loop to fill it in.':
    'Colorea el mundo real: dibuja a pie, corriendo o sobre ruedas, y cierra un circuito para rellenarlo.',
  'Team {team} is in the lead right now. Help keep it that way.': 'El equipo {team} va en primer lugar. Ayuda a que siga así.',
  'Team {team} is 2nd right now, and could use your help.': 'El equipo {team} va en segundo lugar, y le vendría bien tu ayuda.',
  'Team {team} is 3rd right now, and could use your help.': 'El equipo {team} va en tercer lugar, y le vendría bien tu ayuda.',
  'Team {team} is last right now, and could use your help.': 'El equipo {team} va en último lugar, y le vendría bien tu ayuda.',
  'Open this on your iPhone': 'Ábrelo en tu iPhone',
  'Point its camera at the code.': 'Apunta la cámara al código.',
  'See it on the App Store': 'Ver en el App Store',
  'Free, for iPhone': 'Gratis, para iPhone',
  'How to join {name}': 'Cómo jugar con {name}',
  '<b>Get the app</b> and open it.': '<b>Descarga la app</b> y ábrela.',
  'Right at the start, tap <b>Invited by a friend?</b> and enter this username:': 'Al empezar, toca <b>¿Alguien te invitó?</b> y escribe este nombre de usuario:',
  '<b>Get the app</b> with the button on this page, and open it. The button also copies your invitation.':
    '<b>Descarga la app</b> con el botón de esta página y ábrela. El botón también copia tu invitación.',
  'Right at the start, tap <b>Invited by a friend?</b> If your iPhone asks whether the app may paste, allow it. If the name isn’t filled in by itself, enter it:':
    'Al empezar, toca <b>¿Alguien te invitó?</b> Si tu iPhone pregunta si la app puede pegar, acéptalo. Si el nombre no aparece solo, escríbelo:',
  Copy: 'Copiar',
  Copied: 'Copiado',
  '<b>Start drawing.</b> You’re on Team {team} together, and once you’ve drawn {n} pixels, you both get {xp} XP.':
    '<b>Empieza a dibujar.</b> Están en el mismo equipo, el {team}, y cuando hayas dibujado {n} píxeles, los dos ganan {xp} XP.',
  'See the live map': 'Ver el mapa en vivo',
} as const satisfies Catalog;
