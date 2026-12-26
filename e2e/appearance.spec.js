'use strict';
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

function mockAvatarAccount(expTheme) {
    localStorage.setItem('siteSettings', JSON.stringify({ expTheme }));
    const user = { uid: 'avatar-test', email: 'avatar@example.invalid', displayName: 'Профиль', getIdToken: async () => 'local' };
    const identityListeners = new Set();
    const identitySnapshot = shape => ({ val: () => ({ shape, color: 'iris', avatar: 'compass' }) });
    window.setTestAvatarShape = shape => {
        for (const listener of identityListeners) listener(identitySnapshot(shape));
    };
    window.setTestAvatar = appearance => {
        for (const listener of identityListeners) listener({ val: () => appearance });
    };
    const auth = () => ({
        currentUser: user,
        useDeviceLanguage() {},
        setPersistence: async () => {},
        onAuthStateChanged(callback) { setTimeout(() => callback(user), 0); }
    });
    auth.Auth = { Persistence: { LOCAL: 'local' } };
    const database = () => ({
        ref(key) {
            if (key === 'englishVocabulary/v1') {
                return { once: async () => {
                    window.vocabularyReads = (window.vocabularyReads || 0) + 1;
                    const items = Array.from({ length: 135 }, (_, index) => ({
                        number: index + 1, term: 'Term', definition: 'Example', translationTerm: 'Слово', translation: 'Пример'
                    }));
                    return { exists: () => true, val: () => ({ items }) };
                } };
            }
            const isIdentity = key === 'accountProfiles/' + user.uid + '/identity';
            const record = key === 'accountProfiles/' + user.uid ? { identity: { color: 'ink' } }
                : key === '.info/connected' || key.endsWith('/contentEditor') ? true : null;
            const snapshot = { val: () => record, exists: () => record !== null };
            return {
                once: async () => snapshot,
                set: async () => {},
                update: async () => {},
                on(_event, callback, cancel) {
                    if (key === 'accountProfiles/' + user.uid) {
                        window.cancelProfileRead = cancel;
                        window.emitProfile = value => {
                            Object.assign(record, value);
                            callback(snapshot);
                        };
                    }
                    if (key === 'adminRoles/' + user.uid + '/englishAccess') {
                        window.setEnglishRole = value => callback({ val: () => value });
                    }
                    if (isIdentity) {
                        identityListeners.add(callback);
                        setTimeout(() => callback(identitySnapshot('circle')), 0);
                    } else setTimeout(() => callback(snapshot), 0);
                },
                off(_event, callback) { identityListeners.delete(callback); }
            };
        }
    });
    database.ServerValue = { TIMESTAMP: 0 };
    window.firebase = { apps: [{}], initializeApp() {}, app: () => ({ options: {}, auth, database }), auth, database };
}

