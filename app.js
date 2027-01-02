'use strict';
// ---------- справочники ----------
const STAGES = { 0: 'Новый лид', 1: 'Отправил биты', 2: 'Назвал цены', 3: 'Согласен на покупку', 4: 'Депозит', 5: 'Обещал оплатить', 6: 'Купил', 7: 'Постоянник', 8: 'Потерян/Холодный', 9: 'Кастом' };
const SUBS = { '0.0': 'Ожидаю ответ', '0.1': 'Номер не работает', '0.2': 'Уточняю тайп', '0.3': 'Ожидаю впис', '1.0': 'Нет реакции', '1.1': 'Нравятся биты', '1.2': 'Нравятся конкретные', '1.3': 'Только эмодзи', '1.4': 'Откладывает', '1.5': 'Есть демо', '1.6': 'Попросил еще', '1.7': 'Не его стиль', '2.0': 'Просто назвал', '2.1': 'Ок', '2.2': 'Дорого', '2.3': 'Предложил дил', '2.4': 'Предложил депозит', '3.0': 'Согласен вербально', '3.1': 'Да, но not paid yet', '3.2': 'Заплачу позже', '3.3': 'Тянет долго', '4.0': 'Внес депозит', '4.1': 'Исчез после депозита', '4.2': 'Депозит истёк', '5.0': 'Сказал сегодня', '5.1': 'Сказал позже на неделе', '5.2': 'Несколько задержек', '5.3': 'Исчез', '6.0': 'Фулл цена', '6.1': 'Дил / Деп', '6.2': 'Кастом', '8.0': 'Игнор', '8.1': 'Перестал отвечать', '9.0': 'Попросил кастом', '9.1': 'Хочет дешево', '9.2': 'В процессе', '9.3': 'Оплатил часть', '9.4': 'Должен доплатить', '9.5': 'Исчез в процессе' };
// [подпись, команда, что спросить: '' | 'date' | 'text']
const STAGE_MENU = [
  ['Новый лид', [['Номер не работает', 'номер не работает'], ['Уточняю тайп', 'уточняю тайп'], ['Ожидаю впис', 'ожидаю впис']]],
  ['Реакция на биты', [['Нравятся биты', 'нравятся биты'], ['Нравятся конкретные', 'нравятся конкретные', 'text'], ['Только эмодзи', 'только эмодзи'], ['Откладывает', 'откладывает прослушку'], ['Есть демка', 'есть демка'], ['Попросил еще', 'попросил еще биты'], ['Не понравились', 'не понравились биты']]],
  ['Цены', [['Назвал цены', 'назвал цены'], ['Цены ок', 'цены ок'], ['Дорого', 'цены дорого'], ['Предложил дил', 'дил'], ['Предложил депозит', 'деп']]],
  ['Покупка', [['Согласен', 'согласен на покупку'], ['Нет зп', 'да но пока нет зп'], ['Заплачу позже', 'заплачу позже', 'date'], ['Тянет', 'тянет с покупкой']]],
  ['Депозит', [['Внес депозит', 'внес деп', 'date'], ['Исчез после депа', 'исчез после депа']]],
  ['Обещал оплатить', [['Сказал сегодня', 'сказал сегодня'], ['Позже на неделе', 'сказал позже на неделе'], ['Несколько задержек', 'несколько задержек'], ['Исчез', 'исчез']]],
  ['Потерян', [['Игнор', 'игнор'], ['Перестал отвечать', 'перестал отвечать']]],
  ['Кастом', [['Попросил кастом', 'попросил кастом'], ['Хочет дешево', 'хочет кастом дешево'], ['В процессе', 'кастом в процессе'], ['Оплатил часть', 'оплатил часть кастома', 'date'], ['Должен доплатить', 'должен доплатить за кастом', 'date'], ['Исчез', 'исчез в процессе кастома']]],
];
const TABS = [['queue', 'Очередь'], ['artists', 'Артисты'], ['beats', 'Биты'], ['money', 'Деньги'], ['more', 'Ещё']];
const ARTIST_FILTERS = [['all', 'Все', () => true], ['new', 'Новые', (a) => a.stage === 0], ['beats', 'Биты', (a) => a.stage === 1], ['prices', 'Цены', (a) => a.stage === 2],
  ['pay', 'Оплата', (a) => [3, 4, 5].includes(a.stage)], ['bought', 'Купили', (a) => [6, 7].includes(a.stage)], ['cold', 'Холодные', (a) => a.stage === 8], ['custom', 'Кастом', (a) => a.stage === 9]];

