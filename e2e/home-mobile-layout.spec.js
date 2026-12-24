'use strict';

const { test, expect } = require('@playwright/test');
const { seedHomeVisits } = require('./helpers/home-recents.cjs');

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
    await expect(page.locator('#homeQuickCustomize, #homeQuickDialog')).toHaveCount(0);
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
    const header = await page.locator('.home-header').boundingBox();
    expect(icons.y - header.y).toBeLessThan(24);
    expect(field.y).toBeGreaterThanOrEqual(icons.y + icons.height);
    expect(field.x).toBeLessThan(icons.x);
    expect(field.x + field.width).toBeCloseTo(icons.x + icons.width, 0);
    const targets = page.locator('.grade-tab, #homeQuickGrid a, #homeSearchOpen, #homeControls > button:visible');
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
    const gradeTabs = await nav.locator('.grade-tabs').boundingBox();
    if (!ids.length) {
        await expect(nav.locator('.home-quick-section')).toBeHidden();
        const bottomPadding = await nav.evaluate(el => parseFloat(getComputedStyle(el).paddingBottom));
        expect(gradeTabs.y + gradeTabs.height + bottomPadding).toBeCloseTo(viewport.height, 0);
        expect(gradeTabs.width).toBeGreaterThan(viewport.width - 40);
        return;
    }
    const pinBounds = await nav.locator('#homeQuickGrid a').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
    expect(new Set(pinBounds).size).toBe(1);
    expect(Math.min(...tabs, ...pinBounds)).toBeGreaterThanOrEqual(bar.y);
    const first = await nav.locator('#homeQuickGrid a').first().boundingBox();
    if (ids.length === 1) {
        expect(first.x).toBeGreaterThanOrEqual(gradeTabs.x + gradeTabs.width);
        expect(first.y + first.height / 2).toBeCloseTo(gradeTabs.y + gradeTabs.height / 2, 0);
    } else if (ids.length === 2) {
        const second = await nav.locator('#homeQuickGrid a').nth(1).boundingBox();
        expect(first.width).toBeCloseTo(second.width, 0);
        expect(second.x + second.width).toBeCloseTo(first.x, 0);
        if (viewport.height > viewport.width) {
            expect(second.x).toBeCloseTo(gradeTabs.x, 0);
            expect(second.y).toBeGreaterThanOrEqual(gradeTabs.y + gradeTabs.height);
        }
    }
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
    test(`phone bar has only the grade selector before the first visit at ${width}x740`, async ({ page }) => {
        await openHome(page, width);
        for (const dark of [false, true]) {
            await setTheme(page, dark);
            await expectPhoneBar(page, []);
            await expectReadableDailyNames(page, MONDAY_PEOPLE);
        }
    });

    test(`three of five recent shortcuts return within thumb reach at ${width}x740`, async ({ page }) => {
        await openHome(page, width);
        await signInFixture(page);

        await seedHomeVisits(page, 'mobile-home-fixture', FIVE_SHORTCUTS);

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
        await expectPhoneBar(page, []);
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
        await expect(page.locator('#homePhoneNav .grade-tabs')).toBeInViewport({ ratio: 1 });
        await expect(page.locator('.subjects-section')).toBeInViewport();
    });
}

