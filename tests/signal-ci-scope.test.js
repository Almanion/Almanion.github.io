"use strict";
const assert = require("node:assert/strict");
const { classify, gamePatch, normalizeForecastEdit } = require("../tools/signal-ci-scope");
const games = ["games/lumen/index.html", "games/signal-frontier/app.js", "game-source/signal-frontier/src/app.js"];
assert.ok(gamePatch(games));
assert.ok(gamePatch(["games/orbital-courier/offline.html"]));
assert.equal(gamePatch(["tools/build-signal.js"]), false);
for (const other of ["index.html", "sw.js", "account.js", "games/index.html", "game-source/other/main.js"]) {
  assert.equal(gamePatch([...games, other]), false);
}
assert.deepEqual(classify(games), { suite: "all", campaign: true });
const ui = [
  "game-source/signal-frontier/src/app.js",
  "game-source/signal-frontier/src/minimap.js",
  "game-source/signal-frontier/src/babylon-view.js",
  "games/signal-frontier/babylon-view.js",
  "game-source/signal-frontier/src/renderer-loader.js",
  "games/signal-frontier/renderer-loader.js",
  "games/signal-frontier/development-ui.js",
  "e2e/signal-frontier-buildings.spec.js",
  "game-source/signal-frontier/src/terrain-art.js",
  "game-source/signal-frontier/src/babylon/materials.js",
  "game-source/signal-frontier/src/assets/terrain/manifest.json",
  "games/signal-frontier/assets/terrain/districts-east.webp",
  "tools/build-signal-terrain-art.js",
  "e2e/helpers/signal-frontier-version.cjs",
  ".github/workflows/pages.yml",
];
assert.deepEqual(classify(ui), { suite: "signal", campaign: false });
assert.deepEqual(classify(ui, { forceCampaign: true }), {
  suite: "all",
  campaign: true,
});
for (const file of [
  "engine.js",
  "recon.js",
  "campaign.js",
  "persistence.js",
  "cloud-core.js",
  "new-mechanic.js",
]) {
  for (const root of [
    "game-source/signal-frontier/src/",
    "games/signal-frontier/",
  ]) {
    assert.deepEqual(
      classify([...ui, root + file]),
      { suite: file === "new-mechanic.js" ? "all" : "signal", campaign: true },
      file,
    );
  }
}
for (const file of [
  "playwright.config.js",
  "style-new.css",
  "e2e/global-setup.js",
  "game-source/signal-frontier/src/assets/terrain/new-logic.js",
  "game-source/signal-frontier/src/babylon/new-mechanic.js",
]) {
  assert.deepEqual(
    classify([...ui, file]),
    { suite: "all", campaign: true },
    file,
  );
}
assert.deepEqual(
  classify([...ui, "tests/helpers/signal-frontier-expedition-pilot.cjs"]),
  { suite: "signal", campaign: true },
);
assert.deepEqual(classify(ui, { known: false }), {
  suite: "all",
  campaign: true,
});
for (const file of [
  "package.json",
  "package-lock.json",
  "tools/build-signal.js",
])
  assert.deepEqual(
    classify([...ui, file]),
    { suite: "all", campaign: true },
    file,
  );
assert.deepEqual(classify([]), { suite: "all", campaign: true });
assert.deepEqual(classify(["game-source/signal-frontier/README.md"]), {
  suite: "signal",
  campaign: false,
});
const fs = require("node:fs");
const note = "content/physics-10/sections/optika.json";
const physicsGuide = [
  "physics-zachet.html", "physics-zachet.pdf", "physics-zachet-definitions.pdf",
  "physics-zachet-experiments.pdf", "physics-zachet-derivations.pdf",
  "tools/render-physics-zachet.js", "tools/physics-zachet-print.css",
  "e2e/reader-study-layout.spec.js", "e2e/experiment-notebook.spec.js",
];
assert.deepEqual(classify(physicsGuide), { suite: "content", campaign: false });
assert.deepEqual(classify(["e2e/reader-study-layout.spec.js"]), { suite: "reader", campaign: false });
assert.deepEqual(classify([...physicsGuide, "script.js"]), { suite: "all", campaign: true });
assert.deepEqual(classify([...physicsGuide, "games/signal-frontier/engine.js"]), { suite: "all", campaign: true });
assert.deepEqual(classify(physicsGuide, { known: false }), { suite: "all", campaign: true });
assert.deepEqual(classify(physicsGuide, { forceCampaign: true }), { suite: "all", campaign: true });
assert.deepEqual(classify([note, "images/notes/physics-10/optika.svg"]), { suite: "content", campaign: false });
assert.deepEqual(classify([note, "note-filter.js"]), { suite: "reader", campaign: false });
assert.deepEqual(classify([note], { forceCampaign: true }), { suite: "all", campaign: true });
assert.deepEqual(classify([note, "sw.js"]), { suite: "web", campaign: false });
assert.deepEqual(classify([note, "game-source/signal-frontier/src/engine.js"]), { suite: "all", campaign: true });
assert.deepEqual(classify([note, "unreviewed.js"]), { suite: "all", campaign: true });
assert.deepEqual(classify(["tools/signal-ci-scope.js"]), { suite: "all", campaign: true });
assert.deepEqual(classify(["bookmarks.js", "styles/bookmarks.css", "tests/bookmarks.test.js", "tests/user-data-sync-integration.test.js", "geometry-formulas.html"]),
  { suite: "reader", campaign: false });
