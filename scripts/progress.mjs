#!/usr/bin/env node
// Computes weighted progress from docs/plan/TASKS.md and rewrites the generated block in docs/plan/PROGRESS.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tasksPath = path.join(root, 'docs/plan/TASKS.md');
const progressPath = path.join(root, 'docs/plan/PROGRESS.md');
const W = { L: 40, D: 25, T: 20, R: 15 };

export function parseTasks(md) {
  const tasks = [];
  const lines = md.split(/\r?\n/);
  let cur = null;
  for (const line of lines) {
    const h = line.match(/^### (T-\d+[a-z]?) — (.+)$/);
    if (h) { cur = { id: h[1], title: h[2], pts: 0, gate: 'G5', deps: [], status: 'TODO', stages: null }; tasks.push(cur); continue; }
    if (!cur) continue;
    const m = line.match(/^- Pts: (\d+) \| Gate: (G\d) \| Deps: ([^|]*)\|/);
    if (m) { cur.pts = +m[1]; cur.gate = m[2]; cur.deps = m[3].split(',').map(s => s.trim()).filter(s => /^T-/.test(s)); continue; }
    const s = line.match(/^- Status: (\w+)/);
    if (s) { cur.status = s[1]; continue; }
    const st = line.match(/^- Stages: L=([01-]) D=([01-]) T=([01-]) R=([01-])/);
    if (st) cur.stages = { L: st[1], D: st[2], T: st[3], R: st[4] };
  }
  return tasks;
}

export function taskFraction(t) {
  if (t.status === 'DROPPED') return 1;
  if (!t.stages) return 0;
  let tot = 0, got = 0;
  for (const k of Object.keys(W)) {
    const v = t.stages[k];
    if (v === '-') continue;
    tot += W[k];
    if (v === '1') got += W[k];
  }
  return tot === 0 ? 0 : got / tot;
}

export function isDone(t) { return taskFraction(t) === 1; }

export function summarize(tasks) {
  const total = tasks.reduce((a, t) => a + t.pts, 0);
  const done = tasks.reduce((a, t) => a + t.pts * taskFraction(t), 0);
  const gates = {};
  for (const t of tasks) {
    const g = (gates[t.gate] ??= { pts: 0, done: 0, tasks: 0, finished: 0 });
    g.pts += t.pts; g.done += t.pts * taskFraction(t); g.tasks++; if (isDone(t)) g.finished++;
  }
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const ready = tasks.filter(t => !isDone(t) && t.status !== 'BLOCKED' && t.deps.every(d => byId[d] && isDone(byId[d])));
  const blocked = tasks.filter(t => t.status === 'BLOCKED');
  const dropped = tasks.filter(t => t.status === 'DROPPED');
  const bad = tasks.filter(t => t.stages && Object.values(t.stages).every(v => v === '1' || v === '-') && t.status !== 'DONE' && t.status !== 'DROPPED' && isDone(t));
  const missingStages = tasks.filter(t => !t.stages);
  return { total, done, pct: total ? (100 * done / total) : 0, gates, ready, blocked, dropped, bad, missingStages };
}

function render(s, tasks) {
  const out = [];
  out.push(`Generated: ${new Date().toISOString()}`);
  out.push('');
  out.push(`**Overall: ${s.pct.toFixed(1)}%** (${s.done.toFixed(1)} / ${s.total} points) · tasks done ${tasks.filter(isDone).length}/${tasks.length}`);
  out.push('');
  out.push('| Gate | Tasks done | Points done | % |');
  out.push('| --- | --- | --- | --- |');
  for (const g of Object.keys(s.gates).sort()) {
    const x = s.gates[g];
    out.push(`| ${g} | ${x.finished}/${x.tasks} | ${x.done.toFixed(1)}/${x.pts} | ${(100 * x.done / x.pts).toFixed(0)}% |`);
  }
  out.push('');
  out.push(`**Next ready tasks:** ${s.ready.slice(0, 5).map(t => `${t.id} (${t.pts}p, ${t.gate})`).join(', ') || 'none'}`);
  if (s.dropped.length) out.push(`**Dropped (counted as done):** ${s.dropped.map(t => t.id).join(', ')}`);
  if (s.blocked.length) out.push(`**Blocked:** ${s.blocked.map(t => t.id).join(', ')}`);
  if (s.bad.length) out.push(`**Status mismatch (stages complete but status not DONE):** ${s.bad.map(t => t.id).join(', ')}`);
  if (s.missingStages.length) out.push(`**Malformed tasks (no Stages line):** ${s.missingStages.map(t => t.id).join(', ')}`);
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tasks = parseTasks(fs.readFileSync(tasksPath, 'utf8'));
  const s = summarize(tasks);
  const block = render(s, tasks);
  console.log(block);
  if (fs.existsSync(progressPath)) {
    let p = fs.readFileSync(progressPath, 'utf8');
    const a = '<!-- PROGRESS:BEGIN -->', b = '<!-- PROGRESS:END -->';
    if (p.includes(a) && p.includes(b)) {
      p = p.slice(0, p.indexOf(a) + a.length) + '\n' + block + '\n' + p.slice(p.indexOf(b));
      fs.writeFileSync(progressPath, p);
    }
  }
}
