const MIN_PER_HOUR = 60;

export function timeToMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value || "");
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * MIN_PER_HOUR + minutes;
}

export function roundToQuarter(hours) {
  return Math.round(hours * 4) / 4;
}

// Hours between two "HH:MM" times, to the nearest quarter hour. Null if either is missing or "to" is not after "from".
export function hoursBetween(from, to) {
  const start = timeToMinutes(from);
  const end = timeToMinutes(to);
  if (start === null || end === null || end <= start) return null;
  return roundToQuarter((end - start) / MIN_PER_HOUR);
}

// Accepts "5.5" or "5,5". Null unless it is more than 0 and at most 24.
export function parseHours(value) {
  const number = Number(String(value ?? "").trim().replace(",", "."));
  if (!Number.isFinite(number) || number <= 0 || number > 24) return null;
  return number;
}

// Moves hours up or down by half an hour, staying between 0 and 24.
export function stepHours(current, delta = 0.5) {
  const base = parseHours(current) ?? 0;
  const next = Math.round((base + delta) * 2) / 2;
  return Math.min(24, Math.max(0, next));
}

export function formatHours(hours) {
  return String(hours);
}

export function formatMoney(amount) {
  return `$${Number(amount).toFixed(2)}`;
}

export function todayISO(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// "2026-12-14" -> "Mon 14 Dec"
export function formatDay(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!match) return iso || "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString("en-NZ", { weekday: "short", day: "numeric", month: "short" });
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

// The setup link Jamie sends looks like  https://.../index.html#sheet=<Google script address>.
// Only a real Google script address is accepted. Returns that address, or null.
export function parseSetupLink(hash) {
  const match = /^#sheet=(.+)$/.exec(hash || "");
  if (!match) return null;
  let url;
  try {
    url = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) ? url : null;
}

// Accepts the whole setup link, or only the Google script address, with stray spaces, quotes or line breaks.
export function parseBackupInput(text) {
  const value = String(text || "").trim().replace(/^[\s"'<(]+|[\s"'>).,]+$/g, "");
  if (!value) return null;
  const at = value.indexOf("#sheet=");
  return parseSetupLink(at === -1 ? `#sheet=${value}` : value.slice(at));
}