const matcenterInterface = ["matcenter.html", "matcenter/50-render.js",
  "matcenter/40-personal-progress.js", "matcenter/65-workspace.js",
  "styles/matcenter-refresh.css", "e2e/matcenter-workspace.spec.js"];
assert.deepEqual(classify([...matcenterInterface, "script.js", "note-runtime.js", "styles/note-filter.css"]),
  { suite: "reader", campaign: false });
assert.deepEqual(classify([...matcenterInterface, "matcenter/runtime.js", "matcenter/75-print.js",
  "styles/matcenter-print.css", "tests/matcenter-performance.test.js"]), { suite: "reader", campaign: false });
assert.deepEqual(classify([...matcenterInterface, "game-source/signal-frontier/src/engine.js"]),
  { suite: "all", campaign: true });
assert.deepEqual(classify(["matcenter/unreviewed.js"]), { suite: "all", campaign: true });
const readerTests = require("../tools/run-tests").listTests(".", "reader");
assert.ok(readerTests.some(file => file.endsWith("signal-ci-scope.test.js")));
assert.ok(readerTests.some(file => file.endsWith("reader-tools.test.js")));
assert.ok(!readerTests.some(file => file.endsWith("signal-frontier-long-operation.test.js")));
const workflow = fs.readFileSync(".github/workflows/pages.yml", "utf8");
const { normalizeAppearanceReferences } = require("../tools/signal-ci-scope");
assert.deepEqual(classify(["knowledge-check.js", "note-runtime.js", "styles/knowledge-check.css", "english-ui.js",
  "e2e/learning-label.spec.js", "e2e/reader-study-layout.spec.js", "e2e/layout-usability.spec.js", "e2e/knowledge-tables.spec.js"]),
  { suite: "reader", campaign: false });
