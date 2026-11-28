#!/usr/bin/env node
/**
 * Saves a compressed copy of the program source before/after a change.
 *
 *   node scripts/snapshot.mjs --notes docs/releases/1.2.0.md
 *   node scripts/snapshot.mjs --version 1.2.0 --title "..." --changes "..."

 * The archive contains the program files (not node_modules, build output,
 * installers or reference images) plus a SNAPSHOT.md with the title, version,
 * date, commit and the list of changes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = arg('version', pkg.version);
const title = arg('title', `نسق سنتر — نسخة المصدر ${version}`);
const notesPath = arg('notes', null);
const changes = notesPath
  ? fs.readFileSync(path.resolve(root, notesPath), 'utf8').trim()
  : arg('changes', '- لم يُكتب وصف للتغييرات.');

const INCLUDES = [
  'package.json',
  'package-lock.json',
  'electron-builder.yml',
  'electron.vite.config.ts',
  'index.html',
  'tsconfig.json',
  'tsconfig.node.json',
  'tsconfig.web.json',
  'tailwind.config.js',
  'postcss.config.js',
  'eslint.config.js',
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'NEXT.md',
  'electron',
  'src',
  'shared',
  'scripts',
  'tools',
  'e2e',
  'docs',
];
const SKIP = new Set(['node_modules', '.git', 'out', 'release', 'release-keygen', 'coverage', 'test-results', 'snapshots', 'artifacts', 'reference']);

let commit = 'unknown';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
} catch {
  /* no git metadata */
}
let dirty = '';
try {
  dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim();
} catch {
  /* ignore */
}

const now = new Date();
const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
const base = `Nasaq-Center-${version}-${stamp}`;
const snapshotsDir = path.join(root, 'snapshots');
fs.mkdirSync(snapshotsDir, { recursive: true });
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'nasaq-snapshot-'));
const zipPath = path.join(snapshotsDir, `${base}.zip`);

function copy(entry) {
  const from = path.join(root, entry);
  if (!fs.existsSync(from)) return 0;
  const to = path.join(stage, entry);
  fs.cpSync(from, to, {
    recursive: true,
    filter: (source) => !SKIP.has(path.basename(source)),
  });
  return 1;
}

let copied = 0;
for (const entry of INCLUDES) copied += copy(entry);

const manifest = `# ${title}

- **رقم الإصدار:** ${version}
- **تاريخ النسخة:** ${now.toISOString().slice(0, 10)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}
- **الالتزام:** \`${commit}\`${dirty ? ' (مع تعديلات لم تُلتزم بعد)' : ''}
- **المحتوى:** ${copied} مدخلاً من ملفات البرنامج (بدون node_modules أو مخرجات البناء أو صور المرجع)

## ما تغيّر

${changes}

## طريقة الاستعادة

فكّ الضغط في مجلد فارغ، ثم شغّل:

\`\`\`
npm ci
npm run build
\`\`\`

هذه نسخة مصدرية للرجوع إليها عند الحاجة؛ لا تحتوي بيانات المستخدم ولا قاعدة البيانات ولا مفاتيح الترخيص.
`;

fs.writeFileSync(path.join(stage, 'SNAPSHOT.md'), manifest, 'utf8');
fs.writeFileSync(path.join(snapshotsDir, `${base}.md`), manifest, 'utf8');

const tar =
  process.platform === 'win32'
    ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';
execFileSync(tar, ['-a', '-c', '-f', zipPath, '-C', stage, '.'], { stdio: 'inherit' });

fs.rmSync(stage, { recursive: true, force: true });

const index = path.join(snapshotsDir, 'SNAPSHOTS.md');
const line = `| ${version} | ${now.toISOString().slice(0, 10)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} | \`${base}.zip\` | ${title.replace(/\|/g, '-')} |\n`;
if (!fs.existsSync(index)) {
  fs.writeFileSync(index, '# فهرس النسخ المحفوظة\n\n| الإصدار | التاريخ | الملف | العنوان |\n|---|---|---|---|\n' + line, 'utf8');
} else {
  fs.appendFileSync(index, line, 'utf8');
}

const size = fs.statSync(zipPath).size;
console.log(`SNAPSHOT_OK ${zipPath} ${(size / 1024 / 1024).toFixed(2)} MB`);
