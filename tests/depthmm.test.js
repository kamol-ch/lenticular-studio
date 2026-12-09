import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floatMmFromShift, shiftFromFloatMm, budgetMmPerFrame, depthScale, solveKeyStrength, eyeAngleDeg } from '../js/core/planner.js';
import { mapRange } from '../js/core/depthmap.js';

const fbe = (eyeAngleDeg(63, 400) * 8) / 32; // ≈ 2.25 frames between the eyes

test('one lens of shift per frame floats about 4.8 mm in front and 4.9 mm behind at 40 cm', () => {
  const B = budgetMmPerFrame(75, 1);
  assert.ok(Math.abs(B - 0.33867) < 1e-4);
  assert.ok(Math.abs(floatMmFromShift(B, fbe) - 4.78) < 0.02);
  assert.ok(Math.abs(floatMmFromShift(-B, fbe) + 4.90) < 0.02);
  assert.equal(floatMmFromShift(0, fbe), 0);
});

test('mm → shift → mm round-trips in front of and behind the card', () => {
  for (const z of [-12, -3, -0.5, 0.5, 2, 5, 10, 20]) {
    assert.ok(Math.abs(floatMmFromShift(shiftFromFloatMm(z, fbe), fbe) - z) < 1e-9, `z=${z}`);
  }
});

test('depth scale: key plane stays at 0 mm and depth values map both ways', () => {
  const sc = depthScale({ lpi: 75, budgetLensPerFrame: 1, framesBetweenEyes: fbe, strength: 0.6, keyPlane: 0.2 });
  assert.equal(sc.toMm(0.2), 0);
  assert.ok(Math.abs(sc.toMm(sc.fromMm(3)) - 3) < 1e-9);
  assert.ok(Math.abs(sc.toMm(sc.fromMm(-2)) + 2) < 1e-9);
  assert.ok(sc.toMm(1) > 0 && sc.toMm(-1) < 0);
  assert.ok(Math.abs(sc.sharpFrontMm - 4.78) < 0.02);
});

test('solving key plane and strength hits both requested floats', () => {
  const o = { lpi: 75, budgetLensPerFrame: 1, framesBetweenEyes: fbe };
  for (const [lo, hi, front, back] of [[-1, 1, 5, -3], [-0.4, 0.8, 4, -4], [-1, 1, 3, 1]]) {
    const r = solveKeyStrength({ ...o, lo, hi, frontMm: front, backMm: back });
    const sc = depthScale({ ...o, strength: r.strength, keyPlane: r.keyPlane });
    assert.ok(Math.abs(sc.toMm(hi) - front) < 1e-9 && Math.abs(sc.toMm(lo) - back) < 1e-9, `${lo},${hi}`);
  }
  assert.equal(solveKeyStrength({ ...o, frontMm: -1, backMm: 2 }), null);
});

test('map range ignores stray pixels and spans several maps', () => {
  const data = new Uint8Array(1000).fill(128);
  data.fill(64, 0, 300); data.fill(192, 300, 600); data[999] = 255; data[998] = 0;
  const r = mapRange({ w: 1000, h: 1, data });
  assert.ok(Math.abs(r.lo - ((64 / 255) * 2 - 1)) < 1e-9 && Math.abs(r.hi - ((192 / 255) * 2 - 1)) < 1e-9);
  const two = mapRange([{ w: 2, h: 1, data: new Uint8Array([0, 0]) }, { w: 2, h: 1, data: new Uint8Array([255, 255]) }]);
  assert.deepEqual(two, { lo: -1, hi: 1 });
  assert.equal(mapRange([null]), null);
});

test('blur check uses the range a depth map really covers', async () => {
  const { depthUsage } = await import('../js/core/planner.js');
  const full = depthUsage({ mode: 'ai', keyPlane: 0, strength: 1 }, 10);
  const half = depthUsage({ mode: 'ai', keyPlane: 0, strength: 1, range: { lo: -0.5, hi: 0.5 } }, 10);
  assert.equal(full.ratio, 1);
  assert.equal(half.ratio, 0.5);
  assert.equal(half.pxPerFrame, 5);
});
