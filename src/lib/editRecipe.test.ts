import { describe, it, expect } from 'vitest';
import { extractUrls, normalizeUrl } from './editRecipe';

describe('extractUrls', () => {
  it('extracts a bare URL from the prompt', () => {
    expect(extractUrls('use https://example.com/sauce please')).toEqual(['https://example.com/sauce']);
  });

  it('extracts multiple URLs', () => {
    expect(extractUrls('see https://a.com/x and https://b.org/y')).toEqual([
      'https://a.com/x',
      'https://b.org/y',
    ]);
  });

  it('strips trailing punctuation', () => {
    expect(extractUrls('https://example.com/recipe).')).toEqual(['https://example.com/recipe']);
  });

  it('deduplicates repeated URLs', () => {
    expect(extractUrls('https://a.com/x then https://a.com/x')).toEqual(['https://a.com/x']);
  });

  it('returns an empty list when there are no URLs', () => {
    expect(extractUrls('make it vegan')).toEqual([]);
  });
});

describe('normalizeUrl', () => {
  it('trims surrounding whitespace', () => {
    expect(normalizeUrl('  https://a.com/  ')).toBe('https://a.com');
  });

  it('strips trailing slashes', () => {
    expect(normalizeUrl('https://a.com/x/')).toBe('https://a.com/x');
    expect(normalizeUrl('https://a.com/')).toBe('https://a.com');
  });
});
