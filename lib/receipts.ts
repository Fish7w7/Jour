import { isCivilDate } from "./dates.ts";
import { minutes } from "./time-tracking.ts";
import type { Journey, Receipt, Side } from "./time-model.ts";
export function parseSlip(text: string) {
  // Substitute glyphs only inside a complete date/time or explicitly labeled serial number.
  const digits = (s: string) =>
    s.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
  const lines = text.split(/\r?\n/);
  const datePattern = /(?<![\dA-Z])([\dOIlSB]{2})[/.\-]([\dOIlSB]{2})[/.\-]([\dOIlSB]{4})(?![\dA-Z])/gi;
  const timePattern = /(?<![\dA-Z])([\dOIlSB]{2}):([\dOIlSB]{2})(?![\dA-Z])/gi;
  // Prefer a date and time from the same line. Ambiguous documents need manual review.
  const pairs = lines.filter((line) => line.match(datePattern) && line.match(timePattern));
  const relevant = (pairs.length ? pairs : lines).join("\n");
  const dates = new Set(
    Array.from(relevant.matchAll(datePattern), (m) => digits(m[3] + "-" + m[2] + "-" + m[1])).filter(
      isCivilDate,
    ),
  );
  const times = new Set(
    Array.from(relevant.matchAll(timePattern), (m) => digits(m[1] + ":" + m[2])).filter((t) =>
      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t),
    ),
  );
  const serial = text.match(/\bNSR\s*[:#-]?\s*([\dOIlSB]{1,20})\b/i);
  return {
    date: dates.size === 1 ? [...dates][0] : "",
    time: times.size === 1 ? [...times][0] : "",
    nsr: serial ? digits(serial[1]) : "",
  };
}
export function suggestSide(time: string, j: Journey): Side | "" {
  if (!time) return "";
  const n = minutes(time),
    a = Math.abs(n - minutes(j.shift.start)),
    b = Math.abs(n - minutes(j.shift.end));
  if (a === b) return j.entry && !j.exit ? "exit" : j.exit && !j.entry ? "entry" : "";
  return a < b ? "entry" : "exit";
}
export function duplicates(rows: Receipt[], hash: string, date: string, time: string, nsr: string) {
  return rows.filter(
    (r) =>
      r.hash === hash ||
      (!!nsr && r.date === date && r.nsr === nsr) ||
      (!!time && r.date === date && r.time === time && (!nsr || !r.nsr || r.nsr === nsr)),
  );
}
export async function fingerprint(blob: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
