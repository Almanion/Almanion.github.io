'use strict';

const { test, expect } = require('@playwright/test');

const DEFAULT_SHORTCUTS = ['physics-10', 'matcenter', 'duty-10-1'];
const FIVE_SHORTCUTS = [...DEFAULT_SHORTCUTS, 'russian-ege', 'likbez'];
const MONDAY_PEOPLE = ['Максим Казаков', 'Даня Луконин', 'Федя Гринь', 'Саша Деревягин', 'Олег Чуднов'];
const pageErrors = new WeakMap();

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
    const errors = [];
    pageErrors.set(page, errors);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : route.abort());
    await page.addInitScript(() => {
        localStorage.setItem('almanion:visual-defaults:2026-09-05-v1', '1');
        if (!localStorage.getItem('siteSettings')) localStorage.setItem('siteSettings', JSON.stringify({
            visualDefaultsVersion: 1, experimental: true, expMode: 'prism',
            expTheme: 'light', expDark: false, animationLevel: 'off'
        }));
        const snapshot = { val: () => null, exists: () => false, forEach() {} };
        const ref = () => ({
            on() {}, off() {}, child: ref, once: async () => snapshot,
            set: async () => {}, update: async () => {}, remove: async () => {},
            transaction: async () => ({ snapshot, committed: false }), push: ref,
            onDisconnect: () => ({ remove: async () => {}, cancel: async () => {} })
        });
        const auth = {
            currentUser: null, useDeviceLanguage() {}, setPersistence: async () => {},
            onAuthStateChanged: callback => { setTimeout(() => callback(null), 0); return () => {}; },
            signInAnonymously: async () => { throw new Error('Offline test'); }
        };
        const authFactory = () => auth;
        authFactory.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
        const database = () => ({ ref });
        database.ServerValue = { TIMESTAMP: 0 };
        const app = { options: {}, auth: authFactory, database };
        window.firebase = { apps: [app], app: () => app, initializeApp: () => app, auth: authFactory, database };
    });
});

test.afterEach(async ({ page }) => {
    expect(pageErrors.get(page)).toEqual([]);
});

async function openHome(page, width, date = '2026-10-19') {
    await page.setViewportSize({ width, height: 740 });
    if (date) await page.clock.setFixedTime(new Date(`${date}T12:00:00+03:00`));
    await page.goto('/');
    await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
}

async function setTheme(page, dark) {
    await page.evaluate(darkTheme => window.AlmanionSettings.update({
        experimental: true, expMode: 'prism', expTheme: darkTheme ? 'dark' : 'light',
        expDark: darkTheme, animationLevel: 'off'
    }), dark);
    if (dark) await expect(page.locator('body')).toHaveClass(/\bexp-dark\b/);
    else await expect(page.locator('body')).not.toHaveClass(/\bexp-dark\b/);
}

async function shortcutIds(page) {
    return page.locator('#homeQuickGrid > [data-quick-id]').evaluateAll(links => links.map(link => link.dataset.quickId));
}

async function signInFixture(page, englishAccess = false) {
    // The real account module loads asynchronously. Let its initial guest
    // callback finish before emitting the synthetic signed-in state.
    await expect(page.locator('#accountBtn')).toBeVisible();
    await expect(page.locator('#accountBtn')).not.toHaveClass(/\bis-loading\b/);
    await page.evaluate(englishAllowed => {
        const user = { uid: 'mobile-home-fixture' };
        window.AlmanionAccount = { getUser: () => user, hasEnglishAccess: async () => englishAllowed };
        dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user } }));
    }, englishAccess);
    await expect(page.locator('#homeQuickCustomize')).not.toHaveAttribute('hidden');
}

async function expectReadingOrder(page) {
    const order = await page.evaluate(() => {
        const quick = document.querySelector('.home-quick-section');
        const daily = document.querySelector('#homeDailyDuty');
        const subjects = document.querySelector('.subjects-section');
        return {
            quickBeforeDaily: !!(quick.compareDocumentPosition(daily) & Node.DOCUMENT_POSITION_FOLLOWING),
            dailyBeforeSubjects: !!(daily.compareDocumentPosition(subjects) & Node.DOCUMENT_POSITION_FOLLOWING)
        };
    });
    expect(order).toEqual({ quickBeforeDaily: true, dailyBeforeSubjects: true });
}

