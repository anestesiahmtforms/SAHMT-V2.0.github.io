export function vaccinationMemoryStore() {
  const data = new Map(), revisions = new Map();
  const key = (c, id) => `${c}/${id}`;
  const clone = value => value === undefined ? null : structuredClone(value);
  let beforeCommit;
  const store = {
    seed(c, id, value) { const k = key(c, id); data.set(k, clone(value)); revisions.set(k, (revisions.get(k) || 0) + 1); },
    async get(c, id) { return clone(data.get(key(c, id))); },
    async getMany(c,ids){return Promise.all(ids.map(id=>store.get(c,id)));},
    async list(c, filters = []) {
      return [...data.entries()].filter(([k, value]) => k.startsWith(`${c}/`) && filters.every(f => value[f.field] === f.value))
        .map(([k, value]) => ({ id: k.slice(c.length + 1), ...clone(value) }));
    },
    async readOnly(fn) {
      return fn({...store, async topTotals(c, limit, after) {
        const rows = (await store.list(c)).sort((a,b)=>b.total-a.total || (a.id<b.id ? 1 : a.id>b.id ? -1 : 0));
        const offset = after ? rows.findIndex(row=>row.id===after.id)+1 : 0;
        return rows.slice(offset,offset+limit).map(({id,total})=>({id,total}));
      }});
    },
    set beforeCommit(fn) { beforeCommit = fn; },
    async transaction(fn) {
      for (let retry = 0; retry < 30; retry++) {
        const reads = new Map(), writes = [];
        const tx = {
          async get(c, id) { const k = key(c, id); reads.set(k, revisions.get(k) || 0); return clone(data.get(k)); },
          async getMany(c,ids){return Promise.all(ids.map(id=>tx.get(c,id)));},
          async list(c,filters){const rows=await store.list(c,filters);for(const row of rows){const k=key(c,row.id);reads.set(k,revisions.get(k)||0);}return rows;},
          set(c, id, value) { writes.push({ c, id, value: clone(value) }); },
          create(c, id, value) { writes.push({ c, id, value: clone(value), create: true }); },
        };
        const result = await fn(tx);
        if (beforeCommit) { const hook = beforeCommit; beforeCommit = null; await hook(); }
        await Promise.resolve();
        if ([...reads].some(([k, rev]) => (revisions.get(k) || 0) !== rev)) continue;
        if (writes.some(w => w.create && data.has(key(w.c, w.id)))) throw new Error('ALREADY_EXISTS');
        for (const w of writes) store.seed(w.c, w.id, w.value);
        return result;
      }
      throw new Error('RETRIES_EXHAUSTED');
    },
  };
  return store;
}
