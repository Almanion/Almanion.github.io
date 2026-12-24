"use strict";
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

// Only known presentation files bypass real-time campaign replays. All engine,
// persistence, pilot and unrecognised changes take the conservative path.
const presentation = new Set([
  "app.js",
  "development-ui.js",
  "selection-ui.js",
  "account-ui.js",
  "index.html",
  "style.css",
  "console.css",
  "view.js",
  "babylon-view.js",
  "renderer-loader.js",
  "minimap.js",
  "audio.js",
  "terrain-art.js",
]);
const tooling = new Set([
  ".github/workflows/pages.yml",
  "tools/signal-ci-scope.js",
  "tests/signal-ci-scope.test.js",
  "tools/build-signal-terrain-art.js",
]);
function classifyPresentation(files) {
  return files.every((file) => {
    if (tooling.has(file)) return true;
    if (file === "e2e/helpers/signal-frontier-version.cjs") return true;
    if (/^(?:game-source\/signal-frontier\/src|games\/signal-frontier)\/assets\/terrain\/(?:manifest\.json|(?:classic|frontier|expedition|highlands|districts|districts-east|cliff)\.webp)$/.test(file)) return true;
    if (file === "game-source/signal-frontier/src/babylon/materials.js") return true;
    if (/^game-source\/signal-frontier\/[^/]+\.md$/.test(file)) return true;
    if (/^(e2e|tests)\/signal-frontier[^/]*\.(spec|test)\.js$/.test(file))
      return true;
    const asset = file.match(
      /^(?:game-source\/signal-frontier\/src|games\/signal-frontier)\/([^/]+)$/,
    );
    return !!asset && presentation.has(asset[1]);
  });
}
// Engine changes still need full campaigns, but their UI regression surface is
// the game and its catalogue, just like presentation changes in the same game.
const simulation = new Set([
  "terrain.js",
  "engine.js",
  "support.js",
  "recon.js",
  "campaign.js",
  "persistence.js",
  "cloud-core.js",
]);
function signalFile(file) {
  if (file === "tests/helpers/signal-frontier-expedition-pilot.cjs")
    return true;
  if (classifyPresentation([file])) return true;
  const asset = file.match(
    /^(?:game-source\/signal-frontier\/src|games\/signal-frontier)\/([^/]+)$/,
  );
  return !!asset && simulation.has(asset[1]);
}
// Admin assets are loaded only by admin.html. Keep their browser, access-rule
// and non-game unit checks without replaying unrelated game campaigns.
const adminFiles = new Set([
  "admin.html", "admin-app.js", "admin-dashboard.js", "admin-dialogs.js",
  "styles/admin.css", "e2e/admin-workspace.spec.js", "e2e/helpers/admin-fixture.cjs",
  "e2e/site.spec.js", "tests/admin-structure.test.js", "tests/admin-login.test.js",
  "tests/analytics-identity.test.js",
]);
// Forecasts share the non-game browser suite, including the admin panel,
// account UI, Firebase access checks and the game asset parity checks.
const forecastFiles = new Set([
  "forecast.html", "physics-forecast.html", "admin-forecasts.js", "physics-forecast.js",
  "physics-forecast-admin.js", "physics-forecast-composer.js", "physics-forecast-core.js",
  "physics-forecast-desk.js", "physics-forecast-drafts.js", "physics-forecast-feed.js",
  "physics-forecast-ledger.js", "styles/physics-forecast.css", "styles/physics-forecast-feed.css",
  "styles/physics-forecast-market.css", "tests/physics-forecast.test.js",
  "tests/physics-forecast-rules.integration.js", "e2e/helpers/forecast-class.cjs",
  "e2e/physics-forecast.spec.js", "e2e/physics-forecast-authors.spec.js",
  "e2e/physics-forecast-drafts.spec.js", "e2e/physics-forecast-feed.spec.js",
]);
const mixedForecastFiles = new Set(["account.js", "tools/site-files.json", "firebase/database.rules.json"]);
function normalizeForecastEdit(file, source) {
  if (file === "account.js") {
    // Only the asset version inside the forecast notification loader may differ.
    return source.replace(/^    function loadForecastAssets\(\) \{[\s\S]*?^    \}$/m, loader =>
      loader.replace(/script\.src = new URL\(file \+ '\?v=\d{8}-[\w-]+', profileUrl\)\.href;/,
        "script.src = new URL(file + '?v=VERSION', profileUrl).href;"));
  }
  if (file === "tools/site-files.json") {
    const config = JSON.parse(source);
    config.rootFiles = config.rootFiles.filter(path =>
      path !== "physics-forecast-composer.js" && path !== "physics-forecast-drafts.js");
    return JSON.stringify(config);
  }
  if (file === "firebase/database.rules.json") {
    const config = JSON.parse(source);
    const roles = config.rules.adminRoles.$uid;
    if (JSON.stringify(roles.forecastCreator) === JSON.stringify({ ".validate": "newData.isBoolean()" })) {
      delete roles.forecastCreator;
    }
    delete config.rules.physicsForecast;
    return JSON.stringify(config);
  }
  return source;
}
// These assets only feed MatCenter. Its interface and access checks still run
// with the other educational pages.
const matcenterFiles = new Set([
  "matcenter.html", "matcenter/20-auth.js", "matcenter/40-personal-progress.js", "matcenter/50-render.js",
  "matcenter/65-workspace.js",
  "matcenter/75-print.js", "matcenter/runtime.js",
  "styles/matcenter-refresh.css", "styles/matcenter-print.css",
  "e2e/matcenter-workspace.spec.js", "tests/matcenter-performance.test.js",
]);
// Reader releases usually include layout tests and cache revisions as well as CSS.
// Only reviewed, page-specific assets may enter this subset automatically.
const navigation = ["reader-tools", "reader-study-layout", "reading-navigation", "mobile-reading-layout", "note-reading"];
const printing = ["print-colors", "print-structure", "print-pagination", "pdf-block-frames"];
const studyFiles = new Map();
function cover(paths, specs) {
  for (const file of paths) studyFiles.set(file, specs);
  for (const name of specs) studyFiles.set("e2e/" + name + ".spec.js", [name]);
}
cover(["styles/reader-navigation.css", "styles/reader-tools.css", "styles/copy-blocks.css", "tests/reader-tools.test.js"], navigation);
cover(["experimental-reader.js", "styles/site/reader.css", "styles/quiet-blocks.css", "styles/reader-formulas.css",
  "styles/chemistry-10-notes.css"], [...navigation, "note-filter", "experiment-notebook", "knowledge-tables", "print-colors"]);
