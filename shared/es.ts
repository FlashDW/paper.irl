import type { Catalog, Plain } from './i18n.js';

/** Spanish for the texts that the app and the server share (see i18n.ts). */
export const SHARED_ES = {
  // The teams: "Equipo Rojo", "el equipo Rojo".
  Red: 'Rojo',
  Blue: 'Azul',
  Green: 'Verde',
  Yellow: 'Amarillo',
  'Team {team}': 'Equipo {team}',
  'Level {n}': 'Nivel {n}',
  '{list} and {last}': '{list} y {last}',
  '{n} {n|pixel|pixels}': '{n} {n|píxel|píxeles}',

  // Achievements (levels.ts). Their names go for anyone: no "pintor", no "conquistador".
  Drawing: 'Dibujo',
  Distance: 'Distancia',
  Loops: 'Circuitos',
  Days: 'Días',
  'Longest streak': 'Racha más larga',
  Takeovers: 'Capturas',
  Land: 'Territorio',
  'Draw {n} pixels': 'Dibuja {n} píxeles',
  'Travel {distance} while drawing': 'Recorre {distance} dibujando',
  'Close a loop': 'Cierra un circuito',
  'Close {n} loops': 'Cierra {n} circuitos',
  'Draw on {n} different days': 'Dibuja {n} días distintos',
  'Draw {n} days in a row': 'Dibuja {n} días seguidos',
  'Take {n} pixels from other teams': 'Quítales {n} píxeles a otros equipos',
  'Hold {n} pixels at once': 'Ten {n} píxeles a la vez',
  "Close a ring of your team's color (your trail, an earlier one or a teammate's) and everything inside turns your color.":
    'Cierra un anillo del color de tu equipo (con tu rastro, con uno anterior o con el de alguien de tu equipo) y todo lo que queda dentro pasa a ser de tu color.',
  'First strokes': 'Primeros trazos',
  Painter: 'Mano de pintura',
  Artist: 'Artista',
  Muralist: 'Muralista',
  'Master painter': 'Obra maestra',
  Legend: 'Leyenda',
  Stroller: 'En marcha',
  Rover: 'Trotamundos',
  Voyager: 'Gran viaje',
  Odyssey: 'Odisea',
  Lasso: 'Lazo',
  Fencer: 'Buen cerco',
  'Enclosure master': 'Gran muralla',
  'Back again': 'De vuelta',
  Regular: 'Habitual',
  Devoted: 'Pura constancia',
  Fixture: 'Parte del paisaje',
  'On a roll': 'En racha',
  'Full week': 'Semana completa',
  Unstoppable: 'Imparable',
  'Eternal flame': 'Llama eterna',
  Raider: 'Incursión',
  Conqueror: 'Conquista',
  Warlord: 'Dominio total',
  Landowner: 'Terrateniente',
  Landlord: 'Latifundio',
  Tycoon: 'Magnate',

  // Alerts (alerts.ts).
  '{teams} {k|took|took} {n} of your pixels': '{teams} {k|te quitó|te quitaron} {n} {n|píxel|píxeles}',
  'Another team': 'Otro equipo',
  'Your {days}-day streak ends at midnight': 'Tu racha de {days} días termina a medianoche',
  'Draw something today to make it {days} days.': 'Dibuja algo hoy para llegar a {days} días.',
} as const satisfies Catalog;
export type SharedKey = keyof typeof SHARED_ES;
export type PlainShared = Plain<SharedKey>;
