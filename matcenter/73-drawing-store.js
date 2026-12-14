// This database is intentionally independent of the account sync queue.
// Read only the small index when checking the budget. The two stores are
// committed atomically, including when two tabs save at the same time.
export const MB = 1024 * 1024;
const defaultLimit = 50;
export const limitKey = owner => 'mc_board_limit_mb_'+owner;
export const validLimit = value => Number.isSafeInteger(value) && value>=1 && Number.isSafeInteger(value*MB);

export function limitMB(owner) {
    const value=Number(safeGet(limitKey(owner)));
    return validLimit(value) ? value : defaultLimit;
}

export function setLimitMB(owner,value) {
    return validLimit(value) && safeSet(limitKey(owner),String(value));
}

const database = 'almanion-mc-drawings-v1';
let opening;

function connect() {
    if (!opening) opening = new Promise((resolve,reject) => {
        const request = indexedDB.open(database,1);
        request.onupgradeneeded = () => {
            const db = request.result;
            db.createObjectStore('index',{keyPath:['owner','key']}).createIndex('owner','owner');
            db.createObjectStore('paths');
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => { db.close(); opening = null; };
            db.onclose = () => { opening = null; };
            resolve(db);
        };
    }).catch(error => { opening = null; throw error; });
    return opening;
}

export const bytes = text => new TextEncoder().encode(text).byteLength;
export const total = list => list.reduce((sum,row) => sum + row.size,0);

async function read(store,selector) {
    const db = await connect();
    return new Promise((resolve,reject) => {
        const request = selector(db.transaction(store).objectStore(store));
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}

export function list(owner) {
    return read('index',s => s.index('owner').getAll(owner));
}

export async function load(owner,key) {
    const text = await read('paths',s => s.get([owner,key]));
    return text ? JSON.parse(text) : [];
}

export async function write(owner,meta,text) {
    const size = text ? bytes(text) : 0;
    const db = await connect();
    return new Promise((resolve,reject) => {
        const tx = db.transaction(['index','paths'],'readwrite');
        const index = tx.objectStore('index');
        const paths = tx.objectStore('paths');
        const key = [owner,meta.key];
        tx.oncomplete = () => resolve(size);
        tx.onabort = () => reject(tx.error || Error('write-failed'));
        if (!text) {
            index.delete(key);
            paths.delete(key);
            return;
        }
        const query = index.index('owner').getAll(owner);
        query.onsuccess = () => {
            // A lower limit never evicts drawings. Reducing an existing
            // drawing is still possible while the profile is over budget.
            const previous=query.result.find(item=>item.key===meta.key)?.size || 0;
            const growth=size-previous;
            if (growth>0 && total(query.result)+growth > limitMB(owner)*MB) {
                reject(Error('owner-limit'));
                tx.abort();
                return;
            }
            index.put({...meta,owner,size,updated:Date.now()});
            paths.put(text,key);
        };
    });
}
