import { SHARED_ES } from '../../shared/es';
import type { Catalog } from '../../shared/i18n';

/**
 * The app and the website in Spanish: each text by its English (how that works: shared/i18n.ts).
 *
 * It is the Spanish of the Americas, saying "tú". It never takes the player for a man or a woman (not
 * "bienvenido" but "te damos la bienvenida"), and what someone drew is "un dibujo" or "un recorrido",
 * never "un paseo". Some words stay the same everywhere: a loop is "un circuito", a trail "un rastro",
 * a streak "una racha", a leaderboard "una clasificación".
 */
export const ES = {
  ...SHARED_ES,

  // Words used all over.
  Close: 'Cerrar',
  Cancel: 'Cancelar',
  'Try again': 'Reintentar',
  'Loading…': 'Cargando…',
  'Not now': 'Ahora no',
  Dismiss: 'Cerrar',
  'Make this panel bigger': 'Ampliar este panel',
  'Make this panel smaller': 'Reducir este panel',
  '{n} {n|loop|loops}': '{n} {n|circuito|circuitos}',
  '{n} {n|second|seconds}': '{n} {n|segundo|segundos}',
  '{n} {n|minute|minutes}': '{n} {n|minuto|minutos}',
  '{n} {n|hour|hours}': '{n} {n|hora|horas}',

  // The top bar, and the buttons on the map.
  Leaderboard: 'Clasificación',
  'Your profile': 'Tu perfil',
  Settings: 'Configuración',
  'Back to your profile': 'Volver a tu perfil',
  'Log in': 'Iniciar sesión',
  'Sign in': 'Iniciar sesión',
  'Sign in to keep your account': 'Inicia sesión para conservar tu cuenta',
  'Set a password to play on your other devices': 'Crea una contraseña para jugar en tus otros dispositivos',
  'Pixels you hold': 'Píxeles que tienes',
  '1 pixel ≈ {m} m': '1 píxel ≈ {m} m',
  'location ±{m} m': 'ubicación ±{m} m',
  'Your location is approximate. Phones with GPS are more precise.': 'Tu ubicación es aproximada. Los teléfonos con GPS son más precisos.',
  'Refresh your location': 'Actualizar tu ubicación',
  'Go to where you are': 'Ir a donde estás',
  'Who made the map': 'Quién hizo el mapa',
  Map: 'Mapa',

  // The time-lapse.
  'Time-lapse': 'Cámara rápida',
  'Time-lapse of this area': 'Esta zona en cámara rápida',
  Play: 'Reproducir',
  Pause: 'Pausar',
  'Time-lapse position': 'Momento de la cámara rápida',
  'Close time-lapse': 'Cerrar la cámara rápida',
  'Replay position': 'Momento de la repetición',
  'Close replay': 'Cerrar la repetición',
  '{n} / {total} edits': '{n} / {total} cambios',
  'Nothing has been drawn here yet.': 'Aquí todavía no hay nada dibujado.',

  // Someone new: the first screen, and the one with their team.
  'Color the real world': 'Colorea el mundo real',
  'Walk, run or ride. Everywhere you go turns your team’s color, and loops fill in.':
    'Camina, corre o pedalea. Por donde pases quedará del color de tu equipo, y los circuitos se rellenan.',
  'I have an account': 'Ya tengo cuenta',
  'By playing, you agree to the <terms>Terms of use</terms> and <privacy>Privacy policy</privacy>.':
    'Al jugar, aceptas los <terms>Términos de uso</terms> y la <privacy>Política de privacidad</privacy>.',
  'Get moving and leave a red line. Come back to it, and everything inside turns red.':
    'Ponte en marcha y deja una línea roja. Regresa a ella y todo lo de dentro se pinta de rojo.',
  'Get moving and leave a blue line. Come back to it, and everything inside turns blue.':
    'Ponte en marcha y deja una línea azul. Regresa a ella y todo lo de dentro se pinta de azul.',
  'Get moving and leave a green line. Come back to it, and everything inside turns green.':
    'Ponte en marcha y deja una línea verde. Regresa a ella y todo lo de dentro se pinta de verde.',
  'Get moving and leave a yellow line. Come back to it, and everything inside turns yellow.':
    'Ponte en marcha y deja una línea amarilla. Regresa a ella y todo lo de dentro se pinta de amarillo.',
  'Watch where you’re going, not your phone. In a car, let a passenger hold it.':
    'Mira por dónde vas, no el teléfono. En un vehículo, que lo lleve alguien que no conduzca.',

  // …what they are told while they draw their first loop,
  'Now get moving! You leave a red line behind you.': '¡Ahora ponte en marcha! Vas dejando una línea roja.',
  'Now get moving! You leave a blue line behind you.': '¡Ahora ponte en marcha! Vas dejando una línea azul.',
  'Now get moving! You leave a green line behind you.': '¡Ahora ponte en marcha! Vas dejando una línea verde.',
  'Now get moving! You leave a yellow line behind you.': '¡Ahora ponte en marcha! Vas dejando una línea amarilla.',
  'You can lock your phone: it keeps drawing.': 'Puedes bloquear el teléfono: sigue dibujando.',
  'Keep Paper.irl open, with the screen on.': 'Deja Paper.irl abierta y la pantalla encendida.',
  'Nice line! Now get back to where you started, and everything inside turns red.':
    '¡Buena línea! Ahora vuelve a donde empezaste y todo lo de dentro se pinta de rojo.',
  'Nice line! Now get back to where you started, and everything inside turns blue.':
    '¡Buena línea! Ahora vuelve a donde empezaste y todo lo de dentro se pinta de azul.',
  'Nice line! Now get back to where you started, and everything inside turns green.':
    '¡Buena línea! Ahora vuelve a donde empezaste y todo lo de dentro se pinta de verde.',
  'Nice line! Now get back to where you started, and everything inside turns yellow.':
    '¡Buena línea! Ahora vuelve a donde empezaste y todo lo de dentro se pinta de amarillo.',

  // …a reminder if they are at home,
  'Not out right now?': '¿No puedes salir ahora?',
  'A pixel is about 15 meters wide, so there’s nothing to color from the couch. <b>Get a reminder for your first loop:</b>':
    'Un píxel mide unos 15 metros, así que desde el sofá no hay nada que colorear. <b>Recibe un recordatorio para tu primer circuito:</b>',
  'In an hour': 'En una hora',
  'This evening': 'Esta tarde',
  Tomorrow: 'Mañana',
  'Tomorrow morning': 'Mañana temprano',
  'Tomorrow at noon': 'Mañana al mediodía',
  'Tomorrow evening': 'Mañana por la tarde',
  'I’m heading out now': 'Salgo ahora',
  'See you later! Your reminder comes at {time}.': '¡Hasta luego! Recibirás tu recordatorio hoy ({time}).',
  'See you tomorrow! Your reminder comes at {time}.': '¡Hasta mañana! Recibirás tu recordatorio mañana ({time}).',
  'Time for your first loop': 'Es hora de tu primer circuito',
  'Go around a block, and everything inside turns your team’s color.': 'Da una vuelta a la manzana y todo lo de dentro quedará del color de tu equipo.',

  // …and after it, signing in to keep it.
  'Keep your {n} pixels': 'Conserva tus {n} píxeles',
  'Keep your account': 'Conserva tu cuenta',
  'You’re playing as <b>{name}</b>. Sign in so your land is still yours if you lose your phone.':
    'Juegas como <b>{name}</b>. Inicia sesión para que tu territorio siga siendo tuyo si pierdes el teléfono.',
  'Use a username': 'Usar un nombre de usuario',
  Later: 'Más tarde',
  'You’ve played before': 'Ya jugaste antes',
  'Your {provider} account opens <b>{name}</b> on Team {team}. Go back to it, and what you drew here comes along, in its team’s color.':
    'Tu cuenta de {provider} abre <b>{name}</b>, del equipo {team}. Si vuelves a esa cuenta, lo que dibujaste aquí irá contigo, con el color de su equipo.',
  'Go back to {name}': 'Volver a {name}',
  'You’re {name} again. What you drew came along.': 'Vuelves a ser {name}. Lo que dibujaste vino contigo.',
  'What you’ve drawn here comes along, in the color of that account’s team.': 'Lo que dibujaste aquí irá contigo, con el color del equipo de esa cuenta.',
  'Pick a username and password': 'Elige un nombre de usuario y una contraseña',
  'With them you can log in on any phone and get back to your land.': 'Con ellos podrás iniciar sesión en cualquier teléfono y volver a tu territorio.',
  'Your land is safe': 'Tu territorio está a salvo',
  'Now pick the name other players see on the leaderboards, or keep this one.': 'Ahora elige el nombre que verán los demás en las clasificaciones, o quédate con este.',
  'Save my account': 'Guardar mi cuenta',
  'Keep {name}': 'Quedarme con {name}',
  'Saved! You can log in on any phone now.': '¡Listo! Ya puedes iniciar sesión en cualquier teléfono.',

  // The drawing bar, and the cards above it.
  'Start drawing': 'Dibujar',
  Stop: 'Detener',
  '<b>Drawing</b> · Team {team}': '<b>Dibujando</b> · {team}',
  '{n}-day streak': 'Racha de {n} {n|día|días}',
  '{n}-day streak. Draw today to keep it going': 'Racha de {n} {n|día|días}. Dibuja hoy para no perderla',
  '<b>Put your phone away</b> if you like: Paper.irl keeps drawing with the screen locked, until you tap Stop.':
    '<b>Guarda el teléfono</b> si quieres: Paper.irl sigue dibujando con la pantalla bloqueada hasta que toques Detener.',
  '<b>Keep Paper.irl open</b> with the screen on. Drawing pauses if you switch apps or lock your phone.':
    '<b>Deja Paper.irl abierta</b> y la pantalla encendida. El dibujo se pausa si cambias de app o bloqueas el teléfono.',
  '<b>Drawing paused</b> for {time} while Paper.irl was in the background. Keep it open to draw your whole route.':
    '<b>El dibujo se pausó</b> durante {time} mientras Paper.irl estaba en segundo plano. Déjala abierta para dibujar todo tu recorrido.',
  '<b>Drawing stopped</b> {time} ago{sofar}. Carry on with this trip?': '<b>El dibujo se detuvo</b> hace {time}{sofar}. ¿Continúas con este recorrido?',
  '<b>Drawing stopped</b> when Paper.irl closed {time} ago{sofar}. Carry on with this trip?':
    '<b>El dibujo se detuvo</b> al cerrarse Paper.irl hace {time}{sofar}. ¿Continúas con este recorrido?',
  '{what} so far': '{what} hasta ahora',
  Resume: 'Continuar',
  'You drew {pixels}': 'Dibujaste {pixels}',
  'You’re #{rank} in your neighborhood': 'Estás en el puesto #{rank} de tu barrio',
  'You’re #{rank} around here': 'Estás en el puesto #{rank} por aquí',
  Share: 'Compartir',
  'Couldn’t open the share sheet. Try again.': 'No se pudo abrir el menú para compartir. Inténtalo de nuevo.',
  'My drawing on Paper.irl': 'Mi dibujo en Paper.irl',
  'of the real world, colored in for Team {team}': 'del mundo real, coloreados para el equipo {team}',
  '<b>Get a notification</b> when another team takes your land?': '<b>¿Quieres un aviso</b> cuando otro equipo te quite territorio?',
  '<b>Drawing stopped by itself.</b> Get a notification if that happens again?': '<b>El dibujo se detuvo solo.</b> ¿Quieres un aviso si vuelve a pasar?',
  '<b>{n} days in a row!</b> Get a reminder in the evening if you haven’t drawn yet?':
    '<b>¡{n} días seguidos!</b> ¿Quieres un recordatorio al final del día si aún no has dibujado?',
  '<b>Play with a friend?</b> Invite one, and you both get {xp} XP.': '<b>¿Invitas a alguien?</b> Los dos ganan {xp} XP.',
  'Turn on': 'Activar',
  Invite: 'Invitar',
  'The reminder is on.': 'El recordatorio está activado.',
  'Notifications are on.': 'Las notificaciones están activadas.',
  '<b>{what}</b> around here, {time} ago.': '<b>{what}</b> por aquí hace {time}.',
  'Show me': 'Ver dónde',

  // Short messages while drawing.
  'Stopped drawing.': 'Dejaste de dibujar.',
  'Stopped drawing. You drew {what}.': 'Dejaste de dibujar. Dibujaste {what}.',
  'Loop closed! {pixels} filled in.': '¡Circuito cerrado! Relleno: {pixels}.',
  'Loop closed. Everything inside was already your team’s.': 'Circuito cerrado. Todo lo de dentro ya era de tu equipo.',
  'Big loop closed! Filling in about {pixels}…': '¡Circuito enorme cerrado! Rellenando unos {pixels}…',
  'Your big loop is filled in: {pixels}!': '¡Tu circuito enorme ya está relleno: {pixels}!',
  'Your big loop is filled in. Everything inside was already your team’s.': 'Tu circuito enorme ya está relleno. Todo lo de dentro ya era de tu equipo.',
  'Drawing in where you went while Paper.irl was in the background.': 'Dibujando por donde fuiste mientras Paper.irl estaba en segundo plano.',
  'While Paper.irl was in the background: {what}.': 'Mientras Paper.irl estaba en segundo plano: {what}.',
  'Drawing in the rest.': 'Dibujando el resto.',
  'Back online. Drawing the path you took while offline.': 'Volvió la conexión. Dibujando el recorrido que hiciste sin ella.',
  'Drawing stopped: you hadn’t moved for an hour while Paper.irl was in the background.':
    'El dibujo se detuvo: llevabas una hora sin moverte con Paper.irl en segundo plano.',
  'Drawing stopped after 10 hours in the background.': 'El dibujo se detuvo tras 10 horas en segundo plano.',
  'Drawing stopped while Paper.irl was in the background.': 'El dibujo se detuvo mientras Paper.irl estaba en segundo plano.',
  'Drawing stopped: Paper.irl can no longer use your location.': 'El dibujo se detuvo: Paper.irl ya no puede usar tu ubicación.',

  // The phone's notification when that happens (trip.ts).
  'Drawing stopped': 'El dibujo se detuvo',
  'You haven’t moved for an hour. Open Paper.irl to start again.': 'Llevas una hora sin moverte. Abre Paper.irl para volver a dibujar.',
  'It was on for 10 hours. Open Paper.irl to start again.': 'Llevaba 10 horas activo. Abre Paper.irl para volver a dibujar.',
  'There was no signal for too long. Open Paper.irl to start again.': 'No hubo señal durante demasiado tiempo. Abre Paper.irl para volver a dibujar.',
  'Paper.irl can’t use your location any more. Open it to see how to allow it again.':
    'Paper.irl ya no puede usar tu ubicación. Ábrela para ver cómo permitirlo de nuevo.',
  'Paper.irl was closed. Open it to keep drawing.': 'Paper.irl se cerró. Ábrela para seguir dibujando.',

  // The lock screen while drawing (trip.ts).
  'Drawing · Team {team}': 'Dibujando · {team}',
  Pixels: 'Píxeles',

  // Tapping the map.
  'Team {team} (your team)': 'Equipo {team} (tu equipo)',
  'Not drawn yet. Go here while drawing to make it yours.': 'Sin dibujar todavía. Pasa por aquí dibujando y será tuyo.',
  'Not drawn yet. Tap Start drawing and go there to color it.': 'Sin dibujar todavía. Toca Dibujar y ve hasta ahí para colorearlo.',
  'Not drawn yet. Get the app to draw it by going there.': 'Sin dibujar todavía. Descarga la app y ve hasta ahí para dibujarlo.',

  // Location and connection.
  'Location is off. Tap to turn it on': 'La ubicación está desactivada. Toca para activarla',
  'Can’t find your location. Tap for help': 'No encontramos tu ubicación. Toca para ver la ayuda',
  'Your location is too rough to draw. Tap for help': 'Tu ubicación es demasiado imprecisa para dibujar. Toca para ver la ayuda',
  'No connection. Keep going: your route is saved and drawn in when you’re back online':
    'Sin conexión. Sigue adelante: tu recorrido se guarda y se dibuja cuando vuelva',
  'Connecting…': 'Conectando…',
  'Finding your location…': 'Buscando tu ubicación…',
  'Still finding your location…': 'Todavía buscando tu ubicación…',
  'Back to you': 'Volver a donde estás',
  'Couldn’t get a fresh location yet. Try again in a moment (it is quicker outdoors).':
    'Todavía no encontramos tu ubicación actual. Inténtalo de nuevo en un momento (al aire libre es más rápido).',
  'Location is unavailable on this device.': 'La ubicación no está disponible en este dispositivo.',
  'Location updated.': 'Ubicación actualizada.',
  'Location is on. Drawing where you go.': 'La ubicación está activada. Dibujando por donde vas.',
  'Location is on. Tap Start drawing to draw where you go.': 'La ubicación está activada. Toca Dibujar para dibujar por donde vayas.',
  'Reconnecting… try again in a moment.': 'Reconectando… Inténtalo de nuevo en un momento.',
  'No answer from the server. Try again.': 'El servidor no responde. Inténtalo de nuevo.',
  'Can’t reach Paper.irl. Check your internet connection and try again.':
    'No se puede conectar con Paper.irl. Revisa tu conexión a internet e inténtalo de nuevo.',
  'Request failed ({status})': 'La solicitud falló ({status})',
  'Connecting to the Paper.irl server…': 'Conectando con el servidor de Paper.irl…',
  'Check that you’re online. Trying again…': 'Revisa tu conexión. Reintentando…',
  'This version of Paper.irl is out of date.': 'Esta versión de Paper.irl ya es antigua.',
  'Update it from the App Store to keep playing. Your account and everything you’ve drawn stay as they are.':
    'Actualízala en el App Store para seguir jugando. Tu cuenta y todo lo que dibujaste quedan igual.',
  'Open the App Store': 'Abrir el App Store',
  'The map can’t be shown right now. Close Paper.irl and open it again.': 'No se puede mostrar el mapa en este momento. Cierra Paper.irl y vuelve a abrirla.',
  'This browser can’t show the map. Try another one, or a newer version of it.':
    'Este navegador no puede mostrar el mapa. Prueba con otro, o con una versión más nueva.',
  'Something went wrong. Your pixels are safe.': 'Algo salió mal. Tus píxeles están a salvo.',
  Reload: 'Volver a cargar',

  // Location help.
  'Turn on location': 'Activa la ubicación',
  'Can’t find your location': 'No encontramos tu ubicación',
  'Paper.irl draws where you go, so it needs your location while it is open. It is only used to color the map: nobody can see which pixels are yours.':
    'Paper.irl dibuja por donde vas, así que necesita tu ubicación mientras está abierta. Solo se usa para colorear el mapa: nadie puede ver qué píxeles son tuyos.',
  'Your device couldn’t tell where you are. Location may be off for the whole device, or the signal is weak (it is quicker outdoors).':
    'Tu dispositivo no pudo saber dónde estás. Puede que la ubicación esté desactivada en todo el dispositivo, o que la señal sea débil (al aire libre es más rápido).',
  'Open the <b>{settings}</b> app, then <b>Privacy & Security</b> → <b>Location Services</b>, and make sure it is on.':
    'Abre la app <b>{settings}</b>, luego <b>Privacidad y seguridad</b> → <b>Localización</b>, y comprueba que esté activada.',
  'Then <open>open Paper.irl’s settings</open> → <b>Location</b>: choose <b>{whileUsing}</b>, and turn on <b>{precise}</b> (the map needs to know which street you are on).':
    'Después <open>abre los ajustes de Paper.irl</open> → <b>Ubicación</b>: elige <b>{whileUsing}</b> y activa <b>{precise}</b> (el mapa necesita saber en qué calle estás).',
  'Come back here and tap <b>Try again</b>.': 'Vuelve aquí y toca <b>Reintentar</b>.',
  'Your location is too rough': 'Tu ubicación es muy imprecisa',
  'Your iPhone only tells Paper.irl roughly where you are. The map can’t know which street you’re on, so nothing is drawn.':
    'Tu iPhone solo le dice a Paper.irl más o menos dónde estás. El mapa no puede saber en qué calle, así que no se dibuja nada.',
  '<open>Open Paper.irl’s settings</open> → <b>Location</b>, and turn on <b>{precise}</b>.':
    '<open>Abre los ajustes de Paper.irl</open> → <b>Ubicación</b> y activa <b>{precise}</b>.',
  'Is it on already? Then go outside: your iPhone finds you better there.': '¿Ya está activada? Entonces sal al aire libre: ahí tu iPhone te ubica mejor.',
  'Still too rough. Check the steps above, then try again.': 'Sigue siendo demasiado imprecisa. Revisa los pasos de arriba e inténtalo de nuevo.',
  'Looking for you…': 'Buscándote…',
  'Still off. Check the steps above, then try again. Closing Paper.irl and opening it again can help too.':
    'Sigue sin funcionar. Revisa los pasos de arriba e inténtalo de nuevo. También puede ayudar cerrar Paper.irl y volver a abrirla.',

  // The leaderboards.
  Area: 'Zona',
  Local: 'Barrio',
  City: 'Ciudad',
  Country: 'País',
  World: 'Mundo',
  'Time frame': 'Período',
  Day: 'Día',
  Week: 'Semana',
  Month: 'Mes',
  Year: 'Año',
  'All time': 'Total',
  today: 'hoy',
  'this week': 'esta semana',
  'this month': 'este mes',
  'this year': 'este año',
  neighborhood: 'barrio',
  city: 'ciudad',
  country: 'país',
  You: 'Tú',
  'Lvl {n}': 'Nv. {n}',
  'Couldn’t load this leaderboard.': 'No se pudo cargar esta clasificación.',
  'Finding your {word}…': 'Buscando tu {word}…',
  'Looking up your {word} on OpenStreetMap…': 'Buscando tu {word} en OpenStreetMap…',
  'Couldn’t reach OpenStreetMap to find your {word}. Trying again shortly.':
    'No se pudo consultar OpenStreetMap para encontrar tu {word}. Lo intentaremos de nuevo enseguida.',
  'City leaderboards are turned off on this server.': 'Las clasificaciones por ciudad están desactivadas en este servidor.',
  'Country leaderboards are turned off on this server.': 'Las clasificaciones por país están desactivadas en este servidor.',
  'OpenStreetMap has no neighborhood or town boundary here.': 'OpenStreetMap no tiene aquí ningún barrio ni localidad.',
  'OpenStreetMap has no city here.': 'OpenStreetMap no tiene aquí ninguna ciudad.',
  'OpenStreetMap has no country here.': 'OpenStreetMap no tiene aquí ningún país.',
  'Show on map': 'Ver en el mapa',
  'Back to your {word}': 'Volver a tu {word}',
  'Pixels each player holds right now: ones they drew that no other team has drawn over since.':
    'Los píxeles que cada jugador tiene ahora mismo: los que dibujó y ningún otro equipo le ha quitado.',
  'Pixels each player still holds that they drew {when}.': 'Los píxeles que cada jugador dibujó {when} y todavía tiene.',
  'No pixels here yet. Be the first.': 'Aquí todavía no hay píxeles. ¿Empiezas tú?',
  'Nobody has drawn here {when}. Be the first.': 'Nadie ha dibujado aquí {when}. ¿Empiezas tú?',
  'Blocked player': 'Cuenta bloqueada',
  '{n} {n|player|players} on Paper.irl': '{n} {n|jugador|jugadores} en Paper.irl',
  '{n} {n|player|players} drew {when}': '{n} {n|jugador dibujó|jugadores dibujaron} {when}',
  '{n} {n|player|players} drew here': '{n} {n|jugador dibujó|jugadores dibujaron} aquí',
  '{n} {n|player|players} drew here {when}': '{n} {n|jugador dibujó|jugadores dibujaron} aquí {when}',
  'Tap any {word} on the map to see its leaderboard.': 'Toca cualquier {word} en el mapa para ver su clasificación.',
  'Each is colored by the team with the most pixels there.': 'El color es el del equipo con más píxeles ahí.',
  'The app also has leaderboards for cities and neighborhoods.': 'La app también tiene clasificaciones de ciudades y barrios.',
  'Zoom in to see neighborhood borders.': 'Acércate para ver los límites de los barrios.',
  'Zoom in to see city borders.': 'Acércate para ver los límites de las ciudades.',
  'Loading the neighborhoods here… The first look at a new place can take a minute or two.':
    'Cargando los barrios de aquí… La primera vez que se mira un lugar puede tardar uno o dos minutos.',
  'Some neighborhoods here couldn’t be loaded yet: the free map server is busy. Trying again soon.':
    'Algunos barrios de aquí todavía no se pudieron cargar: el servidor gratuito de mapas está ocupado. Lo intentaremos de nuevo pronto.',
  'Couldn’t load the country borders.': 'No se pudieron cargar las fronteras de los países.',

  // Profiles.
  Player: 'Perfil',
  'How to play': 'Cómo se juega',
  'Pixels held': 'Píxeles actuales',
  'Not ranked yet': 'Todavía sin puesto',
  '#{rank} of {n}': '#{rank} de {n}',
  'Traveled while drawing': 'Recorridos dibujando',
  '{n} {n|pixel|pixels} drawn': '{n} {n|píxel dibujado|píxeles dibujados}',
  'Nobody can see which pixels are yours: the map only shows each pixel’s team. Leaderboards list how many you hold.':
    'Nadie puede ver qué píxeles son tuyos: el mapa solo muestra el equipo de cada píxel. Las clasificaciones dicen cuántos tienes.',
  'Privacy policy': 'Política de privacidad',
  'Terms of use': 'Términos de uso',
  Help: 'Ayuda',

  // Levels, achievements and streaks.
  'Earn XP with achievements, and by inviting friends': 'Gana XP con los logros y al invitar a otras personas',
  'XP toward the next level': 'XP para el próximo nivel',
  '{xp} XP to level {n}.': 'Faltan {xp} XP para el nivel {n}.',
  'Top level. Well done!': 'Nivel máximo. ¡Qué bien!',
  'No streak right now': 'Sin racha por ahora',
  Streak: 'Racha',
  '<b>{n}</b> {n|day|days}': '<b>{n}</b> {n|día|días}',
  'Done for today. Draw tomorrow to make it {n}.': 'Listo por hoy. Dibuja mañana para llegar a {n}.',
  'Draw today to make it {n}. It ends at midnight.': 'Dibuja hoy para llegar a {n}. Termina a medianoche.',
  'Draw something every day to build one.': 'Dibuja algo cada día para empezar una.',
  longest: 'la más larga',
  Achievements: 'Logros',
  '{got} of {total}': '{got} de {total}',
  '{got} of {total} earned': '{got} de {total} conseguidos',
  'All {n} earned.': 'Los {n} conseguidos.',
  'Earned: {names}': 'Conseguidos: {names}',
  'Level {n}!': '¡Nivel {n}!',
  '{n} days in a row!': '¡{n} días seguidos!',
  'Keep drawing to reach the next one.': 'Sigue dibujando para llegar al próximo.',
  'Draw tomorrow to make it {n}.': 'Dibuja mañana para llegar a {n}.',
  'Achievement: {name}': 'Logro: {name}',
  '{n} achievements': '{n} logros',
  'You and {friend} each get {xp} XP!': '¡{friend} y tú ganan {xp} XP cada uno!',
  'You get {xp} XP!': '¡Ganas {xp} XP!',
  'You and {friend} each get {xp} XP for playing together.': '{friend} y tú ganan {xp} XP cada uno por jugar juntos.',
  'You get {xp} XP for playing together.': 'Ganas {xp} XP por jugar en compañía.',
  'For playing together.': 'Por jugar en compañía.',

  // Friends.
  Friends: 'Amigos',
  'Add friends and see who holds the most pixels.': 'Agrega amigos y mira quién tiene más píxeles.',
  '{n} {n|friend|friends}': '{n} {n|amistad|amigos}',
  '{n} {n|friend request|friend requests}': '{n} {n|solicitud|solicitudes} de amistad',
  'Your profile: {n} {n|friend request|friend requests}': 'Tu perfil: {n} {n|solicitud|solicitudes} de amistad',
  'Friend requests': 'Solicitudes de amistad',
  '{name} wants to be your friend.': '{name} quiere agregarte a sus amigos.',
  '{name} accepted your friend request!': '¡{name} aceptó tu solicitud de amistad!',
  Accept: 'Aceptar',
  Decline: 'Rechazar',
  'Accept {name}': 'Aceptar a {name}',
  'Decline {name}': 'Rechazar a {name}',
  'Add a friend': 'Agrega a alguien',
  'Add friend': 'Agregar a amigos',
  'Add friends': 'Agregar amigos',
  'Send request': 'Enviar',
  'Or tap a player on a leaderboard, then “Add friend”.': 'O toca a alguien en una clasificación y luego “Agregar a amigos”.',
  'Friend request sent to {name}.': 'Solicitud de amistad enviada a {name}.',
  'You and {name} are friends now!': '¡{name} ya está entre tus amigos!',
  'Friends from your contacts': 'Amigos de tus contactos',
  'See who in your contacts plays, and let people who have your email find you. Only scrambled emails are sent to check, and none of them are kept.':
    'Mira quién juega entre tus contactos y deja que te encuentre quien tenga tu correo. Solo se envían códigos hechos a partir de los correos para comparar, y no se guarda ninguno.',
  'People who have your email in their contacts can find you too.': 'Quien tenga tu correo en sus contactos también puede encontrarte.',
  'Your iPhone doesn’t let Paper.irl see your contacts. <open>Open its settings</open> and turn on <b>Contacts</b>.':
    'Tu iPhone no deja que Paper.irl vea tus contactos. <open>Abre sus ajustes</open> y activa <b>Contactos</b>.',
  'Look in my contacts': 'Buscar en mis contactos',
  'Looking in your contacts…': 'Buscando en tus contactos…',
  'Nobody new right now. Your contacts show up here once they turn this on too.': 'Por ahora no hay nadie más. Tus contactos aparecerán aquí cuando también activen esta opción.',
  'Couldn’t check your contacts. Check your connection and try again.': 'No se pudieron revisar tus contactos. Revisa tu conexión e inténtalo de nuevo.',
  'Paper.irl only sees the contacts you picked. <open>Pick more in its settings</open>.': 'Paper.irl solo ve los contactos que elegiste. <open>Elige más en sus ajustes</open>.',
  'Your account has no email that your friends would know, so they can’t find you yet. Add yours in Settings.':
    'Tu cuenta no tiene un correo que tus amigos conozcan, así que todavía no pueden encontrarte. Agrega el tuyo en Configuración.',
  'Send {name} a friend request': 'Enviar una solicitud de amistad a {name}',
  'Get a notification when someone wants to be your friend?': '¿Quieres una notificación cuando alguien te envíe una solicitud de amistad?',
  'Your friends': 'Tus amigos',
  'See the friends leaderboard': 'Ver la clasificación de amigos',
  'None yet. Once you have some, a leaderboard shows who holds the most pixels.':
    'Todavía no hay nadie. Cuando agregues a alguien, una clasificación mostrará quién tiene más píxeles.',
  'Requests you sent': 'Solicitudes que enviaste',
  'Cancel request': 'Cancelar solicitud',
  'Cancel your request to {name}': 'Cancelar tu solicitud a {name}',
  'You sent a friend request.': 'Enviaste una solicitud de amistad.',
  'You’re friends.': 'Está entre tus amigos.',
  'Remove friend': 'Quitar de amigos',
  'Remove {name} from your friends?': '¿Quitar a {name} de tus amigos?',
  'Here you see who’s ahead: you or your friends. Add one to start.': 'Aquí verás quién va ganando: tú o tus amigos. Agrega a alguien para empezar.',
  'Back to the leaderboard': 'Volver a la clasificación',
  'Invite someone new': 'Invita a alguien al juego',
  'They pick your team or a different one, and you both get {xp} XP once they’ve drawn {n} pixels.':
    'La otra persona elige tu equipo u otro, y los dos ganan {xp} XP cuando haya dibujado {n} píxeles.',
  Joined: 'Ya juega',
  '{friend} invited you.': 'Te invitó {friend}.',
  'Draw {n} pixels, and you both get {xp} XP.': 'Dibuja {n} píxeles y los dos ganan {xp} XP.',
  'Invited by a friend?': '¿Alguien te invitó?',
  'Friend’s username': 'Su nombre de usuario',
  'Who invited you?': '¿Quién te invitó?',
  'Next, you pick their team or a different one. Once you’ve drawn {n} pixels, you both get {xp} XP.':
    'Después eliges su equipo u otro. Cuando hayas dibujado {n} píxeles, los dos ganan {xp} XP.',
  'Enter their username, then pick their team or a different one (you’re on Team {team} now).':
    'Escribe su nombre de usuario y luego elige su equipo u otro (ahora estás en el equipo {team}).',
  'You’re on {name}’s team now!': '¡Ya estás en el equipo de {name}!',
  'You’re on Team {team}, and {name} is on Team {other}.': 'Estás en el equipo {team}, y {name}, en el equipo {other}.',
  '{name} joined your team!': '¡{name} entró en tu equipo!',
  '{name} joined with your invitation, on Team {team}!': '¡{name} entró con tu invitación, en el equipo {team}!',
  'Come play Paper.irl with me': 'Juega conmigo en Paper.irl',
  'Come play Paper.irl with me! It’s the game where you color in the real world by moving around it. Start with my link, and we both get {xp} XP.':
    '¡Juega conmigo en Paper.irl! Es el juego donde coloreas el mundo real moviéndote por él. Empieza con mi enlace y los dos ganamos {xp} XP.',
  'Come play Paper.irl with me! It’s the game where you color in the real world by moving around it. At the start, tap “Invited by a friend?” and enter my username ({name}): we both get {xp} XP.':
    '¡Juega conmigo en Paper.irl! Es el juego donde coloreas el mundo real moviéndote por él. Al empezar, toca “¿Alguien te invitó?” y escribe mi nombre de usuario ({name}): los dos ganamos {xp} XP.',

  // Which team, for someone a friend has invited.
  'Which team do you want?': '¿Qué equipo prefieres?',
  'Whichever you pick, you both get {xp} XP once you’ve drawn {n} pixels.':
    'Elijas el que elijas, los dos ganan {xp} XP cuando hayas dibujado {n} píxeles.',
  'Same team as {friend}': 'El mismo que {friend}',
  'A different team': 'Otro equipo',
  'The smallest of the other three': 'El más pequeño de los otros tres',
  'You stay on Team {team}': 'Te quedas en el equipo {team}',

  // Your account.
  'Change username': 'Cambiar nombre de usuario',
  'New username': 'Nuevo nombre de usuario',
  '3–20 letters, numbers, dots, dashes or underscores. You can change it twice a day. Someone else can take your old one.':
    'De 3 a 20 letras (sin acentos ni ñ), números, puntos o guiones. Puedes cambiarlo dos veces al día. Alguien más puede quedarse con el anterior.',
  'The game’s owner gave you this username, so you can’t change it.': 'Quien administra el juego te puso este nombre de usuario, así que no puedes cambiarlo.',
  'Your username is now {name}.': 'Tu nombre de usuario ahora es {name}.',
  'Your username was changed to {name}.': 'Tu nombre de usuario cambió a {name}.',
  'The game’s owner changed your username to {name}.': 'Quien administra el juego cambió tu nombre de usuario a {name}.',
  Save: 'Guardar',
  'Saving…': 'Guardando…',
  'Logging in': 'Inicio de sesión',
  Email: 'Correo',
  'you@example.com': 'tu@ejemplo.com',
  Add: 'Agregar',
  Change: 'Cambiar',
  Remove: 'Quitar',
  'None yet. Add one to reset your password if you forget it, and to get news about the game.':
    'Todavía no hay. Agrega uno para poder restablecer tu contraseña si la olvidas, y para recibir novedades del juego.',
  'We sent a link to {email}. Open it to confirm your email.': 'Enviamos un enlace a {email}. Ábrelo para confirmar tu correo.',
  'Waiting for you to confirm <b>{email}</b>: open the link we sent there.': 'Falta que confirmes <b>{email}</b>: abre el enlace que enviamos ahí.',
  'Send again': 'Enviar de nuevo',
  'Cancelled.': 'Cancelado.',
  'Your email is removed.': 'Quitamos tu correo.',
  'Email confirmed: {email}': 'Correo confirmado: {email}',
  'Sending…': 'Enviando…',
  'Send confirmation link': 'Enviar enlace de confirmación',
  Connected: 'Conectado',
  Disconnect: 'Desconectar',
  'Not connected. Connect it to log in with {name} too.': 'Sin conectar. Conéctalo para iniciar sesión también con {name}.',
  '{name} is connected. You can log in with it from now on.': '{name} está conectado. Ya puedes iniciar sesión con tu cuenta de {name}.',
  '{name} is disconnected.': '{name} está desconectado.',
  Password: 'Contraseña',
  Set: 'Creada',
  None: 'Ninguna',
  'Set one': 'Crear una',
  'Set password': 'Crear contraseña',
  'Change password': 'Cambiar contraseña',
  'Current password': 'Contraseña actual',
  'New password': 'Contraseña nueva',
  'Password (6+ characters)': 'Contraseña (6 o más caracteres)',
  'Set a password so you can log in to this account on your other devices.':
    'Crea una contraseña para poder iniciar sesión en esta cuenta desde tus otros dispositivos.',
  'Password changed.': 'Contraseña cambiada.',
  'Password changed. Your other devices were logged out.': 'Contraseña cambiada. Se cerró la sesión en tus otros dispositivos.',
  'Password saved. You can now log in on your other devices.': 'Contraseña guardada. Ya puedes iniciar sesión en tus otros dispositivos.',
  'Password changed. You’re logged in as {name}.': 'Contraseña cambiada. Iniciaste sesión como {name}.',
  'You’re logged out.': 'Se cerró tu sesión.',
  'Sign in to keep this account': 'Inicia sesión para conservar esta cuenta',
  'Right now it’s only on this phone.': 'Por ahora solo está en este teléfono.',
  'Log out on this device': 'Cerrar sesión en este dispositivo',
  '<b>Log out of {name}?</b> It’s only on this phone, so there’s no way back into it after that. Sign in first to keep your land.':
    '<b>¿Cerrar la sesión de {name}?</b> Esta cuenta solo está en este teléfono, así que después no podrás volver a ella. Inicia sesión antes para conservar tu territorio.',
  'Log out anyway': 'Cerrar sesión de todos modos',
  'Delete account…': 'Eliminar cuenta…',
  '<b>Delete your account?</b> Your pixels come off the map, and your account, trips, achievements, email and sign-ins are erased for good. This can’t be undone.':
    '<b>¿Eliminar tu cuenta?</b> Tus píxeles desaparecen del mapa, y tu cuenta, tus recorridos, tus logros, tu correo y tus formas de iniciar sesión se borran para siempre. No se puede deshacer.',
  'Your password': 'Tu contraseña',
  'Your username': 'Tu nombre de usuario',
  'Type {name} to confirm': 'Escribe {name} para confirmar',
  'Deleting…': 'Eliminando…',
  'Delete my account': 'Eliminar mi cuenta',
  'Your account was deleted.': 'Se eliminó tu cuenta.',

  // How the game looks, and notifications.
  Display: 'Pantalla',
  Language: 'Idioma (Language)',
  'Same as your iPhone': 'El de tu iPhone',
  'Start drawing with Siri': 'Dibujar con Siri',
  'Set up': 'Configurar',
  'Say “{phrase}”.': 'Di “{phrase}”.',
  'Say “Start drawing in Paper.irl”. To say only “Start drawing”, tap Set up once.':
    'Di “Empieza a dibujar en Paper.irl”. Para decir solo “Dibujar”, toca Configurar una vez.',
  'That didn’t work. You can do it in the Shortcuts app: make a shortcut with Start drawing from Paper.irl, and name it what you want to say.':
    'No funcionó. Puedes hacerlo en la app Atajos: crea un atajo con Dibujar, de Paper.irl, y ponle de nombre lo que quieras decir.',
  'Color-blind mode': 'Modo para daltonismo',
  'Team colors that are easier to tell apart, and a shape for each team.': 'Colores de equipo más fáciles de distinguir y una figura para cada equipo.',
  'Color-blind mode is on.': 'El modo para daltonismo está activado.',
  'Hard to tell the teams’ colors apart?': '¿Te cuesta distinguir los colores de los equipos?',
  'Turn it off': 'Desactivarlo',
  'Turn on color-blind mode': 'Activa el modo para daltonismo',
  Notifications: 'Notificaciones',
  'Your land is taken': 'Te quitan territorio',
  'When another team takes some of your pixels: at most every few hours, and never at night.':
    'Cuando otro equipo te quita píxeles: como mucho cada varias horas, y nunca de noche.',
  'Your streak is about to end': 'Tu racha está por terminar',
  'A reminder in the evening if you haven’t drawn that day.': 'Un recordatorio al final del día si todavía no has dibujado.',
  'When someone wants to be your friend, or accepts your request. Never at night.':
    'Cuando alguien quiere agregarte a sus amigos o acepta tu solicitud. Nunca de noche.',
  'Drawing stops by itself': 'El dibujo se detiene solo',
  'If you haven’t moved for an hour with your phone locked, for example, or Paper.irl was closed while you were drawing.':
    'Por ejemplo, si llevas una hora sin moverte con el teléfono bloqueado, o si Paper.irl se cerró mientras dibujabas.',
  'A new account is made': 'Alguien crea una cuenta',
  'With their username, right away, day or night. Only you have this switch.': 'Con su nombre de usuario, al momento, de día o de noche. Solo tú tienes este interruptor.',
  'Your iPhone doesn’t let Paper.irl send notifications. <open>Open its settings</open>, tap <b>Notifications</b> and allow them.':
    'Tu iPhone no deja que Paper.irl envíe notificaciones. <open>Abre sus ajustes</open>, toca <b>Notificaciones</b> y permítelas.',
  'Couldn’t change your notifications. Check your connection and try again.': 'No se pudieron cambiar tus notificaciones. Revisa tu conexión e inténtalo de nuevo.',
  'Send a test notification': 'Enviar una notificación de prueba',
  'Lock your phone now: the test comes in about 5 seconds.': 'Bloquea el teléfono ahora: la prueba llega en unos 5 segundos.',
  'The test is sent.': 'Prueba enviada.',

  // Reporting and blocking.
  'Report…': 'Reportar…',
  Block: 'Bloquear',
  Unblock: 'Desbloquear',
  'You blocked this player: their name is hidden from you on this device.': 'Bloqueaste esta cuenta: no verás su nombre en este dispositivo.',
  'Blocking hides their name from you on this device, and they can’t send you friend requests. They are not told.':
    'Si bloqueas esta cuenta, dejarás de ver su nombre en este dispositivo y no podrá enviarte solicitudes de amistad. No se le avisa.',
  'Log in to report a player.': 'Inicia sesión para reportar una cuenta.',
  '<b>Report this player?</b> Tell us what’s wrong. Reports are private: the player isn’t told who sent one.':
    '<b>¿Reportar esta cuenta?</b> Cuéntanos qué pasa. Los reportes son privados: esa persona no sabrá quién lo envió.',
  Why: 'Motivo',
  'Offensive username': 'Nombre de usuario ofensivo',
  'Cheating (faking their location)': 'Trampa (ubicación falsa)',
  'Something else': 'Otra cosa',
  'Anything else we should know? (optional)': '¿Algo más que debamos saber? (opcional)',
  Note: 'Nota',
  'Send report': 'Enviar reporte',
  'Thanks. Your report was sent.': 'Gracias. Recibimos tu reporte.',
  'Thanks. Your report was sent. You can also block this player to hide their name from you.':
    'Gracias. Recibimos tu reporte. También puedes bloquear esta cuenta para no ver su nombre.',

  // Making an account, and logging in.
  'Create account': 'Crear cuenta',
  'Pick a username': 'Elige un nombre de usuario',
  'Reset your password': 'Restablece tu contraseña',
  'Look around first': 'Explorar primero',
  Username: 'Nombre de usuario',
  'Username or email': 'Nombre de usuario o correo',
  'Your username or email': 'Tu nombre de usuario o correo',
  'e.g. pixelwalker': 'p. ej., pixelviajero',
  'Forgot password?': '¿Olvidaste tu contraseña?',
  'At least 6 characters': 'Al menos 6 caracteres',
  '(optional)': '(opcional)',
  'For lost passwords and news': 'Recuperación y novedades',
  'Enter your username or your account’s email. If the account has a confirmed email, we’ll send it a link to set a new password.':
    'Escribe tu nombre de usuario o el correo de tu cuenta. Si la cuenta tiene un correo confirmado, enviaremos ahí un enlace para restablecer la contraseña.',
  'Check your email': 'Revisa tu correo',
  'If that account has a confirmed email, a link to set a new password is on its way. It works for an hour. Nothing there? Look in your spam folder.':
    'Si esa cuenta tiene un correo confirmado, ya va en camino un enlace para restablecer la contraseña. Funciona durante una hora. ¿No llega? Mira en la carpeta de spam.',
  'No email on your account? Add one in your profile’s settings on a device where you’re still logged in.':
    '¿Tu cuenta no tiene correo? Agrega uno en la configuración de tu perfil, en un dispositivo donde tu sesión siga abierta.',
  'No email on your account? Add one in your profile’s settings on a device where you’re still logged in, or sign in with Google or Apple if you connected them.':
    '¿Tu cuenta no tiene correo? Agrega uno en la configuración de tu perfil, en un dispositivo donde tu sesión siga abierta, o inicia sesión con Google o Apple si los conectaste.',
  'You’re signing in with {provider} for the first time. Other players see this name on the leaderboards, never your email.':
    'Es la primera vez que inicias sesión con {provider}. Los demás jugadores ven este nombre en las clasificaciones, nunca tu correo.',
  'You’re signing in with {provider} for the first time. Other players see this name on the leaderboards, never your account.':
    'Es la primera vez que inicias sesión con {provider}. Los demás jugadores ven este nombre en las clasificaciones, nunca tu cuenta.',
  'Is it yours? Log in': '¿Es tu cuenta? Inicia sesión',
  'Please wait…': 'Espera…',
  'Send link': 'Enviar enlace',
  'Back to log in': 'Volver al inicio de sesión',
  'Other players never see your dot, and the map never shows who drew a pixel: only its team.':
    'Los demás jugadores nunca ven tu punto, y el mapa nunca muestra quién dibujó un píxel: solo su equipo.',
  'Watch where you’re going, not your phone. In a car, let a passenger hold the phone: never use it while driving.':
    'Mira por dónde vas, no el teléfono. En un vehículo, que lo lleve alguien que no conduzca: nunca lo uses al volante.',
  'By making an account, you agree to the <terms>Terms of use</terms> and <privacy>Privacy policy</privacy>.':
    'Al crear una cuenta, aceptas los <terms>Términos de uso</terms> y la <privacy>Política de privacidad</privacy>.',
  'Set a new password': 'Crea una contraseña nueva',
  'You’ll be logged in here, and logged out on your other devices until you log in again with it.':
    'Iniciarás sesión aquí. En tus otros dispositivos se cerrará hasta que entres con la contraseña nueva.',
  'Save and log in': 'Guardar e iniciar sesión',
  or: 'o',
  'Continue with {name}': 'Continuar con {name}',
  'Waiting for {name}…': 'Esperando a {name}…',
  'Couldn’t load {name} sign-in.': 'No se pudo cargar el inicio de sesión de {name}.',
  'Couldn’t load {name} sign-in. Check your connection and try again.': 'No se pudo cargar el inicio de sesión de {name}. Revisa tu conexión e inténtalo de nuevo.',
  'Couldn’t reach {name}. Check your connection and try again.': 'No se pudo conectar con {name}. Revisa tu conexión e inténtalo de nuevo.',
  'Couldn’t sign in with {name}. Try again.': 'No se pudo iniciar sesión con {name}. Inténtalo de nuevo.',
  'Couldn’t sign in with Apple. Check that you’re signed in to your Apple Account in the iPhone’s settings, then try again.':
    'No se pudo iniciar sesión con Apple. Comprueba en los ajustes del iPhone que hayas iniciado sesión en tu cuenta de Apple, e inténtalo de nuevo.',
  'Your browser blocked the Apple window. Allow pop-ups for this site and try again.':
    'Tu navegador bloqueó la ventana de Apple. Permite las ventanas emergentes de este sitio e inténtalo de nuevo.',

  // How to play.
  'Welcome to Paper.irl': 'Te damos la bienvenida a Paper.irl',
  'You’re on Team {team}': 'Estás en el equipo {team}',
  '{friend} invited you, so you’re on the same team.': 'Te invitó {friend}, así que están en el mismo equipo.',
  '{friend} invited you, and is on Team {team}.': 'Te invitó {friend}, del equipo {team}.',
  '{team} is racing {others} to color the real world, one pixel at a time. Here’s how to play: it takes about 30 seconds.':
    'El equipo {team} compite con {others} por colorear el mundo real, píxel a píxel. Mira cómo se juega: son unos 30 segundos.',
  'Show me how': 'Ver cómo se juega',
  'Skip, I’ll figure it out': 'Omitir, ya lo iré viendo',
  'Once you’ve drawn {n} pixels, you and {friend} both get {xp} XP.': 'Cuando hayas dibujado {n} píxeles, {friend} y tú ganan {xp} XP cada uno.',
  'New players join the team with the fewest players, to keep things even.': 'Quien empieza entra en el equipo con menos jugadores, para que haya equilibrio.',
  Next: 'Siguiente',
  Back: 'Atrás',
  Skip: 'Omitir',
  'Watch again': 'Ver otra vez',
  'Step {n} of {total}': 'Paso {n} de {total}',
  'This is you': 'Este punto eres tú',
  'Your dot follows you around the real world, and only you can see it. Other players only see which team colored each pixel, never who.':
    'Tu punto te sigue por el mundo real, y solo tú puedes verlo. Los demás solo ven qué equipo coloreó cada píxel, nunca quién.',
  '(Here it’s on an example street until your device shares where you are.)': '(Aquí está en una calle de ejemplo hasta que tu dispositivo comparta dónde estás.)',
  'Move to draw': 'Muévete para dibujar',
  'Tap <b>Start drawing</b> and get going: walk, run, cycle or ride as a passenger. Every pixel you pass turns <color>{team}</color>.':
    'Toca <b>Dibujar</b> y ponte en marcha: a pie, corriendo, en bici o en un vehículo que conduzca otra persona. Cada píxel por el que pases se vuelve <color>{team}</color>.',
  'Paint over other teams': 'Pinta sobre otros equipos',
  'Cross Team {rival}’s pixels, or anyone else’s, and they turn <color>{team}</color>. They can win them back the same way, so keep an eye on your turf.':
    'Pasa sobre los píxeles del equipo {rival}, o de cualquier otro, y se vuelven <color>{team}</color>. Pueden recuperarlos del mismo modo, así que cuida tu territorio.',
  'Get back to your color and everything inside turns <color>{team}</color> at once. Your earlier trails and your teammates’ count too, and a loop can be any size: a block, a park, a whole town.':
    'Vuelve a tu color y todo lo que quede dentro se vuelve <color>{team}</color> de golpe. También cuentan tus rastros anteriores y los de tu equipo, y un circuito puede ser de cualquier tamaño: una manzana, un parque, un pueblo entero.',
  '{pixels} for Team {team}!': '¡{pixels} para el equipo {team}!',
  'Climb the leaderboards': 'Sube en la clasificación',
  'See who holds the most in your neighborhood, city, country and the whole world. You earn achievements and level up as you play.':
    'Mira quién tiene más en tu barrio, tu ciudad, tu país y el mundo entero. Al jugar consigues logros y subes de nivel.',
  'Before you head out': 'Antes de salir',
  '<b>Watch where you’re going</b>, not your phone.': '<b>Mira por dónde vas</b>, no el teléfono.',
  '<b>In a car, let a passenger hold the phone.</b> Never use it while driving.':
    '<b>En un vehículo, que lleve el teléfono alguien que no conduzca.</b> Nunca lo uses al volante.',
  'You’re ready': 'Todo listo',
  'Tap <b>Start drawing</b> whenever you’re out and about, and watch your trail turn <color>{team}</color>. You can see this tour again from your profile.':
    'Toca <b>Dibujar</b> cuando vayas por ahí y mira cómo tu rastro se vuelve <color>{team}</color>. Puedes volver a ver esta guía desde tu perfil.',

  // The website.
  'Get the app': 'Descargar la app',
  'You’re watching the live map': 'Este es el mapa en vivo',
  'Four teams are coloring in the real world. Zoom in on a glowing spot to see what’s been drawn, and get the app to draw too.':
    'Cuatro equipos están coloreando el mundo real. Acércate a un punto brillante para ver lo que hay dibujado, y descarga la app para dibujar también.',
  'Get Paper.irl on your iPhone': 'Descarga Paper.irl en tu iPhone',
  'Point your iPhone’s camera at this code to open it in the App Store. It’s free.':
    'Apunta la cámara de tu iPhone a este código para abrirla en el App Store. Es gratis.',
  'A code to scan, for the App Store': 'Un código para escanear que lleva al App Store',
  'See it on the App Store': 'Ver en el App Store',
  'You play by going places, so Paper.irl is an app for iPhone only for now.': 'Se juega yendo de un lugar a otro, así que por ahora Paper.irl es solo una app para iPhone.',
} as const satisfies Catalog;
