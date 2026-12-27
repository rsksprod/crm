// Локальная копия базы + очередь неотправленных команд.
import { wrap } from './shim.js';
import { SCHEMA } from './schema.js';
import { runCommand, addLead } from './actions.js';
import { fmtDMY } from './dates.js';

export function createCore({ SQL, saved, save }) {
  const state = { snapshot: null, version: '', pending: [], ...saved };
  let db, busy = null;
  const dayOf = (at) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
  const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  const exec = (c) => {
    const opts = { today: dayOf(c.at), source: 'phone' };
    try { return c.lead ? addLead(db, c.lead, opts) : runCommand(db, c.text, opts); }
    catch (e) { return { ok: false, lines: ['Ошибка: ' + e.message] }; }
  };
  // id артистов, добавленных без сети, на ноутбуке могут оказаться другими: в следующих командах заменяем на ник
  const stable = (text) => {
    text = text.replace(/^(напоминание) #(\d+)/i, (m, w, n) => {
      const r = db.prepare('SELECT * FROM reminders WHERE rowid_=?').get(Number(n));
      return r ? `${w} ${r.artist_id} ${fmtDMY(r.date)}` : m;
    });
    for (const c of state.pending) if (c.newId) text = text.replace(new RegExp(`(^|\\s)${c.newId}(?=\\s|$)`, 'gi'), `$1@${c.lead ? c.lead.inst.replace(/^@/, '') : c.nick}`);
    return text;
  };
  function rebuild() {
    db?.raw.close();
    db = wrap(new SQL.Database());
    db.exec(SCHEMA);
    for (const [table, rows] of Object.entries(JSON.parse(state.snapshot || '{}'))) {
      for (const row of rows) {
        const cols = Object.keys(row);
        db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(cols.map((c) => row[c]));
      }
    }
    state.pending.forEach(exec);
  }
  rebuild();

  function run(input) {
    const c = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, at: new Date().toISOString(), ...input };
    if (c.text) c.text = stable(c.text);
    const before = changes(), last = db.prepare('SELECT MAX(num) AS n FROM artists').get().n || 0;
    const res = exec(c);
    if (changes() !== before) { // чтение (показать, статистика) никуда не отправляется
      const added = db.prepare('SELECT id,inst FROM artists WHERE num>?').get(last);
      if (added) { c.newId = added.id; c.nick = added.inst; }
      state.pending.push(c);
      save(state);
    }
    return res;
  }

  async function doSync(send) {
    const sent = state.pending.map(({ newId, nick, ...c }) => c);
    if (sent.length) await send({ op: 'push', commands: sent });
    const r = await send({ op: 'pull', ids: sent.map((c) => c.id), since: state.version });
    const failed = Object.values(r.results).filter((x) => !x.ok).flatMap((x) => x.lines);
    const changed = !!r.snapshot || Object.keys(r.results).length > 0;
    if (changed) {
      state.pending = state.pending.filter((c) => !r.results[c.id]);
      if (r.snapshot) { state.snapshot = r.snapshot; state.version = r.version; }
      rebuild();
      save(state);
    }
    return { changed, failed };
  }
  return {
    state, run, db: () => db,
    sync: (send) => (busy ||= doSync(send).finally(() => { busy = null; })),
  };
}