async function expectPhoneBar(page, ids) {
    const nav = page.locator('#homePhoneNav');
    await expect(nav).toBeInViewport({ ratio: .99 });
    await expect.poll(() => shortcutIds(page)).toEqual(ids.slice(0, 3));
    const bar = await nav.boundingBox();
    const viewport = page.viewportSize();
    expect(bar.y + bar.height).toBeCloseTo(viewport.height, 0);
    expect(bar.height).toBeLessThan(150);
    const tabs = await nav.locator('.grade-tab').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
    expect(new Set(tabs).size).toBe(1);
    await expect(nav.getByRole('tab').first()).toHaveAccessibleName('Архив');
    const controls = page.locator('.home-header #homeControls');
    const search = page.locator('.home-header > #homeSearchOpen');
    await expect(search).toHaveText('Поиск по конспектам', { useInnerText: true });
    await expect(controls.locator('#settingsButton')).toBeVisible();
    await expect(controls.locator('#accountBtn')).toBeVisible();
    const icons = await controls.boundingBox();
    const field = await search.boundingBox();
    expect(icons.y).toBeLessThan(24);
    expect(field.y).toBeGreaterThanOrEqual(icons.y + icons.height);
    expect(field.x).toBeLessThan(icons.x);
    expect(field.x + field.width).toBeCloseTo(icons.x + icons.width, 0);
    const targets = page.locator('.grade-tab, #homeQuickGrid a, #homeQuickCustomize:visible, #homeSearchOpen, #homeControls > button:visible');
    for (const target of await targets.all()) {
        const box = await target.boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        await expect(target).toBeInViewport({ ratio: .99 });
        const hit = await target.evaluate(el => {
            const b = el.getBoundingClientRect();
            const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
            return el.contains(top) ? null : { target: el.id || el.href, coveredBy: top?.outerHTML.slice(0, 180) };
        });
        expect(hit).toBeNull();
    }
    const pinBounds = await nav.locator('#homeQuickGrid a').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
    expect(new Set(pinBounds).size).toBe(1);
    expect(Math.min(...tabs, ...pinBounds)).toBeGreaterThanOrEqual(bar.y);
    const first = await nav.locator('#homeQuickGrid a').first().boundingBox();
    expect(page.viewportSize().width - first.x - first.width).toBeLessThanOrEqual(40);
    expect(page.viewportSize().height - first.y - first.height).toBeLessThan(150);
}

