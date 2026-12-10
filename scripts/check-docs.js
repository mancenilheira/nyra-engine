'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const files = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', ...fs.readdirSync(path.join(root, 'docs')).filter(f => f.endsWith('.md')).map(f => 'docs/' + f)];
const failures = [];
for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
        const link = match[1];
        if (/^(?:https?:|mailto:|#)/.test(link)) continue;
        const dest = path.resolve(root, path.dirname(file), link.split('#')[0]);
        if (!fs.existsSync(dest)) failures.push(`${file}: missing ${link}`);
    }
}
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`Documentation links valid: ${files.length} Markdown files; external links and anchors not tested.`);
