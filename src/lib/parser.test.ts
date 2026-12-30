import { describe, it, expect } from 'vitest';
import { formatValidationIssues, recipeShapeSchema, validateRecipe } from './recipeSchema';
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

  it('preserves serving range and trims serving note', () => {
    const { content } = transformRawRecipe(
      rawRecipe({
        originalServings: 10,
        servingsMax: 12,
        servingsNote: ' as side ',
      }),
    );

    expect(content.originalServings).toBe(10);
    expect(content.servingsMax).toBe(12);
    expect(content.servingsNote).toBe('as side');
  });
});

describe('validateRecipe', () => {
  it('accepts a valid recipe', () => {
    expect(validateRecipe(rawRecipe())).toEqual([]);
  });

  it('reports constraints with paths', () => {
    const issues = validateRecipe(
      rawRecipe({
        title: '',
        originalServings: 0,
        servingsMax: -1,
        ingredients: [{ key: 'Bad Key', name: '', unit: '' }],
        sections: [
          { title: '', order: 0, steps: [{ instruction: '', handsOnTime: -1 }] },
        ],
        equipment: [{ name: '', quantity: 0 }],
      }),
    );

    expect(issues.map((issue) => issue.path.join('.'))).toEqual([
      'title',
      'originalServings',
      'servingsMax',
      'ingredients.0.key',
      'ingredients.0.name',
      'sections.0.title',
      'sections.0.steps.0.instruction',
      'sections.0.steps.0.handsOnTime',
      'equipment.0.name',
      'equipment.0.quantity',
    ]);
  });
});

describe('formatValidationIssues', () => {
  it('formats Zod shape issue paths and messages', () => {
    const parsed = recipeShapeSchema.safeParse({
      title: 123,
      ingredients: 'not-an-array',
      sections: null,
    });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const formatted = formatValidationIssues(parsed.error, 'Recipe validation failed');

    expect(formatted).toContain('Recipe validation failed:');
    expect(formatted).toContain('- title:');
    expect(formatted).toContain('- ingredients:');
    expect(formatted).toContain('- sections:');
  });

  it('formats and truncates validation issues', () => {
    const issues = Array.from({ length: 15 }, (_, index) => ({
      path: ['items', index],
      message: 'Bad',
    }));

    const formatted = formatValidationIssues(issues);

    expect(formatted).toContain('- items.0: Bad');
    expect(formatted).toContain('...and 3 more issues');
    expect(formatted.split('\n')).toHaveLength(14);
  });
});