async function expectReadableDailyNames(page, names) {
    const daily = page.locator('#homeDailyDuty');
    await expect(daily).toBeVisible();
    const toggle = daily.locator('#homeDailyDutyToggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect((await daily.boundingBox()).height).toBeLessThanOrEqual(52);
    await expect(daily.locator('#homeDailyDutySurnames')).toHaveText(names.slice(0, 2).map(name => name.split(' ').at(-1)).join(', '));
    await expect(daily.locator('#homeDailyDutyMore')).toHaveText('+' + (names.length - 2));
    await toggle.click();
    await expect(page.locator('#homeDailyDutyPeople li')).toHaveText(names);
    await daily.scrollIntoViewIfNeeded();
    for (const person of await page.locator('#homeDailyDutyPeople li').all()) await expect(person).toBeVisible();
    const geometry = await daily.evaluate(section => {
        const bounds = section.getBoundingClientRect();
        return {
            pageOverflow: document.documentElement.scrollWidth - innerWidth,
            sectionOverflow: section.scrollWidth - section.clientWidth,
            bounds: { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom },
            names: [...section.querySelectorAll('li')].map(person => {
                const rect = person.getBoundingClientRect();
                return {
                    left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
                    horizontalOverflow: person.scrollWidth - person.clientWidth,
                    verticalOverflow: person.scrollHeight - person.clientHeight
                };
            })
        };
    });
    expect(geometry.pageOverflow).toBeLessThanOrEqual(1);
    expect(geometry.sectionOverflow).toBeLessThanOrEqual(1);
    for (const person of geometry.names) {
        expect(person.left).toBeGreaterThanOrEqual(geometry.bounds.left);
        expect(person.right).toBeLessThanOrEqual(geometry.bounds.right);
        expect(person.top).toBeGreaterThanOrEqual(geometry.bounds.top);
        expect(person.bottom).toBeLessThanOrEqual(geometry.bounds.bottom);
        expect(person.horizontalOverflow).toBeLessThanOrEqual(1);
        expect(person.verticalOverflow).toBeLessThanOrEqual(1);
    }
    await toggle.click();
    await expect(daily.locator('#homeDailyDutyDetails')).toBeHidden();
}

for (const width of [320, 360, 390]) {
    test(`phone bar contains the default shortcuts and leaves daily duty in the directory at ${width}x740`, async ({ page }) => {
        await openHome(page, width);
        for (const dark of [false, true]) {
            await setTheme(page, dark);
            await expectPhoneBar(page, DEFAULT_SHORTCUTS);
            await expectReadableDailyNames(page, MONDAY_PEOPLE);
        }
    });

    test(`three of five saved shortcuts return within thumb reach at ${width}x740`, async ({ page }) => {
        await openHome(page, width);
        await signInFixture(page);

        await page.locator('#homeQuickCustomize').click();
        await expect(page.locator('#homeQuickDialog')).toBeVisible();
        await expect(page.locator('#homeQuickSave')).toBeInViewport();
        while (await page.locator('#homeQuickDialog .home-quick-option.is-selected').count()) {
            await page.locator('#homeQuickDialog .home-quick-option.is-selected').first().click();
        }
        for (const id of FIVE_SHORTCUTS) await page.locator(`#homeQuickOptions [data-quick-id="${id}"]`).click();
        await expect(page.locator('#homeQuickCount')).toHaveText('5 из 5');
        await page.locator('#homeQuickSave').click();
        await expect(page.locator('#homeQuickDialog')).toBeHidden();
        await expect(page.locator('#homeQuickCustomize')).toBeFocused();

        for (const dark of [false, true]) {
            await setTheme(page, dark);
            await expectPhoneBar(page, FIVE_SHORTCUTS);
            await expectReadableDailyNames(page, MONDAY_PEOPLE);
        }
        await page.reload();
        await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
        await signInFixture(page);
        await expectPhoneBar(page, FIVE_SHORTCUTS);
        await expect(page.locator('.home-additional-section a[href="matcenter.html"]')).toBeVisible();
        await expect(page.locator('.home-additional-section a[href="likbez.html"]')).toBeVisible();
    });

    test(`Thursday has a compact notice and the expired week leaves no reserved gap at ${width}x740`, async ({ page }) => {
        await openHome(page, width, '2026-10-22');
        const daily = page.locator('#homeDailyDuty');
        await expect(page.locator('#homeDailyDutyTitle')).toHaveText('Сегодня без дежурства');
        await expect(page.locator('#homeDailyDutyPeople')).toBeHidden();
        await expect(page.locator('#homeDailyDutyDetails')).toBeHidden();
        await expectPhoneBar(page, DEFAULT_SHORTCUTS);
        await page.locator('#homeDailyDutyToggle').click();
        await expect(page.locator('#homeDailyDutyMessage')).toBeVisible();
        const withNotice = await page.evaluate(() => {
            const header = document.querySelector('.home-header').getBoundingClientRect();
            const duty = document.querySelector('#homeDailyDuty').getBoundingClientRect();
            const directory = document.querySelector('#homeSubjectsTitle').getBoundingClientRect();
            const heading = document.querySelector('.home-daily-duty-heading').getBoundingClientRect();
            const message = document.querySelector('#homeDailyDutyMessage').getBoundingClientRect();
            return {
                dutyHeight: duty.height, directoryGap: directory.top - header.bottom + document.querySelector('.home-content-grid').scrollTop,
                noticeGap: message.top - heading.bottom, noticeHeight: message.height, headingHeight: heading.height
            };
        });
        expect(withNotice.noticeGap).toBeGreaterThanOrEqual(0);
        expect(withNotice.noticeGap).toBeLessThanOrEqual(withNotice.noticeHeight + withNotice.headingHeight);
        await page.clock.setFixedTime(new Date('2026-10-26T12:00:00+03:00'));
        await page.reload();
        await page.waitForFunction(() => window.AlmanionHomeDashboard && window.AlmanionSettings?.ready);
        await expect(daily).toBeHidden();
        const withoutNotice = await page.evaluate(() => {
            const header = document.querySelector('.home-header').getBoundingClientRect();
            const duty = document.querySelector('#homeDailyDuty').getBoundingClientRect();
            const directory = document.querySelector('#homeSubjectsTitle').getBoundingClientRect();
            return {
                dutyHeight: duty.height, directoryGap: directory.top - header.bottom + document.querySelector('.home-content-grid').scrollTop,
                overflow: document.documentElement.scrollWidth - innerWidth
            };
        });
        expect(withoutNotice.dutyHeight).toBe(0);
        expect(withoutNotice.directoryGap).toBeGreaterThanOrEqual(0);
        expect(withNotice.directoryGap - withoutNotice.directoryGap).toBeGreaterThanOrEqual(withNotice.dutyHeight - 1);
        expect(withoutNotice.overflow).toBeLessThanOrEqual(1);
        await expect(page.locator('.home-quick-section')).toBeInViewport({ ratio: 1 });
        await expect(page.locator('.subjects-section')).toBeInViewport();
    });
}

test('the three phone shortcuts resume in one tap and keep subjects in reach at 320px', async ({ page }) => {
    await page.addInitScript(ids => {
        const settings = JSON.parse(localStorage.getItem('siteSettings') || '{}');
        settings.homeQuickAccessByUser = { 'mobile-home-fixture': ids };
        localStorage.setItem('siteSettings', JSON.stringify(settings));
        localStorage.setItem('almanion.reading.physics-10.html', JSON.stringify({ topic: 'zakon-daltona', title: '1.8 Закон Дальтона' }));
    }, FIVE_SHORTCUTS);
    await openHome(page, 320);
    await signInFixture(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await expectPhoneBar(page, FIVE_SHORTCUTS);
    const physics = page.locator('#homeQuickGrid a[data-quick-id="physics-10"]');
    await expect(physics).toHaveAttribute('href', 'physics-10.html?resume=1#zakon-daltona');
    await expect(physics.locator('a, button')).toHaveCount(0);
    await expect(page.locator('#homeAdditionalTitle')).toBeInViewport();
    await page.locator('#gradeTab10').click();
    await expect(page.locator('#gradePanel10 .subject-card').first()).toBeInViewport({ ratio: .99 });
    await expect(page.locator('#homeDailyDutyToggle')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#homeDailyDutyToggle').click();
    await expect(page.locator('#homeDailyDutyPeople li')).toHaveText(MONDAY_PEOPLE);
    await expect(page.locator('#homeDailyDuty a')).toBeVisible();
});

test('long daily surnames remain complete on the narrowest mobile screen', async ({ page }) => {
    await openHome(page, 320, '2026-10-24');
    for (const dark of [false, true]) {
        await setTheme(page, dark);
        await expectReadableDailyNames(page, ['Саша Михлин', 'Ваня Кисмерешкин', 'Дима Белоцерковцев', 'Катя Айзикович']);
    }
});

test('actual visits survive Back and reload with three phone and five desktop shortcuts', async ({ page }) => {
    // Visit order compares timestamps across real document navigations.
    await openHome(page, 390, null);
    expect(await shortcutIds(page)).toEqual(DEFAULT_SHORTCUTS);
    await page.locator('#gradePanel10 [data-subject="chemistry"]').click();
    await expect(page.locator('.content-section .topic').first()).toBeVisible();
    await page.waitForLoadState('domcontentloaded');
    await page.goBack();
    await expect.poll(() => shortcutIds(page)).toEqual(['chemistry-10', 'physics-10', 'matcenter']);

    // A direct link and reading anchors count the same way as a catalog link.
    for (const path of ['/geometry.html', '/likbez.html', '/physics.html?resume=1#mechanics', '/games/']) {
        await page.goto(path);
    }
    await page.goto('/');
    const five = ['games', 'physics-9', 'likbez', 'geometry-9', 'chemistry-10'];
    await expect.poll(() => shortcutIds(page)).toEqual(five.slice(0, 3));
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => shortcutIds(page)).toEqual(five);
    await page.locator('#homeQuickGrid [data-quick-id="geometry-9"]').click();
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/geometry\.html/);
    await page.goBack();
    const reordered = ['geometry-9', 'games', 'physics-9', 'likbez', 'chemistry-10'];
    await expect.poll(() => shortcutIds(page)).toEqual(reordered);
    await page.locator('#homeQuickGrid a').nth(4).focus();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => shortcutIds(page)).toEqual(reordered.slice(0, 3));
    await expect(page.locator('#homeQuickGrid a').first()).toBeFocused();
    await page.reload();
    await expect.poll(() => shortcutIds(page)).toEqual(reordered.slice(0, 3));
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect.poll(() => shortcutIds(page)).toEqual(reordered);
});