const brand = ["images/almanion-wordmark.svg", "favicon.ico", "favicons/app-icon-192.png", "tools/build-favicons.js"];
const fast = { suite: "appearance", campaign: false };
const full = { suite: "all", campaign: true };
const { normalizeStudyEdit, studyChecks } = require("../tools/signal-ci-scope");
const study = { suite: "study", campaign: false };
const readerMenu = [
  "e2e/appearance.spec.js", "e2e/matcenter-workspace.spec.js", "e2e/mobile-reading-layout.spec.js",
  "e2e/reader-study-layout.spec.js", "e2e/reading-navigation.spec.js", "e2e/settings.spec.js",
  "experimental-reader.js", "matcenter.html", "matcenter/runtime.js", "note-runtime.js", "performance/sw-shell.json",
  "script.js", "settings.js", "styles/reader-navigation.css", "tests/matcenter-performance.test.js",
  "tests/site-build.test.js", "tools/build-site.js",
];
const verified = { studyEdit: () => true };
assert.deepEqual(classify(readerMenu, verified), study);
assert.deepEqual(classify(readerMenu), full);
assert.deepEqual(classify(readerMenu, { ...verified, forceCampaign: true }), full);
assert.deepEqual(classify(readerMenu, { ...verified, known: false }), full);
for (const path of ["settings.js", "tools/build-site.js"]) {
  assert.deepEqual(classify(readerMenu, { studyEdit: file => file !== path }), full);
}
for (const path of ["games/signal-frontier/engine.js", "game-source/orbital-courier/src/levels.js", "package.json",
  "playwright.config.js", "firebase/database.rules.json", "new.js"]) {
  assert.deepEqual(classify([...readerMenu, path], verified), full);
}
const menuStyles = ["styles/reader-navigation.css", "e2e/mobile-reading-layout.spec.js"];
const pdf = ["pdf-download.js", "pdf-pagination.js", "print-export.js", "tests/pdf-pagination.test.js", "e2e/print-structure.spec.js"];
assert.deepEqual(classify(menuStyles), study);
assert.deepEqual(classify(pdf), study);
assert.deepEqual(classify([...pdf, "sw.js"]), { suite: "web", campaign: false });
assert.deepEqual(classify([...pdf, "performance/sw-shell.json"]), { suite: "web", campaign: false });
assert.deepEqual(classify([...menuStyles, "tools/build-site.js"]), full);
assert.deepEqual(classify([...menuStyles, "settings.js"]), full);
assert.ok(studyChecks(menuStyles).includes("e2e/reading-navigation.spec.js"));
assert.ok(studyChecks(menuStyles).every(path => !/print|pdf|matcenter/.test(path)));
const checks = studyChecks([...readerMenu, ...pdf]);
assert.equal(checks.length, new Set(checks).size);
for (const file of checks) {
  assert.ok(fs.existsSync(file), file);
  assert.doesNotMatch(file, /game|signal-|orbital-/);
}
assert.ok(studyChecks(pdf).includes("e2e/print-pagination.spec.js"));
assert.ok(studyChecks(pdf).includes("e2e/matcenter-workspace.spec.js"));
for (const file of readerMenu.filter(file => file.startsWith("e2e/"))) assert.ok(checks.includes(file));
assert.ok(!require("../tools/run-tests").listTests(".", "study").some(file => /(?:game[.-]|signal-frontier|orbital-)/.test(file)));
assert.match(workflow, /if: needs\.scope\.outputs\.suite == 'study'/);
assert.match(workflow, /STUDY_SPECS: \$\{\{ needs\.scope\.outputs\.study_specs \}\}/);
const normalized = (file, before, after) => normalizeStudyEdit(file, before) === normalizeStudyEdit(file, after);
const buildVersion = (names, version) => "    .replace(/(src=[\"'](?:\\.\\.\\/)?" + names +
  "\\.js)(?:\\?[^\"']*)?([\"'])/g, '$1?v=" + version + "$2')";
const combined = buildVersion("(?:note-runtime|settings|script|experimental-reader|print-export)", "20261215-1") + ";";
const split = buildVersion("print-export", "20261215-1") + "\n" +
  buildVersion("(?:note-runtime|settings|script|experimental-reader)", "20261217-1") + ";";
assert.ok(normalized("tools/build-site.js", combined, split));
for (const altered of [split + "\nbuildGame();", split.replace("print-export", "games"), split.replace("|script", ""),
  split.replace("(?:note-runtime|settings|script|experimental-reader)", "note-runtime|settings|script|experimental-reader"),
  split.replace("src=", "href="), split.replace("v=20261217-1", "v=20261217-1&x=1")]) {
  assert.ok(!normalized("tools/build-site.js", combined, altered));
}
const icon = "'<svg viewBox=\"0 0 24 24\"><path d=\"M0 0L1 1\"/></svg>'";
const inlineIcon = "button.innerHTML = " + icon + ";\nsidebarButton.innerHTML = document.body.hasAttribute('data-quiet-blocks-stylesheet')\n" +
  "  ? " + icon + "\n  : " + icon + ";";
