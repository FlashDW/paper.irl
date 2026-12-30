/**
 * The country the device's time zone is in, out of `codes` ("us"), for the website, which doesn't ask
 * where you are. Worked out here in the browser. Null when it's none of them, or when the browser can't
 * say which time zones a country has (Firefox).
 */
export function homeCountry(codes: string[], zone = Intl.DateTimeFormat().resolvedOptions().timeZone): string | null {
  return codes.find((c) => zonesOf(c).includes(zone)) ?? null;
}

function zonesOf(code: string): string[] {
  try {
    // (First a property, in older browsers, and then a method. TypeScript knows neither.)
    const l = new Intl.Locale(`und-${code.toUpperCase()}`) as { getTimeZones?: () => string[] | undefined; timeZones?: string[] };
    return l.getTimeZones?.() ?? l.timeZones ?? [];
  } catch {
    return [];
  }
}
