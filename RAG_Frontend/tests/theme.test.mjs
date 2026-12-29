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
  test(`${mode}: Pure Spectrum text and status pairs meet WCAG AA`, () => {
    const surfaces = ['background', 'card', 'elevated', 'hover', 'selected'];
    const pairs = surfaces.flatMap(bg => ['foreground', 'muted-foreground', 'primary-text'].map(fg => [fg, bg]));
    pairs.push(['primary-foreground', 'primary'], ['primary-foreground', 'primary-hover'],
      ['sidebar-foreground', 'sidebar'], ['sidebar-primary-foreground', 'sidebar-primary'],
      ['secondary-foreground', 'secondary'], ['destructive-foreground', 'destructive']);
    for (const state of ['success', 'warning', 'error', 'information', 'processing']) {
      pairs.push([state, `${state}-bg`], [`${state}-foreground`, `${state}-bg`], [state, 'card']);
    }
    for (const [fg, bg] of pairs) {
      assert.ok(contrast(theme[fg], theme[bg]) >= 4.5, `${mode} ${fg}/${bg}: ${contrast(theme[fg], theme[bg]).toFixed(3)}`);
    }

    for (const feature of ['documents', 'workspaces', 'ai', 'summary', 'quiz', 'flashcards', 'progress', 'memory']) {
      const ratio = contrast(theme[`feature-${feature}`], theme[`feature-${feature}-subtle`]);
      assert.ok(ratio >= 3, `${mode} feature-${feature}/subtle: ${ratio.toFixed(3)}`);
    }
  });
}

test('Pure Spectrum fills and theme persistence match the requested system', () => {
  assert.equal(light.background, '#FFFFFF');
  assert.equal(light.primary, '#18181B');
  assert.equal(dark.background, '#000000');
  assert.equal(dark.primary, '#FAFAFA');
  assert.equal(light['logo-surface'], '#FFFFFF');
  assert.equal(dark['logo-surface'], '#FFFFFF');
  assert.equal(light.sidebar, '#18181B');
  assert.equal(dark.sidebar, '#18181B');
  assert.equal(light.input, '#E4E4E7');
  assert.equal(dark.input, '#27272A');
  assert.equal(light['feature-ai'], '#2563EB');
  assert.equal(dark['feature-ai'], '#60A5FA');
  assert.match(readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8'), /storageKey="rag-theme"/);
  assert.match(css, /--font-sans: "Be Vietnam Pro"/);
  assert.match(css, /--font-mono: "Geist Mono"/);
  assert.match(css, /stroke-width: 1\.75/);
});