cover(["note-filter.js", "styles/note-filter.css", "tests/note-filter-ui.test.js"], ["note-filter", "reader-tools", "print-structure"]);
cover(["pdf-download.js"], [...printing, "matcenter-workspace"]);
cover(["pdf-pagination.js", "pdf-block-frames.js", "print-export.js", "styles/print.css", "tests/print-export.test.js",
  "tests/pdf-pagination.test.js", "tests/pdf-block-frames.test.js"], [...printing, "note-filter"]);
cover(["tests/matcenter-performance.test.js", "tests/matcenter-print.test.js"], ["matcenter-workspace"]);
cover(["tests/site-build.test.js", "tests/note-runtime.test.js", "tests/note-runtime-loading.test.js"], ["reader-tools", "service-worker-resilience"]);
// The following files also contain executable code or shared versions.
// Check the complete diff before including them in the fast path.
const mixedStudyFiles = new Set([
  "tools/build-site.js", "performance/sw-shell.json", "script.js", "settings.js", "note-runtime.js",
  "matcenter.html", "matcenter/runtime.js",
]);
cover(["tools/build-site.js", "performance/sw-shell.json", "note-runtime.js"], ["reader-tools", "service-worker-resilience"]);
cover(["script.js"], navigation);
cover(["settings.js"], ["appearance", "settings"]);
cover(["matcenter.html", "matcenter/runtime.js"], ["matcenter-workspace"]);

