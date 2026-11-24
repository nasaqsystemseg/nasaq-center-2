#!/usr/bin/env node
// Secret scan for the tracked tree (T-110). Runs first in `npm run verify`.
//
// It looks for the material that must never be committed: a licence private
// key (PEM block, encrypted key JSON or a file named for it) and the old
// development passphrase. Finding a real key here is a release blocker, not a
// style issue.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MAX_BYTES = 2 * 1024 * 1024;

// Built at runtime so this file never matches its own rule.
const DEV_PASSPHRASE = ['nasaq-dev', 'passphrase'].join('-');

const FORBIDDEN_CONTENT = [
  { label: 'development key passphrase', pattern: new RegExp(DEV_PASSPHRASE, 'i') },
  { label: 'PEM private key block', pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/ },
  { label: 'encrypted private key JSON', pattern: /"kdf"\s*:\s*"scrypt"[\s\S]{0,300}"ciphertext"/ },
  { label: 'private key DER export', pattern: /"privateKey"\s*:\s*"[A-Za-z0-9+/]{80,}/ },
];

const FORBIDDEN_PATH = [
  { label: 'private key file', pattern: /(^|\/)private[-_]?key[^/]*\.(json|pem|key|txt)$/i },
  { label: 'private key material file', pattern: /\.(pem|key)$/i },
];

function trackedFiles() {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
  return output.split('\0').filter(Boolean);
}

function readText(relative) {
  const file = path.join(ROOT, relative);
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > MAX_BYTES) return null;
  const buffer = fs.readFileSync(file);
  if (buffer.includes(0)) return null;
  return buffer.toString('utf8');
}

const findings = [];
for (const relative of trackedFiles()) {
  for (const rule of FORBIDDEN_PATH) {
    if (rule.pattern.test(relative)) findings.push(`${relative}: ${rule.label}`);
  }
  const text = readText(relative);
  if (!text) continue;
  const lines = text.split(/\r?\n/);
  for (const rule of FORBIDDEN_CONTENT) {
    lines.forEach((line, index) => {
      if (rule.pattern.test(line)) findings.push(`${relative}:${index + 1}: ${rule.label}`);
    });
  }
}

if (findings.length > 0) {
  console.error('SECRET_SCAN_FAIL');
  for (const finding of findings) console.error(`  ${finding}`);
  console.error('Remove the material from the tree, rotate the key, and do not commit it again.');
  process.exit(1);
}

console.log(`SECRET_SCAN_OK — ${trackedFiles().length} tracked files, no private key or dev passphrase`);
