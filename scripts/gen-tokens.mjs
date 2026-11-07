import fs from 'node:fs';
import path from 'node:path';

const tokens = JSON.parse(fs.readFileSync('docs/design/tokens.json', 'utf8'));

/** camelCase token key -> kebab-case CSS variable suffix */
const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([a-zA-Z])(\d)/g, '$1-$2')
    .toLowerCase();

const lines = ['/* AUTO-GENERATED from docs/design/tokens.json - do not edit by hand. */', '/* Run: node scripts/gen-tokens.mjs */', ''];

for (const theme of ['light', 'dark']) {
  const colors = tokens.color[theme];
  lines.push(theme === 'light' ? ':root {' : '.dark {');
  for (const [key, value] of Object.entries(colors)) {
    lines.push(`  --color-${kebab(key)}: ${value};`);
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
