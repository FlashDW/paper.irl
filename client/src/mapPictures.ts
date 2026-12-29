import type { Team } from '../../shared/protocol';

/**
 * The small pictures the game gives the map, worked out here pixel by pixel. (Not drawn on a canvas:
 * a phone whose graphics have just given out can't read one back, and that would stop the whole map.)
 */
export interface Picture {
  width: number;
  height: number;
  /** Red, green, blue and opacity, pixel after pixel. */
  data: Uint8Array;
}

export type Rgb = readonly [red: number, green: number, blue: number];

/** A square picture in one color, `opacity` of it at each point (0 to 1), seen from the middle: x to the right, y down. */
function picture(size: number, color: Rgb, opacity: (x: number, y: number) => number): Picture {
  const data = new Uint8Array(size * size * 4);
  const from = (1 - size) / 2; // the middle of the first pixel
  for (let row = 0, i = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      data[i++] = color[0];
      data[i++] = color[1];
      data[i++] = color[2];
      data[i++] = Math.round(255 * opacity(from + col, from + row));
    }
  }
  return { width: size, height: size, data };
}

/** How much of a pixel is inside a shape, from how far its middle is inside the edge (outside: less than 0). */
const covered = (inside: number) => Math.max(0, Math.min(1, inside + 0.5));

/** The corners of the teams' shapes, clockwise. The same as in the lists (.team-dot in styles.css). */
const CORNERS: Record<Exclude<Team, 'green'>, [x: number, y: number][]> = {
  red: [[0, -1.05], [1.12, 0.88], [-1.12, 0.88]], // a triangle, pointing up
  blue: [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]],
  yellow: [[0, -1.2], [1.2, 0], [0, 1.2], [-1.2, 0]], // a square on its corner
};

/** A team's shape in the middle of a square picture `size` wide, itself about `width` wide. (Green's is a circle.) */
export function teamShape(team: Team, size: number, width: number, color: Rgb, opacity = 1): Picture {
  const r = width / 2;
  if (team === 'green') return picture(size, color, (x, y) => opacity * covered(r - Math.hypot(x, y)));
  const sides = CORNERS[team].map(([ax, ay], i, all) => {
    const [bx, by] = all[(i + 1) % all.length];
    const long = Math.hypot(bx - ax, by - ay);
    const [dx, dy] = [(bx - ax) / long, (by - ay) / long];
    /** How far a point is on the inner side of this one. */
    return (x: number, y: number) => dx * (y - ay * r) - dy * (x - ax * r);
  });
  return picture(size, color, (x, y) => opacity * covered(Math.min(...sides.map((side) => side(x, y)))));
}

/**
 * Which way you face, pointing up (north) before it is turned: a soft dark beam, which shows on every
 * team's color, your own included. It is about 57° wide, and fades out toward the edge.
 */
export function headingBeam(size = 200): Picture {
  const [near, far] = [12, size / 2 - 4];
  return picture(size, [17, 17, 24], (x, y) => {
    const away = Math.hypot(x, y);
    const turned = Math.abs(Math.atan2(x, -y)); // from straight up
    return 0.6 * Math.max(0, Math.min(1, (far - away) / (far - near))) * covered(away * Math.sin(0.5 - turned));
  });
}