test('English checks the signed-in account before reading content and clears it on revoked access', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.goto('/english.html');
    const gate = page.locator('#englishAccessGate');
    await expect(gate).toHaveAttribute('data-state', 'denied');
    await expect(gate).toContainText('avatar@example.invalid');
    expect(await page.evaluate(() => window.vocabularyReads || 0)).toBe(0);
    await page.evaluate(() => window.setEnglishRole(true));
    await expect(gate).toBeHidden();
    await expect(page.locator('.english-definition')).toHaveCount(135);
    await page.evaluate(() => window.setEnglishRole(false));
    await expect(gate).toBeVisible();
    await expect(page.locator('.english-definition')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('retrying a profile read preserves the draft and a retired icon can be restored separately', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.goto('/profile.html');
    await expect(page.locator('#profileEditor')).toBeVisible();
    await page.evaluate(() => window.emitProfile({ identity: { avatar: 'afk', nickname: 'Имя' } }));
    await page.locator('#profileNickname').fill('Новый ник');
    await page.getByRole('tab', { name: 'Аватар' }).click();
    await page.locator('label[title="Лис"]').click();
    await page.locator('label[title="Золотой"]').click();
    await page.evaluate(() => window.cancelProfileRead());
    await expect(page.locator('#profileEditor')).toBeHidden();
    await page.getByRole('button', { name: 'Повторить' }).click();
    await page.getByRole('button', { name: 'Вернуть «AFK»' }).click();
    await expect(page.locator('#profileIconName')).toHaveText('AFK');
    await expect(page.locator('#profileNickname')).toHaveValue('Новый ник');
    await expect(page.locator('#profileColorName')).toHaveText('Золотой');
    await expect(page.locator('#profileSave')).toBeEnabled();
    await page.locator('#profileReset').click();
});

test('profile tabs share a draft, preview the public identity and remain reachable on a short phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.goto('/profile.html');
    const data = page.getByRole('tab', { name: 'Данные' });
    const avatar = page.getByRole('tab', { name: 'Аватар' });
    const cover = page.getByRole('tab', { name: 'Обложка' });
    const preview = page.locator('#profileRankName');
    await expect(data).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#profileCovers .profile-cover-art')).toHaveCount(0);
    await expect(preview).toHaveText(/^Игрок [0-9A-Z]{7}$/);
    const alias = await preview.textContent();
    await page.locator('#rankVisible').check();
    await expect(preview).toHaveText(alias);
    await page.locator('#profileNickname').fill('Лис');
    await page.locator('#profileTelegram').fill('https://north_reader.t.me');
    await expect(preview).toHaveText('Лис');
    await expect(page.locator('.profile-rank-preview')).not.toContainText('north_reader');
    await expect(page.locator('#profilePreviewTelegram')).toHaveAttribute('href', 'https://t.me/north_reader');
    await data.press('ArrowRight');
    await expect(avatar).toBeFocused();
    await page.locator('#profileMonogram').fill('?!');
    await page.locator('label[title="Лис"]').click();
    await expect(page.locator('#monogramError')).toBeHidden();
    await expect(page.locator('#profileRankAvatar svg')).toBeHidden();
    await avatar.press('End');
    await expect(cover).toBeFocused();
    await expect(page.locator('#profileCovers input')).toHaveCount(12);
    await expect(page.locator('#profileCovers .profile-cover-art')).toHaveCount(11); // "Без рисунка" uses the palette without an illustration.
    await page.locator('label[title="Пингвин-нигилист"]').click();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('#profileShowPreview')).toBeInViewport();
    await expect(page.locator('#profileSave')).toBeInViewport();
    await expect.poll(() => cover.evaluate(tab => {
        const bounds = tab.getBoundingClientRect();
        return tab.contains(document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2));
    })).toBe(true);
    await page.locator('#profileShowPreview').click();
    await expect(page.locator('#profileCard')).toBeInViewport();
    await expect(page.locator('#profileCard')).toHaveAttribute('data-cover', 'signal');
    await expect.poll(() => page.locator('.profile-actions').evaluate(bar => {
        const save = bar.querySelector('#profileSave').getBoundingClientRect();
        const reset = bar.querySelector('#profileReset').getBoundingClientRect();
        return Math.abs(save.y - reset.y) < 1;
    })).toBe(true);
    await expect(page.locator('#profilePasswordToggle')).toBeHidden();
    await data.click();
    await expect(page.locator('#profileRankAvatar svg')).toBeVisible();
    await page.locator('#rankVisible').uncheck();
    await expect(preview).toHaveText(alias);
    await expect(page.locator('#profileRankAvatar svg')).toHaveCount(0);
    await expect(page.locator('#profilePreviewAvatar svg')).toBeVisible();
    await page.locator('#profileReset').click();
    await expect(page.locator('#profileNickname')).toHaveValue('');
    await expect(page.locator('#profileCard')).toHaveAttribute('data-cover', 'orbit');
    await expect(page.locator('#profileSave')).toBeDisabled();
});

