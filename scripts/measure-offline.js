'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Usage: node scripts/measure-offline.js YYYY-MM-DD');
const suites = fs.readdirSync(path.join(root, 'tools')).filter(f => f.endsWith('-test.js')).sort();
const sources = fs.readdirSync(path.join(root, 'src/nyra')).filter(f => f.endsWith('.js')).sort();
const hashedFiles = ['index.js', 'scripts/test.js', 'scripts/offline.js', ...sources.map(f => 'src/nyra/' + f), ...suites.map(f => 'tools/' + f)];
const hash = crypto.createHash('sha256');
for (const file of hashedFiles) hash.update(file + '\n' + fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n') + '\n');
const runs = [];
for (let i = 0; i < 3; i++) {
    const start = performance.now();
    const result = spawnSync(process.execPath, ['scripts/test.js'], { cwd: root, encoding: 'utf8', timeout: 300000, maxBuffer: 4 * 1024 * 1024 });
    if (result.error || result.status !== 0) { console.error(result.stdout, result.stderr); throw result.error || new Error('Suite failed; no performance report published'); }
    const records = result.stdout.split(/\r?\n/).flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
    const summary = records.findLast(record => record.suites !== undefined);
    if (summary?.suites !== suites.length || summary?.status !== 'passed') throw new Error('Incomplete test summary');
    runs.push({ run: i + 1, elapsedMs: Math.round((performance.now() - start) * 100) / 100, summary, records: records.filter(r => r !== summary) });
}
const times = runs.map(r => r.elapsedMs).sort((a, b) => a - b);
const report = {
    measurementDate: date, kind: 'local-offline-contract-suite',
    sourceFingerprint: { algorithm: 'sha256', normalization: 'LF, relative paths, sorted source/test lists', digest: hash.digest('hex'), files: hashedFiles },
    environment: { node: process.version, platform: process.platform, arch: process.arch, osRelease: os.release(),
        cpuModel: os.cpus()[0]?.model, logicalCpus: os.cpus().length, totalMemoryGiB: Math.round(os.totalmem() / 1024 ** 3 * 100) / 100 },
    protocol: { repetitions: 3, execution: 'sequential fresh subprocesses', warmup: 'none discarded',
        inputs: 'synthetic fixtures', network: 'blocked by test preload', externalModels: false,
        timingIncludes: 'process startup, assertions, fixture timers, storage and scheduling',
        caveat: 'No cross-system throughput, production latency, peak-memory or model-quality claim.' },
    counts: { sourceModules: sources.length, suites: suites.length, runtimeNpmDependencies: Object.keys(require('../package.json').dependencies || {}).length },
    elapsedMs: { min: times[0], median: times[1], max: times[2] }, runs
};
const output = path.join(root, 'docs', 'evidence', `offline-${date}.json`);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ report: path.relative(root, output), elapsedMs: report.elapsedMs, counts: report.counts }));
