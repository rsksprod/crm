export const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const fmtDMY = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');
export const DATE_RE = /^(\d{1,2}\.\d{1,2}(\.\d{2,4})?|\d{4}-\d{2}-\d{2})$/;

function valid(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const pad = (n) => String(n).padStart(2, '0');

// "25.12", "25.12.26", "25.12.2026", "2026-12-25". Без года: ближайшая будущая дата.
export function parseUserDate(s, today) {
  s = String(s || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return valid(+m[1], +m[2], +m[3]) ? s : null;
  if ((m = s.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?$/))) {
    const d = +m[1], mo = +m[2];
    let y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +today.slice(0, 4);
    if (!valid(y, mo, d)) return null;
    let iso = `${y}-${pad(mo)}-${pad(d)}`;
    if (!m[3] && iso < today) { y += 1; if (!valid(y, mo, d)) return null; iso = `${y}-${pad(mo)}-${pad(d)}`; }
    return iso;
  }
  return null;
}
