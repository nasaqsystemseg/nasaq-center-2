import fs from 'node:fs';
import path from 'node:path';

const tokens = JSON.parse(fs.readFileSync('docs/design/tokens.json', 'utf8'));

/** camelCase token key -> kebab-case CSS variable suffix */
const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([a-zA-Z])(\d)/g, '$1-$2')
    .toLowerCase();

/** `#RGB` / `#RRGGBB` -> "R G B" so Tailwind can apply alpha modifiers. */
function rgbChannels(value) {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
  if (!match) throw new Error(`Token colour is not a hex value: ${value}`);
  const hex = match[1].length === 3 ? match[1].split('').map((ch) => ch + ch).join('') : match[1];
  const n = parseInt(hex, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

const lines = ['/* AUTO-GENERATED from docs/design/tokens.json - do not edit by hand. */', '/* Run: node scripts/gen-tokens.mjs */', ''];

for (const theme of ['light', 'dark']) {
  const colors = tokens.color[theme];
  lines.push(theme === 'light' ? ':root {' : '.dark {');
  for (const [key, value] of Object.entries(colors)) {
    // Hex stays for direct `var(--color-*)` consumers; the channel triple lets
    // Tailwind emit `rgb(var(--color-*-rgb) / <alpha-value>)` for `bg-x/60`.
    lines.push(`  --color-${kebab(key)}: ${value};`);
    lines.push(`  --color-${kebab(key)}-rgb: ${rgbChannels(value)};`);
  }
  lines.push(`  --app-bg: var(--color-app-bg);`);
  lines.push('}');
  lines.push('');
}

lines.push(':root {');
for (const [key, value] of Object.entries(tokens.radius)) lines.push(`  --radius-${kebab(key)}: ${value}px;`);
for (const [key, value] of Object.entries(tokens.size)) {
  if (Array.isArray(value)) lines.push(`  --size-${kebab(key)}: ${value.join('px ')}px;`);
  else lines.push(`  --size-${kebab(key)}: ${value}px;`);
}
for (const [key, value] of Object.entries(tokens.font.size)) lines.push(`  --font-size-${kebab(key)}: ${value}px;`);
for (const [key, value] of Object.entries(tokens.shadow)) lines.push(`  --shadow-${kebab(key)}: ${value};`);
lines.push(`  --font-sans: ${tokens.font.family};`);
lines.push(`  --motion-panel: ${tokens.motion.panelMs}ms;`);
lines.push(`  --motion-popup: ${tokens.motion.popupMs}ms;`);
lines.push(`  --motion-toast: ${tokens.motion.toastMs}ms;`);
lines.push('}');
lines.push('');
lines.push(':root {');
lines.push(`  --gradient-primary: linear-gradient(90deg, ${tokens.gradient.primaryButton[0]}, ${tokens.gradient.primaryButton[1]});`);
lines.push(`  --gradient-sidebar: linear-gradient(90deg, ${tokens.gradient.sidebarActive[0]}, ${tokens.gradient.sidebarActive[1]});`);
lines.push('}');
lines.push('');

fs.mkdirSync('src/styles', { recursive: true });
fs.writeFileSync(path.join('src/styles/tokens.css'), lines.join('\n'));
console.log('Wrote src/styles/tokens.css');
