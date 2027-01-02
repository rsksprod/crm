// Разбор текстовых команд. Ничего не пишет в базу, только превращает текст в объект.
import { DATE_RE, parseUserDate } from './dates.js';

// Флаги особых подстадий (портировано из WF_StageEngine)
export const FLAGS = {
  '0.1': { hud_shift: 1 },
  '1.2': { keep_stage: true },
  '1.7': { force_stage: 8, sub: '8.0' },
  '3.2': { require_date: true, reminders: [0] },
  '3.3': { category: 'Сомнительный' },
  '4.0': { require_date: true, reminders: [-7, -3, -1, 0] },
  '4.1': { category: 'Сомнительный' },
  '5.3': { category: 'Сомнительный' },
  '9.3': { require_date: true },
  '9.4': { require_date: true },
  '9.5': { category: 'Сомнительный' },
};

const KEYS = [
  ['номер не работает', '0.1'], ['уточняю тайп', '0.2'], ['ожидаю впис', '0.3'],
  ['нравятся конкретные', '1.2'], ['нравятся биты', '1.1'], ['только эмодзи', '1.3'],
  ['откладывает прослушку', '1.4'], ['откладывает', '1.4'], ['есть демка', '1.5'],
  ['попросил еще биты', '1.6'], ['попросил ещё биты', '1.6'], ['не понравились биты', '1.7'],
  ['назвал цены', '2.0'], ['цены ок', '2.1'], ['цены дорого', '2.2'], ['дил', '2.3'], ['деп', '2.4'],
  ['согласен на покупку', '3.0'], ['да но пока нет зп', '3.1'], ['заплачу позже', '3.2'], ['заплачу', '3.2'],
  ['тянет с покупкой', '3.3'], ['тянет долго', '3.3'],
  ['внес деп', '4.0'], ['исчез после депа', '4.1'],
  ['сказал сегодня', '5.0'], ['сказал позже на неделе', '5.1'], ['несколько задержек', '5.2'], ['исчез', '5.3'],
  ['купил дил', '6.1'], ['купил кастом', '6.2'], ['купил', '6.0'],
  ['потерян', '8.0'], ['холодный', '8.0'], ['игнор', '8.0'], ['перестал отвечать', '8.1'],
  ['попросил кастом', '9.0'], ['хочет кастом дешево', '9.1'], ['кастом в процессе', '9.2'],
  ['оплатил часть кастома', '9.3'], ['должен доплатить за кастом', '9.4'], ['исчез в процессе кастома', '9.5'],
].sort((a, b) => b[0].length - a[0].length);

const FAMILIES = ['фоллоу ап', 'фоллоу', 'фолоу', 'follow', 'иммунитет', 'удалить', 'удали', 'delete', 'рассыл', 'blast',
  'коммент', 'отправил', 'отправить', 'подтвердить', 'внес деп', 'кастом часть', 'кастом доплата', 'показать', 'клиенты'];

const startsWithWord = (lower, key) => lower === key || lower.startsWith(key + ' ');
const isTarget = (t) => /^(\d+|a\d+|@[a-z0-9_.]+|[a-z0-9_.]+)$/i.test(t) && !DATE_RE.test(t);
const stripWords = (tokens, skip) => tokens.filter((t) => !skip.includes(t.toLowerCase()));

function extractDate(tokens, today) {
  let date = null; const rest = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.toLowerCase() === 'до' && tokens[i + 1] && DATE_RE.test(tokens[i + 1])) { date = parseUserDate(tokens[i + 1], today); i++; continue; }
    if (DATE_RE.test(t)) { date = parseUserDate(t, today); continue; }
    rest.push(t);
  }
  return { date, rest };
}

const PLATFORM_WORDS = {
  imessage: ['айм', 'аймес', 'аймесседж', 'имес', 'imess', 'imessage'],
  mail: ['почта', 'gmail', 'гмаил', 'гмэйл', 'email', 'мейл'],
  discord: ['дискорд', 'корд', 'discord', 'cord'],
  telegram: ['тг', 'телега', 'телеграм', 'telegram', 'tg'],
  whatsapp: ['ватсап', 'whatsapp', 'ватсапп'],
  cloud: ['облако', 'диск', 'драйв', 'google', 'drive', 'dropbox', 'cloud'],
};
const platformOf = (w) => Object.keys(PLATFORM_WORDS).find((k) => PLATFORM_WORDS[k].includes(w)) || null;
const ACCOUNTS = { 1: '@ydasound', 2: '@ydasound.wav', 3: '@ydasound_mgmnt', 4: '@ydasound.mgmnt' };

