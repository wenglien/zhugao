// On-device storage for 築稿. IndexedDB holds every project and every photo, because localStorage stops at about 5 MB
// and a handful of site photos fills it. All calls resolve to a plain result: callers fall back to localStorage when open() gives null.
const NAME = 'zhugao', STORES = ['projects', 'imgs'];
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function openStore(ms = 4000) {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await Promise.race([
      new Promise((res, rej) => {
        const r = indexedDB.open(NAME, 1);
        r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
    ]);
    db.onversionchange = () => db.close();
    return api(db);
  } catch (e) { return null; }
}

function api(db) {
  // resolves only when the transaction has committed, so "saved" really means saved
  const write = (store, fn) => new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite'); fn(tx.objectStore(store));
    tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('aborted'));
  });
  return {
    projects: () => req(db.transaction('projects').objectStore('projects').getAll()),
    project: lid => req(db.transaction('projects').objectStore('projects').get(lid)),
    putProjects: list => write('projects', s => list.forEach(r => s.put(r, r.lid))),
    delProject: lid => write('projects', s => s.delete(lid)),
    async imgs(ids) {
      const s = db.transaction('imgs').objectStore('imgs'), vals = await Promise.all(ids.map(id => req(s.get(id))));
      return Object.fromEntries(ids.map((id, i) => [id, vals[i]]).filter(([, v]) => v));
    },
    putImgs: map => write('imgs', s => Object.entries(map).forEach(([id, d]) => s.put(d, id))),
    delImgs: ids => write('imgs', s => ids.forEach(id => s.delete(id)))
  };
}

// What to do with a project that exists both here and in the account.
// here/there: last edit time of each copy; base: the edit time both sides last agreed on (undefined for data from before this was tracked)
export function syncPlan(here, there, base) {
  if (there == null) return 'push';
  if (here === there) return 'same';
  if (base == null) return here > there ? 'push' : 'pull';
  if (here === base) return 'pull';
  return there === base ? 'push' : 'conflict';
}
