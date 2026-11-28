import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hexToOklch, isHexColor, normalizeHex, oklchToHex, wheelHex, wheelHue } from '../lib/color.ts';
test('hex input is normalized to lowercase #rrggbb and anything else is rejected', () => {
  assert.equal(normalizeHex('#1E4FD1'), '#1e4fd1'); assert.equal(normalizeHex(' 1e4fd1 '), '#1e4fd1'); assert.equal(normalizeHex('#abc'), '#aabbcc'); assert.equal(normalizeHex('F80'), '#ff8800');
  for (const bad of ['', '#', '#12', '#12345', '#1234567', 'ggg', '#zzzzzz', 'rgb(0,0,0)']) assert.equal(normalizeHex(bad), null, bad);
  assert.ok(isHexColor('#00ff7f')); for (const bad of ['#00FF7F', '00ff7f', '#0f7', 'rose', 42, null]) assert.equal(isHexColor(bad), false);
});
test('OKLCH conversion round-trips through hex', () => {
  for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#1e4fd1', '#f8a531', '#051537', '#ffffff', '#000000']) { const { l, c, h } = hexToOklch(hex); assert.equal(oklchToHex(l, c, h), hex, hex); }
  assert.equal(oklchToHex(1, 0, 0), '#ffffff'); assert.equal(oklchToHex(0, 0, 0), '#000000');
});
test('every hue on the wheel is a valid in-gamut color that maps back to the same hue', () => {
  for (let hue = 0; hue < 360; hue++) {
    const hex = wheelHex(hue); assert.ok(isHexColor(hex), `${hue} → ${hex}`);
    const back = wheelHue(hex)!; assert.ok(Math.min(Math.abs(back - hue), 360 - Math.abs(back - hue)) <= 2, `${hue} → ${hex} → ${back}`);
  }
  assert.equal(wheelHex(360), wheelHex(0)); assert.equal(wheelHex(-30), wheelHex(330));
});
test('grays have no position on the wheel', () => {
  for (const gray of ['#000000', '#808080', '#ffffff', '#4d4d4d']) assert.equal(wheelHue(gray), null, gray);
});
test('hex colors render through tone classes and legacy names pass through', async () => {
  const { toneClass, toneRules } = await import('../lib/color.ts');
  assert.equal(toneClass('#1e4fd1'), 'tone tone-1e4fd1'); assert.equal(toneClass('purple'), 'purple'); assert.equal(toneClass(undefined), ''); assert.equal(toneClass(null), '');
  assert.equal(toneRules(['#1e4fd1', 'rose', '#1e4fd1', undefined, '#f8a531', '#zzz}body{x:1']), '.tone-1e4fd1{--c:#1e4fd1}.tone-f8a531{--c:#f8a531}');
});
