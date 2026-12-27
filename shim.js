// Интерфейс better-sqlite3 поверх sql.js, чтобы движок CRM работал в браузере без изменений.
export function wrap(raw) {
  const exec = (sql, args, read) => {
    const st = raw.prepare(sql);
    try {
      const a = args.flat();
      if (a.length === 1 && a[0] && typeof a[0] === 'object') {
        st.bind(Object.fromEntries(Object.entries(a[0]).filter(([k]) => sql.includes('@' + k)).map(([k, v]) => ['@' + k, v ?? null])));
      } else if (a.length) st.bind(a.map((v) => v ?? null));
      const rows = [];
      while (st.step()) { rows.push(st.getAsObject()); if (read === 'one') break; }
      return rows;
    } finally { st.free(); }
  };
  let depth = 0;
  return {
    raw,
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => ({
      get: (...a) => exec(sql, a, 'one')[0],
      all: (...a) => exec(sql, a),
      run: (...a) => { exec(sql, a); return { changes: raw.getRowsModified() }; },
    }),
    transaction: (fn) => (...a) => {
      const name = 'sp' + depth++;
      raw.run('SAVEPOINT ' + name);
      try { const r = fn(...a); raw.run('RELEASE ' + name); return r; }
      catch (e) { raw.run(`ROLLBACK TO ${name}; RELEASE ${name}`); throw e; }
      finally { depth--; }
    },
  };
}
