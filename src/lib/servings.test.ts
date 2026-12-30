import { describe, expect, it } from 'vitest';
import { formatServings, scaleServingsMax } from './servings';

describe('formatServings', () => {
  it('formats a single serving amount', () => {
    expect(formatServings(4)).toBe('4 servings');
  });

  it('formats a serving range and note', () => {
    expect(formatServings(10, 12, 'as side')).toBe('10-12 servings as side');
  });

  it('rounds the max serving amount for display', () => {
    expect(formatServings(5, 7.5)).toBe('5-8 servings');
  });

  it('omits the range when max is not greater than servings', () => {
    expect(formatServings(4, 4.2)).toBe('4 servings');
  });
});

describe('scaleServingsMax', () => {
  it('scales max with the same ratio as servings', () => {
    expect(scaleServingsMax(6, 4, 6)).toBe(9);
  });

  it('rounds the scaled max to the nearest integer', () => {
    expect(scaleServingsMax(6, 4, 5)).toBe(8);
  });

  it('does not scale below the target servings', () => {
    expect(scaleServingsMax(5, 4, 1)).toBe(1);
  });
});