test('the three phone shortcuts resume in one tap and keep subjects in reach at 320px', async ({ page }) => {
    await page.addInitScript(() => {
        const settings = JSON.parse(localStorage.getItem('siteSettings') || '{}');
        settings.homeQuickAccessByUser = { 'mobile-home-fixture': ['english', 'likbez'] };
        localStorage.setItem('siteSettings', JSON.stringify(settings));
        localStorage.setItem('almanion.reading.physics-10.html', JSON.stringify({ topic: 'zakon-daltona', title: '1.8 Закон Дальтона' }));
    });
    await openHome(page, 320);
    await signInFixture(page);
    await seedHomeVisits(page, 'mobile-home-fixture', DEFAULT_SHORTCUTS);
    await page.setViewportSize({ width: 320, height: 568 });
    await expectPhoneBar(page, DEFAULT_SHORTCUTS);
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

test('a late history load and clearing the last visit leave only the selected grade on the phone', async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    let resume;
    const loading = new Promise(resolve => { resume = resolve; });
    await page.route('**/home-dashboard.js*', async route => { await loading; await route.continue(); });
    const nav = page.locator('#homePhoneNav');
    try {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await expect(nav.locator('.grade-tabs')).toBeVisible();
        await expect(nav.locator('.home-quick-section')).toBeHidden();
        await page.locator('#gradeTab11').click();
    } finally { resume(); }
    await expectPhoneBar(page, []);
    await seedHomeVisits(page, null, ['literature-10']);
    await expectPhoneBar(page, ['literature-10']);
    await nav.locator('[data-quick-id="literature-10"]').focus();

    const other = await context.newPage();
    await other.goto('/manifest.json');
    await other.evaluate(() => localStorage.clear());
    await other.close();
    await expectPhoneBar(page, []);
    await expect(nav).toHaveAccessibleName('Выбор класса');
    await expect(nav.getByRole('tab', { selected: true })).toBeFocused();
});

test('the exam shortcut expires after the Moscow school day, the physics navigation keeps its link', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-16T20:59:59Z'));
    await openHome(page, 390, null);
    const shortcut = page.locator('#gradePanel10 a[href="physics-zachet.html"]');
    await expect(shortcut).toBeVisible();
    await page.clock.setFixedTime(new Date('2026-12-16T21:00:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(shortcut).toHaveCount(0);
    await page.reload();
    await page.waitForFunction(() => window.AlmanionHomeDashboard);
    await expect(shortcut).toHaveCount(0);
    await page.goto('/physics-10.html');
    await page.locator('#expBottomNav').getByRole('button', { name: 'Меню' }).click();
    const group = page.locator('#sidebar .nav-group').filter({ hasText: 'Зачёты' });
    await group.locator('a[href="physics-zachet.html"]').click();
    await expect(page).toHaveURL(/physics-zachet\.html/);
});

test('actual visits survive Back and reload with three shortcuts on every device', async ({ page }) => {
    // Visit order compares timestamps across real document navigations.
    await openHome(page, 390, null);
    await expectPhoneBar(page, []);
    await page.locator('#gradePanel10 [data-subject="chemistry"]').click();
    await expect(page.locator('.content-section .topic').first()).toBeVisible();
    await page.waitForLoadState('domcontentloaded');
    await page.goBack();
    await expectPhoneBar(page, ['chemistry-10']);

    // A direct link and reading anchors count the same way as a catalog link.
    await page.goto('/geometry.html');
    await page.goto('/');
    await expectPhoneBar(page, ['geometry-9', 'chemistry-10']);
    await page.reload();
    await expectPhoneBar(page, ['geometry-9', 'chemistry-10']);
    for (const path of ['/likbez.html', '/physics.html?resume=1#mechanics', '/games/']) {
        await page.goto(path);
    }
    await page.goto('/');
    const three = ['games', 'physics-9', 'likbez'];
    await expect.poll(() => shortcutIds(page)).toEqual(three);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => shortcutIds(page)).toEqual(three);
    await page.locator('#homeQuickGrid [data-quick-id="likbez"]').click();
    await page.waitForLoadState('domcontentloaded');
    await expect(page).toHaveURL(/likbez\.html/);
    await page.goBack();
    const reordered = ['likbez', 'games', 'physics-9'];
    await expect.poll(() => shortcutIds(page)).toEqual(reordered);
    await page.locator('#homeQuickGrid a').last().focus();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => shortcutIds(page)).toEqual(reordered);
    await expect(page.locator('#homeQuickGrid a').last()).toBeFocused();
    await page.reload();
    await expect.poll(() => shortcutIds(page)).toEqual(reordered);
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect.poll(() => shortcutIds(page)).toEqual(reordered);
});

