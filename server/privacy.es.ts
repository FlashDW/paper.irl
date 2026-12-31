import type { Article } from './pages.js';
import type { PrivacyFacts } from './privacy.js';

/** The privacy policy in Spanish: what privacy.ts says, part by part (tests/languages.test.ts compares the two). */
export function privacyInSpanish({ contact, alerts, ownerMail, news }: PrivacyFacts): Article {
  const reach = contact ? `escribe a ${contact}` : 'ponte en contacto con quien administra este juego';
  return {
    title: 'Política de privacidad',
    about: 'Qué guarda Paper.irl sobre sus jugadores, por qué y quién más lo ve.',
    body: `<p class="translated">Esta es una traducción. Si en algo no coincide con la
<a href="/privacy?lang=en">versión en inglés</a>, vale la versión en inglés.</p>

<p>Paper.irl es un juego para iPhone que se juega en un mapa del mundo entero: con el dibujo activado, los
lugares por donde pasas toman el color de tu equipo. Esta página explica qué guardan el juego y su sitio web
sobre ti, por qué, y quién más lo ve. No hay anuncios ni rastreo publicitario, y nada sobre ti se vende ni se
comparte con fines de publicidad.</p>

<h2>Qué ven los demás</h2>
<ul>
  <li>Tu nombre de usuario, tu equipo, tu nivel y cuántos píxeles tienes (en las clasificaciones y en tu
    perfil). Tu perfil también muestra tu racha: cuántos días seguidos has dibujado, no a qué horas. Si cambias
    tu nombre de usuario, el nuevo aparece en todas partes, con el mismo equipo, nivel, píxeles y racha, así que
    quienes te conocen quizá se den cuenta de que eres tú.</li>
  <li>El mapa muestra el equipo de cada píxel, nunca quién lo coloreó. La cámara rápida muestra cómo se
    coloreó una zona, con los colores de los equipos, sin nombres y con precisión de una hora: de lo que se
    dibujó en una misma hora no muestra el momento ni el orden.</li>
  <li>Los demás jugadores nunca ven tu punto ni tu nombre en el mapa. Mientras dibujas, los píxeles por los
    que pasas toman el color de tu equipo en el mapa de todos, así que quien esté mirando ese lugar los ve
    cambiar, pero no ve quién los cambió.</li>
  <li>Si dices que alguien te invitó, esa persona ve que entraste, cada uno queda entre los amigos del otro en
    el juego, y los dos ven cuándo reciben los XP por eso. Nadie más ve quién invitó a quién.</li>
  <li>Desde la versión 1.6 de la app, puedes enviarle a otro jugador una solicitud de amistad. Esa persona ve
    que es tuya, con tu nombre de usuario, tu equipo y tu nivel, y si la acepta, los dos lo ven. Desde entonces
    apareces en la clasificación de amigos de cada persona que agregaste. Nadie más ve quiénes son tus amigos.</li>
  <li>Si activas <strong>Amigos de tus contactos</strong> (desde la versión 1.6), los jugadores que también lo
    activaron y tienen tu correo en sus contactos ven tu nombre de usuario, tu equipo y tu nivel, y pueden saber
    que son tuyos. Mientras no lo actives, y en cuanto lo desactives, nadie puede encontrarte por tu correo.</li>
</ul>
<p>Cualquiera puede ver el mapa, la cámara rápida, las clasificaciones y los perfiles de los jugadores, con
cuenta o sin ella: en la app y en el sitio web.</p>

<h2>El sitio web</h2>
<p>paperirl.com muestra el mapa en vivo, para mirarlo. Ahí no se puede dibujar ni iniciar sesión. No pide tu
ubicación y no guarda nada en tu navegador. Cada jugador tiene además una página ahí para invitar a otras
personas (paperirl.com/join/ y su nombre de usuario), que muestra a cualquiera que la abra su nombre de
usuario, su equipo, su nivel y cuántos píxeles tiene. Pedimos a los buscadores que no incluyan esas páginas.</p>

<h2>Tu ubicación</h2>
<p>Mientras el juego está abierto y has permitido la ubicación, tu dispositivo envía su ubicación al servidor
del juego. Se usa para mostrar las clasificaciones del lugar donde estás y, con el dibujo activado, para
colorear los píxeles por los que pasas. Solo se guarda en la memoria del servidor, mientras el juego está
conectado y, mientras dibujas, el último lugar dibujado durante un día como máximo, para que el recorrido
pueda continuar desde ahí: nunca se guarda de forma permanente ni se le muestra a nadie. Si se corta la
conexión mientras dibujas, los lugares por los que pasas se guardan en tu dispositivo hasta que vuelva
(durante un día como máximo), para que todavía se puedan dibujar.</p>
<p>El servidor también guarda la forma de lo que estás dibujando y los circuitos que cierras mientras dibujas,
con el lugar donde están, para que la app te los pueda mostrar después. Los circuitos se guardan en su memoria.
La forma se guarda también en la base de datos, para que no se pierda si el servidor se reinicia mientras
dibujas. Ambos se borran una hora después de que te detengas, o después de un día si pierdes la conexión antes.
Nadie más puede verlos ahí.</p>
<p>El dibujo también continúa con la pantalla bloqueada o mientras usas otras apps. Mientras está activado, la
app sigue usando tu ubicación en segundo plano (tu iPhone muestra que lo hace) y envía los lugares por los que
pasas al servidor del juego sobre la marcha, más o menos cada 10 segundos, donde se usan de la misma manera:
los píxeles por los que pasas se colorean a medida que avanzas. Sin conexión, los guarda en tu teléfono y los
envía en cuanto puede, o cuando vuelves a abrir Paper.irl. Se detiene cuando tocas Detener, tras una hora sin
moverte o tras 10 horas en segundo plano. Con el dibujo desactivado, la app no usa tu ubicación en segundo
plano.</p>

<h2>Qué guarda el juego</h2>
<ul>
  <li><strong>Tu cuenta:</strong> nombre de usuario, equipo, cuándo entraste, y tu contraseña si creas una,
    guardada solo como un código irreversible (scrypt), nunca la contraseña en sí. Desde la versión 1.5 de la
    app puedes jugar sin iniciar sesión: el juego te crea entonces una cuenta con un nombre de usuario
    inventado, que solo tu iPhone puede abrir hasta que agregues una forma de iniciar sesión. Si en cambio
    inicias sesión en una cuenta que ya tenías, lo que dibujaste pasa a ella, y la que se creó para ti se
    elimina.</li>
  <li><strong>Los últimos nombres de usuario que tuviste, si cambias el tuyo:</strong> mientras otro jugador
    no tome uno, sigue sirviendo para iniciar sesión y para las invitaciones que enviaste. Los demás jugadores
    no los ven (salvo en una invitación que hayas enviado con uno); quien administra el juego, sí.</li>
  <li><strong>Tu correo, si agregas uno:</strong> cuando lo confirmas, para que puedas iniciar sesión con él y
    restablecer una contraseña olvidada, y el idioma en el que hay que escribirte. Los enlaces que enviamos
    para eso solo se guardan como códigos irreversibles y dejan de funcionar después de un día (para
    confirmar) o de una hora (para restablecer una contraseña).${
      news
        ? ` De vez en cuando también te enviamos
    novedades del juego por correo, como lo que trae una versión nueva. Cada uno de esos correos tiene un
    enlace para dejar de recibirlos, y si lo usas, el juego lo recuerda.`
        : ''
    }</li>
  <li><strong>Google o Apple, si inicias sesión con ellos:</strong> el identificador que le dan a tu cuenta,
    para que pueda volver a abrirla, y el correo que dicen que está verificado (que pasa a ser el de tu
    cuenta si no tiene uno). El nombre que comparten solo se usa para sugerir un nombre de usuario, y no se
    guarda. Si inicias sesión con Apple, también un código que Apple le da al juego para terminar esa
    conexión, que se usa cuando eliminas tu cuenta o desconectas Apple.</li>
  <li><strong>Tus dispositivos:</strong> un código de inicio de sesión por dispositivo, guardado solo de forma
    irreversible.</li>
  <li><strong>Lo que dibujas:</strong> los píxeles que coloreas, con tu cuenta y la hora, y cuántos píxeles
    tienes en cada zona de más o menos 1 km según la hora en que los coloreaste. Así se cuentan tus píxeles
    para las clasificaciones y la cámara rápida; eso significa que los registros del juego incluyen los
    rastros que dibujaste con el dibujo activado. No se le muestran a nadie con tu nombre${alerts ? `, salvo cuando le
    quitas píxeles a alguien de tus amigos (mira Tus amigos en el juego)` : ''}.</li>
  <li><strong>Tu progreso:</strong> cifras para los niveles y los logros, como píxeles coloreados, distancia,
    circuitos cerrados y los días que jugaste, y cuándo empezó tu racha y cuándo continuó por última vez. Tus
    días empiezan y terminan según la zona horaria de tu teléfono, que el servidor solo guarda en su
    memoria${alerts ? ' (a menos que actives las notificaciones)' : ''}.</li>
  <li><strong>Quién te invitó, si lo dices,</strong> cuándo, y si los dos ya recibieron los XP por eso.</li>
  <li><strong>Tus amigos en el juego:</strong> a quién le enviaste una solicitud, quién te envió una, cuál fue la
    respuesta y cuándo. Desde la versión 1.6, también a qué jugadores bloqueaste, para que no te puedan enviar
    solicitudes. A ellos no se les avisa.${
      alerts
        ? ` Si le quitas píxeles a alguien de tus amigos que tiene activada la
    notificación de su territorio, esa notificación dice tu nombre de usuario, cuántos píxeles fueron y en qué
    lugar del mapa. Llega una hora o más después de la última vez que le quitaste píxeles.`
        : ''
    }</li>
  <li><strong>Si activaste Amigos de tus contactos,</strong> y desde cuándo. No se guarda nada de tus
    contactos.</li>
  <li><strong>Reportes:</strong> si reportas a un jugador, a quién reportaste, por qué, tu nota y cuándo, para
    que lo lea quien administra el juego${ownerMail ? ', que también recibe un correo sobre eso' : ''}. Al
    jugador que reportas no se le dice quién lo envió. El juego borra los reportes cuando ya se han atendido,
    o junto con cualquiera de las dos cuentas.</li>${
    alerts
      ? `
  <li><strong>Notificaciones, si las activas:</strong> la dirección que Apple le da a tu iPhone para
    recibirlas, sobre qué las quieres, y tu idioma y tu zona horaria, para que lleguen en el idioma correcto y
    a una hora adecuada. Con la de tu territorio activada, también cuántos de tus píxeles te quitaron otros
    equipos desde la última, cuántos de esos te quitó cada uno de tus amigos, cuándo, qué píxeles
    fueron y en qué orden te los quitaron, y el punto del mapa donde te quitaron más, para que la app te lo pueda
    mostrar. Desde la versión 1.6, lo reproduce en el mapa, sin las horas ni el nombre de quien te los quitó (salvo
    el de alguien de tus amigos, como se explica arriba). Del mismo modo, los jugadores a los que les quitas píxeles
    pueden ver cómo cambian de color en el orden en que se los quitaste. También desde la versión 1.6, las de solicitudes de amistad quedan activadas en cuanto permites que la app
    envíe notificaciones, hasta que las desactives. Al desactivar las notificaciones o cerrar sesión se borran la dirección, el idioma y la zona
    horaria de tu iPhone.</li>`
      : ''
  }
</ul>
<p>Para saber cómo les va a los jugadores nuevos, el juego también cuenta cuántas personas abren la app por
primera vez (desde la versión 1.5), y cuántos jugadores nuevos dibujan, cierran un circuito, vuelven otro día e
inician sesión. Son totales de cada semana. A quien abre la app y no juega solo se le cuenta: no se guarda nada
sobre esa persona ni sobre su iPhone.</p>
<p>Tu dirección IP se usa durante poco tiempo, en la memoria, para limitar los intentos repetidos de crear
cuentas, iniciar sesión y enviar correos. No se guarda con tu cuenta.</p>

<h2>Lo que compartes tú</h2>
<p>No se comparte nada si no lo haces tú. Después de dibujar, puedes compartir una imagen de lo que dibujaste:
su forma, tu nombre de usuario y tu equipo, cuántos píxeles, qué distancia y cuántos circuitos. No tiene mapa
ni nombres de lugares, aunque alguien que conozca bien la zona podría reconocer la forma. Una invitación es un
mensaje con tu nombre de usuario en un enlace. Las dos cosas se crean en tu iPhone y van directamente a la app o
la persona que elijas: el juego no se entera de quién fue.</p>
<p>Si vas al App Store desde la página de una invitación, esa página copia el enlace de la invitación para que
no tengas que escribir el nombre de usuario. La app puede saber que copiaste un enlace, pero no cuál. Solo lo
lee si tocas “¿Alguien te invitó?”, tu iPhone puede preguntarte antes, y solo lo usa si es una invitación:
nada más de lo que hayas copiado se guarda ni se envía a ningún lado.</p>

<h2>Tus contactos</h2>
<p>La app solo mira los contactos de tu iPhone si activas Amigos de tus contactos, y tu iPhone te pregunta
antes. Desde entonces, cuando abres Amigos, la app crea un código a partir de cada dirección de correo de
tus contactos y envía los códigos al servidor del juego. La dirección no se puede leer a partir de su código,
pero la misma dirección siempre da el mismo código, así que el servidor puede saber cuáles son de jugadores que
también activaron esta opción. Responde con esos jugadores y olvida los códigos: no se guardan, no se usan para
nada más ni se le dan a nadie. Los nombres, los números de teléfono y todo lo demás de tus contactos se queda en
tu iPhone, y nadie de tus contactos recibe un mensaje. Puedes desactivarlo en Amigos en cualquier momento. (Si
solo quitas el permiso en los ajustes de tu iPhone, la app deja de buscar, pero pueden encontrarte hasta que lo
desactives ahí.)</p>

<h2>En tu dispositivo</h2>
<p>La app guarda en tu teléfono tu código de inicio de sesión, algunos ajustes, los jugadores que bloqueaste y
el recorrido que estás dibujando. Desde la versión 1.5, también guarda el código de inicio de sesión en el
Llavero de tu iPhone, donde los iPhone guardan las contraseñas, para que tu sesión siga abierta si eliminas la
app y la vuelves a instalar. Al cerrar sesión o eliminar tu cuenta se borra de ahí. Mientras dibujas con la
pantalla bloqueada, la app guarda en un archivo en tu teléfono los lugares por los que pasas, hasta que los
envía. La notificación de que el dibujo se detuvo solo también se crea en tu teléfono, igual que el
recordatorio para salir a dibujar, si pides uno: no se le envía nada a nadie por ellos. La app no usa cookies
de rastreo.</p>

<h2>Otros servicios que usa el juego</h2>
<ul>
  <li><strong>Railway</strong> aloja el juego y guarda su base de datos.</li>
  <li><strong>Cloudflare</strong> gestiona la dirección web paperirl.com: las visitas al sitio web (el mapa en
    vivo, las invitaciones, esta página o la de elegir una contraseña nueva) y los correos que envías a la
    dirección de contacto del juego pasan por ahí. Puede poner una cookie propia para distinguir a las
    personas de los bots. La app habla directamente con el juego, no a través de Cloudflare.</li>
  <li><strong>Google y Apple</strong>, solo si eliges iniciar sesión con ellos: la app no carga nada de ellos
    hasta que tocas uno. La página de Google se abre en el navegador del propio iPhone, donde Google puede
    poner sus propias cookies. Sus políticas de privacidad se aplican a lo que ellos manejan.</li>
${
    alerts
      ? `  <li><strong>Apple</strong> también entrega las notificaciones, si las activas: recibe su texto (como “Rojo
    te quitó 312 píxeles”, con el nombre de usuario si fue alguien de tus amigos, o quién te envió una solicitud de amistad), nunca dónde fue. Cuando empiezas a jugar, puede que quien administra el juego
    también reciba una, con tu nombre de usuario y tu equipo.</li>
`
      : ''
  }  <li><strong>Resend</strong> envía los correos del juego, así que maneja tu dirección de correo y esos
    correos.${
      ownerMail
        ? ` También envía los que recibe quien administra el juego: sobre los reportes, y cada semana un
    resumen con los nombres de usuario de los jugadores nuevos, quiénes dibujaron más y hasta dónde llegaron
    los jugadores nuevos (los totales de arriba).`
        : ''
    }</li>
  <li><strong>OpenStreetMap</strong> (Nominatim y Overpass): el servidor le pide los nombres y los límites de
    los barrios, ciudades y países donde han estado o dibujado los jugadores. Esas consultas contienen
    coordenadas del mapa, nunca quién eres.</li>
  <li><strong>OpenFreeMap</strong> proporciona el mapa de fondo, así que la app y el sitio web cargan de ahí
    las imágenes del mapa, como cualquier cosa que muestra un mapa.</li>
</ul>

<h2>Conservar y borrar tus datos</h2>
<p>Tu cuenta y lo que dibujaste se conservan mientras tu cuenta exista, también si eliminas la app. Puedes
quitar tu correo y desconectar Google o Apple cuando quieras en tu perfil, en Inicio de sesión.</p>
<p>Puedes eliminar tu cuenta tú en la app, desde tu perfil (“Eliminar cuenta”). Eso la borra al momento: se
eliminan tu nombre de usuario (y los anteriores), tu contraseña, tu correo, tus inicios de sesión con Google y
Apple (si iniciaste sesión con Apple, se le pide que desconecte el juego de tu cuenta), los dispositivos con
la sesión abierta${alerts ? ', las notificaciones' : ''}, los logros, las cifras, la racha, los amigos y las invitaciones; tus píxeles desaparecen
del mapa (los que otros jugadores pintaron encima después son suyos), y tus recorridos salen de la cámara
rápida. Las copias de seguridad de los datos del juego se reemplazan con el tiempo: lo que se borró desaparece
de ellas en un máximo de 30 días. Para preguntar por tus datos, ${reach}.</p>

<h2>Menores</h2>
<p>Paper.irl no está pensado para menores de 13 años, y no guarda datos sobre ellos a sabiendas. Si crees que
un menor de 13 años está jugando, ${reach} y se eliminará su cuenta.</p>

<h2>Cambios</h2>
<p>Si esta política cambia, se actualiza esta página y también la fecha de arriba.</p>`,
  };
}