test('recent pages update an open home tab and stay separate for each account and the guest', async ({ page, context }) => {
    await openHome(page, 1280);
    const other = await context.newPage();
    await other.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await other.goto('/games/index.html');
    await expect.poll(() => shortcutIds(page)).toEqual(['games', ...DEFAULT_SHORTCUTS]);
    await other.goto('/likbez.html');
    await other.goto('/offline.html');
    const guest = ['likbez', 'games', ...DEFAULT_SHORTCUTS];
    await expect.poll(() => shortcutIds(page)).toEqual(guest);
    await other.close();

    await signInFixture(page);
    await expect.poll(() => shortcutIds(page)).toEqual(DEFAULT_SHORTCUTS);
    const signedTab = await context.newPage();
    await signedTab.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await signedTab.goto('/games/');
    await expect.poll(() => shortcutIds(page)).toEqual(['games', ...DEFAULT_SHORTCUTS]);
    await signedTab.close();
    await page.reload();
    await signInFixture(page);
    await expect.poll(() => shortcutIds(page)).toEqual(['games', ...DEFAULT_SHORTCUTS]);
    await page.evaluate(() => window.AlmanionHomeDashboard.saveSelection(['likbez', 'matcenter']));
    await expect.poll(() => shortcutIds(page)).toEqual(['games', 'likbez', 'matcenter']);
    await page.evaluate(() => dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: { uid: 'another-user' } } })));
    await expect.poll(() => shortcutIds(page)).toEqual(DEFAULT_SHORTCUTS);
    await page.evaluate(() => dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: null } })));
    await expect.poll(() => shortcutIds(page)).toEqual(guest);
});