test('current and saved avatar artwork stays distinct, centered and legible at both sizes', async ({ page }) => {
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.goto('/profile.html');
    await expect(page.locator('#profileEditor')).toBeVisible();

    const result = await page.evaluate(() => {
        const { icons, avatarMarkup } = window.AlmanionAccount.profile;
        const saved = ['afk', 'goose', 'loading', 'cat', 'owl', 'fern', 'comet', 'prism', 'shell', 'koi', 'key'];
        const names = [...Object.keys(icons).filter(key => key !== 'initial'), ...saved];
        const host = document.createElement('div');
        document.body.appendChild(host);
        const distinct = new Set();
        const errors = [];
        for (const size of [32, 192]) {
            for (const avatar of names) {
                host.innerHTML = avatarMarkup({ avatar });
                const mark = host.firstElementChild;
                mark.style.width = size + 'px';
                const svg = mark.querySelector('svg');
                if (!svg) {
                    errors.push(avatar + ': missing SVG');
                    continue;
                }
                distinct.add(svg.innerHTML);
                const { x, y, width, height } = svg.getBBox();
                const bounds = svg.getBoundingClientRect();
                if (Math.abs(width / 2 + x - 12) > 2 || Math.abs(height / 2 + y - 12) > 2 ||
                    Math.min(width, height) < 10 || bounds.width < size * .6 || bounds.height > size * .8) {
                    errors.push(avatar + ' at ' + size);
                }
            }
            for (const [letter, pair] of [['А', false], ['ЖЩ', true], ['WW', true], ['🍉', false], ['ß', true]]) {
                host.innerHTML = avatarMarkup({ avatar: 'initial', monogram: letter }, letter);
                host.firstElementChild.style.width = size + 'px';
                const text = host.querySelector('.profile-monogram');
                if (text.classList.contains('pair') !== pair || text.getBoundingClientRect().width > size * .92) {
                    errors.push(letter + ' at ' + size);
                }
            }
        }
        host.remove();
        return { count: Object.keys(icons).length, drawings: distinct.size, errors };
    });
    expect(result).toEqual({ count: 15, drawings: 25, errors: [] });
});

test('large avatar browser compares presets without changing the draft or losing a photo', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.goto('/profile.html');
    await page.getByRole('tab', { name: 'Аватар' }).click();
    const open = page.getByRole('button', { name: 'Посмотреть аватар крупнее' });
    const dialog = page.locator('#profileArtDialog');
    const next = dialog.getByRole('button', { name: 'Следующий вариант' });
    const stage = dialog.locator('#profileArtStage');
    const save = page.locator('#profileSave');
    await open.click();
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await next.click();
    await expect(stage.locator('svg')).toHaveCount(1);
    await expect(page.locator('#profileArtName')).toHaveText('Компас');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await expect(page.locator('#profileIconName')).toHaveText('Буква');
    await expect(save).toBeDisabled();

    await open.click();
    await page.keyboard.press('ArrowLeft');
    await dialog.getByRole('button', { name: 'Цвет' }).click();
    await next.click();
    await dialog.getByRole('button', { name: 'Фон' }).click();
    await next.click();
    await expect(save).toBeDisabled();
    await dialog.getByRole('button', { name: 'Выбрать' }).click();
    await expect(page.locator('#profileIconName')).toHaveText('Пиксельный кот');
    await expect(page.locator('#profileColorName')).toHaveText('Сиреневый');
    await expect(page.locator('#profileBackgroundName')).toHaveText('Свечение');
    await expect(save).toBeEnabled();
    await page.locator('#profileReset').click();

    await page.evaluate(() => {
        const image = document.createElement('canvas').toDataURL('image/jpeg').split(',')[1];
        window.emitProfile({ identity: { avatar: 'afk', avatarImage: image } });
    });
    await open.click();
    await expect(stage.locator('img')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Фон' })).toBeDisabled();
    await next.click();
    await expect(page.locator('#profileArtName')).toHaveText('AFK');
    await page.locator('#profileArtChoose').click();
    await expect(page.locator('#profileIconName')).toHaveText('AFK');
    await page.locator('#profileAvatarRestore').click();
    await expect(page.locator('#profilePreviewAvatar img')).toBeVisible();
    await expect(save).toBeDisabled();
    await open.click();
    await page.evaluate(() => window.cancelProfileRead());
    await expect(dialog).toBeHidden();
    await expect(stage).toBeEmpty();
});

