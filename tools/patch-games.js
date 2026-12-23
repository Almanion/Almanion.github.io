'use strict';

// Patch an extracted site-build artifact. Keep reader bundles, indexes,
// offline manifests and the rest of the verified site byte-for-byte.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { hashArtifact, readConfig, isPublishable } = require('./build-site');
const { gamePatch } = require('./signal-ci-scope');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();

async function patch() {
    const site = path.resolve('_site');
    const manifest = path.join(site, '_build.json');
    const metadata = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    const base = process.env.GAMES_BASE;
    assert.match(base, /^[a-f0-9]{40}$/);
    assert.equal(metadata.source.revision, base, 'Wrong rollback artifact');
    assert.deepEqual(hashArtifact(site), metadata.artifact, 'Damaged rollback artifact');
    const response = await fetch('https://almanion.github.io/_build.json?games=' + Date.now(), {
        cache: 'no-store', signal: AbortSignal.timeout(15000)
    });
    assert.ok(response.ok, 'Cannot verify the live site');
    const live = await response.json();
    assert.equal(live.source.revision, base, 'The site changed during release');
    assert.deepEqual(live.artifact, metadata.artifact, 'The live site differs from the backup');

    const files = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0').filter(Boolean);
    assert.ok(gamePatch(files), 'Unrelated changes would be left out');
    // Shared configuration may add game formats or game commands only.
    for (const file of ['package.json', 'tools/site-files.json']) {
        if (!files.includes(file)) continue;
        const otherSettings = revision => {
            const config = JSON.parse(git('show', revision + ':' + file));
            if (file === 'package.json') {
                for (const command of Object.keys(config.scripts)) {
                    if (command.startsWith('signal:')) delete config.scripts[command];
                }
            } else {
                delete config.directories.games;
            }
            return config;
        };
        assert.deepEqual(otherSettings('HEAD'), otherSettings(base), 'Non-game configuration changed');
    }
    const config = readConfig();
    const games = files.filter(file => file.startsWith('games/'));
    for (const file of games) {
        assert.ok(isPublishable(file, config), 'Unexpected public file: ' + file);
        const target = path.join(site, file);
        assert.ok(fs.lstatSync(file, { throwIfNoEntry: false })?.isFile(),
            'An incremental release needs a regular file for every changed game asset: ' + file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(file, target);
    }

    metadata.source = { revision: git('rev-parse', 'HEAD'), timestamp: git('show', '-s', '--format=%cI', 'HEAD') };
    metadata.artifact = hashArtifact(site);
    fs.writeFileSync(manifest, JSON.stringify(metadata, null, 2) + '\n');
    console.log('Updated %d game files. Site SHA-256: %s', games.length, metadata.artifact.sha256);
}

patch().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
