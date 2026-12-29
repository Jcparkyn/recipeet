import { describe, it, expect } from 'vitest';
import { transformRawRecipe, type RawRecipe } from './parser';

function rawRecipe(overrides: Partial<RawRecipe> = {}): RawRecipe {
  return {
    title: 'Test Recipe',
    originalServings: 2,
    ingredients: [{ key: 'salt', name: 'salt', unit: '' }],
    sections: [
      {
        title: 'Prep',
        order: 0,
        steps: [{ instruction: 'Add [[ing:salt]]' }],
      },
    ],
    ...overrides,
  };
}

describe('transformRawRecipe', () => {
  it('parses header image and normalizes tags', () => {
    const { content } = transformRawRecipe(
      rawRecipe({
        headerImage: ' https://example.com/hero.jpg ',
        tags: ['Main', ' dessert ', '#main', ''],
      }),
    );

    expect(content.headerImage).toBe('https://example.com/hero.jpg');
    expect(content.tags).toEqual(['main', 'dessert']);
  });

  it('omits invalid header images and empty tag lists', () => {
    const { content } = transformRawRecipe(
      rawRecipe({
        headerImage: 'not-a-url',
        tags: [' ', '#'],
      }),
    );

    expect(content.headerImage).toBeUndefined();
    expect(content.tags).toBeUndefined();
  });

  it('leaves optional header image and tags undefined when not provided', () => {
    const { content } = transformRawRecipe(rawRecipe());

    expect(content.headerImage).toBeUndefined();
    expect(content.tags).toBeUndefined();
  });
});
