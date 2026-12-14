// One independent record per task. The settings collection is private to the
// current uid. Never write the preferences record or replace the parent node.
const prefix = 'mcStar_';
const idFor = key => prefix + btoa(Array.from(new TextEncoder().encode(key), b=>String.fromCharCode(b)).join(''))
    .replaceAll('/','_').replaceAll('+','-').replace(/=+$/,'');
const ownRecords = records => Object.fromEntries(Object.entries(records || {}).filter(([id])=>id.startsWith(prefix)));

export function createFavorites(changed) {
    let store, keys = new Set(), localKey, owner, notified;
    function loadLocal() {
        let values;
        try { values = JSON.parse(safeGet(localKey)); } catch (_) {}
        return new Set(Array.isArray(values) ? values.filter(value => typeof value === 'string') : []);
    }
    function apply(records) {
        const updated = new Set();
        for (const [id,entry] of Object.entries(records)) {
            if (typeof entry?.task === 'string' && idFor(entry.task) === id) updated.add(entry.task);
        }
        const diff = [...keys].filter(k=>!updated.has(k)).concat([...updated].filter(k=>!keys.has(k)));
        keys = updated;
        if (diff.length) changed(diff.length===1 ? diff[0] : null);
    }
    function disconnect() {
        store?.destroy();
        store = owner = localKey = null;
        keys.clear();
    }
    function connect(user, storageKey) {
        disconnect();
        localKey = storageKey;
        owner = user?.uid;
        keys = loadLocal();
        notified = false;
        if (!owner || user.isAnonymous || !window.AlmanionDataSync || !personalSolvedDb) return;
        const collection = window.AlmanionDataSync.createCollection({
            namespace:'matcenterFavorites',owner,
            storageKey:'matcenter_favorites_sync_v2_'+owner,
            decodeRemote:ownRecords,
            onChange(records,detail) {
                if (store !== collection) return;
                if (detail?.type==='error' && !notified) {
                    notified = true;
                    showPersonalSolvedNotice('Синхронизация избранного отложена. Повторим при подключении.');
                }
                apply(records);
            }
        });
        // Import a local-only list just once. Even an old cloud deletion takes
        // precedence over an unversioned bookmark from another browser.
        const legacy = [...keys];
        for (const task of legacy) {
            const id = idFor(task);
            if (!collection.get(id,{includeDeleted:true})) collection.set(id,{task},{updatedAt:1,flush:false});
        }
        store = collection;
        apply(collection.snapshot());
        if (legacy.length) {
            let saved;
            try { saved = JSON.parse(safeGet(collection.storageKey))?.records; } catch (_) {}
            if (saved && legacy.every(task=>saved[idFor(task)])) safeRemove(localKey);
        }
        collection.connect(personalSolvedDb.ref('userSettings/'+owner));
    }
    function toggle(task) {
        if (store) {
            const id = idFor(task);
            if (keys.has(task)) store.remove(id,{task});
            else store.set(id,{task});
            return;
        }
        if (keys.has(task)) keys.delete(task);
        else keys.add(task);
        if (!safeSet(localKey,JSON.stringify([...keys]))) showPersonalSolvedNotice('Закладки доступны только до закрытия страницы');
        changed(task);
    }
    window.addEventListener('online',()=>store?.flush());
    window.addEventListener('storage',event=>{
        if (!localKey) return;
        if (store && event.key===store.storageKey) {
            store.refreshFromStorage();
            apply(store.snapshot());
        } else if (!store && event.key===localKey) {
            keys = loadLocal();
            changed();
        }
    });
    return {connect,disconnect,toggle,has:key=>keys.has(key),synced:()=>!!store};
}
