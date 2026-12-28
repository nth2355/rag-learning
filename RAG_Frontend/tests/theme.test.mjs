import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/theme.css', import.meta.url), 'utf8');
const tokens = selector => Object.fromEntries([...css.match(new RegExp(`${selector} \\{([^}]+)\\}`))[1]
  .matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, name, value]) => [name, value]));
const light = tokens(':root');
const dark = { ...light, ...tokens('\\.dark') };
function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

for (const [mode, theme] of Object.entries({ light, dark })) {
  test(`${mode}: Ocean Memory text and state pairs meet WCAG AA`, () => {
    const surfaces = ['background', 'card', 'elevated', 'sidebar', 'hover', 'selected'];
    const pairs = surfaces.flatMap(bg => ['foreground', 'muted-foreground', 'primary-text'].map(fg => [fg, bg]));
    pairs.push(['primary-foreground', 'primary'], ['primary-foreground', 'primary-hover'],
      ['sidebar-foreground', 'sidebar'], ['sidebar-primary-foreground', 'sidebar-primary'],
      ['secondary-foreground', 'secondary'], ['destructive-foreground', 'destructive']);
    for (const state of ['success', 'warning', 'error', 'information']) {
      pairs.push([state, `${state}-bg`], [`${state}-foreground`, `${state}-bg`], [state, 'card']);
    }
    for (const [fg, bg] of pairs) {
      assert.ok(contrast(theme[fg], theme[bg]) >= 4.5, `${mode} ${fg}/${bg}: ${contrast(theme[fg], theme[bg]).toFixed(3)}`);
    }
  });
}

test('brand fills match the requested palette and theme persistence remains intact', () => {
  assert.equal(light.background, '#EFF6F8');
  assert.equal(light.primary, '#247C94');
  assert.equal(dark.background, '#0F1C23');
  assert.equal(dark.primary, '#67C3D9');
  assert.match(readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8'), /storageKey="rag-theme"/);
  assert.match(css, /stroke-width: 1\.75/);
  assert.doesNotMatch(css, /#(?:7955B5|916DCA|B69AE8|F4F1FA|E2D5F3|15121D)/i);
});