const sharedIcon = "    const settingsIcon = " + icon + ";\n\nbutton.innerHTML = settingsIcon;\nsidebarButton.innerHTML = settingsIcon;";
assert.ok(normalized("settings.js", inlineIcon, sharedIcon));
assert.ok(!normalized("settings.js", sharedIcon, sharedIcon.replace("<svg ", "<svg onload=\"run()\" ")));
assert.ok(!normalized("settings.js", inlineIcon, sharedIcon + "\nrun();"));
const previous = '"/script.js?v=20261215-1"';
assert.ok(normalized("performance/sw-shell.json", previous, '"/script.js?v=20261217-1"'));
assert.ok(!normalized("performance/sw-shell.json", previous, previous + ',"/other.js"'));
assert.ok(!normalized("note-runtime.js", "load('print-export.js?v=20261215-1')", "other('print-export.js?v=20261217-2')"));
assert.deepEqual(classify(brand), fast);
assert.deepEqual(classify(["styles/home-dashboard.css", "home-stars.js"]), fast);
assert.deepEqual(classify(brand, { known: false }), full);
assert.deepEqual(classify(brand, { forceCampaign: true }), full);
for (const file of ["account.js", "games/signal-frontier/engine.js", "game-source/orbital-courier/src/levels.js", "firebase/database.rules.json"]) {
  assert.deepEqual(classify([...brand, file]), full, file);
}
const home = ["index.html", "home-dashboard.js", "home-motion.js", "e2e/home-mobile-layout.spec.js"];
const homeSuite = { suite: "home", campaign: false };
assert.deepEqual(classify(home), homeSuite);
assert.deepEqual(classify(home, { known: false }), full);
assert.deepEqual(classify(home, { forceCampaign: true }), full);
assert.deepEqual(classify([...home, "performance/sw-shell.json"], { homeShellEdit: () => true }), homeSuite);
for (const file of ["account.js", "page-transitions.js", "performance/sw-shell.json", "firebase/database.rules.json",
  "game-source/signal-frontier/src/engine.js", "tools/build-site.js"]) {
  assert.deepEqual(classify([...home, file]), full, file);
}
const shellWithoutHome = assets => require("../tools/signal-ci-scope").withoutHomeShellAssets(
  "performance/sw-shell.json", JSON.stringify({ schemaVersion: 1, assets }));
assert.equal(shellWithoutHome(["/home-quick-editor.js?v=1", "/home-dashboard.js?v=1", "/sw.js"]),
  shellWithoutHome(["/home-dashboard.js?v=2", "/sw.js"]));
assert.notEqual(shellWithoutHome(["/sw.js", "/home-motion.js"]), shellWithoutHome(["/other.js", "/home-motion.js"]));
// The reader suite runs every non-game page, including home and search.
// Never transfer that exemption to an unknown file.
const { normalizeWebEdit } = require("../tools/signal-ci-scope");
const mixedWeb = [...home, "home-quick-editor.js", "physics-10.html", "physics-zachet.html",
  "styles/physics-zachet.css", "knowledge-check.js", "experimental-reader.js", "styles/site/reader.css",
  "search.js", "search-text.js", "performance/build-search-index.js", "performance/budgets.json",
  "tests/search-index.test.js", "tests/site-build.test.js", "e2e/settings.spec.js",
  "tools/build-site.js", "performance/sw-shell.json"];
const webCheck = { webEdit: () => true };
assert.deepEqual(classify(mixedWeb, webCheck), { suite: "reader", campaign: false });
for (const name of ["site-build", "performance-budget", "search-index", "home-dashboard", "home-quick-access",
  "service-worker-resilience"]) assert.ok(readerTests.some(file => file.endsWith(name + ".test.js")), name);
assert.deepEqual(classify(mixedWeb), full);
assert.deepEqual(classify(mixedWeb, { ...webCheck, known: false }), full);
assert.deepEqual(classify(mixedWeb, { ...webCheck, forceCampaign: true }), full);
for (const path of ["tools/build-site.js", "performance/sw-shell.json"]) {
  assert.deepEqual(classify(mixedWeb, { webEdit: file => file !== path }), full);
}
for (const path of [...games, "game-source/signal-frontier/src/engine.js", "games/signal-frontier/persistence.js",
  "tests/helpers/signal-frontier-expedition-pilot.cjs", "games/other/new.svg", "tools/build-signal.js",
  "package.json", "firebase/database.rules.json", "unknown.js"]) {
  assert.deepEqual(classify([...mixedWeb, path], webCheck), full, path);
}
const webShell = '["/home-dashboard.js?v=20261214-2","/script.js?v=20261217-1","/other.js?v=20261217-1"]';
const normalizeShell = text => normalizeWebEdit("performance/sw-shell.json", text);
const bumpedShell = webShell.replace("20261214-2", "20261224-1").replace("20261217-1", "20261224-1");
assert.equal(normalizeShell(webShell), normalizeShell(bumpedShell));
assert.notEqual(normalizeShell(webShell), normalizeShell(bumpedShell.replace("20261217-1", "20261224-1")));
assert.notEqual(normalizeShell(webShell), normalizeShell(bumpedShell.replace("script.js", "other.js")));
const published = "    let published = updated\n" + buildVersion("account", "20261220-1") + ";";
const bumped = published.slice(0, -1) + "\n" + buildVersion("search-text", "20261223-1") +
  "\n" + buildVersion("(?:script|experimental-reader|note-runtime|knowledge-check|search)", "20261224-1") + ";";
