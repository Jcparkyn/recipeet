import { describe, it, expect } from 'vitest';
import { formatQuantity } from './scaling';

describe('formatQuantity', () => {
  it('formats integers without a decimal point', () => {
    expect(formatQuantity(2)).toBe('2');
    expect(formatQuantity(500)).toBe('500');
    expect(formatQuantity(1500)).toBe('1500');
  });

  it('strips trailing zeros', () => {
    expect(formatQuantity(1.5)).toBe('1.5');
    expect(formatQuantity(0.1)).toBe('0.1');
  });

  it('rounds to at most 3 significant figures', () => {
    expect(formatQuantity(1234)).toBe('1230');
    expect(formatQuantity(1234.56)).toBe('1230');
    expect(formatQuantity(0.1234)).toBe('0.123');
    expect(formatQuantity(0.0001234)).toBe('0.000123');
  });

  it('rounds half-way decimal values as a human expects', () => {
    expect(formatQuantity(2.675)).toBe('2.68');
    expect(formatQuantity(1.005)).toBe('1.01');
  });

  it('rounds up across a magnitude boundary', () => {
    expect(formatQuantity(100.5)).toBe('101');
    expect(formatQuantity(0.9996)).toBe('1');
  });

  it('hides binary floating-point artifacts', () => {
    expect(formatQuantity(0.1 + 0.2)).toBe('0.3');
  });

  it('normalizes zero', () => {
    expect(formatQuantity(0)).toBe('0');
    expect(formatQuantity(-0)).toBe('0');
  });

  it('handles non-finite values', () => {
    expect(formatQuantity(NaN)).toBe('NaN');
    expect(formatQuantity(Infinity)).toBe('Infinity');
    expect(formatQuantity(-Infinity)).toBe('-Infinity');
  });
});
