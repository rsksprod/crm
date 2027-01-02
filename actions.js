// Выполнение команд: меняет базу и пишет историю. Всё в одной транзакции.
import { parse, FLAGS } from './commands.js';
import { buildQueue, ACTIONS, todayIn } from './queue.js';
import { addDays, fmtDMY, parseUserDate } from './dates.js';
import { computeStats, parsePeriod } from './stats.js';
import { STAGES, SUBSTAGES } from './rules.js';

const SEP = ' // ';
const NEED = 'нужно выбрать';
const appendComment = (old, add) => (old ? old + SEP + add : add);
const subLabel = (c) => (c ? `${c}. ${SUBSTAGES[c]}` : '');
const stageLabel = (s) => (s == null ? '—' : `${s}. ${STAGES[s]}`);
const letters = (id) => (String(id).match(/^[A-Za-z]+/) || [''])[0].toUpperCase();

function sortPacks(list) {
  const key = (p) => ({ pre: p.replace(/\d+$/, ''), n: Number((p.match(/\d+$/) || ['0'])[0]) });
  return [...new Set(list)].sort((a, b) => { const x = key(a), y = key(b); return x.pre.localeCompare(y.pre) || x.n - y.n; });
}
const sortNums = (list) => [...new Set(list)].sort((a, b) => Number(a) - Number(b));
const words = (s) => String(s || '').split(' ').filter(Boolean);

function getArtist(db, token) {
  const t = String(token || '').trim().toLowerCase();
  if (!t) return null;
  if (/^\d+$/.test(t)) return db.prepare('SELECT * FROM artists WHERE id=?').get('a' + t) || null;
  if (/^a\d+$/.test(t)) return db.prepare('SELECT * FROM artists WHERE id=?').get(t) || null;
  return db.prepare('SELECT * FROM artists WHERE inst=?').get(t.replace(/^@+/, '')) || null;
}
const who = (a) => `${a.id} @${a.inst}`;

function update(db, id, f, ctx) {
  f = { ...f, updated_at: new Date().toISOString() };
  const keys = Object.keys(f);
  db.prepare(`UPDATE artists SET ${keys.map((k) => `${k}=@${k}`).join(',')} WHERE id=@id`).run({ ...f, id });
}
function hist(db, ctx, h) {
  db.prepare(`INSERT INTO send_history (date,action_type,artist_id,pack_id,beat_id,platform,added_by,comment) VALUES (?,?,?,?,?,?,?,?)`)
    .run(ctx.today, h.action_type, h.artist_id, h.pack_id || '', h.beat_id || '', h.platform || '', ctx.source, h.comment || '');
}
function nextArtistNum(db) {
  const nums = [db.prepare('SELECT MAX(num) n FROM artists').get().n, db.prepare('SELECT MAX(num) n FROM email_blast').get().n];
  for (const r of db.prepare(`SELECT DISTINCT artist_id FROM send_history WHERE artist_id LIKE 'a%'`).all()) nums.push(parseInt(r.artist_id.slice(1), 10));
  return Math.max(0, ...nums.filter(Number.isFinite)) + 1;
}

// ---------- стадии ----------
function doStage(db, ctx, a, code, p) {
  const fl = FLAGS[code] || {};
  if (fl.require_date && !p.date) return [`Для «${subLabel(code)}» нужна дата. Добавь её в конец, например: 25.12`];
  const sub = fl.sub || code;
  const stage = fl.force_stage ?? parseInt(code, 10);
  const f = { substage: sub, substage_raw: subLabel(sub), lad: ctx.today };
  if (!fl.keep_stage) f.stage = stage;
  if (fl.hud_shift) f.hud = addDays(ctx.today, fl.hud_shift);
  if (fl.category) f.category = fl.category;
  const note = code === '1.2' && p.text ? `нравятся ${p.text}` : p.text;
  if (note) f.comment = appendComment(a.comment, note);
  update(db, a.id, f, ctx);
  if (fl.reminders && p.date) {
    for (const off of fl.reminders)
      db.prepare(`INSERT INTO reminders (artist_id,date,type,message,status,created_at) VALUES (?,?,?,?,?,?)`)
        .run(a.id, addDays(p.date, off), `stage_${code}`, `Напомнить про ${subLabel(sub)} для ${a.id}`, 'ожидание', ctx.today);
  }
  const st = f.stage ?? a.stage;
  hist(db, ctx, { action_type: 'CHANGE_SUBSTAGE', artist_id: a.id, platform: a.platform, comment: `Переход в ${stageLabel(st)} / ${subLabel(sub)}` });
  return [`${who(a)}: ${stageLabel(st)} / ${subLabel(sub)}`];
}