const normalizeBuild = text => normalizeWebEdit("tools/build-site.js", text);
assert.equal(normalizeBuild(published), normalizeBuild(bumped));
for (const changed of [bumped.replace("search-text", "game"), bumped.replace("|search", "|unknown"),
  bumped.replace("20261223-1", "20261223-1&x=1"), bumped.replace("20261220-1", "20261224-1"),
  bumped.replace("script|", "script.*|"), bumped + "\nupdateGame();", bumped.slice(0, -1)]) {
  assert.notEqual(normalizeBuild(published), normalizeBuild(changed));
}
assert.notEqual(normalizeBuild(published.replace("published", "other")), normalizeBuild(bumped.replace("published", "other")));
const original = '<img src="../images/almanion-wordmark.svg?v=one" width="96" height="23" alt="Almanion">';
const revised = original.replace("v=one", "v=two").replace('height="23"', 'height="20"');
const embedded = src => '<img src="data:image/svg+xml;base64,' + src + '" width="74" alt="Almanion">';
for (const [file, before, after] of [
  ["physics.html", original, revised],
  ["profile.html", '<script src="profile-covers.js?v=one"></script>', '<script src="profile-covers.js?v=two"></script>'],
  ["games/orbital-courier/offline.html", embedded("YWJj"), embedded("ZGVm")],
  ["profile.html", '<script src="account.js?v=one"></script>', '<script src="account.js?v=two"></script>'],
  ["manifest.json", '"src":"/favicons/app-icon.svg?v=one"', '"src":"/favicons/app-icon.svg?v=two"'],
  ["favicon-theme.js", "var ASSET_VERSION = 'one';", "var ASSET_VERSION = 'two';"],
]) {
  const same = candidate => normalizeAppearanceReferences(file, before) === normalizeAppearanceReferences(file, candidate);
  assert.deepEqual(classify([...brand, file], { appearanceEdit: () => same(after) }), fast);
  assert.equal(same(after + "\ninitialize();"), false, file + " must preserve other edits");
}
assert.notEqual(normalizeAppearanceReferences("index.html", revised.replace("images/", "other/")),
  normalizeAppearanceReferences("index.html", revised));
const paletteTable = fields => "    const avatarColors = {\n        " + fields + "\n    };";
const normalizePalette = value => normalizeAppearanceReferences("account.js", value);
const oldPalette = paletteTable("mint: 'Мята', iris: 'Ирис'");
const newPalette = paletteTable("iris: 'Сиреневый', mint: 'Мятный'");
assert.equal(normalizePalette(oldPalette), normalizePalette(newPalette));
assert.notEqual(normalizePalette(oldPalette), normalizePalette(paletteTable("mint: 'Мятный'")));
assert.notEqual(normalizePalette(oldPalette), normalizePalette(paletteTable("iris: 'Сиреневый', mint: getName()")));
assert.notEqual(normalizePalette(oldPalette), normalizePalette(newPalette + "\nchangeAccount();"));
const plainCaption = [
  "            const caption = document.createElement('span');",
  "            caption.className = 'profile-choice-name';",
  "            caption.textContent = name;",
  "            face.append(caption);",
];
const conditionalCaption = ["            if (group !== 'color') {",
  ...plainCaption.map(line => "    " + line), "            }"].join("\n");
