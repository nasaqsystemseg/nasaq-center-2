import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Button contract (AGENTS §8: keyboard first, and every action reachable).
 *
 * A raw `<button>` without `type="button"` becomes a submit button inside any
 * future form, and one with no accessible name is unusable by keyboard or
 * screen-reader users (and by Playwright). Both are checked on the source so a
 * new screen cannot regress them. The generic `ui/button.tsx` is the component
 * that renders the type/aria-busy itself, so it is excluded from the raw scan.
 *
 * The tag scanner tracks `{}`, quotes and template literals: a plain
 * `[\s\S]*?>` stops at the `>` inside `onClick={() => ...}` and would treat the
 * rest of the tag as button text, hiding icon-only buttons.
 */
const ROOT = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', 'artifacts', 'release', 'release-keygen', 'test-results']);
const GENERIC_BUTTON = path.normalize('src/components/ui/button.tsx');

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walk(full));
    } else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

interface Tag {
  tag: string;
  index: number;
}

function findTags(source: string, name: string): Tag[] {
  const tags: Tag[] = [];
  let from = 0;
  for (;;) {
    const start = source.indexOf(`<${name}`, from);
    if (start === -1) break;
    const after = source[start + name.length + 1] ?? '';
    if (/[A-Za-z0-9_-]/.test(after)) {
      from = start + 1;
      continue;
    }
    let depth = 0;
    let quote: string | null = null;
    let end = -1;
    for (let i = start + name.length + 1; i < source.length; i += 1) {
      const char = source[i]!;
      if (quote) {
        if (char === quote) quote = null;
        continue;
      }
      if (char === '"' || char === "'" || char === '`') {
        quote = char;
        continue;
      }
      if (char === '{') {
        depth += 1;
        continue;
      }
      if (char === '}') {
        depth = Math.max(0, depth - 1);
        continue;
      }
      if (char === '>' && depth === 0 && source[i - 1] !== '=') {
        end = i;
        break;
      }
    }
    if (end === -1) break;
    tags.push({ tag: source.slice(start, end + 1), index: start });
    from = end + 1;
  }
  return tags;
}

/** Visible text or a `{label}`-style expression, ignoring child elements. */
function hasVisibleContent(body: string): boolean {
  return body.replace(/<[^>]*>/g, '').trim().length > 0;
}

interface Finding {
  file: string;
  line: number;
  tag: string;
}

function scan(): { noType: Finding[]; noName: Finding[]; iconButtonNoName: Finding[] } {
  const noType: Finding[] = [];
  const noName: Finding[] = [];
  const iconButtonNoName: Finding[] = [];
  for (const file of walk(path.join(ROOT, 'src'))) {
    const relative = path.relative(ROOT, file);
    if (path.normalize(relative) === GENERIC_BUTTON) continue;
    const source = fs.readFileSync(file, 'utf8');
    for (const { tag, index } of findTags(source, 'button')) {
      const line = source.slice(0, index).split('\n').length;
      const finding = { file: relative, line, tag: tag.replace(/\s+/g, ' ').slice(0, 120) };
      if (!/\stype=/.test(tag)) noType.push(finding);
      const start = index + tag.length;
      const close = source.indexOf('</button>', start);
      const body = close === -1 ? '' : source.slice(start, close);
      const labelled = /\saria-label=|\stitle=/.test(tag);
      if (!labelled && !hasVisibleContent(body)) noName.push(finding);
    }
    for (const { tag, index } of findTags(source, 'Button')) {
      if (!/\ssize="icon"/.test(tag)) continue;
      if (/\saria-label=|\stitle=/.test(tag)) continue;
      const line = source.slice(0, index).split('\n').length;
      iconButtonNoName.push({ file: relative, line, tag: tag.replace(/\s+/g, ' ').slice(0, 120) });
    }
  }
  return { noType, noName, iconButtonNoName };
}

const detail = (rows: Finding[]) => rows.map((row) => `  - ${row.file}:${row.line} ${row.tag}`).join('\n');

describe('button contract', () => {
  const result = scan();

  it('every raw button declares type="button"', () => {
    expect(result.noType, `Buttons that would submit a form:\n${detail(result.noType)}`).toEqual([]);
  });

  it('every raw button has an accessible name', () => {
    expect(result.noName, `Icon-only buttons without aria-label/title:\n${detail(result.noName)}`).toEqual([]);
  });

  it('every icon-sized Button has an accessible name', () => {
    expect(
      result.iconButtonNoName,
      `Icon-only buttons without aria-label/title:\n${detail(result.iconButtonNoName)}`,
    ).toEqual([]);
  });

  it('the Button component itself always renders type="button" and reports loading', () => {
    const source = fs.readFileSync(path.join(ROOT, 'src/components/ui/button.tsx'), 'utf8');
    expect(source).toContain('type="button"');
    expect(source).toContain('aria-busy={loading || undefined}');
    expect(source).toContain('disabled={disabled || loading}');
  });
});