function parseAdd(text) {
  let tokens = text.trim().split(/\s+/);
  let comment = '';
  const ci = tokens.findIndex((w) => ['коммент', 'comment'].includes(w.toLowerCase()));
  if (ci !== -1) { comment = tokens.slice(ci + 1).join(' '); tokens = tokens.slice(0, ci); }
  tokens.shift(); // добавь
  const artist = tokens[0] || '';
  let idx = 1, contact = '', platform = 'other', account = '';
  const low = tokens.map((t) => t.toLowerCase());
  const phoneTok = (t) => /^[0-9()+\-]+$/.test(t);
  if (tokens[idx]) {
    if (tokens[idx].includes('@')) { contact = tokens[idx]; idx++; }
    else if (tokens[idx].startsWith('+') || phoneTok(tokens[idx])) {
      const buf = [];
      while (idx < tokens.length && !platformOf(low[idx]) && !['1', '2', '3', '4'].includes(low[idx]) && phoneTok(tokens[idx])) buf.push(tokens[idx++]);
      contact = buf.join(' ');
      if (!contact.startsWith('+')) contact = '+1 ' + contact;
    }
  }
  for (let i = idx; i < low.length; i++) if (platformOf(low[i])) { platform = platformOf(low[i]); idx = i + 1; break; }
  for (let i = idx; i < low.length; i++) if (['1', '2', '3', '4'].includes(low[i])) { account = ACCOUNTS[low[i]]; idx = i + 1; break; }
  const tail = tokens.slice(idx).join(' ');
  let types = '', clarify = false;
  if (/уточняю/i.test(tail)) clarify = true;
  else if (tail) {
    const title = (s) => s.split(/\s+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '')).join(' ');
    types = tail.split(',').map((s) => s.trim()).filter(Boolean)
      .map((g) => title(g.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ').trim())).join(', ');
  }
  return { type: 'add', artist, contact, platform, account, types, clarify, comment };
}

function parsePayment(tokens, lower, today) {
  const licenseMap = { лиз: 'Lease', экс: 'Exclusive', кастом: 'Custom' };
  const statusMap = { фулл: 'Оплачено (фулл)', дил: 'Оплачено (фулл)', деп: 'Частично (деп)' };
  let action, start;
  if (lower.startsWith('внес деп')) { action = 'deposit'; start = 2; }
  else if (lower.startsWith('кастом часть') || lower.startsWith('кастом доплата')) { action = 'custom_part'; start = 2; }
  else if (lower.startsWith('купил')) { action = 'full'; start = 1; }
  else return null;
  const zaIdx = tokens.findIndex((t, i) => i > start && t.toLowerCase() === 'за');
  if (zaIdx === -1 || !tokens[start] || !tokens[zaIdx + 1]) return null;
  const beatTokens = tokens.slice(start + 1, zaIdx);
  const amountRaw = tokens[zaIdx + 1];
  const parts = amountRaw.split('+').map((x) => Number(x.replace(',', '.')));
  if (parts.some((x) => !Number.isFinite(x))) return null;
  let i = zaIdx + 2, flag = null, license = null, date = null;
  while (i < tokens.length) {
    const w = tokens[i].toLowerCase();
    if (statusMap[w] && !flag) { flag = w; i++; continue; }
    if (licenseMap[w] && !license) { license = licenseMap[w]; i++; continue; }
    if (w === 'до' && tokens[i + 1]) { date = parseUserDate(tokens[i + 1], today); i += 2; continue; }
    break;
  }
  return { type: 'payment', action, target: tokens[start], beat: beatTokens.join(' '),
    amount: parts.reduce((a, b) => a + b, 0), amountRaw, flag, license, date, comment: tokens.slice(i).join(' ') };
}

function parseNewPack(tokens) {
  if (tokens.length < 3) return { type: 'unknown' };
  const packId = tokens[2].startsWith('@') ? tokens[2] : tokens[2].toUpperCase();
  let ci = -1, oi = -1;
  for (let i = 3; i < tokens.length; i++) {
    const t = tokens[i].toLowerCase();
    if ((t === 'ком' || t === 'коммент') && ci === -1) ci = i;
    if ((t === 'очередь' || t === 'order') && oi === -1) oi = i;
  }
  const stops = [ci, oi].filter((i) => i !== -1);
  const end = stops.length ? Math.min(...stops) : tokens.length;
  return { type: 'newpack', packId, beats: tokens.slice(3, end).filter((t) => /^\d+$/.test(t)),
    order: oi !== -1 && /^\d+$/.test(tokens[oi + 1] || '') ? Number(tokens[oi + 1]) : null,
    comment: ci !== -1 ? tokens.slice(ci + 1).join(' ') : '' };
}

function parseConfirm(tokens, lower, today) {
  const all = /(^|\s)(все|all)(\s|$)/.test(lower);
  const skip = ['подтвердить', 'все', 'all', 'отправка', 'отправить', 'фоллоу', 'фолоу', 'follow', 'up', 'ап', 'рассыл', 'рассылка',
    'blast', 'удалить', 'удали', 'оставить', 'до', ...Object.values(PLATFORM_WORDS).flat()];
  const { date, rest } = extractDate(tokens, today);
  const targets = rest.filter((t) => !skip.includes(t.toLowerCase()) && isTarget(t));
  const word = tokens[all && tokens[1]?.toLowerCase() === 'все' ? 2 : 1]?.toLowerCase() || '';
  let platform = null;
  for (const t of tokens) { const p = platformOf(t.toLowerCase()); if (p) platform = p; }
  let what = null;
  if (word.startsWith('отправ')) what = 'send';
  else if (/^(фол|follow)/.test(word)) what = 'followup';
  else if (word.startsWith('рассыл') || word === 'blast') what = 'blast';
  else if (word.startsWith('удал')) what = 'delete';
  else if (word.startsWith('оставить')) what = 'leave';
  if (!what) return { type: 'unknown' };
  return { type: 'confirm', what, all, platform, targets, date };
}

// напоминание все готово | напоминание <артист или #номер> [дата] готово | отложить [дней]
function parseReminder(tokens) {
  const t = tokens.slice(1), low = t.map((x) => x.toLowerCase());
  if (/^вс[её] готово$/.test(low.join(' '))) return { type: 'reminder', all: true, what: 'done' };
  const i = low.findIndex((x) => x === 'готово' || x === 'отложить');
  if (i < 1) return { type: 'unknown' };
  const date = i > 1 ? t[1] : null;
  if (date && !DATE_RE.test(date)) return { type: 'unknown' };
  return { type: 'reminder', target: t[0], date, what: low[i] === 'готово' ? 'done' : 'postpone', days: Number(t[i + 1]) || 3 };
}

function parseCore(text, today) {
  const tokens = text.trim().split(/\s+/);
  const lower = text.trim().toLowerCase();
  if (!lower) return { type: 'unknown' };

  if (/^письма( (повторить|отменить))?$/.test(lower)) return { type: 'outbox', what: tokens[1]?.toLowerCase() || 'list' };
  if (/^впис отправить /.test(lower)) return { type: 'vpis', targets: tokens.slice(2) };
  if (startsWithWord(lower, 'статистика')) return { type: 'stats', period: tokens.slice(1).join(' ') };
  if (startsWithWord(lower, 'напоминание')) return parseReminder(tokens);
  if (lower.startsWith('новый битпак')) return parseNewPack(tokens);
  const pay = parsePayment(tokens, lower, today);
  if (pay) return pay;
  if (startsWithWord(lower, 'подтвердить')) return parseConfirm(tokens, lower, today);
  if (/^(сгенерируй очередь|генерируй очередь|очередь|queue)$/.test(lower)) return { type: 'queue' };
  if (/^(добавь|добав|add)\s/.test(lower + ' ')) return parseAdd(text);
  if (startsWithWord(lower, 'клиенты') && tokens[1]) return { type: 'clients', target: tokens[1] };
  if (startsWithWord(lower, 'показать') && tokens[1]) return { type: 'show', target: tokens[1] };

  // комментарии
  let m = lower.match(/^(коммент изменить|изменить коммент|коммент поменять)\s+(\S+)\s+(.+)$/);
  if (m) return { type: 'comment', mode: 'replace', target: tokens[2], text: tokens.slice(3).join(' ') };
  m = lower.match(/^(коммент удалить|удалить коммент|удали коммент)\s+(\S+)$/);
  if (m) return { type: 'comment', mode: 'delete', target: tokens[2] };
  if (startsWithWord(lower, 'коммент') || startsWithWord(lower, 'заметка')) {
    if (tokens.length >= 3) return { type: 'comment', mode: 'append', target: tokens[1], text: tokens.slice(2).join(' ') };
    return { type: 'unknown' };
  }

  const multi = (skip, type) => ({ type, targets: stripWords(tokens, skip).filter(isTarget) });
  if (/^(фоллоу|фолоу|follow)/.test(lower)) return multi(['фоллоу', 'фолоу', 'follow', 'up', 'ап'], 'followup');
  if (startsWithWord(lower, 'иммунитет')) {
    const { date, rest } = extractDate(tokens, today);
    return { type: 'leave', date, targets: stripWords(rest, ['иммунитет', 'до']).filter(isTarget) };
  }
  if (/^(удали|удалить|delete)(\s|$)/.test(lower)) return multi(['удали', 'удалить', 'delete'], 'delete');
  if (/^(рассыл|рассылка|blast)(\s|$)/.test(lower)) return multi(['рассыл', 'рассылка', 'blast'], 'blast');

  if (/^(отправил|отправить)(\s|$)/.test(lower)) {
    const skip = ['отправил', 'отправить', ...Object.values(PLATFORM_WORDS).flat()];
    let platform = null; for (const t of tokens) { const p = platformOf(t.toLowerCase()); if (p) platform = p; }
    const bi = tokens.findIndex((t) => t.toLowerCase() === 'биты');
    let packId = null, beatIds = [], head = tokens;
    if (bi !== -1) { head = tokens.slice(0, bi); beatIds = tokens.slice(bi + 1).filter((t) => /^\d+$/.test(t)); }
    const pk = head.find((t) => /^[A-Za-z]+\d+$/.test(t) && !/^a\d+$/i.test(t) && t.length <= 10) || head.find((t) => /^@[^_\s]+_[^_\s]+_\d+$/.test(t));
    if (pk) { packId = pk.startsWith('@') ? pk : pk.toUpperCase(); skip.push(pk.toLowerCase()); }
    return { type: 'send', live: lower.startsWith('отправить'), platform, packId, beatIds, targets: stripWords(head, skip).filter(isTarget) };
  }

  // стадии и подстадии
  for (const [key, code] of KEYS) {
    if (!startsWithWord(lower, key)) continue;
    const rest = tokens.slice(key.split(' ').length);
    const { date, rest: noDate } = extractDate(rest, today);
    return { type: 'stage', code, target: noDate[0] || '', date, text: noDate.slice(1).join(' ') };
  }
  return { type: 'unknown' };
}

export function parse(text, today) {
  // «ящик 2» — почта по умолчанию; «ящик2» в команде отправки — почта только для неё
  const def = text.trim().match(/^ящик ([12])$/i);
  if (def) return { type: 'sender', sender: def[1] };
  const box = text.match(/(^|\s)ящик([12])(?=\s|$)/i);
  if (box) return { ...parse(text.replace(box[0], ' ').trim(), today), sender: box[2] };
  const direct = parseCore(text, today);
  if (direct.type !== 'unknown') return direct;
  // «12 назвал цены» → «назвал цены 12»
  const tokens = text.trim().split(/\s+/);
  if (tokens.length > 1 && isTarget(tokens[0])) {
    const restText = tokens.slice(1).join(' ');
    const lower = restText.toLowerCase();
    const k = KEYS.find(([key]) => startsWithWord(lower, key));
    if (k) {
      const n = k[0].split(' ').length, rt = restText.split(/\s+/);
      return parseCore([...rt.slice(0, n), tokens[0], ...rt.slice(n)].join(' '), today);
    }
    if (FAMILIES.some((f) => startsWithWord(lower, f))) return parseCore(restText + ' ' + tokens[0], today);
  }
  return direct;
}