// ---------- действия ----------
function doFollowup(db, ctx, a) {
  update(db, a.id, { lad: ctx.today, hud: addDays(ctx.today, 2), fu_count: (a.fu_count || 0) + 1 }, ctx);
  hist(db, ctx, { action_type: 'FOLLOWUP', artist_id: a.id, platform: a.platform });
  return [`${who(a)}: фоллоу-ап записан (ФУ ${(a.fu_count || 0) + 1}), следующий ${fmtDMY(addDays(ctx.today, 2))}`];
}

// письмо ставится в очередь; отправляет ноутбук и только после успеха записывает отправку
function queueMail(db, ctx, a, packId, beatIds = []) {
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(a.contacts).trim())) return [`${who(a)}: в контактах нет одного email-адреса`];
  if (!packId && !beatIds.length) return [`${who(a)}: не указан пак или биты`];
  if (packId && packId !== 'ВПИС' && !db.prepare("SELECT 1 FROM beat_packs WHERE pack_id=? AND beats_inside<>''").get(packId)) return [`Пак ${packId} не найден или в нём нет битов`];
  const what = packId || beatIds.join(' ');
  if (db.prepare('SELECT 1 FROM outbox WHERE artist_id=? AND pack_id=? AND beat_ids=?').get(a.id, packId || '', beatIds.join(' '))
    && db.prepare("SELECT 1 FROM outbox WHERE artist_id=? AND pack_id=? AND beat_ids=? AND status<>'отправлено'").get(a.id, packId || '', beatIds.join(' '))) return [`${who(a)}: письмо ${what} уже в списке («письма»)`];
  const sender = ctx.sender || db.prepare("SELECT value FROM meta WHERE key='sender'").get()?.value || '1';
  db.prepare("INSERT INTO outbox (artist_id,pack_id,beat_ids,created,status,error,sender) VALUES (?,?,?,?,'ждёт','',?)").run(a.id, packId || '', beatIds.join(' '), ctx.today, sender);
  return [`${who(a)}: письмо ${what} поставлено в очередь (почта ${sender}), уйдёт с ноутбука`];
}

function doOutbox(db, what) {
  if (what === 'повторить') return [`Отправим повторно: ${db.prepare("UPDATE outbox SET status='ждёт', error='' WHERE status='ошибка'").run().changes}`];
  if (what === 'отменить') return [`Отменено писем: ${db.prepare("DELETE FROM outbox WHERE status IN ('ждёт','ошибка')").run().changes}`];
  const rows = db.prepare("SELECT * FROM outbox WHERE status<>'отправлено'").all();
  return rows.length ? rows.map((r) => `${r.artist_id} ${r.pack_id || r.beat_ids}: ${r.status}${r.error ? ' (' + r.error + ')' : ''}`) : ['Неотправленных писем нет'];
}

function doSend(db, ctx, a, { packId, beatIds = [], platform, live }) {
  const plat = platform || a.platform;
  if (live && plat === 'mail') return queueMail(db, ctx, a, packId, beatIds);
  const f = { lad: ctx.today, sud: addDays(ctx.today, 2) };
  const lines = [];
  if (a.stage === 0 && (a.ps_count || 0) === 0) {
    f.stage = 1; f.substage = '1.0'; f.substage_raw = subLabel('1.0'); f.hud = addDays(ctx.today, 5);
    lines.push('первая отправка: стадия 1, фоллоу ап через 5 дней');
  }
  if (beatIds.length) {
    f.new_beats = sortNums([...words(a.new_beats), ...beatIds]).join(' ');
    hist(db, ctx, { action_type: 'BEAT_SENT', artist_id: a.id, beat_id: beatIds.join(', '), platform: plat, comment: `Отправлены отдельные биты: ${beatIds.join(', ')}` });
    lines.unshift(`${who(a)}: отправлены биты ${beatIds.join(' ')}`);
  } else if (packId) {
    f.packs_sent = sortPacks([...words(a.packs_sent), packId]).join(' ');
    f.ps_count = (a.ps_count || 0) + 1;
    hist(db, ctx, { action_type: 'PACK_SENT', artist_id: a.id, pack_id: packId, platform: plat, comment: `Отправлен пак ${packId}` });
    lines.unshift(`${who(a)}: отправлен пак ${packId}, следующая отправка ${fmtDMY(f.sud)}`);
  } else return [`${who(a)}: не указан пак или биты. Пример: отправил DL10 ${a.id.slice(1)}`];
  update(db, a.id, f, ctx);
  return lines;
}

