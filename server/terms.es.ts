import type { Article } from './pages.js';

/** The terms of use in Spanish: what terms.ts says, part by part (tests/languages.test.ts compares the two). */
export function termsInSpanish(contact?: string): Article {
  return {
    title: 'Términos de uso',
    about: 'Las reglas de Paper.irl: cuidarse, jugar limpio y tratar bien a los demás.',
    body: `<p class="translated">Esta es una traducción. Si en algo no coincide con la
<a href="/terms?lang=en">versión en inglés</a>, vale la versión en inglés.</p>

<p>Paper.irl es un juego al aire libre: coloreas el mapa para tu equipo caminando, corriendo o viajando con el
juego abierto. Al jugar, aceptas estas reglas. Si no estás de acuerdo, por favor no juegues.</p>

<h2>Cuídate</h2>
<ul>
  <li>Mira por dónde vas, no la pantalla. Quédate en lugares públicos y seguros, y ten cuidado con el
    tráfico.</li>
  <li>Nunca uses el juego mientras conduces. Si conduce otra persona, puedes jugar.</li>
  <li>Puedes jugar en bicicleta. El juego sigue dibujando con el teléfono en el bolsillo, así que déjalo ahí
    mientras pedaleas.</li>
  <li>No entres en propiedades privadas ni en ningún lugar donde no se te permita estar, y respeta los cierres
    y las normas locales.</li>
  <li>Vístete según el tiempo que haga, y no te pongas en riesgo por ganar o conservar territorio.</li>
</ul>
<p>Juegas por tu cuenta y riesgo, y respondes por adónde vas y por lo que haces mientras juegas.</p>

<h2>Juega limpio y con respeto</h2>
<ul>
  <li>Nada de nombres de usuario ofensivos, sexuales o de odio, ni que se hagan pasar por quienes administran
    el juego.</li>
  <li>No dibujes palabras ni imágenes ofensivas en el mapa.</li>
  <li>No falsees tu ubicación (apps que la simulan, emuladores), no uses bots y no tengas más de una cuenta
    para sacar ventaja.</li>
  <li>No acoses, amenaces ni sigas a otros jugadores, ni intentes averiguar quiénes son.</li>
  <li>No ataques ni sobrecargues el juego, ni intentes entrar en cuentas de otras personas.</li>
</ul>
<p>No se toleran los contenidos ofensivos ni los jugadores abusivos. Puedes reportar a un jugador desde su
perfil (toca su nombre en una clasificación) y bloquearlo para no ver su nombre. Los reportes se revisan,
normalmente en menos de un día. A quienes incumplan estas reglas se les puede cambiar el nombre (por uno que no
podrán cambiar) o eliminar la cuenta, con todo lo que dibujaron, sin previo aviso.</p>

<h2>Tu cuenta</h2>
<p>No compartas tu contraseña con nadie: respondes por lo que se haga con tu cuenta. Mientras no agregues una
forma de iniciar sesión, solo puede abrirla el iPhone en el que se creó, y si lo pierdes no se te puede
devolver. Puedes eliminar tu cuenta cuando quieras, al final de tu perfil. Es posible que las cuentas se
eliminen si el juego cierra. Lo que el juego guarda sobre ti se explica en la
<a href="/privacy">política de privacidad</a>.</p>

<h2>El juego</h2>
<p>Paper.irl es gratis y se ofrece tal como es, sin ninguna promesa de que siempre estará disponible, de que no
tendrá errores o de que lo que dibujaste seguirá en el mapa: otros jugadores pueden quitártelo, y el mapa puede
borrarse, por ejemplo después de unas pruebas. En la medida en que la ley lo permita, quienes administran
Paper.irl no responden por ninguna pérdida ni ningún daño que resulte de usarlo.</p>

<h2>Contacto</h2>
<p>¿Tienes preguntas, o algo que reportar que el juego no contempla? ${contact ? `Escribe a ${contact}` : 'Ponte en contacto con quien administra este juego'}.</p>

<h2>Cambios</h2>
<p>Si estos términos cambian, se actualiza esta página y también la fecha de arriba. Jugar después de un cambio
significa que aceptas los términos nuevos.</p>`,
  };
}
