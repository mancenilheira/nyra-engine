'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const suites = fs.readdirSync(path.join(root, 'tools')).filter(n => n.endsWith('-test.js')).sort();
for (const suite of suites) {
    const run = spawnSync(process.execPath, ['--require', path.join(__dirname, 'offline.js'), path.join(root, 'tools', suite)],
        { cwd: root, encoding: 'utf8', timeout: 120000 });
    process.stdout.write(run.stdout || '');
    process.stderr.write(run.stderr || '');
    if (run.error || run.status !== 0) { console.error(`FAIL: ${suite}`, run.error?.message || ''); process.exit(1); }
}
console.log(JSON.stringify({ status: 'passed', suites: suites.length, realModelCalls: 0, network: 'blocked by test preload' }));