test('a direct visit waits for restored identity and a revoked English link disappears from recents', async ({ page }) => {
    // Hold off the optional cloud startup until the account event is delivered.
    await page.route('**/account.js*', route => route.abort());
    await page.goto('/english.html');
    await page.evaluate(() => dispatchEvent(new CustomEvent('almanion-account-ready', {
        detail: { user: { uid: 'restore-fixture' } }
    })));
    await page.goto('/');
    await page.waitForFunction(() => window.AlmanionHomeDashboard);
    for (const access of [true, false]) {
        await page.evaluate(allowed => {
            const user = { uid: 'restore-fixture' };
            window.AlmanionAccount = { getUser: () => user, hasEnglishAccess: async () => allowed };
            dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user } }));
        }, access);
        await expect.poll(() => shortcutIds(page)).toEqual(access ? ['english', ...DEFAULT_SHORTCUTS] : DEFAULT_SHORTCUTS);
    }
});

test('the watch version opens from settings by keyboard on phone and desktop', async ({ page }) => {
    for (const width of [390, 1440]) {
        await openHome(page, width);
        await expect(page.locator('.home-footer, #homeEdition, #homeMain a[href*="t.me/Almanion239"], #homeMain a[href$="watch/"]')).toHaveCount(0);
        await page.locator('#settingsButton').click();
        const dialog = page.getByRole('dialog', { name: 'Настройки' });
        const watch = dialog.getByRole('link', { name: 'Для часов', exact: true });
        await expect(watch).toHaveAttribute('href', '/watch/');
        await dialog.locator('#settingsOfflineButton').focus();
        await page.keyboard.press('Tab');
        await expect(watch).toBeFocused();
        await watch.press('Enter');
        await expect(page).toHaveURL(/\/watch\/$/);
        await expect(page).toHaveTitle('Almanion · Для часов');
        await expect(page.locator('#watchMain').getByRole('link', { name: 'Избранное', exact: true })).toBeVisible();
    }
});

