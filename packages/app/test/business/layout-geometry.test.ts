import { expect, test } from 'nsh/test';
import { layoutContains } from '../layout-geometry';

export function registerLayoutGeometryTests() {
  test('native fractional-DPI bounds remain contained through f32 coordinate roundings', () => {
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

    expect(layoutContains(lane, footer)).toBe(true);
    expect(layoutContains(footer, button)).toBe(true);
    expect(layoutContains(lane, button)).toBe(true);
  });

  test('actual clipping on every edge, including a hundredth of a point, fails', () => {
    const outer = { x: 10, y: 10, width: 100, height: 100 };
    for (const inner of [
      { x: 9.99, y: 20, width: 20, height: 20 },
      { x: 20, y: 9.99, width: 20, height: 20 },
      { x: 90.01, y: 20, width: 20, height: 20 },
      { x: 20, y: 90.01, width: 20, height: 20 },
      { x: 20, y: 108, width: 20, height: 20 },
    ]) {
      expect(layoutContains(outer, inner)).toBe(false);
    }
  });

  test('exact shared edges are visible', () => {
    const bounds = { x: 10, y: 20, width: 100, height: 200 };
    expect(layoutContains(bounds, bounds)).toBe(true);
  });

  test('missing geometry cannot become a visible layout', () => {
    const bounds = { x: 0, y: 0, width: 100, height: 100 };
    for (const invalid of [
      { ...bounds, x: NaN },
      { ...bounds, width: Infinity },
      { ...bounds, width: 0 },
      { ...bounds, height: -1 },
    ]) {
      expect(layoutContains(bounds, invalid)).toBe(false);
    }
  });
}
