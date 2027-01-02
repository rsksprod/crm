const ARTIST_COLS = `
  num INTEGER, inst TEXT, contacts TEXT,
  stage INTEGER, substage TEXT, substage_raw TEXT,
  hud TEXT, lad TEXT, sud TEXT, added_date TEXT,
  comment TEXT, platform TEXT, account TEXT, types TEXT,
  packs_sent TEXT, new_beats TEXT, category TEXT,
  fu_count INTEGER DEFAULT 0, ps_count INTEGER DEFAULT 0, send_mode TEXT DEFAULT 'All',
  updated_at TEXT`;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS artists (id TEXT PRIMARY KEY, ${ARTIST_COLS});
CREATE TABLE IF NOT EXISTS email_blast (id TEXT, ${ARTIST_COLS}, moved_at TEXT);
CREATE TABLE IF NOT EXISTS send_history (
  rowid_ INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT, action_type TEXT, artist_id TEXT, pack_id TEXT, beat_id TEXT,
  platform TEXT, added_by TEXT, comment TEXT);
CREATE INDEX IF NOT EXISTS idx_history_artist ON send_history(artist_id);
CREATE INDEX IF NOT EXISTS idx_history_date ON send_history(date);
CREATE TABLE IF NOT EXISTS clients (
  rowid_ INTEGER PRIMARY KEY AUTOINCREMENT,
  artist_id TEXT, inst TEXT, contacts TEXT, status TEXT, date TEXT, beat TEXT,
  license_type TEXT, amount REAL, comment TEXT, stage INTEGER, substage TEXT);
CREATE TABLE IF NOT EXISTS beat_packs (
  pack_id TEXT PRIMARY KEY, beats_inside TEXT, source TEXT, tg_owner TEXT, comment TEXT);
CREATE TABLE IF NOT EXISTS pack_order (
  pref_type TEXT, pack_id TEXT, ord INTEGER, PRIMARY KEY (pref_type, pack_id));
CREATE TABLE IF NOT EXISTS beats (
  beat_id TEXT PRIMARY KEY, file_name TEXT, telegram_file_id TEXT, file_type TEXT,
  added_at TEXT, local_path TEXT);
CREATE TABLE IF NOT EXISTS outbox (rowid_ INTEGER PRIMARY KEY AUTOINCREMENT, artist_id TEXT, pack_id TEXT, beat_ids TEXT, created TEXT, status TEXT, error TEXT, sender TEXT);
CREATE TABLE IF NOT EXISTS email_templates (type TEXT PRIMARY KEY, subject TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS reminders (
  rowid_ INTEGER PRIMARY KEY AUTOINCREMENT,
  artist_id TEXT, date TEXT, type TEXT, message TEXT, status TEXT, created_at TEXT);
`;