test('large covers can be swiped, have independent SVG references and respect reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 768 });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'light');
    await page.goto('/profile.html');
    await page.getByRole('tab', { name: 'Обложка' }).click();
    await page.getByRole('button', { name: 'Посмотреть обложку крупнее' }).click();
    const stage = page.locator('#profileArtStage');
    const name = page.locator('#profileArtName');
    const card = page.locator('#profileCard');
    await expect(name).toHaveText('Орбиты');
    const box = await stage.boundingBox();
    await page.mouse.move(box.x + 35, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 185, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(name).toHaveText('Без рисунка');
    await expect(stage).toBeEmpty();
    await expect(stage).toBeVisible();
    for (let index = 0; index < 11; index++) {
        await page.keyboard.press('ArrowRight');
        await expect(stage.locator('svg')).toBeVisible();
        const result = await stage.evaluate(node => {
            const ids = [...document.querySelectorAll('.profile-cover-art [id]')].map(element => element.id);
            const svg = node.firstElementChild;
            const references = [...svg.innerHTML.matchAll(/(?:url\(#|href="#)([\w-]+)/g)].map(match => match[1]);
            return {
                duplicate: new Set(ids).size < ids.length,
                unresolved: references.filter(id => !svg.contains(document.getElementById(id))),
                moving: node.getAnimations({ subtree: true }).length
            };
        });
        expect(result).toEqual({ duplicate: false, unresolved: [], moving: 0 });
        await expect(card).toHaveAttribute('data-cover', 'orbit');
    }
    await expect(name).toHaveText('Пингвин-нигилист');
    await page.locator('#profileArtChoose').click();
    await expect(card).toHaveAttribute('data-cover', 'signal');
    await page.locator('#profileReset').click();
    await expect(card).toHaveAttribute('data-cover', 'orbit');
});

test('account menu has consistent pointer and keyboard feedback across pages', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 860 });
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : route.abort());
    for (const path of ['/', '/physics-10.html', '/matcenter.html', '/forecast.html']) {
        await page.goto(path);
        await page.waitForFunction(() => window.AlmanionAccount?.getUser());
        await page.evaluate(() => window.AlmanionAccount.openAccount());
        const menu = page.getByRole('dialog', { name: 'Профиль' });
        const items = menu.locator('.auth-submit');
        await expect(items).toHaveCount(5);
        const masks = await items.evaluateAll(nodes => nodes.map(node => getComputedStyle(node, '::before').maskImage));
        expect(masks.every(mask => mask.includes('image/svg+xml'))).toBe(true);
        expect(new Set(masks).size).toBe(5);
        const profile = menu.getByRole('link', { name: 'Мой профиль' });
        await profile.hover();
        await expect(profile).toHaveCSS('background-color', 'rgb(28, 29, 51)');
        await expect(profile).toHaveCSS('transform', 'none');
        await expect(profile).toHaveCSS('box-shadow', 'none');
        await profile.focus();
        await page.keyboard.press('Tab');
        const editor = menu.getByRole('link', { name: 'Конструктор конспектов' });
        await expect(editor).toBeFocused();
        await expect(editor).toHaveCSS('outline-style', 'solid');
        await menu.getByRole('button', { name: 'Выйти' }).focus();
        await page.keyboard.press('Tab');
        await expect(menu.getByRole('button', { name: 'Закрыть' })).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(menu.getByRole('button', { name: 'Выйти' })).toBeFocused();
        await page.setViewportSize({ width: 320, height: 568 });
        const dimensions = await items.evaluateAll(nodes => nodes.map(node => {
            const { left, right, height } = node.getBoundingClientRect();
            return height >= 44 && left >= 0 && right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
        }));
        expect(dimensions.every(Boolean)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await page.setViewportSize({ width: 1440, height: 860 });
    }
});

test('avatar surfaces animate only with full site motion and respect reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'dark');
    await page.goto('/');
    await page.waitForFunction(() => window.AlmanionSettings?.ready);
    const avatar = page.locator('#accountBtn .profile-mark');
    await expect(avatar).toBeVisible();
    await expect(page.locator('link[data-profile-motion]')).toHaveCount(0);
    await page.evaluate(() => {
        window.AlmanionSettings.update({ animationLevel: 'max' });
        window.setTestAvatar({ avatar: 'zed', background: 'scan' });
    });
    await expect(avatar).toHaveAttribute('data-profile-background', 'scan');
    const animation = () => avatar.evaluate(mark => getComputedStyle(mark, '::before').animationName);
    await expect.poll(animation).toBe('avatar-signal-sweep');
    await page.evaluate(() => window.AlmanionSettings.update({ animationLevel: 'medium' }));
    await expect.poll(animation).toBe('none');
    await page.evaluate(() => window.AlmanionSettings.update({ animationLevel: 'max' }));
    await expect.poll(animation).toBe('avatar-signal-sweep');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(animation).toBe('none');
});

