import { describe, it, expect } from 'vitest';
import { formatStepText, groupIngredients } from './ingredients';
import type { RecipeContent, Step } from './types';

function step(segments: Step['segments']): Step {
  return {
    id: 'step-1',
    instruction: 'Add ingredients',
    segments,
  };
}

describe('groupIngredients', () => {
  it('aggregates quantities from inline ingredient usages', () => {
    const content: Pick<RecipeContent, 'ingredients' | 'sections'> = {
      ingredients: [
        { key: 'butter', name: 'butter', category: 'Dairy' },
        { key: 'salt', name: 'salt', category: 'Spices' },
      ],
      sections: [
        {
          id: 's1',
          title: 'Cook',
          order: 0,
          steps: [
            step([
              { type: 'ingredient', ingredientKey: 'butter', quantity: 50, unit: 'g' },
              { type: 'text', text: ' and ' },
              { type: 'ingredient', ingredientKey: 'salt', unit: '' },
            ]),
            step([
              { type: 'ingredient', ingredientKey: 'butter', quantity: 25, unit: 'g' },
            ]),
          ],
        },
      ],
    };

    const grouped = groupIngredients(content, 4, 2);

    expect(grouped).toEqual([
      {
        key: 'butter',
        name: 'butter',
        unit: 'g',
        quantity: 150,
        parts: [100, 50],
        notes: undefined,
        category: 'Dairy',
      },
      {
        key: 'salt',
        name: 'salt',
        unit: '',
        quantity: undefined,
        parts: [],
        notes: undefined,
        category: 'Spices',
      },
    ]);
  });

  it('keeps separate ingredient keys separate even when name and unit match', () => {
    const content: Pick<RecipeContent, 'ingredients' | 'sections'> = {
      ingredients: [
        { key: 'basil', name: 'basil' },
        { key: 'basil-garnish', name: 'basil', notes: 'garnish' },
      ],
      sections: [
        {
          id: 's1',
          title: 'Cook',
          order: 0,
          steps: [
            step([
              { type: 'ingredient', ingredientKey: 'basil', quantity: 2, unit: 'tbsp' },
              { type: 'ingredient', ingredientKey: 'basil-garnish', quantity: 1, unit: 'tbsp' },
            ]),
          ],
        },
      ],
    };

    const grouped = groupIngredients(content, 2, 2);

    expect(grouped).toEqual([
      {
        key: 'basil',
        name: 'basil',
        unit: 'tbsp',
        quantity: 2,
        parts: [2],
        notes: undefined,
        category: undefined,
      },
      {
        key: 'basil-garnish',
        name: 'basil',
        unit: 'tbsp',
        quantity: 1,
        parts: [1],
        notes: 'garnish',
        category: undefined,
      },
    ]);
  });

  it('still lists ingredients that have no step usage', () => {
    const content: Pick<RecipeContent, 'ingredients' | 'sections'> = {
      ingredients: [
        { key: 'parsley', name: 'parsley', notes: 'to serve', category: 'Produce' },
      ],
      sections: [
        {
          id: 's1',
          title: 'Cook',
          order: 0,
          steps: [step([{ type: 'text', text: 'Cook.' }])],
        },
      ],
    };

    const grouped = groupIngredients(content, 2, 2);

    expect(grouped).toEqual([
      {
        key: 'parsley',
        name: 'parsley',
        unit: '',
        quantity: undefined,
        parts: [],
        notes: 'to serve',
        category: 'Produce',
      },
    ]);
  });
});

describe('formatStepText', () => {
  it('renders scaled inline quantities inline with ingredient names', () => {
    const content: Pick<RecipeContent, 'ingredients' | 'originalServings'> = {
      originalServings: 2,
      ingredients: [
        { key: 'olive-oil', name: 'olive oil' },
        { key: 'eggs', name: 'eggs' },
        { key: 'salt', name: 'salt' },
      ],
    };
    const testStep = step([
      { type: 'text', text: 'Heat ' },
      { type: 'ingredient', ingredientKey: 'olive-oil', quantity: 1, unit: 'tbsp' },
      { type: 'text', text: ', add ' },
      { type: 'ingredient', ingredientKey: 'eggs', quantity: 2, unit: '' },
      { type: 'text', text: ' and season with ' },
      { type: 'ingredient', ingredientKey: 'salt', unit: '' },
      { type: 'text', text: '.' },
    ]);

    expect(formatStepText(content, testStep, 4)).toBe(
      'Heat 2 tbsp olive oil, add 4 eggs and season with salt.',
    );
  });

  it('falls back to the raw instruction when segments are missing', () => {
    const content: Pick<RecipeContent, 'ingredients' | 'originalServings'> = {
      originalServings: 2,
      ingredients: [],
    };
    const testStep: Step = { id: 's', instruction: 'Boil water.' };

    expect(formatStepText(content, testStep, 4)).toBe('Boil water.');
  });
});
