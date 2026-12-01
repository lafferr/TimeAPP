'use strict';

const photoStore = (() => {
  let database;
  function open() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open('timeapp-photos', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('photos');
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); database = null; };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
      }).catch(error => { database = null; throw error; });
    }
    return database;
  }

  async function run(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('photos', mode);
      const request = operation(transaction.objectStore('photos'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || request.error);
    });
  }

  return {
    get: id => run('readonly', store => store.get(id)),
    put: (id, photo) => run('readwrite', store => store.add(photo, id)),
    remove: id => run('readwrite', store => store.delete(id)),
  };
})();