const normalizeProfile = value => normalizeAppearanceReferences("profile.js", value);
assert.equal(normalizeProfile(conditionalCaption), normalizeProfile(plainCaption.join("\n")));
assert.notEqual(normalizeProfile(conditionalCaption), normalizeProfile(plainCaption.concat("save();").join("\n")));
const profileArtwork = content => 'const designs = {\n        aurora: `\n' + content + '`,\n};';
const normalizeProfileArt = value => normalizeAppearanceReferences("profile-covers.js", value);
const coverBefore = profileArtwork('<path d="M0 0H12"/>');
const coverAfter = profileArtwork('<image href="images/profile-covers/aurora-cel.webp"/>');
const artOnly = value => normalizeProfileArt(coverBefore) === normalizeProfileArt(value);
assert.equal(artOnly(coverAfter), true);
assert.deepEqual(classify(["profile-covers.js", "images/profile-covers/aurora-cel.webp", "styles/profile-covers.css",
  "e2e/profile-cover-motion.spec.js"], { appearanceEdit: file => file === "profile-covers.js" && artOnly(coverAfter) }), fast);
assert.equal(artOnly(coverAfter + "\ninitialize();"), false);
assert.equal(artOnly(profileArtwork('<image href="cover.webp" onload="initialize()"/>')), false);
assert.equal(artOnly(profileArtwork('${initialize()}')), false);
const orbitArtwork = (content, slot = '${orbitTracks}') =>
  profileArtwork(content + '\n            ' + slot).replace('aurora:', 'orbit:');
const oldOrbit = orbitArtwork('<ellipse/>');
const newOrbit = orbitArtwork('<mask><rect/></mask><image href="images/profile-covers/orbit-cel.webp"/>');
assert.equal(normalizeProfileArt(oldOrbit), normalizeProfileArt(newOrbit));
assert.notEqual(normalizeProfileArt(oldOrbit), normalizeProfileArt(orbitArtwork('<ellipse/>', '')));
assert.notEqual(normalizeProfileArt(oldOrbit), normalizeProfileArt(orbitArtwork('<ellipse/>', '${buildOrbitTracks()}')));
const relief = (fill, levels = 9) => profileArtwork(
  '<g fill="' + fill + '">\n            ${contourLines(225, 85, ' + levels + ', .95)}\n</g>\n<path d="${riverRoute}"/>'
).replace('aurora:', 'contours:');
assert.equal(normalizeProfileArt(relief("navy")), normalizeProfileArt(relief("teal")));
assert.notEqual(normalizeProfileArt(relief("navy")), normalizeProfileArt(relief("teal", 7)));
const signalArtwork = markup => profileArtwork(markup).replace('aurora:', 'signal:');
const signalPath = '<path d="${signalTrace}"/>';
assert.equal(normalizeProfileArt(signalArtwork('<pattern/>' + signalPath.repeat(2))),
  normalizeProfileArt(signalArtwork('<g>' + signalPath + '</g>')));
assert.notEqual(normalizeProfileArt(signalArtwork(signalPath)),
  normalizeProfileArt(signalArtwork('<path d="${drawSignal()}"/>')));
assert.ok(require("../tools/run-tests").listTests(".", "appearance").some(file => file.endsWith("site-branding.test.js")));
assert.match(workflow, /if: needs\.scope\.outputs\.suite == 'appearance'\s+run: npx playwright test e2e\/appearance\.spec\.js/);
assert.match(workflow, /needs: \[scope, build, campaign\]/);
assert.match(workflow, /needs\.build\.result == 'success'/);
assert.match(workflow, /needs\.scope\.result == 'success'/);
assert.deepEqual(classify([
  "contests.html", "contests.js", "contests-core.js",
  "styles/contests.css", "e2e/contests.spec.js", "tests/contests.test.js",
]), { suite: "reader", campaign: false });
assert.deepEqual(classify(["contests.js", "firebase/database.rules.json"]), {
  suite: "all", campaign: true,
});
const admin = [
  "admin.html", "admin-app.js", "admin-dashboard.js", "admin-dialogs.js",
  "styles/admin.css", "e2e/admin-workspace.spec.js", "e2e/helpers/admin-fixture.cjs",
  "e2e/site.spec.js", "tests/admin-structure.test.js", "tests/admin-login.test.js",
  "tests/analytics-identity.test.js",
];
assert.deepEqual(classify(admin), { suite: "reader", campaign: false });
const forecasts = ["forecast.html", "physics-forecast.js", "physics-forecast-drafts.js", "admin-forecasts.js",
  "admin.html", "styles/physics-forecast-market.css", "e2e/physics-forecast-drafts.spec.js",
  "tests/physics-forecast-rules.integration.js", "tests/site-build.test.js"];
