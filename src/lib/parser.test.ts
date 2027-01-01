import { describe, it, expect } from 'vitest';
import { formatValidationIssues, recipeShapeSchema, validateRecipe } from './recipeSchema';
import { transformRawRecipe, type RawRecipe } from './parser';

function rawRecipe(overrides: Partial<RawRecipe> = {}): RawRecipe {
  return {
    title: 'Test Recipe',
    originalServings: 2,
    ingredients: [{ key: 'salt', name: 'salt' }],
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

  it('stores quantity and unit on ingredient usage segments, not ingredient entries', () => {
    const { content } = transformRawRecipe(
      rawRecipe({
        ingredients: [
          { key: 'salt', name: 'salt', notes: 'fine', category: 'Spices' },
          { key: 'olive-oil', name: 'olive oil' },
          { key: 'eggs', name: 'eggs' },
        ],
        sections: [
          {
            title: 'Cook',
            order: 0,
            steps: [
              {
                instruction:
                  'Drizzle [[ing:olive-oil|2|tbsp_au]], add [[ing:eggs|2]] and season with [[ing:salt]].',
              },
            ],
          },
        ],
      }),
    );

    expect(content.ingredients).toEqual([
      { key: 'salt', name: 'salt', notes: 'fine', category: 'Spices' },
      { key: 'olive-oil', name: 'olive oil', notes: undefined, category: undefined },
      { key: 'eggs', name: 'eggs', notes: undefined, category: undefined },
    ]);
    expect(content.sections[0].steps[0].segments).toEqual([
      { type: 'text', text: 'Drizzle ' },
      { type: 'ingredient', ingredientKey: 'olive-oil', quantity: 2, unit: 'tbsp_au' },
      { type: 'text', text: ', add ' },
      { type: 'ingredient', ingredientKey: 'eggs', quantity: 2, unit: '' },
      { type: 'text', text: ' and season with ' },
      { type: 'ingredient', ingredientKey: 'salt', unit: '' },
      { type: 'text', text: '.' },
    ]);
  });

  it('supports different inline amounts for the same ingredient key', () => {
    const { content } = transformRawRecipe(
      rawRecipe({
        ingredients: [{ key: 'salt', name: 'salt' }],
        sections: [
          {
            title: 'Cook',
            order: 0,
            steps: [
              { instruction: 'Season with [[ing:salt|0.5|tsp]].' },
              { instruction: 'Finish with [[ing:salt|1|pinch]].' },
            ],
          },
        ],
      }),
    );

    expect(content.sections[0].steps[0].segments).toEqual([
      { type: 'text', text: 'Season with ' },
      { type: 'ingredient', ingredientKey: 'salt', quantity: 0.5, unit: 'tsp' },
      { type: 'text', text: '.' },
    ]);
    expect(content.sections[0].steps[1].segments).toEqual([
      { type: 'text', text: 'Finish with ' },
      { type: 'ingredient', ingredientKey: 'salt', quantity: 1, unit: 'pinch' },
      { type: 'text', text: '.' },
    ]);
  });

  it('keeps malformed markers as text and reports a warning', () => {
    const { content, warnings } = transformRawRecipe(
      rawRecipe({
        sections: [
          {
            title: 'Prep',
            order: 0,
            steps: [{ instruction: 'Add [[ing:salt|abc|tsp]] now.' }],
          },
        ],
      }),
    );

    expect(content.sections[0].steps[0].segments).toEqual([
      { type: 'text', text: 'Add [[ing:salt|abc|tsp]] now.' },
    ]);
    expect(warnings?.[0]).toContain('Invalid ingredient marker');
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
        ingredients: [{ key: 'Bad Key', name: '' }],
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

  it('reports invalid and unknown ingredient usage markers', () => {
    const issues = validateRecipe(
      rawRecipe({
        ingredients: [{ key: 'salt', name: 'salt' }],
        sections: [
          {
            title: 'Prep',
            order: 0,
            steps: [
              {
                instruction:
                  'Add [[ing:salt|abc|tsp]], [[ing:pepper|1|tsp]] and [[ing:salt|0.5|tsp]].',
              },
            ],
          },
        ],
      }),
    );

    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatchObject({
      path: ['sections', 0, 'steps', 0, 'instruction'],
    });
    expect(issues[0].message).toContain('Invalid ingredient usage marker');
    expect(issues[1].message).toContain('Unknown ingredient key "pepper"');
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