function doLeave(db, ctx, a, date) {
  const until = date || addDays(ctx.today, 7);
  const base = String(a.comment || '').replace(/(\s*\/\/\s*)?imu:\S*/gi, '').replace(/\s*\/\/\s*$/, '').trim();
  update(db, a.id, { comment: appendComment(base, `imu:${fmtDMY(until)}`) }, ctx);
  hist(db, ctx, { action_type: 'LEAVE', artist_id: a.id, platform: a.platform, comment: `Оставлен в базе (иммунитет до ${fmtDMY(until)})` });
  return [`${who(a)}: иммунитет до ${fmtDMY(until)}`];
}

function doDelete(db, ctx, a) {
  hist(db, ctx, { action_type: 'DELETE', artist_id: a.id, platform: a.platform, comment: 'Артист удален' });
  db.prepare('DELETE FROM reminders WHERE artist_id=?').run(a.id);
  db.prepare('DELETE FROM artists WHERE id=?').run(a.id);
  const hint = a.platform === 'imessage' ? `. Не забудь удалить чат и контакт ${a.contacts || ''} в iMessage` : '';
  return [`${who(a)}: удалён${hint}`];
}

function doBlast(db, ctx, a) {
  const cols = Object.keys(a);
  db.prepare(`INSERT INTO email_blast (${cols.join(',')},moved_at) VALUES (${cols.map((c) => '@' + c).join(',')},@moved_at)`).run({ ...a, lad: ctx.today, moved_at: ctx.today });
  db.prepare('DELETE FROM artists WHERE id=?').run(a.id);
  hist(db, ctx, { action_type: 'BLAST', artist_id: a.id, platform: a.platform, comment: 'Перенесен в рассыл' });
  return [`${who(a)}: перенесён в общий рассыл`];
}

function doComment(db, ctx, a, p) {
  if (p.mode === 'append') { update(db, a.id, { comment: appendComment(a.comment, p.text) }, ctx); return [`${who(a)}: комментарий добавлен`]; }
  if (p.mode === 'replace') { update(db, a.id, { comment: p.text }, ctx); return [`${who(a)}: комментарий заменён. Было: ${a.comment || '—'}`]; }
  update(db, a.id, { comment: '' }, ctx); return [`${who(a)}: комментарий удалён. Было: ${a.comment || '—'}`];
}

function doAdd(db, ctx, p) {
  const m = p.artist.match(/instagram\.com\/([^/?\s]+)/i);
  const inst = (m ? m[1] : p.artist).replace(/^@+/, '').toLowerCase();
  if (!inst) return ['Не указан ник артиста'];
  if (db.prepare('SELECT 1 FROM artists WHERE inst=?').get(inst) || db.prepare('SELECT 1 FROM email_blast WHERE inst=?').get(inst))
    return [`@${inst} уже есть в базе`];
  const num = nextArtistNum(db), id = 'a' + num;
  const sub = p.clarify ? '0.2' : '0.0';
  db.prepare(`INSERT INTO artists (id,num,inst,contacts,stage,substage,substage_raw,hud,lad,sud,added_date,comment,platform,account,types,packs_sent,new_beats,category,fu_count,ps_count,send_mode,updated_at)
    VALUES (?,?,?,?,0,?,?,?,?,NULL,?,?,?,?,?,'','','Стандарт',0,0,'All',?)`)
    .run(id, num, inst, p.contact, sub, subLabel(sub), addDays(ctx.today, 1), ctx.today, ctx.today, p.comment, p.platform, p.account, p.types, new Date().toISOString());
  return [`Добавлен ${id} @${inst} (${p.platform}${p.contact ? ', ' + p.contact : ''}), ${subLabel(sub)}, фоллоу ап завтра`];
}

