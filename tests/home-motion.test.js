'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const client = fs.readFileSync(path.join(root, 'home-motion.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles', 'home-motion.css'), 'utf8');
const tokens = fs.readFileSync(path.join(root, 'styles', 'tokens.css'), 'utf8');
const dashboardStyles = fs.readFileSync(path.join(root, 'styles', 'home-dashboard.css'), 'utf8');
const mobileStyles = fs.readFileSync(path.join(root, 'styles', 'mobile-overrides.css'), 'utf8');
const shell = JSON.parse(fs.readFileSync(path.join(root, 'performance', 'sw-shell.json'), 'utf8')).assets;

const motionStyle = page.match(/href="(styles\/home-motion\.css\?v=\d{8}-\d+)"/);
assert.ok(motionStyle, 'home motion stylesheet must be versioned');
const motionScript = page.match(/src="(home-motion\.js\?v=(\d{8})-\d+)"/);
assert.ok(motionScript && motionScript[2] >= '20261125', 'homepage motion changes must invalidate the previous controller');
assert.doesNotMatch(page, /card\.style\.animationDelay/, 'cards must not inherit a global inline stagger');

['9', '10', '11', 'Archive'].forEach(grade => {
    assert.match(page, new RegExp(`id="gradeTab${grade}"[^>]*aria-controls="gradePanel${grade}"`));
    assert.match(page, new RegExp(`id="gradePanel${grade}"[^>]*role="tabpanel"[^>]*aria-labelledby="gradeTab${grade}"`));
});

