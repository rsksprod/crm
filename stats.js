// Статистика за период. Деньги, лиды, переходы считаются за период; стадии и просрочки — на сейчас.
import { addDays, parseUserDate } from './dates.js';
import { STAGES } from './rules.js';

export function parsePeriod(text, today) {
  const t = String(text || '').trim().toLowerCase().replace('ё', 'е');
  let m;
  if (!t || t === 'месяц') return { from: today.slice(0, 8) + '01', to: today };
  if (t === 'неделя') return { from: addDays(today, -7), to: today };
  if (t === 'все время' || t === 'все') return { from: '2000-01-01', to: today };
  if ((m = t.match(/^(\d+)\s*(дня|дней|день)$/))) return { from: addDays(today, -m[1]), to: today };
  if ((m = t.match(/^(\d{1,2}\.\d{1,2}(?:\.\d{2,4})?)\s*-\s*(\d{1,2}\.\d{1,2}(?:\.\d{2,4})?)$/))) {
    // без года берём текущий, а не будущий
    const [from, to] = [m[1], m[2]].map((s) => parseUserDate(s.split('.').length < 3 ? `${s}.${today.slice(0, 4)}` : s, today));
    return from && to && from <= to ? { from, to } : null;
  }
  return null;
}

export function computeStats(db, { from, to }, today) {
  const all = (sql) => db.prepare(sql).all();
  const inP = (d) => !!d && d >= from && d <= to;
  const sum = (l) => l.reduce((s, r) => s + (r.amount || 0), 0);
  const clients = all('SELECT artist_id,date,status,amount FROM clients');
  const history = all('SELECT artist_id,date,action_type,comment FROM send_history');
  const artists = all('SELECT stage,hud,sud,added_date FROM artists');
  const leads = [...artists, ...all('SELECT added_date FROM email_blast')].filter((a) => inP(a.added_date)).length;

  const per = clients.filter((c) => inP(c.date));
  const by = (s) => per.filter((c) => c.status === s);
  const full = by('Оплачено (фулл)'), dep = by('Частично (деп)'), custom = by('Частично (кастом)');

  const stages = {}, moves = {};
  for (const a of artists) stages[a.stage] = (stages[a.stage] || 0) + 1;
  for (const h of history) {
    const m = inP(h.date) && /^CHANGE_(SUB)?STAGE$/.test(h.action_type) && String(h.comment).match(/Переход в\s+(\d+)/);
    if (m) moves[m[1]] = (moves[m[1]] || 0) + 1;
  }

  // просрочка: по артистам, берётся самая старая из HUD и SUD
  const late = artists.map((a) => [a.hud, a.sud].filter((d) => d && d < today).sort()[0]).filter(Boolean)
    .map((d) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5));

  const fu = full.map((c) => history.filter((h) => h.artist_id === c.artist_id && /^FOLLOW_?UP$/.test(h.action_type) && h.date <= c.date).length).sort((a, b) => a - b);
  const median = fu.length ? (fu[(fu.length - 1) >> 1] + fu[fu.length >> 1]) / 2 : 0;

  const buys = {};
  for (const c of clients) if (c.status === 'Оплачено (фулл)') buys[c.artist_id] = (buys[c.artist_id] || 0) + 1;
  const sent = new Set(history.filter((h) => /^(PACK|BEAT)_SENT$/.test(h.action_type)).map((h) => h.artist_id));
  const sentBought = [...sent].filter((id) => buys[id]).length;
  const r1 = (n) => Math.round(n * 10) / 10;
  const rows = (o, fn) => Object.entries(o).map(([k, n]) => [fn(k), n]);

  return {
    from, to, revenue: sum(per),
    groups: [
      ['Деньги', [['Полных продаж', `${full.length} на $${sum(full)}`], ['Депозитов', `${dep.length} на $${sum(dep)}`], ['Кастом-предоплат', `${custom.length} на $${sum(custom)}`], ['Средний чек (фулл)', full.length ? '$' + r1(sum(full) / full.length) : '—']]],
      ['Лиды', [['Новых за период', leads], ['Получили биты (всё время)', sent.size], ['Из них купили', sent.size ? `${sentBought} (${r1(sentBought / sent.size * 100)}%)` : 0]]],
      ['Покупатели', [['Всего', Object.keys(buys).length], ['Повторных', Object.values(buys).filter((n) => n >= 2).length], ['Фоллоу-апов до покупки, среднее', fu.length ? r1(fu.reduce((a, b) => a + b, 0) / fu.length) : '—'], ['Медиана', fu.length ? median : '—']]],
      ['Просрочка сейчас', [['Артистов', late.length], ['На 2 дня и больше', late.filter((d) => d >= 2).length], ['На 7 дней и больше', late.filter((d) => d >= 7).length], ['Средний возраст, дней', late.length ? r1(late.reduce((a, b) => a + b, 0) / late.length) : 0]]],
      ['Стадии сейчас', rows(stages, (k) => `${k}. ${STAGES[k] || '?'}`)],
      ['Переходы за период', rows(moves, (k) => `→ ${k}. ${STAGES[k] || '?'}`)],
    ],
  };
}
