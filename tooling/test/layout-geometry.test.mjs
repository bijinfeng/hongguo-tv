import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutContains } from '../../packages/app/test/layout-geometry.ts';

const lane = {
  x: Number('210.32864379882812'),
  y: 158.49765014648438,
  width: Number('709.1079711914062'),
  height: 352.3004455566406,
};
const footer = {
  x: 210.32862854003906,
  y: 450.7041931152344,
  width: Number('709.1079711914062'),
  height: 60.093894958496094,
};
const button = {
  x: 822.53515625,
  y: 462.7229919433594,
  width: 88.63849639892578,
  height: 36.05633544921875,
};

test('native fractional-DPI bounds remain contained through f32 coordinate roundings', () => {
  assert.equal(layoutContains(lane, footer), true);
  assert.equal(layoutContains(footer, button), true);
  assert.equal(layoutContains(lane, button), true);
});

test('actual clipping on every edge, including a hundredth of a point, fails', () => {
  const outer = { x: 10, y: 10, width: 100, height: 100 };
  for (const inner of [
    { x: 9.99, y: 20, width: 20, height: 20 },
    { x: 20, y: 9.99, width: 20, height: 20 },
    { x: 90.01, y: 20, width: 20, height: 20 },
    { x: 20, y: 90.01, width: 20, height: 20 },
    { x: 20, y: 108, width: 20, height: 20 },
  ])
    assert.equal(layoutContains(outer, inner), false);
});

test('exact shared edges are visible', () => {
  const bounds = { x: 10, y: 20, width: 100, height: 200 };
  assert.equal(layoutContains(bounds, bounds), true);
});

test('missing geometry cannot become a visible layout', () => {
  const bounds = { x: 0, y: 0, width: 100, height: 100 };
  for (const invalid of [
    { ...bounds, x: NaN },
    { ...bounds, width: Infinity },
    { ...bounds, width: 0 },
    { ...bounds, height: -1 },
  ])
    assert.equal(layoutContains(bounds, invalid), false);
});
