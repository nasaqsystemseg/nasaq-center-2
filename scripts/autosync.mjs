// Auto-sync: watch the project and push every change to GitHub.
//
// Runs until killed. Debounces bursts (formatting, builds), ignores generated
// folders, and commits with a plain conventional message. Logs to
// artifacts/autosync.log (kept out of git by .gitignore).
import { watch, mkdirSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const LOG = path.join(ROOT, 'artifacts', 'autosync.log');
const DEBOUNCE = Number(process.env.AUTOSYNC_DEBOUNCE_MS ?? 8000);

// Never sync generated / local-only trees, even if some are not gitignored.
const IGNORED = /[\\/](\.git|node_modules|out|dist|release|build-out|snapshots|artifacts|coverage|test-results|playwright-report|\.vite|\.freebuff)([\\/]|$)/i;

mkdirSync(path.dirname(LOG), { recursive: true });
const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}`;
  appendFileSync(LOG, `${line}\n`);
  console.log(line);
};
const git = (args) =>
  execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' },
  });

function sync(reason) {
  try {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    if (!branch || branch === 'HEAD') return log('skip: detached HEAD');

    git(['add', '-A']);
    const staged = git(['diff', '--cached', '--name-only']).trim();
    if (!staged) return log(`no changes to sync (${reason})`);

    const files = staged.split('\n').filter(Boolean);
    const stamp = new Date().toLocaleString('sv-SE').slice(0, 16);
    git([
      'commit',
      '-m',
      `chore(sync): auto-commit ${stamp}`,
      '-m',
      `Automatic sync of ${files.length} changed file(s).`,
    ]);
    log(`committed ${files.length} file(s): ${files.slice(0, 4).join(', ')}${files.length > 4 ? ' …' : ''}`);

    try {
      git(['pull', '--rebase', '--autostash', 'origin', branch]);
    } catch (err) {
      log(`pull failed: ${String(err.stderr || err.message).trim()}`);
      try {
        git(['rebase', '--abort']);
      } catch {
        /* nothing to abort */
      }
    }

    git(['push', 'origin', branch]);
    log(`pushed to origin/${branch}`);
  } catch (err) {
    log(`ERROR: ${String(err.stderr || err.message).trim()}`);
  }
}

let timer = null;
let lastReason = 'watch';
const queue = (reason) => {
  lastReason = reason;
  clearTimeout(timer);
  timer = setTimeout(() => sync(lastReason), DEBOUNCE);
};

watch(ROOT, { recursive: true }, (_event, file) => {
  if (!file) return;
  const full = path.join(ROOT, file);
  if (IGNORED.test(full)) return;
  queue(String(file));
});

// Fallback poll: catches events a recursive watcher can miss on some drives.
setInterval(() => {
  try {
    if (git(['status', '--porcelain']).trim()) queue('poll');
  } catch {
    /* ignore transient git lock errors */
  }
}, 15000);

log(`watching ${ROOT} — debounce ${DEBOUNCE}ms — Ctrl+C to stop`);
