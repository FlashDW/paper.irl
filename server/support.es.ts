import { FRIEND_XP, INVITE_PIXELS } from '../shared/levels.js';
import type { Article } from './pages.js';
import type { SupportFacts } from './support.js';

/** The help page in Spanish: what support.ts says, part by part (tests/languages.test.ts compares the two). */
export function supportInSpanish({ contact, email, store, join }: SupportFacts): Article {
  const forgot = email
    ? `Si tu cuenta tiene un correo confirmado, usa “¿Olvidaste tu contraseña?” en la pantalla de
    inicio de sesión. Si no, escríbenos (abajo): cuando esté claro que la cuenta es tuya, recibirás un enlace
    para crear una contraseña nueva.`
    : `Si entraste con Google o Apple, o los conectaste, inicia sesión así y crea una contraseña
    nueva en tu perfil. Si no, escríbenos (abajo): cuando esté claro que la cuenta es tuya, recibirás un
    enlace para crear una contraseña nueva.`;
  const app = store
    ? `
<p>Paper.irl es una app gratis para iPhone: <a href="${store}">descárgala en el App Store</a>.</p>`
    : '';
  const page = join
    ? ` También tienes una página propia para
compartir: <strong>${join}</strong> y tu nombre de usuario.`
    : '';
  return {
    title: 'Ayuda',
    about: 'Cómo se juega a Paper.irl, y respuestas sobre tu ubicación, tu cuenta y los demás jugadores.',
    body: `<h2>Cómo se juega</h2>
<p>Estás en uno de los cuatro equipos. Toca <strong>Dibujar</strong> y camina, corre o viaja (si conduce otra
persona): tu recorrido se dibuja en el mapa con el color de tu equipo. Vuelve a tu propio rastro para cerrar
un circuito, y todo lo que quede dentro pasará a ser de tu equipo. Puedes bloquear el teléfono y guardarlo
mientras te mueves (ver más abajo).</p>${app}

<h2>Dibujar con el teléfono bloqueado</h2>
<p>El dibujo sigue cuando bloqueas el teléfono o cambias a otra app, hasta que tocas <strong>Detener</strong>.
Mientras tanto, tu iPhone muestra que Paper.irl está usando tu ubicación (una burbuja azul o una flecha en la
parte de arriba de la pantalla). Desde la versión 1.6, la pantalla bloqueada también muestra cómo va tu dibujo: el
tiempo, tus píxeles, la distancia y tus circuitos. (Para desactivarlo: Configuración → Apps → Paper.irl →
Actividades en vivo). Tu rastro se dibuja sobre la marcha, más o menos cada 10 segundos, y los demás
jugadores lo ven en ese momento. Donde no tengas señal, se dibuja en cuanto vuelva, o cuando abras Paper.irl de
nuevo; al volver a la app, la barra cuenta lo que dibujaste mientras tanto. Se detiene solo tras una hora sin
moverte o tras 10 horas, y también si cierras Paper.irl en el selector de apps. Desde la versión 1.3, una
notificación te avisa cuando pasa: tiene su interruptor en tu <a href="#settings">configuración</a>. Basta con permitir la ubicación
<strong>Al usar la app</strong>.</p>

<h2>Empieza con el botón de acción</h2>
<p>Desde la versión 1.7, el botón de acción, al costado de tu iPhone, puede empezar un dibujo (lo tienen el iPhone 15
Pro y la mayoría de los iPhone posteriores). En la Configuración de tu iPhone, toca <strong>Botón de
acción</strong>, desliza hasta <strong>Atajo</strong> y elige <strong>Dibujar</strong>, de Paper.irl. Desde
entonces, mantén presionado el botón: Paper.irl se abre y empieza a dibujar. Para terminar, toca
<strong>Detener</strong> en la app. En cualquier iPhone, <strong>Dibujar</strong> también está en la app Atajos, y
puedes pedirle a Siri: “Empieza a dibujar en Paper.irl”.</p>
<p>Para decir solo “Dibujar”, abre tu <a href="#settings">configuración</a> en Paper.irl, toca <strong>Configurar</strong>
en Siri y agrega la frase en la pantalla que aparece. Pueden ser las palabras que quieras.</p>

<h2>Rachas</h2>
<p>Dibuja varios días seguidos y la llama que está abajo en el mapa los cuenta. Un día cuenta en cuanto
dibujas algo, o en cuanto te mueves con el dibujo activado sobre territorio de tu propio equipo. Termina a
medianoche, según la hora del lugar donde estés. En tu <a href="#settings">configuración</a> puedes activar un recordatorio para la noche
en que tu racha esté por terminar. Desde la versión 1.6, toca a un jugador en una clasificación para ver la suya.</p>

<h2>Jugar con amigos</h2>
<p>Desde la versión 1.6, puedes tener amigos en el juego. Toca <strong>Amigos</strong> en tu perfil y escribe un
nombre de usuario, o toca a alguien en una clasificación y luego <strong>Agregar a amigos</strong>. Esa persona
encuentra tu solicitud en Amigos, y cuando la acepta, la pestaña <strong>Amigos</strong> de la clasificación les
muestra a los dos quién va ganando, sin importar dónde juegue cada uno. Si alguien de tus amigos, desde otro equipo,
te quita píxeles, la notificación dice quién fue. Desde la versión 1.6, toca una notificación sobre tu territorio
para ver cómo te lo quitaron. Para quitar a alguien de tus amigos, abre su perfil. No se le
avisa.</p>
<p>Para encontrar a amigos que ya juegan, activa ahí <strong>Amigos de tus contactos</strong>. Te muestra a los
jugadores cuyo correo está en tus contactos, cuando también lo hayan activado, y deja que te encuentren. Para eso,
tu cuenta necesita el correo que conocen tus amigos: revísalo en tu <a href="#settings">configuración</a>. (Si
ocultaste tu correo al iniciar sesión con Apple, no pueden encontrarte con él.)</p>
<p>Para traer a alguien nuevo al juego, toca <strong>Invitar</strong> en Amigos (antes de la versión 1.6,
directamente en tu perfil) y envíale un enlace.${page} Esa persona
descarga la app con el botón que hay ahí, la abre y toca “¿Alguien te invitó?”. Desde la versión 1.5, tu
nombre de usuario aparece solo (puede que su iPhone pregunte si la app puede pegar: es tu invitación), y si ya
tiene la app, tu enlace la abre. Si no, escribe tu nombre de usuario. Desde la versión 1.6, después elige tu
equipo u otro (el más pequeño de los otros tres); antes, entra en tu equipo. En los dos casos, cuando haya
dibujado ${INVITE_PIXELS} píxeles, los dos ganan ${FRIEND_XP} XP, y desde el principio cada uno está entre los amigos
del otro. Si se le olvidó, todavía puede hacerlo en su perfil (desde la versión 1.6, en Amigos) mientras no empiece a
dibujar.</p>

<h2>Compartir lo que dibujaste</h2>
<p>Después de tocar <strong>Detener</strong>, una tarjeta muestra lo que dibujaste. Toca
<strong>Compartir</strong> para enviar una imagen, o guárdala en tus fotos. Tiene la forma, tu nombre de usuario
y cuánto dibujaste, sin mapa ni nombres de lugares. Aun así, alguien que conozca bien la zona podría reconocer
la forma, así que piénsalo dos veces antes de publicar una que empiece en la puerta de tu casa.</p>

<h2 id="settings">Configuración</h2>
<p>Desde la versión 1.6, el engranaje que está arriba en tu perfil abre tu configuración: las notificaciones, el
modo para daltonismo, el idioma, tus formas de iniciar sesión, cerrar sesión y eliminar tu cuenta. En versiones
anteriores, todo eso está más abajo en tu perfil.</p>

<h2>Distinguir los colores de los equipos</h2>
<p>Desde la versión 1.4, hay un <strong>Modo para daltonismo</strong> en tu <a href="#settings">configuración</a>, en Pantalla. Usa colores más
fáciles de distinguir y además le da a cada equipo una figura, en las listas y en el mapa: un triángulo para el
Rojo, un cuadrado para el Azul, un círculo para el Verde y un rombo para el Amarillo. Está activado desde el
principio si tu iPhone tiene activada la opción Diferenciar sin color. En el sitio web, el interruptor está al
final de la clasificación.</p>

<h2>Idioma</h2>
<p>Desde la versión 1.4, Paper.irl está en inglés y en español. Usa el idioma de tu iPhone, y puedes elegir otro
en tu <a href="#settings">configuración</a>, en Pantalla. En el sitio web, usa el de tu navegador.</p>

<h2>Mi ubicación no funciona</h2>
<ul>
  <li>Configuración → Privacidad y seguridad → Localización: activada.</li>
  <li>Configuración → Apps → Paper.irl → Ubicación (en versiones anteriores de iOS, Configuración → Paper.irl →
    Ubicación): <strong>Al usar la app</strong>, con <strong>Ubicación precisa</strong> activada.</li>
  <li>Sal al aire libre o acércate a una ventana: en interiores, tu posición puede tener mucho error.</li>
</ul>
<p>Cuando el juego no te encuentre, toca su mensaje sobre la ubicación para ver la ayuda paso a paso.</p>

<h2>Mi cuenta</h2>
<ul>
  <li><strong>Conservarla:</strong> desde la versión 1.5 de la app, puedes jugar enseguida, con una cuenta y un
    nombre de usuario que el juego inventa para ti. Hasta que inicies sesión, solo tu iPhone puede abrirla. Toca
    <strong>Iniciar sesión</strong> en tu perfil y será tuya en cualquier iPhone: con Apple o Google, o con un
    nombre de usuario y una contraseña que elijas.</li>
  <li><strong>¿Ya tenías una cuenta?</strong> Toca “Ya tengo cuenta” al abrir la app. Si empezaste a dibujar sin
    ella, inicia sesión como lo hacías antes: el juego te lleva de vuelta a tu cuenta, con lo que dibujaste
    ahora.</li>
  <li><strong>¿Olvidaste tu contraseña?</strong> ${forgot}</li>
  <li><strong>Cambiar tu nombre de usuario:</strong> desde la versión 1.3 de la app, abre tu perfil y toca
    “Cambiar nombre de usuario” debajo de tu nombre. Puedes hacerlo dos veces al día, y elegir cualquier nombre
    que no tenga otro jugador. El anterior no se te reserva: alguien más puede tomarlo. Mientras nadie lo haga,
    todavía puedes iniciar sesión con él, y las invitaciones que enviaste con él siguen funcionando. Si quien
    administra el juego te puso un nombre sencillo porque el tuyo incumplía las
    <a href="/terms">reglas</a>, no puedes cambiarlo tú; escríbenos (abajo).</li>
  <li><strong>Eliminar tu cuenta:</strong> abre tu perfil, toca el engranaje de arriba (desde la versión 1.6) y
    luego “Eliminar cuenta…”, casi al final. Tu cuenta y todo lo que dibujó se eliminan al momento.</li>
</ul>

<h2>Si alguien ofende</h2>
<p>Toca su nombre en una clasificación para abrir su perfil. Ahí puedes <strong>reportar</strong> la cuenta (los
reportes se revisan, normalmente en menos de un día) o <strong>bloquearla</strong>, para no ver su nombre. Desde la versión 1.6, quien bloqueaste
tampoco te puede enviar solicitudes de amistad.</p>

<h2>Contacto</h2>
<p>${
      contact ? `Escribe a ${contact} y di de qué nombre de usuario se trata.` : 'Ponte en contacto con quien administra este juego y di de qué nombre de usuario se trata.'
    }</p>`,
  };
}