test('recent pages update an open home tab and stay separate for each account and the guest', async ({ page, context }) => {
    await openHome(page, 1280);
    const other = await context.newPage();
    await other.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await other.goto('/games/index.html');
    await expect.poll(() => shortcutIds(page)).toEqual(['games']);
    await other.goto('/likbez.html');
    await other.goto('/offline.html');
    const guest = ['likbez', 'games'];
    await expect.poll(() => shortcutIds(page)).toEqual(guest);
    await other.close();

    await signInFixture(page);
    await expect.poll(() => shortcutIds(page)).toEqual(DEFAULT_SHORTCUTS);
    const signedTab = await context.newPage();
    await signedTab.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await signedTab.goto('/games/');
    await expect.poll(() => shortcutIds(page)).toEqual(['games']);
    await signedTab.close();
    await page.reload();
    await signInFixture(page);
    await expect.poll(() => shortcutIds(page)).toEqual(['games']);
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
        await expect.poll(() => shortcutIds(page)).toEqual(access ? ['english'] : DEFAULT_SHORTCUTS);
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

test('archived grade 8 physics opens shared topics from the ticket index on a phone', async ({ page }) => {
    await openHome(page, 320);
    await page.locator('#gradeTabArchive').click();
    await page.locator('#gradePanelArchive a[href="physics-8.html"]').click();
    await page.waitForFunction(() => window.experimentalReader?.isActive());
    await page.evaluate(() => window.experimentalReader.goToId('p8-bilety', { animate: false }));
    await expect(page.locator('.p8-ticket')).toHaveCount(15);
    const index = await page.locator('.p8-ticket').evaluateAll(tickets => tickets.map(ticket =>
        [...ticket.querySelectorAll('a')].map(link => link.hash.slice(1))));
    const topics = await page.locator('.topic:not(#p8-bilety)').evaluateAll(items => items.map(item => item.id));
    expect([...new Set(index.flat())].sort()).toEqual(topics.sort());
    for (const n of [5, 10, 15]) expect(index[n - 1]).toContain('p8-izmerenie-soprotivleniya');
    const third = page.locator('.p8-ticket').nth(2);
    await third.locator('summary').click();
    await third.locator('a[href="#p8-sobirayushchaya"]').click();
    await expect(page.locator('#p8-sobirayushchaya')).toBeVisible();
    const diagrams = page.locator('#p8-sobirayushchaya figure img');
    await expect(diagrams).toHaveCount(5);
    await expect(diagrams.nth(1)).toHaveAttribute('src', /\/own-focus\.svg$/);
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
    const grade8 = page.locator('#gradePanelArchive a[href="physics-8.html"]');
    await page.keyboard.press('Tab');
    await expect(grade8).toBeFocused();
    await expect(grade8).toContainText('8 класс');
    await page.reload();
    await expect(page.locator('#gradeTabArchive')).toHaveAttribute('aria-selected', 'true');
    await page.evaluate(() => localStorage.setItem('homeGrade', '8'));
    await page.reload();
    await expect(page.locator('#gradeTabArchive')).toHaveAttribute('aria-selected', 'true');
    await expect(grade8).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('homeGrade'))).toBe('archive');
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
    await seedHomeVisits(page, null, DEFAULT_SHORTCUTS);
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

test('additional pages expand below four available cards and collapse with the keyboard', async ({ page }) => {
    await openHome(page, 390);
    const cards = page.locator('#homeAdditionalGrid > a:visible');
    const toggle = page.locator('#homeAdditionalToggle');
    const firstFour = ['Дежурство', 'МатЦентр', 'Ликбезы', 'Игры'];
    for (const grade of ['9', '11', 'Archive', '10']) {
        await page.locator('#gradeTab' + grade).click();
        await expect(cards.locator('h2')).toHaveText(firstFour);
    }
    await expect(toggle).toBeHidden();
    await signInFixture(page, true);
    await expect(toggle).toHaveText('Показать все');
    await expect(cards.locator('h2')).toHaveText(firstFour);
    const rows = await cards.evaluateAll(links => links.map(el => el.getBoundingClientRect()));
    expect(rows[0].y).toBe(rows[1].y);
    expect(rows[2].y).toBe(rows[3].y);
    expect(rows[2].y).toBeGreaterThan(rows[0].y);
    expect((await toggle.boundingBox()).y).toBeGreaterThanOrEqual(rows[3].bottom);
    await toggle.press('Enter');
    await expect(toggle).toHaveText('Скрыть');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(cards).toHaveCount(5);
    await expect(cards.last()).toBeFocused();
    expect((await toggle.boundingBox()).y).toBeGreaterThanOrEqual((await cards.last().boundingBox()).y);
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    await toggle.press('Space');
    await expect(cards.locator('h2')).toHaveText(firstFour);
    await expect(toggle).toHaveText('Показать все');
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(cards.locator('h2')).toHaveText(firstFour);
    await expect(toggle).toBeVisible();
    // The contest service can become available independently, after account startup.
    await page.locator('#homeAdditionalGrid [data-contests-link]').evaluate(link => { link.hidden = false; });
    await expect(cards).toHaveCount(4);
    await toggle.click();
    await expect(cards.locator('h2')).toHaveText([...firstFour, 'Контесты', 'Английский']);
    await expect(toggle).toHaveText('Скрыть');
    await page.locator('#homeAdditionalGrid [data-contests-link]').evaluate(link => { link.hidden = true; });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => dispatchEvent(new CustomEvent('almanion-account-ready', { detail: { user: null } })));
    await expect(toggle).toBeHidden();
    await expect(page.locator('#homeAdditionalEnglish')).toBeHidden();
});

test.describe('phone in either orientation', () => {
    test.use({ hasTouch: true, isMobile: true });
    test('large subject icons keep their complete visible labels at every grade', async ({ page }) => {
        await openHome(page, 320);
        await signInFixture(page);
        await seedHomeVisits(page, 'mobile-home-fixture', FIVE_SHORTCUTS);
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
        await expect(page.locator('#homeAdditionalEnglish')).toHaveAttribute('href', 'english.html');
        const ids = ['literature-10', 'english', 'duty-10-1', 'geometry-9', 'matcenter'];
        await seedHomeVisits(page, 'mobile-home-fixture', ids);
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
        await seedHomeVisits(page, 'mobile-home-fixture', ids);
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
