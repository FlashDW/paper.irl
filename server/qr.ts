import { createRequire } from 'node:module';

/** QR codes, made by the library that also shows them in a terminal (scripts/launch.mjs). */
interface Code {
  addData(text: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
}
const require = createRequire(import.meta.url);
const QRCode = require('qrcode-terminal/vendor/QRCode') as new (type: number, level: number) => Code;
const { M } = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel') as { M: number };

/** The white edge phones need around a code to find it, in modules. */
const EDGE = 4;

/** A QR code for a text (a link), as an SVG picture. */
export function qrSvg(text: string): string {
  const code = new QRCode(-1, M);
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let w = 0;
      while (x + w < n && code.isDark(y, x + w)) w++;
      if (!w) continue;
      d += `M${x + EDGE} ${y + EDGE}h${w}v1h-${w}z`;
      x += w;
    }
  }
  const size = n + 2 * EDGE;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#141414" d="${d}"/></svg>`
  );
}
