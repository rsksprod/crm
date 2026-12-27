// Связывает интерфейс с локальной базой и Google.
import { createCore } from './core.js';
import { bootstrap, card } from './views.js';
import { computeStats, parsePeriod } from './stats.js';
import { todayIn } from './queue.js';

const store = (mode, fn) => new Promise((res, rej) => {
  const open = indexedDB.open('crm', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onerror = () => rej(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('kv', mode), r = fn(tx.objectStore('kv'));
    tx.oncomplete = () => { open.result.close(); res(r.result); };
    tx.onerror = () => rej(tx.error);
  };
});
const settings = () => ({ url: localStorage.getItem('crm:url') || '', key: localStorage.getItem('crm:key') || '' });
async function send(body) {
  const { url, key } = settings();
  const res = await fetch(url, { method: 'POST', body: JSON.stringify({ key, ...body }), signal: AbortSignal.timeout(45000) });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
  return data;
}

const badge = Object.assign(document.createElement('div'), { hidden: true });
badge.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);pointer-events:none;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:50;background:#c8102e;color:#fff;border-radius:12px;padding:2px 10px;font-size:13px';
document.body.append(badge);

const ready = (async () => {
  const SQL = await window.initSqlJs({ locateFile: (f) => './' + f });
  const saved = await store('readonly', (s) => s.get('state'));
  navigator.storage?.persist?.();
  return createCore({ SQL, saved, save: (st) => store('readwrite', (s) => s.put(st, 'state')).catch(() => crm.onMessage(['Не удалось сохранить на устройстве'])) });
})();
const paint = (core) => { const n = core.state.pending.length; badge.hidden = !n; badge.textContent = `не отправлено: ${n}`; };

const crm = window.crm = {
  online: false, error: 'связь не настроена', onChange() {}, onMessage() {}, settings,
  setSettings(url, key) { localStorage.setItem('crm:url', url.trim()); localStorage.setItem('crm:key', key.trim()); return crm.sync(); },
  async sync() {
    const core = await ready;
    paint(core);
    if (!settings().url) return;
    const was = crm.online;
    try {
      const { changed, failed } = await core.sync(send);
      crm.online = true; crm.error = '';
      if (failed.length) crm.onMessage(failed);
      paint(core);
      if (changed || !was) crm.onChange();
    } catch (e) {
      crm.online = false; crm.error = e.message;
      if (was) crm.onChange();
    }
  },
  async api(path, opts = {}) {
    const core = await ready, u = new URL(path, 'http://x'), body = opts.body ? JSON.parse(opts.body) : null;
    if (u.pathname === '/api/bootstrap') { paint(core); return bootstrap(core.db()); }
    if (u.pathname.startsWith('/api/artist/')) return card(core.db(), decodeURIComponent(u.pathname.split('/')[3]));
    if (u.pathname === '/api/stats') return computeStats(core.db(), parsePeriod(u.searchParams.get('period'), todayIn()), todayIn());
    const res = core.run(u.pathname === '/api/lead' ? { lead: body } : { text: body.text });
    paint(core);
    crm.sync();
    return { ...res, data: bootstrap(core.db()) };
  },
};
window.addEventListener('online', () => crm.sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) crm.sync(); });
setInterval(() => { if (!document.hidden) crm.sync(); }, 15000);