test('keyboard switches the visible grid, restores the grade and closes search to its trigger', async ({ page }) => {
    await openHome(page, 390);
    await page.locator('#gradeTab10').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#gradeTab11')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.locator('#gradeTabArchive')).toBeFocused();
    await expect(page.locator('#homeTourCard')).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(page.locator('#homeTourCard')).toBeFocused();
    await page.reload();
    await expect(page.locator('#gradeTabArchive')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#gradeTabArchive').focus();
    await page.keyboard.press('End');
    await expect(page.locator('#gradeTab11')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#gradeTabArchive')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#gradeTab9')).toBeFocused();
    await expect(page.locator('#gradePanel9 a').first()).toBeInViewport();
    await page.locator('#homeSearchOpen').press('Enter');
    await expect(page.locator('#searchInput')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#homeSearchDialog')).toBeHidden();
    await expect(page.locator('#homeSearchOpen')).toBeFocused();
    await page.locator('#homeSearchOpen').click();
    await page.locator('#homeSearchClose').click();
    await expect(page.locator('#homeSearchOpen')).toBeFocused();
});

test('one set of controls follows phone, tablet and desktop layouts without losing focus', async ({ page }) => {
    await openHome(page, 1366);
    const link = page.locator('#homeQuickGrid > a').last();
    await link.focus();
    await page.setViewportSize({ width: 390, height: 740 });
    await expect(page.locator('#homePhoneNav #homeQuickGrid')).toBeVisible();
    await expect(link).toBeFocused();
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.locator('#homePhoneNav')).toBeHidden();
    await expect(link).toBeFocused();
    for (const width of [768, 820, 1024, 1366]) {
        await page.setViewportSize({ width, height: 900 });
        await expectReadingOrder(page);
        await expect(page.locator('#homePhoneNav')).toBeHidden();
        await expect(page.locator('#homeMain > .home-quick-section')).toBeVisible();
        await expect(page.locator('.subjects-toolbar .grade-tab')).toHaveText(['Архив', '9 класс', '10 класс', '11 класс']);
        await expect(page.locator('#homeControls > #homeSearchOpen')).toBeVisible();
        await link.focus();
        await page.keyboard.press('Tab');
        await expect(page.locator(width <= 768 ? '#homeDailyDutyToggle' : '#homeDailyDuty a')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.locator('#gradeTab10')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.locator('#gradePanel10 a').first()).toBeFocused();
    }
});

test('shortcut editor keeps the five-link limit, returns focus and isolates account selections', async ({ page }) => {
    await openHome(page, 390);
    await signInFixture(page);

    const customize = page.locator('#homeQuickCustomize');
    const picker = page.locator('#homeQuickDialog');
    async function addTwo() {
        await customize.click();
        await picker.locator('[data-quick-id="russian-ege"]').click();
        await picker.locator('[data-quick-id="likbez"]').click();
        await expect(page.locator('#homeQuickCount')).toHaveText('5 из 5');
    }
    await addTwo();
    const sixth = picker.locator('[data-quick-id="geometry-9"]');
    await expect(sixth).toHaveAttribute('aria-disabled', 'true');
    await sixth.press('Enter');
    await expect(page.locator('#homeQuickCount')).toHaveText('5 из 5');
    await page.keyboard.press('Escape');
    await expect(picker).toBeHidden();
    await expect(customize).toBeFocused();
    expect(await shortcutIds(page)).toEqual(DEFAULT_SHORTCUTS);
    await addTwo();
    await page.locator('#homeQuickSave').click();
    expect(await shortcutIds(page)).toEqual(FIVE_SHORTCUTS.slice(0, 3));
    await page.evaluate(() => dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: null } })));
    await expect(customize).toBeHidden();
    expect(await shortcutIds(page)).toEqual(DEFAULT_SHORTCUTS);
    await signInFixture(page);
    await expect.poll(() => shortcutIds(page)).toEqual(FIVE_SHORTCUTS.slice(0, 3));
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect.poll(() => shortcutIds(page)).toEqual(FIVE_SHORTCUTS);
});

