// Построение очереди. Чистые функции: данные на входе, строки очереди на выходе.
const BAD_SUBSTAGES = new Set(['3.3', '4.1', '4.2', '5.3', '9.5']);
const ANTI = new Set(['Тёплый', 'Купил', 'Постоянник']);
const PLATFORM_RANK = { mail: 1, imessage: 2, discord: 3, telegram: 4 };
const ACCOUNT_RANK = { '@rockstar__kiss': 1, '@rockstarkiss.wav': 2, '@rockstarkiss.mgmnt': 3, '@rockstar__kiss.mgmnt': 4 };
const PRIORITY_RANK = { 'очень высокий': 1, 'высокий': 2, 'обычный': 3, 'низкий': 4 };
export const ACTIONS = { SEND: 'Отправка', FOLLOW: 'Фоллоу ап', CONFIRM: 'РАССЫЛ/ОСТАВИТЬ/УДАЛИТЬ?' };
const ACTION_RANK = { [ACTIONS.SEND]: 1, [ACTIONS.FOLLOW]: 2, [ACTIONS.CONFIRM]: 3 };
const NEED = 'нужно выбрать';

const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const todayIn = (tz = process.env.TZ_NAME || 'Europe/Moscow') =>
  new Date().toLocaleDateString('en-CA', { timeZone: tz });

// Иммунитет хранится в COMMENT как imu:ДД.ММ.ГГГГ
export function immunityUntil(comment) {
  const m = String(comment || '').match(/imu:(\d{2})\.(\d{2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function priorityOf(a, daysAdded) {
  const sub = a.substage, st = a.stage, fu = a.fu_count || 0, ps = a.ps_count || 0;
  const bad = BAD_SUBSTAGES.has(sub) || a.category === 'Сомнительный';
  if (['3.2', '4.0', '5.0'].includes(sub) || ([3, 4, 5].includes(st) && !bad)) return 'очень высокий';
  const buyer = a.category === 'Купил' || a.category === 'Постоянник';
  if (bad || st === 8 || (!buyer && (fu >= 3 || ps >= 5))) return 'низкий';
  if (a.category === 'Тёплый' || a.category === 'Купил' || a.category === 'Постоянник'
    || (st === 0 && daysAdded != null && daysAdded <= 2)) return 'высокий';
  return 'обычный';
}

const letters = (id) => (String(id).match(/^[A-Za-z]+/) || [''])[0].toUpperCase();

function nextPack(a, ctx) {
  if (a.send_mode === 'New beats') return NEED;
  const sentList = (a.packs_sent || '').split(' ').filter(Boolean);
  if (!sentList.length) return NEED;
  // «последний» берём из истории (в packs_sent список отсортирован, а не по времени)
  const last = ctx.lastPack.get(a.id) || sentList[sentList.length - 1];
  const sent = new Set(sentList);
  if (last.startsWith('@')) {
    const m = last.match(/^(@[^_]+)_([^_]+)_(\d+)$/);
    if (!m) return NEED;
    const next = `${m[1]}_${m[2]}_${Number(m[3]) + 1}`;
    return ctx.packs.has(next) && !sent.has(next) ? next : NEED;
  }
  const type = ctx.typeOf.get(last) || letters(last);
  for (const p of ctx.order.get(type) || [])
    if (ctx.packs.get(p)?.source === 'Мой' && !sent.has(p)) return p;
  return NEED;
}

export function buildQueue({ artists, history = [], packs = [], order = [], today }) {
  const ctx = { packs: new Map(packs.map((p) => [p.pack_id, p])), order: new Map(), typeOf: new Map(), lastPack: new Map() };
  for (const o of [...order].sort((x, y) => x.ord - y.ord)) {
    if (!ctx.order.has(o.pref_type)) ctx.order.set(o.pref_type, []);
    ctx.order.get(o.pref_type).push(o.pack_id);
    ctx.typeOf.set(o.pack_id, o.pref_type);
  }
  const hs = history.filter((h) => h.action_type === 'PACK_SENT' && h.pack_id)
    .sort((x, y) => String(x.date).localeCompare(String(y.date)) || (x.rowid_ || 0) - (y.rowid_ || 0));
  for (const h of hs) ctx.lastPack.set(h.artist_id, h.pack_id);

  const rows = [];
  for (const a of artists) {
    if (!a.id) continue;
    const imu = immunityUntil(a.comment);
    const hasImmunity = !!imu && imu >= today;
    const daysAdded = a.added_date ? dayDiff(a.added_date, today) : null;
    const daysLad = a.lad ? dayDiff(a.lad, today) : null;
    const fu = a.fu_count || 0, ps = a.ps_count || 0;
    const trigger = (a.stage === 0 && daysAdded != null && daysAdded >= 7) || a.stage === 8 || fu > 5 || ps > 7
      || (a.stage === 1 && daysLad != null && daysLad >= 14);
    let action = '';
    if (trigger && !ANTI.has(a.category) && !hasImmunity) action = ACTIONS.CONFIRM;
    else if (a.sud && a.sud <= today) action = ACTIONS.SEND;
    else if (a.hud && a.hud <= today) action = ACTIONS.FOLLOW;
    if (!action) continue;

    const nb = (a.new_beats || '').split(' ').filter(Boolean).map(Number).filter(Number.isFinite);
    const nbLast = nb.length ? Math.max(...nb) : null;
    rows.push({
      id: a.id, inst: a.inst, contacts: a.contacts, stage: a.stage, substage: a.substage, types: a.types,
      pnb_sent: [a.packs_sent, nbLast != null ? `(NB last: ${nbLast})` : ''].filter(Boolean).join(' '),
      next_pnb: action === ACTIONS.SEND ? nextPack(a, ctx) : '',
      comment: a.comment, platform: a.platform, account: a.account, fu_count: fu,
      action_type: action, priority: priorityOf(a, daysAdded), added_date: a.added_date, send_mode: a.send_mode,
    });
  }

  const pl = (r) => PLATFORM_RANK[r.platform] || 90;
  const acc = (r) => ACCOUNT_RANK[r.account] || 99;
  const pr = (r) => PRIORITY_RANK[r.priority] || 99;
  const sendKind = (r) => (r.send_mode === 'New beats' ? 2 : 1);
  rows.sort((a, b) => {
    if (a.action_type !== b.action_type) return ACTION_RANK[a.action_type] - ACTION_RANK[b.action_type];
    if (a.action_type === ACTIONS.CONFIRM)
      return String(a.added_date).localeCompare(String(b.added_date)) || pr(a) - pr(b);
    if (pl(a) !== pl(b)) return pl(a) - pl(b);
    if (a.action_type === ACTIONS.SEND && sendKind(a) !== sendKind(b)) return sendKind(a) - sendKind(b);
    return pr(a) - pr(b) || acc(a) - acc(b);
  });
  return rows;
}