// ---------- утилиты ----------
const h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; e.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
  return e;
};
const $ = (s) => document.querySelector(s);
const dmy = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '—');
const dmyFull = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '—');
const stageText = (s) => (s == null ? '—' : `${s}. ${STAGES[s] || ''}`);
const subText = (c) => (c ? `${c}. ${SUBS[c] || ''}` : '—');
const plat = (p) => ({ imessage: 'iMessage', mail: 'Почта', discord: 'Discord', telegram: 'Telegram' }[p] || 'Другое');

const state = { tab: 'queue', queue: null, artists: [], filter: 'all', q: '', expanded: null, cardId: null, card: null, mail: new Set(), packs: null, clients: null, reminders: null, meta: null, period: 'месяц', stats: null, offline: false, fail: null };

async function api(path, opts = {}) {
  const res = await window.crm.api(path, opts);
  state.offline = !window.crm.online; state.fail = null;
  return res;
}
async function linkSettings() {
  const s = window.crm.settings();
  const v = await modal('Связь с Google', [{ key: 'url', label: 'Ссылка скрипта (…/exec)', value: s.url }, { key: 'key', label: 'Ключ', type: 'password', value: s.key }], 'Сохранить');
  if (!v) return;
  toast(['Подключаюсь…'], true);
  await window.crm.setSettings(v.url, v.key);
  toast([window.crm.online ? 'Связь есть' : 'Нет связи: ' + window.crm.error], window.crm.online);
  render();
}
function apply(d) {
  try { localStorage.setItem('crm:boot', JSON.stringify(d)); } catch { /* нет места: не страшно */ }
  state.queue = { today: d.today, rows: d.queue }; state.artists = d.artists; state.packs = d.packs;
  state.clients = d.clients; state.reminders = d.reminders; state.meta = d.meta; state.outbox = d.outbox || []; state.stats = null;
}
function banner() {
  const el = $('#banner'), c = window.crm;
  const msg = state.fail ? 'Не удалось открыть базу на устройстве. Перезапусти приложение.'
    : !c.settings().url ? 'Связь не настроена: вкладка «Ещё» → «Настроить связь».'
    : c.online ? '' : 'Нет связи. Всё работает на устройстве и отправится позже.';
  el.textContent = msg; el.hidden = !msg;
}
function toast(lines, ok = true) {
  const box = $('#toast');
  const t = h('div', { class: 't' + (ok ? '' : ' err') }, lines.join('\n'));
  box.append(t); setTimeout(() => t.remove(), 6000);
}

// ---------- модальные окна ----------
function modal(title, fields, okText = 'OK', extra) {
  return new Promise((resolve) => {
    const ov = $('#overlay');
    const inputs = {};
    const close = (v) => { ov.hidden = true; ov.replaceChildren(); resolve(v); };
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); const v = {}; for (const k in inputs) v[k] = inputs[k].value.trim(); close(v); } },
      h('h2', null, title),
      ...fields.map((f) => { const i = f.options ? h('select', null, f.options.map(([val, text]) => h('option', { value: val }, text))) : h('input', { type: f.type || 'text', placeholder: f.placeholder || '', value: f.value || '', autocapitalize: 'off', autocorrect: 'off' }); if (f.options && f.value != null) i.value = f.value; inputs[f.key] = i; return h('div', { class: 'field' }, h('label', null, f.label), i); }),
      extra || null,
      h('div', { class: 'mbtns' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => close(null) }, 'Отмена'), h('button', { class: 'btn red', type: 'submit' }, okText)));
    ov.replaceChildren(h('div', { class: 'modal' }, form)); ov.hidden = false;
    ov.onclick = (e) => { if (e.target === ov) close(null); };
    const first = form.querySelector('input'); if (first) setTimeout(() => first.focus(), 30);
  });
}
const confirmBox = async (title, okText = 'Да') => !!(await modal(title, [], okText));