function studyChecks(files) {
  const names = new Set(files.flatMap(file => studyFiles.get(file) || []));
  return [...names].map(name => "e2e/" + name + ".spec.js");
}

// A literal version for a list of local scripts, without substitutions,
// callbacks or an executable expression.
function versionedScripts(line) {
  const prefix = ".replace(/(src=[\"'](?:\\.\\.\\/)?";
  const suffix = "\\.js)(?:\\?[^\"']*)?([\"'])/g, '$1?v=VERSION$2')";
  const raw = line.trim().replace(/;$/, "");
  const call = raw.replace(/\?v=\d{8}-\d+(?=\$2'\)$)/, "?v=VERSION");
  if (call === raw || !call.startsWith(prefix) || !call.endsWith(suffix)) return null;
  const target = call.slice(prefix.length, -suffix.length);
  return target.startsWith("(?:") && target.endsWith(")") ? target.slice(3, -1).split("|") : [target];
}

// Grouping a list of scripts into two adjacent calls must preserve all
// targets and surrounding JS for the smaller study suite.
function normalizeReaderBuild(source) {
  const lines = [];
  let names = [];
  for (const line of source.split("\n")) {
    const assets = versionedScripts(line);
    if (assets?.every(name => /^(?:note-runtime|settings|script|experimental-reader|print-export)$/.test(name))) {
      names.push(...assets);
      if (!line.endsWith(";")) continue;
      lines.push(names.sort().join(",") + ";");
      names = [];
      continue;
    }
    if (names.length) lines.push(names.sort().join(","));
    names = [];
    lines.push(line);
  }
  return lines.concat(names).join("\n");
}

function normalizeStudyEdit(file, source) {
  if (file === "tools/build-site.js") return normalizeReaderBuild(source);
  if (file === "performance/sw-shell.json") return source.replace(/"\/script\.js\?v=\d{8}-\d+"/g, '"/script.js"');
  if (file === "script.js" || file === "settings.js") {
    // Static inline icons only. Do not elide callbacks or interpolated markup.
    const literal = /'<svg [^'<>\n]*>(?:<(?:circle|path|polyline|line|rect)\b[^'<>\n]*\/>)+<\/svg>'/g;
    return source.replace(literal, icon => /\bon\w+\s*=|href\s*=|javascript:|style\s*=/i.test(icon) ? icon : "STATIC_ICON")
      .replace(/^    const settingsIcon = STATIC_ICON;\n\n/m, "")
      .replace(/((?:button|sidebarButton)\.innerHTML = )settingsIcon;/g, "$1STATIC_ICON;")
      .replace(/document\.body\.hasAttribute\('data-quiet-blocks-stylesheet'\)\s+\? STATIC_ICON\s+: STATIC_ICON;/g, "STATIC_ICON;");
  }
  return source.replace(/((?:note-runtime|settings|script|experimental-reader|print-export|note-filter|matcenter\/runtime)\.js|styles\/(?:reader-navigation|note-filter|print|quiet-blocks)\.css)\?v=\d{8}-\d+(?=["'])/g, "$1?v=VERSION");
}

// These sources only feed the educational pages. A new or shared path falls
// back to the full suite until its dependencies have been reviewed.
function isReaderFile(file) {
  return adminFiles.has(file) || matcenterFiles.has(file) || (studyFiles.has(file) && !mixedStudyFiles.has(file)) || file === "tests/user-data-sync-integration.test.js"
    || /^content\/(?:subjects\.json$|[\w-]+\/(?:manifest\.json$|sections\/[\w-]+\.json$))/.test(file)
    || /^(?:physics(?:-10|-exam)?|chemistry(?:-10)?|math|geometry(?:-formulas)?|russian-ege|likbez|literature-10|duty-10-1|offline|contests)\.html$/.test(file)
    || /^(?:script|note-runtime|experimental-reader|search(?:-text)?|offline-library|russian-ege|english-ui|duty|note-filter|experiment-notebook|knowledge-check|bookmarks|print-export|pdf-download)\.js$/.test(file)
    || /^(?:search-index|definition-index)\.json$/.test(file)
    || /^duty\/(?:view|editor)\.js$/.test(file)
    || /^contests(?:-core)?\.js$/.test(file)
    || /^styles\/(?:bookmarks|duty|contests|reader-tools|note-filter|print|knowledge-check|site\/20-layout-content)\.css$/.test(file)
    || /^tools\/build-(?:notes|offline)\.js$/.test(file)
    || /^(?:e2e|tests)\/(?:bookmarks|reader-tools|site-improvements|network-resilience|duty-extra|russian-ege|experiment-notebook|image-viewer|offline-catalogue|contests|reader-study-layout|layout-usability|learning-label|knowledge-tables|note-runtime)\.(?:spec|test)\.js$/.test(file);
}
const routing = new Set([".github/workflows/pages.yml", "tools/signal-ci-scope.js", "tests/signal-ci-scope.test.js", "tools/run-tests.js"]);
const offlineFiles = new Set(["sw.js", "performance/sw-shell.json", "tests/service-worker-resilience.test.js"]);
// The exam reader and its four print exports contain lesson content only.
// Shared reader scripts, CSS and any other changes keep their normal coverage.
const physicsGuideFiles = new Set([
  "physics-zachet.html", "physics-zachet.pdf", "physics-zachet-definitions.pdf",
  "physics-zachet-experiments.pdf", "physics-zachet-derivations.pdf",
  "tools/render-physics-zachet.js", "tools/physics-zachet-print.css",
  "e2e/reader-study-layout.spec.js", "e2e/experiment-notebook.spec.js",
]);
function isNoteContent(file) {
  return /^content\/[\w-]+\/(?:manifest\.json|sections\/[\w-]+\.json)$/.test(file)
    || /^images\/notes\/.+\.(?:svg|png|jpe?g|webp)$/.test(file);
}
const appearanceFiles = new Set([
  "images/almanion-wordmark.svg", "favicon.ico", "home-stars.js", "tools/build-favicons.js",
  "e2e/appearance.spec.js", "e2e/star-waves.spec.js", "tests/star-waves.test.js", "tests/site-branding.test.js",
  "tests/favicon-theme.test.js", "e2e/profile-cover-motion.spec.js", "e2e/account-profile.spec.js",
  "e2e/profile-textures.spec.js",
]);

function isAppearanceAsset(file) {
  return appearanceFiles.has(file)
    || /^images\/profile-covers\/[\w-]+\.webp$/.test(file)
    || /^favicons\/[\w-]+\.(svg|ico|png)$/.test(file)
    || /^(?:style-new|styles\/(?:[\w-]+\/)*[\w-]+|constructor\/index|watch\/watch|games\/catalog)\.css$/.test(file);
}

function mayReferenceAppearance(file) {
  return file.endsWith(".html") || ["manifest.json", "performance/sw-shell.json", "favicon-theme.js",
    "profile-covers.js", "profile.js", "account.js"].includes(file);
}

// Compare the complete contents of mixed files. A logo revision or its intrinsic
// dimensions can change, but even a one-line change to a handler must remain visible.
function normalizeAppearanceReferences(file, source) {
  if (file === "account.js") {
    return source.replace(/^    const avatarColors = \{\n([^}]+)\n    \};$/m, (block, fields) => {
      const keys = fields.split(",").map(field => field.match(/^\s*([a-z]+): '[А-ЯЁа-яё -]+'\s*$/)?.[1]);
      if (keys.includes(undefined) || new Set(keys).size !== keys.length) return block;
      return "    const avatarColors = {" + keys.sort().join(",") + "};";
    });
  }
  if (file === "profile.js") {
    // Treat only the visibility of the existing caption as presentation.
    const caption = [
      "const caption = document.createElement('span');",
      "caption.className = 'profile-choice-name';",
      "caption.textContent = name;",
      "face.append(caption);",
    ];
    const guard = ["            if (group !== 'color') {",
      ...caption.map(line => "                " + line), "            }"].join("\n");
    return source.replace(guard, caption.map(line => "            " + line).join("\n"));
  }
  if (file === "profile.html") {
    source = source.replace(/((?:account|profile)\.js)\?v=[\w.-]+(?=")/g, "$1");
  }
  if (file === "favicon-theme.js") {
    return source.replace(/^(\s*var ASSET_VERSION = ')[\w.-]+(';\s*)$/m, "$1VERSION$2");
  }
  if (file === "profile-covers.js") {
    // Preserve the existing drawing expressions and the rest of the renderer.
    const art = /^( {8}(?:orbit|hills|waves|eclipse|aurora|contours|terrazzo|ink|garden|signal): `)([^`]*)(`)(?=,?\r?$)/gm;
    const drawingSlot = /^[ \t]*\$\{(?:orbitTracks|contourLines\(\d+, \d+, \d+, \d*\.\d+\))\}(?=[ \t]*\r?$)/gm;
    const pathSlot = /\bd="\$\{(?:riverRoute|signalTrace)\}"/g;
    const otherMarkup = /<(?!\/?(?:defs|linearGradient|radialGradient|stop|rect|g|path|circle|ellipse|image|clipPath|mask|use|pattern)(?=[\s/>]))|\bon[\w:-]+\s*=|javascript\s*:/i;
    return source.replace(art, (original, start, markup, end) => {
      const svg = markup.replace(drawingSlot, "").replace(pathSlot, 'd=""');
      if (svg.includes("$") || otherMarkup.test(svg)) return original;
      const slots = [...(markup.match(drawingSlot) || []), ...new Set(markup.match(pathSlot) || [])]
        .map(slot => slot.trim()).join("");
      return start + "ARTWORK" + slots + end;
    });
  }
  const asset = /(images\/almanion-wordmark\.svg|favicons\/[\w-]+\.(?:svg|png|ico)|(?:favicon-theme|home-stars|profile-covers)\.js|\.css)\?v=[\w.-]+(?=["'])/g;
  const normalized = source.replace(asset, "$1");
  if (!file.endsWith(".html")) return normalized;
  return normalized.replace(/<img\s[^<>]*>/gi, tag => {
    if (!/\balt="Almanion"/.test(tag)) return tag;
    if (!/\bsrc="(?:[^"]*\/)?almanion-wordmark\.svg"/.test(tag)
        && !/\bsrc="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+"/.test(tag)) return tag;
    return tag.replace(/(\bsrc="data:image\/svg\+xml;base64,)[A-Za-z0-9+/=]+"/, '$1LOGO"')
      .replace(/\b(width|height)="\d+"/g, '$1="SIZE"');
  });
}

const homeFiles = new Set([
  "index.html", "home-dashboard.js", "home-motion.js", "styles/home-dashboard.css", "styles/home-motion.css",
  "tests/home-dashboard.test.js", "tests/home-motion.test.js", "tests/home-quick-access.test.js",
  "e2e/home-mobile-layout.spec.js", "e2e/home-redesign.spec.js", "e2e/layout-usability.spec.js", "e2e/helpers/home-recents.cjs",
]);

// The reader suite covers the homepage, notes, search, watch and offline
// navigation, checks size budgets and compares the game assets byte for byte.
const pageFiles = new Set([
  ...homeFiles, "home-quick-editor.js", "physics-zachet.html", "styles/physics-zachet.css",
  "performance/build-search-index.js", "tests/search-index.test.js", "performance/budgets.json",
]);
function normalizeWebEdit(file, source) {
  if (file === "performance/sw-shell.json")
    return source.replace(/"\/(home-dashboard|script)\.js\?v=\d{8}-\d+"/g, '"/$1.js?v=VERSION"');
  if (file !== "tools/build-site.js") return source;
  // Only ignore additional reader script versions on an existing chain of
  // replacements. Preserve the final semicolon and every other byte.
  const chain = /^ +let published = updated(?:\n +\.replace\(.+\))+;$/m;
  return source.replace(chain, block => block.replace(/\n +\.replace\([^\n]+/g, line => {
    const names = versionedScripts(line);
    if (!names?.every(name => /^(?:note-runtime|search|search-text|script|experimental-reader|knowledge-check)$/.test(name))) return line;
    return line.endsWith(";") ? ";" : "";
  }));
}

// A change to another offline asset still needs its usual checks.
function withoutHomeShellAssets(file, source) {
  const manifest = JSON.parse(source);
  manifest.assets = manifest.assets.filter(url =>
    !/^\/(?:home-(?:dashboard|motion|quick-editor)\.js|styles\/home-(?:dashboard|motion)\.css)(?:\?v=[\w.-]+)?$/.test(url));
  return JSON.stringify(manifest);
}

function sameOutsideEdits(base, file, normalize) {
  const read = revision => execFileSync("git", ["show", revision + ":" + file], {
    encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    return normalize(file, read(base)) === normalize(file, read("HEAD"));
  } catch {
    return false; // A new, deleted or unreadable mixed file needs its normal checks.
  }
}

function classify(files, { known = true, forceCampaign = false, appearanceEdit = () => false, homeShellEdit = () => false, studyEdit = () => false, webEdit = () => false, forecastEdit = () => false } = {}) {
  const changed = files.filter(file => !routing.has(file));
  if (forceCampaign || !known || !changed.length) return { suite: "all", campaign: true };
  if (changed.some(file => forecastFiles.has(file)) && changed.every(file =>
    forecastFiles.has(file) || adminFiles.has(file) || file === "tests/site-build.test.js" ||
    (mixedForecastFiles.has(file) && forecastEdit(file)))) {
    return { suite: "reader", campaign: false };
  }
  const reviewed = new Set(changed.filter(file => mixedStudyFiles.has(file) && studyEdit(file)));
  if (changed.some(file => !file.startsWith("tests/") && !file.startsWith("e2e/")) &&
      changed.every(file => mixedStudyFiles.has(file) ? reviewed.has(file) : studyFiles.has(file))) {
    return { suite: "study", campaign: false };
  }
  if (changed.every(file => isAppearanceAsset(file) || appearanceEdit(file))) {
    return { suite: "appearance", campaign: false };
  }
  if (changed.some(file => homeFiles.has(file)) && changed.every(file =>
    homeFiles.has(file) || (file === "performance/sw-shell.json" && homeShellEdit()))) {
    return { suite: "home", campaign: false };
  }
  if (changed.every(isNoteContent) ||
      (changed.includes("physics-zachet.html") && changed.every(file => physicsGuideFiles.has(file)))) {
    return { suite: "content", campaign: false };
  }
  const educational = file => isReaderFile(file) || isNoteContent(file) || reviewed.has(file);
  if (changed.every(educational)) return { suite: "reader", campaign: false };
  if (changed.every(file => educational(file) || offlineFiles.has(file))) return { suite: "web", campaign: false };
  if (changed.every(file => educational(file) || pageFiles.has(file) ||
      (["tools/build-site.js", "performance/sw-shell.json"].includes(file) && webEdit(file)))) {
    return { suite: "reader", campaign: false };
  }
  const signalOnly = changed.every(signalFile);
  // Worker changes can affect the games' offline navigation, but do not
  // change a campaign's rules. Keep their normal browser and unit coverage.
  const needsReplay = changed.some(file => !educational(file) && !classifyPresentation([file]) && !offlineFiles.has(file));
  return { suite: signalOnly ? "signal" : "all", campaign: needsReplay };
}
async function publishedRun(env, fetcher = fetch) {
  if (env.SCOPE_BASE) return { head_sha: env.SCOPE_BASE };
  if (!env.GITHUB_REPOSITORY || !env.GITHUB_TOKEN) return {};
  const response = await fetcher(
    `https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/workflows/pages.yml/runs?branch=main&event=push&status=success&per_page=1`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok)
    throw new Error(`Cannot read the published baseline (${response.status})`);
  return (await response.json()).workflow_runs?.[0] || {};
}
async function publishedBase(env, fetcher) {
  return (await publishedRun(env, fetcher)).head_sha || "";
}

// Incremental game releases require an explicit request on a push to main.
// Neither a cancelled deployment nor a mixed release can supply the base.
function gamePatch(files) {
  const game = /^games\/(?:lumen|signal-frontier|orbital-courier)\//;
  const support = new Set([
    ".gitattributes", ".github/workflows/pages.yml", "package.json",
    "tools/signal-ci-scope.js", "tools/patch-games.js", "tools/site-files.json",
    "tools/build-signal.js", "tools/build-signal-sprites.js",
    "tools/build-signal-interface.js", "tools/build-signal-landscape.js",
    "tests/signal-ci-scope.test.js",
  ]);
  return files.some(file => game.test(file)) && files.every(file =>
    game.test(file) || support.has(file) ||
    /^game-source\/(?:signal-frontier|orbital-courier)\//.test(file) ||
    /^(?:tests|e2e)\/(?:signal-frontier|game)(?:-[\w-]+)?\.(?:test|spec)\.js$/.test(file)
  );
}
async function run() {
  let files = [],
    known = false;
  let base = "", runId;
  try {
    const previous = await publishedRun(process.env);
    base = previous.head_sha || "";
    runId = previous.id;
  } catch (error) {
    console.warn(error.message);
  }
  // Compare all unpublished changes, including commits from cancelled/failed runs.
  // An unknown baseline always requires every check.
  if (/^[0-9a-f]{40}$/i.test(base) && !/^0+$/.test(base)) {
    try {
      try {
        execFileSync("git", ["cat-file", "-e", `${base}^{commit}`], {
          stdio: "ignore",
        });
      } catch {
        execFileSync(
          "git",
          ["fetch", "--no-tags", "--depth=1", "origin", base],
          { stdio: "inherit" },
        );
      }
      files = execFileSync(
        "git",
        ["diff", "--name-only", "--no-renames", "-z", base, "HEAD"],
        { encoding: "utf8" },
      )
        .split("\0")
        .filter(Boolean);
      known = true;
    } catch (error) {
      console.warn("Diff unavailable; using all checks:", error.message);
    }
  }
  const patch = process.env.SCOPE_GAMES_ONLY === "true" && process.env.SCOPE_FORCE_CAMPAIGN !== "true";
  if (patch && (!known || !Number.isSafeInteger(runId) || !gamePatch(files))) {
    throw new Error("Cannot overlay games without a verified, games-only diff against the last successful release.");
  }
  const scope = patch ? { suite: "games", campaign: false } : classify(files, {
    known,
    forceCampaign: process.env.SCOPE_FORCE_CAMPAIGN === "true",
    studyEdit: file => sameOutsideEdits(base, file, normalizeStudyEdit),
    webEdit: file => sameOutsideEdits(base, file, normalizeWebEdit),
    forecastEdit: file => sameOutsideEdits(base, file, normalizeForecastEdit),
    appearanceEdit: file => mayReferenceAppearance(file) && sameOutsideEdits(base, file, normalizeAppearanceReferences),
    homeShellEdit: () => sameOutsideEdits(base, "performance/sw-shell.json", withoutHomeShellAssets),
  });
  console.log(JSON.stringify({ ...scope, base, changedFiles: files.length, known }));
  if (scope.campaign) console.log("Full replay:", !known ? "unknown baseline" : files.join(", ") || "no changed paths");
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `suite=${scope.suite}\ncampaign=${scope.campaign}\nstudy_specs=${studyChecks(files).join(" ")}\n` +
      (patch ? `base=${base}\nrun_id=${runId}\n` : ""),
    );
  return scope;
}
if (require.main === module)
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { classify, publishedBase, gamePatch, normalizeAppearanceReferences, withoutHomeShellAssets, normalizeStudyEdit, normalizeWebEdit, normalizeForecastEdit, studyChecks };