function doPayment(db, ctx, p) {
  const a = getArtist(db, p.target);
  if (!a) return [`Не нашёл артиста: ${p.target}`];
  let code = p.action === 'deposit' ? '4.0' : p.action === 'custom_part' ? '9.3' : p.license === 'Custom' ? '6.2' : ['дил', 'деп'].includes(p.flag) ? '6.1' : '6.0';
  if (FLAGS[code]?.require_date && !p.date) return [`Для «${subLabel(code)}» нужна дата: добавь «до 26.12» в конец команды`];
  const status = p.action === 'deposit' ? 'Частично (деп)' : p.action === 'custom_part' ? 'Частично (кастом)'
    : p.flag === 'деп' ? 'Частично (деп)' : 'Оплачено (фулл)';
  const license = p.license || (p.action === 'custom_part' ? 'Custom' : 'Lease');
  const comment = [p.comment, p.amountRaw.includes('+') ? `сумма ${p.amountRaw}` : ''].filter(Boolean).join(' // ');
  db.prepare(`INSERT INTO clients (artist_id,inst,contacts,status,date,beat,license_type,amount,comment,stage,substage) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(a.id, a.inst, a.contacts, status, ctx.today, p.beat, license, p.amount, comment, a.stage, a.substage);
  const lines = doStage(db, ctx, a, code, { date: p.date, text: '' });
  if (code.startsWith('6.')) {
    const n = db.prepare(`SELECT COUNT(*) n FROM clients WHERE artist_id=? AND status='Оплачено (фулл)'`).get(a.id).n;
    if (n >= 2) { update(db, a.id, { stage: 7, substage: null, substage_raw: '', category: 'Постоянник' }, ctx); lines.push(`покупок ${n}: стадия 7. Постоянник`); }
    else update(db, a.id, { category: 'Купил' }, ctx);
  }
  lines.unshift(`Оплата записана: ${status}, $${p.amount} (${p.beat || '—'}) для ${who(a)}`);
  return lines;
}

function doNewPack(db, ctx, p) {
  if (db.prepare('SELECT 1 FROM beat_packs WHERE pack_id=?').get(p.packId)) return [`Пак ${p.packId} уже существует`];
  const vpis = p.packId.startsWith('@');
  if (!vpis && !p.beats.length) return ['Не указаны номера битов. Пример: новый битпак DL12 723 724 735'];
  const owner = vpis ? p.packId.split('_')[0] : '';
  db.prepare('INSERT INTO beat_packs (pack_id,beats_inside,source,tg_owner,comment) VALUES (?,?,?,?,?)')
    .run(p.packId, p.beats.join(' '), vpis ? 'Впис' : 'Мой', owner, p.comment);
  const lines = [`Пак ${p.packId} создан${p.beats.length ? ` (${p.beats.length} битов)` : ''}`];
  if (!vpis) {
    const type = letters(p.packId);
    const max = db.prepare('SELECT MAX(ord) m FROM pack_order WHERE pref_type=?').get(type).m || 0;
    let ord = p.order && p.order <= max ? p.order : max + 1;
    db.prepare('UPDATE pack_order SET ord=ord+1 WHERE pref_type=? AND ord>=?').run(type, ord);
    db.prepare('INSERT INTO pack_order (pref_type,pack_id,ord) VALUES (?,?,?)').run(type, p.packId, ord);
    lines.push(`порядок отправки ${type}: позиция ${ord}`);
    const bound = [];
    for (const a of db.prepare(`SELECT * FROM artists WHERE new_beats!=''`).all()) {
      const have = new Set(words(a.new_beats));
      if (!p.beats.every((b) => have.has(b))) continue;
      update(db, a.id, { new_beats: words(a.new_beats).filter((b) => !p.beats.includes(b)).join(' '), packs_sent: sortPacks([...words(a.packs_sent), p.packId]).join(' ') }, ctx);
      bound.push(a.id);
    }
    if (bound.length) lines.push(`у артистов ${bound.join(', ')} все биты уже были отправлены: пак добавлен в «Отправлено», биты убраны из «Новых»`);
  }
  return lines;
}

function doReminder(db, ctx, p) {
  let rows = db.prepare(`SELECT * FROM reminders WHERE status='ожидание' ORDER BY date`).all();
  if (!p.all) {
    if (p.target.startsWith('#')) rows = rows.filter((r) => r.rowid_ === Number(p.target.slice(1)));
    else {
      const a = getArtist(db, p.target);
      if (!a) return [`Не нашёл артиста: ${p.target}`];
      const date = p.date && parseUserDate(p.date.split('.').length === 2 ? `${p.date}.${ctx.today.slice(0, 4)}` : p.date, ctx.today);
      rows = rows.filter((r) => r.artist_id === a.id && (!p.date || r.date === date));
    }
  }
  if (!rows.length) return ['Подходящих напоминаний нет'];
  return rows.map((r) => {
    if (p.what === 'done') {
      db.prepare(`UPDATE reminders SET status='готово' WHERE rowid_=?`).run(r.rowid_);
      return `${r.artist_id}: напоминание на ${fmtDMY(r.date)} закрыто`;
    }
    const next = addDays(r.date > ctx.today ? r.date : ctx.today, p.days);
    db.prepare('UPDATE reminders SET date=? WHERE rowid_=?').run(next, r.rowid_);
    return `${r.artist_id}: напоминание отложено на ${fmtDMY(next)}`;
  });
}

function statsLines(db, ctx, period) {
  const range = parsePeriod(period, ctx.today);
  if (!range) return ['Не понял период. Примеры: статистика неделя, статистика 30 дней, статистика 1.12-20.12'];
  const s = computeStats(db, range, ctx.today);
  return [`${fmtDMY(s.from)} – ${fmtDMY(s.to)}: получено $${s.revenue}`, ...s.groups.flatMap(([g, rows]) => ['', g, ...rows.map(([k, v]) => `  ${k}: ${v}`)])];
}

// добавление из формы: поля уже разделены, разбирать текст не нужно
export function addLead(db, lead, { today = todayIn(), source = 'app' } = {}) {
  const s = (v) => String(v || '').trim();
  let contact = s(lead.contact);
  if (/^[0-9][0-9() \-]+$/.test(contact)) contact = '+1 ' + contact;
  const p = { artist: s(lead.inst), contact, platform: s(lead.platform) || 'other', account: s(lead.account), types: s(lead.types), comment: s(lead.comment), clarify: !!lead.clarify };
  if (!/^(@?[A-Za-z0-9._]+|https?:\/\/\S*instagram\.com\/\S+)$/.test(p.artist)) return { ok: false, lines: ['Ник инстаграм: латиница, цифры, точка и _, или ссылка на профиль'] };
  const lines = db.transaction(() => doAdd(db, { today, source }, p))();
  return { ok: lines[0].startsWith('Добавлен'), lines };
}

function doShow(db, a) {
  return [`${who(a)} | ${a.platform} ${a.contacts || ''} | ${a.account || '—'}`,
    `${stageLabel(a.stage)} / ${subLabel(a.substage) || '—'} | ${a.category}`,
    `HUD ${fmtDMY(a.hud) || '—'} | SUD ${fmtDMY(a.sud) || '—'} | LAD ${fmtDMY(a.lad) || '—'} | добавлен ${fmtDMY(a.added_date) || '—'}`,
    `Паки: ${a.packs_sent || '—'} | Новые биты: ${a.new_beats || '—'} | ФУ ${a.fu_count} | паков ${a.ps_count} | режим ${a.send_mode}`,
    `Тайпы: ${a.types || '—'}`, `Коммент: ${a.comment || '—'}`];
}

export function queueRows(db, today) {
  const all = (t) => db.prepare(`SELECT * FROM ${t}`).all();
  return buildQueue({ artists: all('artists'), history: all('send_history'), packs: all('beat_packs'), order: all('pack_order'), today });
}
export function formatQueue(rows, today) {
  const out = [`ОЧЕРЕДЬ на ${today}: ${rows.length} строк`]; let cur = '';
  for (const r of rows) {
    if (r.action_type !== cur) { cur = r.action_type; out.push('', `== ${cur} ==`); }
    out.push([r.id, '@' + r.inst, `${r.stage ?? '?'}/${r.substage ?? '-'}`, r.platform, r.account, r.next_pnb || '-', r.priority].join(' | '));
  }
  return out;
}

function doConfirm(db, ctx, p) {
  const want = { send: ACTIONS.SEND, followup: ACTIONS.FOLLOW, blast: ACTIONS.CONFIRM, delete: ACTIONS.CONFIRM, leave: ACTIONS.CONFIRM }[p.what];
  const rows = queueRows(db, ctx.today).filter((r) => r.action_type === want);
  let chosen;
  const lines = [];
  if (p.all) {
    if (!['send', 'followup'].includes(p.what)) return ['«все» поддерживается только для отправки и фоллоу апа'];
    chosen = rows.filter((r) => !p.platform || r.platform === p.platform);
  } else {
    if (!p.targets.length) return ['Не указаны артисты. Пример: подтвердить отправка почта 12 15'];
    chosen = [];
    for (const t of p.targets) {
      const a = getArtist(db, t);
      const r = a && rows.find((x) => x.id === a.id);
      if (!a) lines.push(`Не нашёл артиста: ${t}`);
      else if (!r) lines.push(`${who(a)}: нет в очереди с действием «${want}»`);
      else chosen.push(r);
    }
  }
  if (!chosen.length && !lines.length) return ['Нет подходящих строк в очереди'];
  for (const r of chosen) {
    const a = db.prepare('SELECT * FROM artists WHERE id=?').get(r.id);
    if (p.what === 'followup') lines.push(...doFollowup(db, ctx, a));
    else if (p.what === 'blast') lines.push(...doBlast(db, ctx, a));
    else if (p.what === 'delete') lines.push(...doDelete(db, ctx, a));
    else if (p.what === 'leave') lines.push(...doLeave(db, ctx, a, p.date));
    else {
      const next = r.next_pnb;
      if (!next || next === NEED) lines.push(`${who(a)}: нечего отправлять (${NEED}). Используй: отправил DL10 ${a.id.slice(1)}`);
      else if (/^\d+$/.test(next)) lines.push(...doSend(db, ctx, a, { beatIds: [next], live: true }));
      else lines.push(...doSend(db, ctx, a, { packId: next, live: true }));
    }
  }
  return lines;
}

export function runCommand(db, text, { today = todayIn(), source = 'app' } = {}) {
  const p = parse(text, today);
  const ctx = { today, source, sender: p.sender };
  const run = db.transaction(() => {
    const each = (targets, fn) => {
      if (!targets.length) return ['Не указан артист'];
      return targets.flatMap((t) => { const a = getArtist(db, t); return a ? fn(a) : [`Не нашёл артиста: ${t}`]; });
    };
    switch (p.type) {
      case 'stage': { const a = getArtist(db, p.target); return a ? doStage(db, ctx, a, p.code, p) : [`Не нашёл артиста: ${p.target || '(не указан)'}`]; }
      case 'followup': return each(p.targets, (a) => doFollowup(db, ctx, a));
      case 'send': return each(p.targets, (a) => doSend(db, ctx, a, p));
      case 'leave': return each(p.targets, (a) => doLeave(db, ctx, a, p.date));
      case 'delete': return each(p.targets, (a) => doDelete(db, ctx, a));
      case 'blast': return each(p.targets, (a) => doBlast(db, ctx, a));
      case 'comment': return each([p.target], (a) => doComment(db, ctx, a, p));
      case 'add': return doAdd(db, ctx, p);
      case 'payment': return doPayment(db, ctx, p);
      case 'newpack': return doNewPack(db, ctx, p);
      case 'confirm': return doConfirm(db, ctx, p);
      case 'show': return each([p.target], (a) => doShow(db, a));
      case 'clients': return each([p.target], (a) => {
        const rows = db.prepare('SELECT * FROM clients WHERE artist_id=? ORDER BY date').all(a.id);
        return rows.length ? [`История покупок ${who(a)}:`, ...rows.map((r) => `${fmtDMY(r.date)} — ${r.status}, $${r.amount}, ${r.beat} (${r.license_type})`)] : [`${who(a)}: покупок нет`];
      });
      case 'reminder': return doReminder(db, ctx, p);
      case 'sender': {
        db.prepare("INSERT OR REPLACE INTO meta (key,value) VALUES ('sender',?)").run(p.sender);
        return [`Почта по умолчанию: ${p.sender}`];
      }
      case 'outbox': return doOutbox(db, p.what);
      case 'vpis': return each(p.targets, (a) => queueMail(db, ctx, a, 'ВПИС'));
      case 'stats': return statsLines(db, ctx, p.period);
      case 'queue': return formatQueue(queueRows(db, today), today);
      default: return ['Не распознал команду'];
    }
  });
  try { return { ok: p.type !== 'unknown', lines: run() }; }
  catch (e) { return { ok: false, lines: [`Ошибка: ${e.message}`] }; }
}