// ---------- выполнение команд ----------
async function run(text, { quiet } = {}) {
  try {
    const res = await api('/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    toast(res.lines, res.ok);
    if (res.data) { apply(res.data); if (state.cardId) loadCard(state.cardId, true); }
    banner(); render();
    return res;
  } catch (e) {
    state.fail = true; banner();
    toast(['Команда не выполнена: ' + e.message], false);
    return { ok: false, lines: [] };
  }
}
let inflight = null, lastRefresh = 0;
function refreshAll() {
  if (inflight) return inflight;
  inflight = (async () => {
    try { apply(await api('/api/bootstrap')); state.offline = false; if (state.cardId) await loadCard(state.cardId, true); }
    catch { if (state.queue) state.offline = true; else state.fail = true; }
    finally { inflight = null; lastRefresh = Date.now(); banner(); render(); }
  })();
  return inflight;
}

// ---------- меню стадий ----------
async function stageMenu(id) {
  const ov = $('#overlay');
  const pick = (cmd, ask) => async () => {
    ov.hidden = true; ov.replaceChildren();
    let tail = '';
    if (ask === 'date') { const v = await modal('Дата', [{ key: 'd', label: 'Когда', type: 'date' }]); if (!v || !v.d) return; tail = ' ' + v.d; }
    if (ask === 'text') { const v = await modal('Номера битов', [{ key: 't', label: 'Какие понравились (через пробел)', placeholder: '720 721' }]); if (!v) return; tail = v.t ? ' ' + v.t : ''; }
    await run(`${cmd} ${id}${tail}`);
  };
  const body = STAGE_MENU.flatMap(([g, items]) => [h('div', { class: 'gname' }, g), h('div', { class: 'gbtns' }, items.map(([label, cmd, ask]) => h('button', { class: 'chip', onclick: pick(cmd, ask) }, label)))]);
  ov.replaceChildren(h('div', { class: 'modal' }, h('h2', null, 'Сменить стадию'), ...body, h('div', { class: 'mbtns' }, h('button', { class: 'btn ghost', onclick: () => { ov.hidden = true; } }, 'Закрыть'))));
  ov.hidden = false; ov.onclick = (e) => { if (e.target === ov) ov.hidden = true; };
}

// ---------- общие действия над артистом ----------
async function sendPack(id) {
  const mail = state.artists.find((x) => x.id === id)?.platform === 'mail';
  const fields = [{ key: 'p', label: 'Пак (DL10) или номера битов через пробел', placeholder: 'DL10  или  761 762' }];
  if (mail) fields.unshift({ key: 'how', label: 'Что сделать', options: [['send', 'Отправить письмом'], ['log', 'Только записать: уже отправил сам'], ['vpis', 'Отправить впис-биты из папки']] }, { key: 'box', label: 'С какой почты', options: [['', 'По умолчанию'], ['1', 'Почта 1 (старая)'], ['2', 'Почта 2 (новая)']] });
  const v = await modal('Отправка', fields, 'Готово');
  if (!v) return;
  const box = v.box ? ` ящик${v.box}` : '';
  if (v.how === 'vpis') { await run(`впис отправить ${id}${box}`); return; }
  if (!v.p) return;
  const [verb, tail] = v.how === 'send' ? ['отправить', ' почта' + box] : ['отправил', ''];
  await run(/^[\d\s]+$/.test(v.p) ? `${verb} ${id} биты ${v.p}${tail}` : `${verb} ${v.p.split(/\s+/)[0]} ${id}${tail}`);
}
async function paymentForm(id) {
  const v = await modal('Записать оплату', [
    { key: 'beat', label: 'Бит или пак', placeholder: 'DL9 или 761' }, { key: 'amount', label: 'Сумма, $', type: 'number', placeholder: '150' },
    { key: 'kind', label: 'Тип: фулл, дил или деп (пусто = фулл)', placeholder: 'фулл' }, { key: 'lic', label: 'Лицензия: лиз, экс или кастом', value: 'лиз' }], 'Записать');
  if (!v || !v.beat || !v.amount) return;
  const kind = ['дил', 'деп'].includes(v.kind.toLowerCase()) ? ' ' + v.kind.toLowerCase() : '';
  if (kind.trim() === 'деп') { const d = await modal('Срок остатка', [{ key: 'd', label: 'Когда должен докинуть', type: 'date' }]); if (!d || !d.d) return; await run(`внес деп ${id} ${v.beat} за ${v.amount} до ${d.d}`); return; }
  await run(`купил ${id} ${v.beat} за ${v.amount}${kind} ${v.lic || 'лиз'}`);
}
async function immunity(id) {
  const v = await modal('Иммунитет', [{ key: 'd', label: 'До какой даты (пусто = 7 дней)', type: 'date' }], 'Включить');
  if (!v) return; await run(`иммунитет ${id}${v.d ? ' до ' + v.d : ''}`);
}
async function dangerous(text, cmd) { if (await confirmBox(text, 'Да, выполнить')) { await run(cmd); if (/удал|рассыл/.test(cmd)) closeCard(); } }

async function newLead() {
  let v = {};
  for (;;) {
    const fld = (key, label, extra) => ({ key, label, value: v[key], ...extra });
    v = await modal('Новый лид', [
      fld('inst', 'Инстаграм: ник или ссылка'), fld('contact', 'Контакт: номер, почта, ник'),
      fld('platform', 'Платформа', { options: [['imessage', 'iMessage'], ['mail', 'Почта'], ['telegram', 'Telegram'], ['discord', 'Discord'], ['whatsapp', 'WhatsApp'], ['cloud', 'Облако'], ['other', 'Другое']] }),
      fld('account', 'С какого аккаунта писал', { options: ['', '@ydasound', '@ydasound.wav', '@ydasound_mgmnt', '@ydasound.mgmnt'].map((a) => [a, a || 'не указан']) }),
      fld('types', 'Тайпы через запятую'), fld('clarify', 'Подстадия', { options: [['', 'Ожидаю ответ'], ['1', 'Уточняю тайп']] }), fld('comment', 'Комментарий')], 'Добавить');
    if (!v || !v.inst) return;
    try {
      const res = await api('/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) });
      toast(res.lines, res.ok); apply(res.data); render();
      if (res.ok) return;
    } catch { toast(['Лид не добавлен: нет связи с сервером'], false); }
  }
}
const remButtons = (r) => h('div', { class: 'line', style: 'flex:none' }, h('button', { class: 'btn small', onclick: () => run(`напоминание #${r.id} отложить 3`) }, '+3 дня'), h('button', { class: 'btn small', onclick: () => run(`напоминание #${r.id} готово`) }, 'Готово'));

// ---------- очередь ----------
function queueRow(r) {
  const open = state.expanded === r.id;
  const hot = r.priority === 'очень высокий' || r.priority === 'высокий';
  const isMail = r.action_type === 'Отправка' && r.platform === 'mail';
  const head = h('div', { class: 'rowhead', onclick: () => { state.expanded = open ? null : r.id; render(); } },
    h('div', { class: 'left' },
      isMail ? h('button', { class: 'chk' + (state.mail.has(r.id) ? ' on' : ''), 'aria-label': 'Выбрать', onclick: (e) => { e.stopPropagation(); state.mail.has(r.id) ? state.mail.delete(r.id) : state.mail.add(r.id); render(); } }) : null,
      h('div', null, h('button', { class: 'nick', onclick: (e) => { e.stopPropagation(); openCard(r.id); } }, '@' + r.inst), h('div', { class: 'meta' }, `${r.id} · ${r.substage ? subText(r.substage) : stageText(r.stage)}`))),
    h('div', { class: 'right' }, r.action_type === 'Отправка' ? h('div', { class: 'pk' }, r.next_pnb || '—') : null, h('div', { class: 'pr' + (hot ? ' hot' : '') }, r.priority)));
  const acts = [];
  if (open) {
    if (r.action_type === 'Отправка') {
      const next = r.next_pnb;
      if (next && next !== 'нужно выбрать') acts.push(h('button', { class: 'btn red', onclick: () => run(`подтвердить отправка ${r.platform === 'mail' ? 'почта' : r.platform === 'imessage' ? 'аймес' : ''} ${r.id}`) }, r.platform === 'mail' ? `Подтвердить отправку ${next}` : `Готово: отправил ${next}`));
      else acts.push(h('button', { class: 'btn red', onclick: () => sendPack(r.id) }, 'Выбрать пак или биты'));
      if (r.platform === 'mail') acts.push(h('div', { class: 'meta' }, 'Письмо через Gmail пока не уходит: запись только в базе (этап 8).'));
    } else if (r.action_type === 'Фоллоу ап') acts.push(h('button', { class: 'btn red', onclick: () => run(`подтвердить фоллоу ${r.id}`) }, 'Фоллоу ап сделан'));
    else acts.push(h('div', { class: 'line' }, h('button', { class: 'btn red', onclick: () => run(`подтвердить оставить ${r.id}`) }, 'Оставить (7 дней)'), h('button', { class: 'btn', onclick: () => dangerous(`Перенести @${r.inst} в рассыл?`, `подтвердить рассыл ${r.id}`) }, 'В рассыл')),
      h('button', { class: 'btn danger', onclick: () => dangerous(`Удалить @${r.inst} из базы?`, `подтвердить удалить ${r.id}`) }, 'Удалить'));
    acts.push(h('div', { class: 'line' }, h('button', { class: 'btn', onclick: () => stageMenu(r.id) }, 'Стадия'), h('button', { class: 'btn', onclick: () => openCard(r.id) }, 'Карточка')));
  }
  return h('div', { class: 'row' + (open ? ' open' : '') }, head, open ? h('div', { class: 'acts' }, acts) : null);
}
function renderQueue() {
  const rows = state.queue?.rows;
  if (!rows) return h('div', { class: 'empty' }, state.fail ? ['Нет данных. ', h('button', { class: 'btn small', onclick: () => refreshAll() }, 'Повторить')] : 'Загрузка…');
  const by = (f) => rows.filter(f);
  const send = by((r) => r.action_type === 'Отправка'), fu = by((r) => r.action_type === 'Фоллоу ап'), conf = by((r) => r.action_type === 'РАССЫЛ/ОСТАВИТЬ/УДАЛИТЬ?');
  const out = [h('h1', null, 'Очередь'), h('div', { class: 'sub' }, `${dmyFull(state.queue.today)} · ${rows.length} задач`)];
  out.push(h('div', { class: 'chips' }, h('span', { class: 'chip on' }, `Отправка ${send.length}`), h('span', { class: 'chip' }, `Фоллоу ап ${fu.length}`), h('span', { class: 'chip' }, `Решение ${conf.length}`)));
  const sec = (title, list, extra) => list.length ? [h('div', { class: 'sec' }, h('span', null, `${title} · ${list.length}`), extra || null), list.map(queueRow)] : [];
  const mail = send.filter((r) => r.platform === 'mail'), im = send.filter((r) => r.platform === 'imessage'), other = send.filter((r) => r.platform !== 'mail' && r.platform !== 'imessage');
  const sel = [...state.mail].filter((id) => mail.some((r) => r.id === id));
  out.push(sec('Отправка · iMessage', im), sec('Отправка · Почта', mail, mail.length ? h('button', { class: 'chip' + (sel.length ? ' on' : ''), onclick: () => (sel.length ? run(`подтвердить отправка почта ${sel.join(' ')}`).then(() => state.mail.clear()) : (mail.forEach((r) => state.mail.add(r.id)), render())) }, sel.length ? `Подтвердить ${sel.length}` : 'Выбрать все') : null),
    sec('Отправка · Другое', other), sec('Фоллоу ап', fu), sec('Решение: рассыл, оставить, удалить', conf));
  if (!rows.length) out.push(h('div', { class: 'empty' }, 'На сегодня задач нет'));
  return out;
}

// ---------- артисты ----------
function renderArtists() {
  const f = ARTIST_FILTERS.find((x) => x[0] === state.filter) || ARTIST_FILTERS[0];
  const q = state.q.toLowerCase().replace(/^@/, '');
  const list = state.artists.filter((a) => f[2](a) && (!q || a.inst.includes(q) || a.id === q || a.id === 'a' + q || (a.contacts || '').toLowerCase().includes(q)));
  return [h('h1', null, 'Артисты'), h('div', { class: 'sub' }, `${state.artists.length} в базе`), h('button', { class: 'btn red', onclick: newLead }, 'Новый лид'),
    h('input', { class: 'search', type: 'search', placeholder: 'Ник, ID или контакт…', value: state.q, 'aria-label': 'Поиск', oninput: (e) => { state.q = e.target.value; const pos = e.target.selectionStart; render(); const i = $('.search'); i.focus(); i.setSelectionRange(pos, pos); } }),
    h('div', { class: 'chips' }, ARTIST_FILTERS.map(([k, label, fn]) => h('button', { class: 'chip' + (state.filter === k ? ' on' : ''), onclick: () => { state.filter = k; render(); } }, `${label} ${state.artists.filter(fn).length}`))),
    list.length ? list.map((a) => h('div', { class: 'row' }, h('div', { class: 'rowhead', onclick: () => openCard(a.id) },
      h('div', null, h('div', { class: 'nick' }, '@' + a.inst), h('div', { class: 'meta' }, `${a.id} · ${a.substage ? subText(a.substage) : stageText(a.stage)}`)),
      h('div', { class: 'right' }, h('div', { class: 'pk' }, `PS ${a.ps_count}`), h('div', { class: 'pr' }, a.hud ? 'HUD ' + dmy(a.hud) : a.sud ? 'SUD ' + dmy(a.sud) : ' '))))) : h('div', { class: 'empty' }, 'Никого не найдено')];
}

// ---------- карточка ----------
async function loadCard(id, silent) {
  try { state.card = await api('/api/artist/' + encodeURIComponent(id)); }
  catch { if (!silent) toast(['Не удалось загрузить карточку'], false); state.card = null; }
  renderCard();
}
function openCard(id) { state.cardId = id; $('#card').classList.add('open'); loadCard(id); }
function closeCard() { state.cardId = null; state.card = null; $('#card').classList.remove('open'); renderCard(); }
function renderCard() {
  const el = $('#card');
  if (!state.cardId || !state.card) { el.replaceChildren(h('div', { class: 'empty' }, state.cardId ? 'Загрузка…' : 'Выбери артиста, чтобы увидеть карточку')); if (state.cardId) el.prepend(h('button', { class: 'back', onclick: closeCard }, '‹ Назад')); return; }
  const { artist: a, history, clients, reminders } = state.card;
  const kv = (k, v) => h('div', { class: 'kv' }, h('span', null, k), h('span', null, v || '—'));
  el.replaceChildren(
    h('button', { class: 'back', onclick: closeCard }, '‹ Назад'),
    h('h1', null, '@' + a.inst), h('div', { class: 'sub' }, `${a.id} · ${plat(a.platform)} · ${a.contacts || 'без контакта'} · ${a.account || '—'}`),
    h('div', { class: 'box stagebox' }, h('div', null, h('div', { class: 'meta' }, 'СТАДИЯ'), h('div', { class: 'nick' }, stageText(a.stage)), h('div', { class: 'meta' }, a.substage ? subText(a.substage) : ''), h('div', { class: 'meta' }, a.category)), h('button', { class: 'btn', onclick: () => stageMenu(a.id) }, 'Сменить')),
    h('div', { class: 'grid3' }, h('div', null, h('span', { class: 'meta' }, 'HUD'), h('b', null, dmy(a.hud))), h('div', null, h('span', { class: 'meta' }, 'SUD'), h('b', null, dmy(a.sud))), h('div', null, h('span', { class: 'meta' }, 'LAD'), h('b', null, dmy(a.lad)))),
    h('div', { class: 'box' }, kv('Отправлено паков', `${a.packs_sent || '—'} (${a.ps_count})`), kv('Новые биты', a.new_beats), kv('Фоллоу-апов', String(a.fu_count)), kv('Режим отправки', a.send_mode), kv('Тайпы', a.types), kv('Добавлен', dmyFull(a.added_date)), kv('Комментарий', a.comment)),
    h('div', { class: 'btns' }, h('button', { class: 'btn red', onclick: () => run(`фоллоу ап ${a.id}`) }, 'Фоллоу ап'), h('button', { class: 'btn', onclick: () => sendPack(a.id) }, 'Отправить пак'),
      h('button', { class: 'btn', onclick: () => paymentForm(a.id) }, 'Оплата'), h('button', { class: 'btn', onclick: () => immunity(a.id) }, 'Иммунитет'),
      h('button', { class: 'btn', onclick: async () => { const v = await modal('Комментарий', [{ key: 't', label: 'Добавить к комментарию' }], 'Добавить'); if (v && v.t) run(`коммент ${a.id} ${v.t}`); } }, 'Комментарий'),
      h('button', { class: 'btn', onclick: () => dangerous(`Перенести @${a.inst} в рассыл?`, `рассыл ${a.id}`) }, 'В рассыл'),
      h('button', { class: 'btn danger', style: 'grid-column:1/-1', onclick: () => dangerous(`Удалить @${a.inst} из базы?`, `удалить ${a.id}`) }, 'Удалить артиста')),
    clients.length ? h('div', null, h('div', { class: 'sec' }, 'Покупки'), h('div', { class: 'hist' }, clients.map((c) => h('div', null, `${dmyFull(c.date)} · ${c.status} · $${c.amount} · ${c.beat}`)))) : null,
    reminders.length ? h('div', null, h('div', { class: 'sec' }, 'Напоминания'), h('div', { class: 'hist' }, reminders.map((r) => h('div', null, h('div', null, `${dmyFull(r.date)} · ${r.message}`), remButtons(r))))) : null,
    h('div', { class: 'sec' }, 'История'), h('div', { class: 'hist' }, history.length ? history.map((x) => h('div', null, `${dmyFull(x.date)} · ${x.comment || x.action_type}`)) : 'Пока пусто'));
}

// ---------- остальные вкладки ----------
function renderBeats() {
  const packs = state.packs; if (!packs) return h('div', { class: 'empty' }, 'Загрузка…');
  const types = [...new Set(packs.map((p) => p.pref_type || (p.source === 'Впис' ? 'Впис' : '—')))];
  return [h('h1', null, 'Биты'), h('div', { class: 'sub' }, `${packs.length} паков`), h('div', { class: 'sub' }, 'Загрузка файлов, впис-буфер и отправка по почте появятся на этапе 8.'),
    types.map((t) => [h('div', { class: 'sec' }, t === '—' ? 'Без порядка' : t === 'Впис' ? 'Впис-паки' : `${t} · порядок отправки`),
      packs.filter((p) => (p.pref_type || (p.source === 'Впис' ? 'Впис' : '—')) === t).map((p) => h('div', { class: 'row' }, h('div', { class: 'rowhead' }, h('div', null, h('div', { class: 'nick' }, p.pack_id), h('div', { class: 'meta' }, p.beats_inside || '—')), h('div', { class: 'right' }, h('div', { class: 'pk' }, p.ord != null ? '#' + p.ord : ''), h('div', { class: 'pr' }, p.source)))))])];
}
async function loadStats(period) {
  let res;
  try { res = await api('/api/stats?period=' + encodeURIComponent(period)); }
  catch { res = { error: true }; }
  if (state.period !== period) return;
  state.stats = { period, ...res }; render();
}
async function customPeriod() {
  const v = await modal('Период', [{ key: 'a', label: 'С', type: 'date' }, { key: 'b', label: 'По', type: 'date' }], 'Показать');
  if (!v || !v.a || !v.b) return;
  const d = (x) => x.split('-').reverse().join('.');
  state.period = `${d(v.a)}-${d(v.b)}`; state.stats = null; render();
}
function renderMoney() {
  const c = state.clients; if (!c) return h('div', { class: 'empty' }, 'Загрузка…');
  const s = state.stats?.period === state.period ? state.stats : null;
  if (!s) loadStats(state.period);
  const presets = [['неделя', 'Неделя'], ['месяц', 'Месяц'], ['все время', 'Всё время']];
  const own = !presets.some(([k]) => k === state.period);
  const chip = (on, label, onclick) => h('button', { class: 'chip' + (on ? ' on' : ''), onclick }, label);
  const out = [h('h1', null, 'Деньги'), h('div', { class: 'chips' }, presets.map(([k, l]) => chip(state.period === k, l, () => { state.period = k; render(); })), chip(own, 'Свой период', customPeriod))];
  if (!s) return [...out, h('div', { class: 'empty' }, 'Считаю…')];
  if (s.error) return [...out, h('div', { class: 'empty' }, 'Статистика не загрузилась. ', h('button', { class: 'btn small', onclick: () => { state.stats = null; render(); } }, 'Повторить'))];
  const list = c.filter((r) => r.date >= s.from && r.date <= s.to);
  return [...out, h('div', { class: 'sub' }, own || state.period !== 'все время' ? `${dmyFull(s.from)} – ${dmyFull(s.to)}` : 'за всё время'), h('div', { style: 'font-size:44px;font-weight:700;letter-spacing:-1px;margin:8px 0' }, '$' + s.revenue),
    s.groups.map(([g, rows]) => [h('div', { class: 'sec' }, g), h('div', { class: 'box' }, rows.length ? rows.map(([k, v]) => h('div', { class: 'kv' }, h('span', null, k), h('span', null, String(v)))) : h('div', { class: 'meta' }, 'Нет данных'))]),
    h('div', { class: 'sec' }, 'Оплаты за период'),
    list.length ? list.map((r) => h('div', { class: 'row' }, h('div', { class: 'rowhead' }, h('div', null, h('div', { class: 'nick' }, '@' + (r.inst || r.artist_id)), h('div', { class: 'meta' }, `${dmyFull(r.date)} · ${r.beat || '—'} · ${r.license_type}`)), h('div', { class: 'right' }, h('div', { class: 'pk' }, '$' + r.amount), h('div', { class: 'pr' }, r.status))))) : h('div', { class: 'empty' }, 'Оплат за этот период нет')];
}
function renderMore() {
  const m = state.meta, rem = state.reminders || [];
  return [h('h1', null, 'Ещё'),
    h('div', { class: 'box' }, h('div', { class: 'kv' }, h('span', null, 'Google'), h('span', null, window.crm.online ? 'на связи' : window.crm.error)), h('button', { class: 'btn', onclick: linkSettings }, 'Настроить связь'), h('div', { class: 'meta' }, 'Версия приложения: 5')), h('div', { class: 'sec' }, 'Почта по умолчанию'), h('div', { class: 'chips' }, [['1', 'Почта 1 (старая)'], ['2', 'Почта 2 (новая)']].map(([k, l]) => h('button', { class: 'chip' + ((state.meta?.sender || '1') === k ? ' on' : ''), onclick: () => run(`ящик ${k}`) }, l))), h('div', { class: 'sec' }, 'Письма'), h('div', { class: 'box' }, (state.outbox || []).map((o) => h('div', { class: 'kv' }, h('span', null, `${o.artist_id} · ${o.pack_id || o.beat_ids}`), h('span', null, o.error || o.status))), (state.outbox || []).length ? h('div', { class: 'line' }, h('button', { class: 'btn small', onclick: () => run('письма повторить') }, 'Повторить'), h('button', { class: 'btn small', onclick: () => run('письма отменить') }, 'Отменить')) : h('div', { class: 'meta' }, 'Неотправленных нет'), m ? [h('div', { class: 'kv' }, h('span', null, 'Артистов'), h('span', null, String(m.artists))), h('div', { class: 'kv' }, h('span', null, 'В рассыле'), h('span', null, String(m.blast))), h('div', { class: 'kv' }, h('span', null, 'Паков / битов'), h('span', null, `${m.packs} / ${m.beats}`))] : null),
    h('div', { class: 'sec' }, h('span', null, 'Напоминания'), rem.length ? h('button', { class: 'chip', onclick: async () => { if (await confirmBox('Закрыть все напоминания, включая будущие?')) run('напоминание все готово'); } }, 'Все готово') : null), rem.length ? rem.map((r) => h('div', { class: 'row' }, h('div', { class: 'rowhead' }, h('div', null, h('div', { class: 'nick' }, r.message), h('div', { class: 'meta' }, `${dmyFull(r.date)} · ${r.artist_id}`)), remButtons(r)))) : h('div', { class: 'empty' }, 'Напоминаний нет'),
    h('div', { class: 'sec' }, 'Разделы позже'), h('div', { class: 'sub' }, 'Рассыл-база, шаблоны писем, порядок паков, бэкапы и доступ добавим по мере этапов 7-9.')];
}

// ---------- каркас ----------
function render() {
  const main = $('#main'); const scroll = main.scrollTop;
  const map = { queue: renderQueue, artists: renderArtists, beats: renderBeats, money: renderMoney, more: renderMore };
  const active = document.activeElement; const keep = active && active.classList.contains('search');
  if (keep && state.tab === 'artists') { /* поле поиска пересоздаётся в oninput */ }
  main.replaceChildren(...[].concat(map[state.tab]()).flat(Infinity).filter(Boolean));
  main.scrollTop = scroll;
  const nav = (cls) => TABS.map(([k, label]) => h('button', { class: state.tab === k ? 'on' : '', onclick: () => { state.tab = k; render(); } }, label));
  $('#tabbar').replaceChildren(...nav());
  $('#side').replaceChildren(h('div', { class: 'brand' }, 'Beat CRM'), ...nav());
}

$('#cmdbar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const i = $('#cmd'); const text = i.value.trim(); if (!text) return;
  i.value = ''; await run(text);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastRefresh > 20000) refreshAll(); });
window.addEventListener('online', refreshAll);
window.crm.onChange = refreshAll;
window.crm.onMessage = (lines) => toast(lines, false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
window.crm.sync();
try { const c = localStorage.getItem('crm:boot'); if (c) apply(JSON.parse(c)); } catch { /* битый кэш */ }
render(); renderCard(); refreshAll();