const shared = ["firebase/database.rules.json", "account.js", "tools/site-files.json"];
const checked = { forecastEdit: file => shared.includes(file) };
const fullForecastCheck = { suite: "all", campaign: true };
assert.deepEqual(classify(forecasts), { suite: "reader", campaign: false });
assert.deepEqual(classify([...forecasts, ...shared], checked), { suite: "reader", campaign: false });
assert.deepEqual(classify(forecasts, { forceCampaign: true }), fullForecastCheck);
assert.deepEqual(classify(forecasts, { known: false }), fullForecastCheck);
assert.deepEqual(classify(shared, checked), fullForecastCheck);
for (const file of shared) assert.deepEqual(classify([...forecasts, file]), fullForecastCheck);
for (const file of ["games/signal-frontier/app.js", "game-source/signal-frontier/src/engine.js",
  "forecast-new.js", "tools/build-site.js", "sw.js"]) {
  assert.deepEqual(classify([...forecasts, file], checked), fullForecastCheck);
}
const forecastRules = (forecastCreator, extra = {}) => normalizeForecastEdit("firebase/database.rules.json",
  JSON.stringify({ rules: { adminRoles: { $uid: { forecastCreator } }, physicsForecast: { change: !!forecastCreator }, ...extra } }));
assert.equal(forecastRules(), forecastRules({ ".validate": "newData.isBoolean()" }));
assert.notEqual(forecastRules(), forecastRules({ ".write": true }));
assert.notEqual(forecastRules(), forecastRules(undefined, { gameProgress: { ".read": true } }));
const forecastAssets = rootFiles => normalizeForecastEdit("tools/site-files.json", JSON.stringify({ rootFiles }));
assert.equal(forecastAssets(["index.html"]), forecastAssets(["index.html", "physics-forecast-drafts.js", "physics-forecast-composer.js"]));
assert.notEqual(forecastAssets(["index.html"]), forecastAssets(["index.html", "other.js"]));
const forecastLoader = "    function loadForecastAssets() {\n        script.src = new URL(file + '?v=20261127-results', profileUrl).href;\n    }";
const normalizedLoader = code => normalizeForecastEdit("account.js", code);
assert.equal(normalizedLoader(forecastLoader), normalizedLoader(forecastLoader.replace("20261127-results", "20261224-creators")));
assert.notEqual(normalizedLoader(forecastLoader), normalizedLoader(forecastLoader.replace("file +", "other +")));
assert.notEqual(normalizedLoader(forecastLoader), normalizedLoader(forecastLoader + "\ninit();"));
for (const file of ["firebase/database.rules.json", "games/signal-frontier/engine.js", "admin-new.js"]) {
  assert.deepEqual(classify([...admin, file]), { suite: "all", campaign: true });
}
assert.match(
  workflow,
  /needs\.scope\.outputs\.campaign == 'false' && needs\.campaign\.result == 'skipped'/,
);
assert.match(workflow, /needs\.campaign\.result == 'success'/);
console.log(
  "PASS UI-only scope, engine and persistence changes, unknown diff, manual full run, deployment gates",
);

(async () => {
  const { publishedBase } = require("../tools/signal-ci-scope");
  const sha = "a".repeat(40),
    env = { GITHUB_REPOSITORY: "owner/repo", GITHUB_TOKEN: "test-token" };
  const fake = async (url) => {
    assert.match(url, /event=push&status=success/);
    return {
      ok: true,
      json: async () => ({ workflow_runs: [{ head_sha: sha }] }),
    };
  };
  assert.equal(
    await publishedBase(env, fake),
    sha,
    "A cancelled previous push must not become the baseline",
  );
  assert.equal(
    await publishedBase({ ...env, SCOPE_BASE: "b".repeat(40) }, () => {
      throw Error("PR must use its explicit base");
    }),
    "b".repeat(40),
  );
  assert.equal(
    await publishedBase(env, async () => ({
      ok: true,
      json: async () => ({ workflow_runs: [] }),
    })),
    "",
  );
  await assert.rejects(
    publishedBase(env, async () => ({ ok: false, status: 403 })),
    /baseline/,
  );
  assert.equal(await publishedBase({}), "");
  assert.doesNotMatch(workflow, /github\.event\.before/);
  assert.match(workflow, /actions: read/);
  console.log(
    "PASS last published baseline, cancelled pushes, explicit PR base and unavailable history",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
