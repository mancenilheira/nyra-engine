'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { builtinModules } = require('node:module');
const root = path.resolve(__dirname, '..');
const failures = [];
let count = 0;
function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['.git', 'node_modules'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name), relative = path.relative(root, full).replaceAll('\\', '/');
        if (entry.isDirectory()) {
            if (['tmp', 'data', 'auth_info_baileys'].includes(entry.name)) failures.push(`${relative}: private directory`);
            else visit(full);
            continue;
        }
        count++;
        if (/^\.env(?:\.|$)/.test(entry.name) || /\.(?:enc|pem|key|log)$/.test(entry.name)) failures.push(`${relative}: private artifact`);
        const source = fs.readFileSync(full, 'utf8');
        const patterns = [ /\b(?:gsk_|ghp_|github_pat_|cfut_)[A-Za-z0-9_]{20,}/,
            /\bAIza[A-Za-z0-9_-]{30,}/, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
            /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{15,}/ ];
        if (patterns.some(pattern => pattern.test(source))) failures.push(`${relative}: possible secret (value redacted)`);
        if (relative.startsWith('src/') && entry.name.endsWith('.js')) {
            for (const match of source.matchAll(/require\(['"]([^'"]+)['"]\)/g)) {
                const name = match[1];
                if (name.startsWith('.')) {
                    if (!fs.existsSync(path.resolve(path.dirname(full), name + '.js'))) failures.push(`${relative}: missing local module ${name}`);
                } else if (!builtinModules.includes(name) && !builtinModules.includes(name.replace(/^node:/, ''))) failures.push(`${relative}: unexpected dependency ${name}`);
            }
        }
    }
}
visit(root);
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(JSON.stringify({ audit: 'public-export', files: count, status: 'passed', caveat: 'Pattern scan is not a security certification.' }));
