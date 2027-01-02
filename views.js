import { queueRows } from './actions.js';
import { todayIn } from './queue.js';
const ART = 'SELECT id,num,inst,contacts,stage,substage,hud,sud,lad,category,platform,account,ps_count,fu_count,packs_sent,new_beats FROM artists ORDER BY num';
export function bootstrap(db) {
  const today = todayIn(), all = (s) => db.prepare(s).all(), count = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
  return {
    today, queue: queueRows(db, today), artists: all(ART),
    packs: all('SELECT p.pack_id,p.beats_inside,p.source,o.pref_type,o.ord FROM beat_packs p LEFT JOIN pack_order o ON o.pack_id=p.pack_id ORDER BY o.pref_type IS NULL, o.pref_type, o.ord, p.pack_id'),
    clients: all('SELECT artist_id,inst,date,status,amount,beat,license_type FROM clients ORDER BY date DESC, rowid_ DESC'),
    reminders: all(`SELECT rowid_ AS id,artist_id,date,message FROM reminders WHERE status='ожидание' ORDER BY date LIMIT 100`),
    outbox: all("SELECT artist_id,pack_id,beat_ids,status,error FROM outbox WHERE status<>'отправлено'"),
    meta: { sender: db.prepare("SELECT value FROM meta WHERE key='sender'").get()?.value || '1', today, artists: count('artists'), blast: count('email_blast'), packs: count('beat_packs'), beats: count('beats') },
  };
}
export function card(db, id) {
  const artist = db.prepare('SELECT * FROM artists WHERE id=?').get(String(id).toLowerCase());
  if (!artist) throw new Error('not found');
  const all = (s) => db.prepare(s).all(artist.id);
  return {
    artist,
    history: all('SELECT date,action_type,comment FROM send_history WHERE artist_id=? ORDER BY date DESC, rowid_ DESC LIMIT 20'),
    clients: all('SELECT date,status,amount,beat,license_type FROM clients WHERE artist_id=? ORDER BY date DESC'),
    reminders: all(`SELECT rowid_ AS id,date,message FROM reminders WHERE artist_id=? AND status='ожидание' ORDER BY date`),
  };
}