assert.match(client, /selectGrade\(panelFor\(savedGrade\) \? savedGrade : '10'/, '10th grade remains the default');
assert.match(client, /prefers-reduced-motion: reduce/, 'JavaScript motion must respect reduced motion');
assert.match(client, /animationLevel === 'off'/, 'JavaScript motion must respect disabled site animations');
assert.match(client, /getBoundingClientRect\(\)/, 'the extra section must use a FLIP-style position measurement');
assert.match(client, /rect\.top > window\.innerHeight \+ margin/, 'off-screen downstream content must skip FLIP work');
assert.match(client, /nextRect\.top > window\.innerHeight \+ margin/, 'FLIP must also skip off-screen destinations');
assert.match(client, /Math\.abs\(delta\) > maxGlide/, 'large downstream jumps must not be animated');
assert.match(client, /layoutFrame = window\.requestAnimationFrame\(flushGradeVisuals\)/,
    'rapid class changes must coalesce visual layout work into one frame');
assert.match(client, /--home-grade-shift/, 'panel motion must preserve navigation direction without transient classes');
assert.match(client, /ArrowLeft/);
assert.match(client, /ArrowRight/);
assert.match(client, /event\.key === 'Home'/);
assert.match(client, /event\.key === 'End'/);
assert.doesNotMatch(client, /finishPanelAnimation/, 'grade animation cleanup must not use stale independent timers');
assert.doesNotMatch(client, /home-grade-enter-(?:next|prev)/, 'grade panels must not accumulate transition classes');
assert.match(client, /grade === currentGrade\) return/, 'selecting the active grade must not restart its animation');
assert.match(client, /home-tabs-ready/, 'the grade indicator must not animate from the markup default on initial restore');
assert.match(client, /requestAnimationFrame\(function \(\) \{\s*window\.requestAnimationFrame\(function \(\)/,
    'the restored grade must be painted before indicator transitions are enabled');
assert.match(client, /finishInitialEntrance/, 'card stagger must be limited to the initial page entrance');

assert.match(styles, /body\.home-page \.subjects-grid > \.subject-card/);
assert.match(styles, /nth-child\(n \+ 5\) \{ --home-card-order: 4; \}/, 'the stagger stops growing after four intervals');
assert.match(styles, /animation-delay: calc\(var\(--home-card-order, 0\) \* var\(--enter-stagger\)\)/);
assert.match(tokens, /opacity: var\(--enter-opacity, 0\.86\)/, 'links are readable even in the first frame');
assert.match(styles, /home-motion-initial[^{]*\.grade-panel:not\(\[hidden\]\)/, 'card stagger is limited to first entry');
assert.match(styles, /grade-tabs:not\(\.home-tabs-ready\)::before[\s\S]*transition: none/);
assert.match(styles, /\.grade-panel\[data-grade-entered\]:not\(\[hidden\]\)\s*{[\s\S]*?--enter-x: var\(--home-grade-shift, 0px\)/,
    'only an explicit class change moves the panel');
assert.match(tokens, /body\.animations-medium\s*{[^}]*--enter-distance: 0px;[^}]*--enter-stagger: 0ms;/,
    'medium entrances have no travel or stagger');
assert.match(styles, /animations-medium\.home-page \.grade-tabs::before[\s\S]*transition-duration: 180ms, 160ms, 160ms/,
    'the grade indicator must also be shorter in medium motion');
assert.match(dashboardStyles, /\.subject-card::before\s*\{\s*content: none/,
    'the old top stripe must not overlap the card highlight');
assert.match(styles, /body\.animations-off\.home-page[\s\S]*animation: none !important/);
assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
assert.doesNotMatch(styles, /transition:\s*all\b/, 'home motion must animate explicit compositor-friendly properties');
assert.match(dashboardStyles, /@media \(max-width: 768px\)[\s\S]*\.grade-tabs\s*\{[^}]*grid-template-columns: auto repeat\(3, minmax\(44px, 1fr\)\);/,
    'mobile grade tabs must fit three touch targets and the Archive label on one row');
assert.match(dashboardStyles, /\.grade-tabs::before\s*\{\s*display: none;/,
    'mobile grade tabs must not depend on a stale desktop moving indicator');
assert.match(dashboardStyles, /body\.experimental\.home-page \.grade-tab\.active[\s\S]*background: var\(--exp-accent\)/,
    'the active mobile grade must retain a visible theme-aware background');
assert.match(mobileStyles, /@media \(max-width: 480px\)[\s\S]*\.main-content > \.content-section\s*\{\s*--m-pad: 0\.76rem;/,
    'note text side spacing must be 20% smaller on standard phones');

assert.ok(shell.includes('/' + motionStyle[1]));
assert.ok(shell.includes('/' + motionScript[1]));

// Exercise the real client against a small DOM with native move/focus behavior.
// CSS order alone cannot keep keyboard and screen-reader traversal aligned.
function verifySectionOrder(initialMobile) {
    let document;
    class Element {
        constructor(name) { this.name = name; this.children = []; this.parentElement = null; this.dataset = {}; this.style = { setProperty() {} }; this.classList = { add() {}, remove() {}, contains() { return false; } }; }
        get firstElementChild() { return this.children[0] || null; }
        get nextElementSibling() { return this.parentElement?.children[this.parentElement.children.indexOf(this) + 1] || null; }
        get isConnected() { return this === document.body || !!this.parentElement?.isConnected; }
        contains(node) { return this === node || this.children.some(child => child.contains(node)); }
        insertBefore(node, anchor) {
            if (node === anchor) return;
            if (node.contains(document.activeElement)) document.activeElement = document.body;
            if (node.parentElement) node.parentElement.children.splice(node.parentElement.children.indexOf(node), 1);
            const index = anchor ? this.children.indexOf(anchor) : this.children.length;
            assert.ok(index >= 0, 'an insertion anchor must belong to the target container');
            this.children.splice(index, 0, node); node.parentElement = this;
        }
        appendChild(node) { this.insertBefore(node, null); return node; }
        append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
        prepend(...nodes) { const first = this.firstElementChild; nodes.forEach(node => this.insertBefore(node, first)); }
        before(node) { this.parentElement.insertBefore(node, this); }
        after(node) { this.parentElement.insertBefore(node, this.nextElementSibling); }
        getClientRects() { return this.isConnected ? [{}] : []; }
        focus(options) { document.activeElement = this; this.lastFocusOptions = options; }
        addEventListener() {}
    }
    const body = new Element('body'), main = new Element('main'), quick = new Element('quick'), daily = new Element('daily'), grid = new Element('grid'), subjects = new Element('subjects'), secondary = new Element('secondary');
    const quickLink = new Element('quick-link'), dailyLink = new Element('daily-link'), subjectLink = new Element('subject-link'), secondaryLink = new Element('secondary-link');
    const selectors = { '.home-container': main, '#homeMain': main, '.home-content-grid': grid, '.subjects-section': subjects, '.home-secondary': secondary, '.home-quick-section': quick, '.extra-section': quick, '#homeDailyDuty': daily, '.home-daily-duty': daily };
    const phone = new Element('phone'), controls = new Element('controls');
    const dutyCard = new Element('duty-card'), additionalGrid = new Element('additional-grid'), classGrid = new Element('class-grid');
    const tabs = new Element('tabs'), toolbar = new Element('toolbar');
    const header = new Element('header'), heading = new Element('quick-heading');
    const template = new Element('template'), searchButton = new Element('search');
    Object.assign(selectors, { '#homeExtraDutyDays': template, '#homeSearchOpen': searchButton, '#homePhoneNav': phone, '#homeControls': controls,
        '#homeAdditionalGrid': additionalGrid, '#homeDutyCard': dutyCard, '.grade-tabs': tabs });
    document = { body, activeElement: body, querySelector: selector => selectors[selector] || null, querySelectorAll: () => [], getElementById: id => selectors['#' + id] || null };
    body.append(main); main.append(quick, daily, template, new Element('inline-script'), phone, grid);
    grid.append(secondary, subjects); quick.append(quickLink); daily.append(dailyLink); subjects.append(subjectLink); secondary.append(secondaryLink);
    main.prepend(header); header.append(controls);
    controls.append(searchButton);
    subjects.prepend(toolbar); toolbar.append(tabs); quick.prepend(heading); secondary.append(additionalGrid, classGrid); classGrid.append(dutyCard);
    subjectLink.focus();
    let breakpointChange;
    const media = { matches: initialMobile, addEventListener(type, callback) { if (type === 'change') breakpointChange = callback; } };
    const storage = { getItem: () => null };
    vm.runInNewContext(client, { document, localStorage: storage, window: { matchMedia: () => media, localStorage: storage, addEventListener() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout: () => 1, clearTimeout() {} } }, { filename: 'home-motion.js' });
    const links = node => [quickLink, dailyLink, subjectLink, secondaryLink].includes(node) ? [node.name] : node.children.flatMap(links);
    const verify = () => {
        if (media.matches) {
            assert.deepStrictEqual(links(phone), ['quick-link']);
            assert.deepStrictEqual(links(grid), ['secondary-link', 'daily-link', 'subject-link']);
            assert.strictEqual(phone.nextElementSibling, grid);
            assert.strictEqual(tabs.parentElement, phone);
            assert.strictEqual(controls.parentElement, header);
            assert.strictEqual(controls.nextElementSibling, searchButton);
            assert.strictEqual(dutyCard.parentElement, additionalGrid);
        } else {
            assert.deepStrictEqual(links(main), ['quick-link', 'daily-link', 'subject-link', 'secondary-link']);
            assert.strictEqual(grid.firstElementChild, subjects);
            assert.strictEqual(tabs.parentElement, toolbar);
            assert.strictEqual(dutyCard.parentElement, classGrid);
            assert.strictEqual(controls.parentElement, header);
            assert.strictEqual(controls.firstElementChild, searchButton);
        }
        assert.strictEqual(daily.parentElement, media.matches ? grid : main);
    };
    verify();
    assert.strictEqual(document.activeElement, subjectLink, 'normalizing the initial directory must preserve focus');
    if (subjectLink.lastFocusOptions) assert.strictEqual(subjectLink.lastFocusOptions.preventScroll, true);
    for (const mobile of [!initialMobile, initialMobile, !initialMobile]) {
        quickLink.focus(); media.matches = mobile; breakpointChange?.({ matches: mobile }); verify();
        assert.strictEqual(document.activeElement, quickLink, 'resizing must not lose focus in Quick Access');
    }
}
verifySectionOrder(false);
verifySectionOrder(true);

console.log('home page motion: all tests passed');