for (const { width, theme, columns } of [
    { width: 320, theme: 'dark', columns: 6 },
    { width: 390, theme: 'light', columns: 6 },
    { width: 768, theme: 'light', columns: 6 },
    { width: 1440, theme: 'dark', columns: 12 }
]) {
    test('profile palette is labeled and matches the avatar preview at ' + width + 'px', async ({ page }) => {
        await page.setViewportSize({ width, height: 840 });
        await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
            ? route.continue() : route.abort());
        await page.addInitScript(mockAvatarAccount, theme);
        await page.goto('/profile.html');
        await page.getByRole('tab', { name: 'Аватар' }).click();
        const palette = page.locator('#profileColors');
        const caption = palette.locator('.profile-choice-name');
        await expect(caption).toHaveText([
            'Красный', 'Оранжевый', 'Золотой', 'Зелёный', 'Мятный', 'Голубой',
            'Синий', 'Тёмно-синий', 'Сиреневый', 'Фиолетовый', 'Розовый', 'Серый'
        ]);
        await expect(palette.getByRole('radio', { name: 'Тёмно-синий', exact: true })).toBeChecked();
        const layout = await palette.evaluate(element => ({
            columns: getComputedStyle(element).gridTemplateColumns.split(' ').length,
            overflow: document.documentElement.scrollWidth - innerWidth,
            clipped: [...element.querySelectorAll('.profile-choice')].some(item => {
                const sample = item.querySelector('.profile-choice-swatch').getBoundingClientRect();
                return sample.width < 28 || sample.height < 28 || sample.width > item.clientWidth ||
                    item.title !== item.querySelector('input').getAttribute('aria-label');
            })
        }));
        expect(layout).toEqual({ columns, overflow: 0, clipped: false });
        const gold = palette.locator('.profile-choice').filter({ hasText: 'Золотой' });
        await gold.click();
        await expect(gold.getByRole('radio', { name: 'Золотой' })).toBeChecked();
        await expect(page.locator('#profileColorName')).toHaveText('Золотой');
        await expect(page.locator('#profileColorName')).toBeVisible();
        const preview = page.locator('#profilePreviewAvatar .profile-mark');
        await expect(preview).toHaveAttribute('data-profile-color', 'amber');
        const swatch = await gold.locator('.profile-choice-swatch').evaluate(node => getComputedStyle(node).backgroundImage);
        expect(swatch).toContain('linear-gradient(');
        expect(await preview.evaluate(node => getComputedStyle(node, '::before').backgroundImage)).toBe(swatch);
    });
}

test('the narrow contents sheet leaves separate touch targets for search, home, profile and settings', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(mockAvatarAccount, 'light');
    await page.goto('/physics-10.html');
    await page.locator('.exp-reader-topic').click();
    const sidebar = page.locator('#sidebar');
    await expect(sidebar.locator('#accountBtn.signed-in')).toBeInViewport();
    await expect(sidebar.locator('#searchInput')).toHaveAttribute('placeholder', 'Поиск');
    // The sheet can already intersect the viewport while its transform is
    // moving. Wait for a stable, actionable control before measuring targets.
    await sidebar.locator('#settingsButtonSidebar').click({ trial: true });
    let right = 0;
    for (const selector of ['.sidebar-header h2 a', '#searchInput', '#accountBtn', '#settingsButtonSidebar']) {
        const box = await sidebar.locator(selector).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(right);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        right = box.x + box.width;
    }
    expect(right).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sidebar.locator('#searchInput')).toHaveAttribute('placeholder', 'Поиск по предмету');
    await sidebar.locator('#searchInput').click();
    await expect(page.locator('#readerSearchDialog #searchInput')).toBeFocused();
});

