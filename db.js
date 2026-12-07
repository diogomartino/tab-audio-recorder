// Recordings live in IndexedDB so they survive closing the editor tab or restarting Chrome.
// Record shape: { id, title, created, duration, blob }

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('recorder', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('recordings', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('recordings', mode);
    const req = fn(tx.objectStore('recordings'));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export const saveRecording = (rec) => run('readwrite', (s) => s.add(rec));
export const getRecording = (id) => run('readonly', (s) => s.get(id));
export const listRecordings = () => run('readonly', (s) => s.getAll());
export const deleteRecording = (id) => run('readwrite', (s) => s.delete(id));
