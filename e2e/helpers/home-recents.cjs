'use strict';

// Layout fixtures seed the same visit records that the destination pages write.
async function seedHomeVisits(page, uid, ids) {
    await page.evaluate(({ uid, ids }) => {
        const owner = uid ? 'user:' + uid : 'guest';
        const prefix = 'almanion.home.recent.v1:' + encodeURIComponent(owner) + ':';
        const now = Date.now();
        ids.forEach((id, index) => localStorage.setItem(prefix + id, String(now - index)));
        dispatchEvent(new StorageEvent('storage', { key: prefix + ids[0] }));
    }, { uid, ids });
}

module.exports = { seedHomeVisits };