for (const width of [390, 1440]) {
    test('signed-in avatars stay rounded squares across headers at ' + width + 'px', async ({ page }) => {
        await page.setViewportSize({ width, height: 840 });
        await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
            ? route.continue() : route.abort());
        await page.addInitScript(mockAvatarAccount, width < 768 ? 'dark' : 'light');

        for (const path of ['/', '/physics-10.html', '/duty-10-1.html', '/contests.html', '/profile.html',
            '/planner.html', '/sport.html', '/homework.html', '/tour-10-1.html']) {
            await page.goto(path);
            if (path === '/physics-10.html' && width < 768) {
                await page.evaluate(() => window.openMobileMenu());
            }
            const button = page.locator('#accountBtn.signed-in');
            const mark = button.locator('.profile-mark');
            await expect(mark).toHaveCSS('border-radius', '25%');
            await expect(button).toBeInViewport();
            if (await button.evaluate(node => Boolean(node.closest('header.sidebar-header')))) {
                const frame = page.locator('header.sidebar-header > .sidebar-header-buttons');
                await expect(frame).toHaveCSS('overflow', 'visible');
                const dimensions = await frame.evaluate(node => ({
                    radius: parseFloat(getComputedStyle(node).borderRadius), height: node.clientHeight
                }));
                expect(dimensions.radius).toBeLessThan(dimensions.height / 2);
                expect((await button.boundingBox()).width).toBeGreaterThanOrEqual(44);
            }

            for (const shape of ['circle', 'tile', 'pebble', 'shield']) {
                await page.evaluate(shape => window.setTestAvatarShape(shape), shape);
                await expect(mark).toHaveCSS('border-radius', '25%');
                const { width, height } = await mark.boundingBox();
                expect(width).toBeGreaterThan(20);
                expect(Math.abs(width - height)).toBeLessThan(1);
            }

            await button.hover();
            await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
            await expect(button).toHaveCSS('box-shadow', 'none');
            await page.keyboard.press('Tab');
            await button.focus();
            await expect(mark).toHaveCSS('outline-style', 'solid');
            await expect(mark).toHaveCSS('outline-width', '2px');
            await page.keyboard.press('Enter');
            await expect(page.locator('#accIdentityMark .profile-mark')).toHaveCSS('border-radius', '25%');
            await page.evaluate(() => window.setTestAvatar({ avatar: 'fox', color: 'terracotta', shape: 'shield', background: 'dust' }));
            for (const avatar of [mark, page.locator('#accIdentityMark .profile-mark')]) {
                await expect(avatar).toHaveCSS('border-radius', '25%');
                await expect(avatar).toHaveAttribute('data-profile-color', 'terracotta');
                await expect(avatar).toHaveAttribute('data-profile-background', 'dust');
                await expect(avatar.locator('svg')).toBeVisible();
            }
            await page.evaluate(() => {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 16;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#893a59';
                ctx.fillRect(0, 0, 16, 16);
                window.setTestAvatar({ shape: 'shield', avatarImage: canvas.toDataURL('image/jpeg').split(',')[1] });
            });
            for (const avatar of [mark, page.locator('#accIdentityMark .profile-mark')]) {
                const photo = avatar.locator('.profile-photo');
                await expect(photo).toBeVisible();
                await expect.poll(() => photo.evaluate(image => image.naturalWidth)).toBe(16);
                await expect(photo).toHaveCSS('border-radius', '25%');
            }
            await page.evaluate(() => window.setTestAvatar({ avatarImage: 'https://example.invalid/other-photo', avatar: 'compass' }));
            await expect(mark.locator('.profile-photo')).toHaveCount(0);
            await expect(mark.locator('svg')).toBeVisible();
        }
    });

    test('wordmark and tab icons follow the palette at ' + width + 'px', async ({ page }) => {
        await page.setViewportSize({ width, height: 840 });
        await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
            ? route.continue() : route.abort());
        await page.goto('/');
        await page.waitForFunction(() => window.AlmanionSettings?.ready);
        const logo = page.locator('.home-header .almanion-wordmark');
        await expect(logo).toBeVisible();
        await logo.evaluate(img => img.decode());
        const icon = page.locator('link[rel~="icon"][type="image/svg+xml"]').first();
        for (const [expMode, expTheme, filename] of [
            ['prism', 'light', 'favicon.svg'], ['graphite', 'light', 'favicon-graphite.svg'],
            ['graphite', 'dark', 'favicon-graphite-dark.svg'], ['prism', 'dark', 'favicon-dark.svg']
        ]) {
            await page.evaluate(prefs => AlmanionSettings.update(prefs), { expMode, expTheme });
            await expect(logo).toHaveCSS('color-scheme', expTheme);
            await expect(logo).toHaveCSS('filter', expMode === 'graphite' ? 'grayscale(1)' : 'none');
            await expect.poll(() => icon.evaluate(el => new URL(el.href).pathname)).toBe('/favicons/' + filename);
            await icon.evaluate(async el => { const img = new Image(); img.src = el.href; await img.decode(); });
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(2);
        await page.goto('/physics-10.html');
        await page.getByAltText('Almanion', { exact: true }).first().evaluate(img => img.decode());
        await expect.poll(() => icon.evaluate(el => new URL(el.href).pathname)).toBe('/favicons/favicon-ph-dark.svg');
    });
}