test.describe('phone in either orientation', () => {
    test.use({ hasTouch: true, isMobile: true });
    test('large subject icons keep their complete visible labels at every grade', async ({ page }) => {
        await openHome(page, 320);
        await signInFixture(page);
        await page.evaluate(ids => window.AlmanionHomeDashboard.saveSelection(ids), FIVE_SHORTCUTS);
        for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }, { width: 390, height: 844 }]) {
            await page.setViewportSize(viewport);
            for (const grade of ['9', '10', '11', 'Archive']) {
                await page.locator('#gradeTab' + grade).tap();
                const cards = page.locator('#gradePanel' + grade + ' a');
                expect(await cards.count()).toBeGreaterThan(0);
                for (const card of await cards.all()) {
                    await card.scrollIntoViewIfNeeded();
                    const heading = card.locator('h2');
                    await expect(heading).toBeVisible();
                    await expect(heading).toHaveText(/\S/);
                    expect(await card.evaluate(link => {
                        const rect = link.getBoundingClientRect();
                        const title = link.querySelector('h2');
                        const text = document.createRange();
                        text.selectNodeContents(title);
                        if (!/\s/.test(title.textContent.trim()) && text.getClientRects().length > 1) return false;
                        const ink = text.getBoundingClientRect();
                        return ink.width > 8 && ink.height > 8 && ink.left >= rect.left - 1 &&
                            ink.top >= rect.top - 1 && ink.right <= rect.right + 1 && ink.bottom <= rect.bottom + 1 &&
                            link.contains(document.elementFromPoint(ink.x + ink.width / 2, ink.y + ink.height / 2));
                    })).toBe(true);
                }
            }
        }
    });
    test('three long shortcut names fit in the phone bar in both orientations', async ({ page }) => {
        await openHome(page, 320);
        await signInFixture(page, true);
        await expect(page.locator('#homeAdditionalEnglish')).toBeVisible();
        const ids = ['literature-10', 'english', 'duty-10-1', 'geometry-9', 'matcenter'];
        await page.evaluate(ids => window.AlmanionHomeDashboard.saveSelection(ids), ids);
        for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
            await page.setViewportSize(viewport);
            await expectPhoneBar(page, ids);
            const clipped = await page.locator('#homeQuickGrid a').evaluateAll(links => links.flatMap(link => {
                const title = link.querySelector('h2');
                const text = [...title.children].find(span => span.getClientRects().length) || title;
                const range = document.createRange();
                range.selectNodeContents(text);
                const lines = [...range.getClientRects()].filter(line => line.width);
                const box = link.getBoundingClientRect();
                return lines.length !== 1 || lines[0].left < box.left || lines[0].right > box.right ? [title.innerText] : [];
            }));
            expect(clipped).toEqual([]);
        }
    });
    test('three shortcuts stay tappable as the directory scrolls, classes change and the phone rotates', async ({ page }) => {
        await openHome(page, 320);
        await signInFixture(page);
        const ids = ['physics-10', 'physics-9', 'chemistry-10', 'chemistry-9', 'matcenter'];
        await page.evaluate(ids => window.AlmanionHomeDashboard.saveSelection(ids), ids);
        const grid = page.locator('#homeQuickGrid');
        await expect(grid.locator('.home-quick-grade')).toHaveCount(2);
        await expect(grid.locator('[data-quick-id="physics-9"]')).toHaveAccessibleName(/Физика.*9 класс/);
        for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 },
            { width: 844, height: 390 }, { width: 390, height: 844 }]) {
            await page.setViewportSize(viewport);
            await page.locator('#gradeTab9').tap();
            await expectPhoneBar(page, ids);
            const firstPin = await grid.locator('a').first().boundingBox();
            await page.locator('.home-content-grid').evaluate(el => { el.scrollTop = el.scrollHeight; });
            await page.locator('#gradeTab11').tap();
            await expect(page.locator('#gradePanel11 a')).toBeInViewport({ ratio: 1 });
            expect(await grid.locator('a').first().boundingBox()).toEqual(firstPin);
        }
        await page.locator('#gradeTab9').tap();
        await page.locator('#gradePanel9 a[data-subject="math"]').tap();
        await expect(page).toHaveURL(/math\.html$/);
        await page.goBack();
        await expect(page.locator('#gradeTab9')).toHaveAttribute('aria-selected', 'true');
    });
});
