import { describe, expect, it } from 'vitest';
import { gzipSync, deflateRawSync } from 'node:zlib';
import {
  isDuplicatePaprikaRecipe,
  parsePaprikaFile,
  paprikaRecipeToRecipe,
} from './paprika';
import type { Recipe } from './types';

interface ZipFixtureEntry {
  name: string;
  data: Uint8Array;
  deflate?: boolean;
}

function buildZip(entries: ZipFixtureEntry[]): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const method = entry.deflate ? 8 : 0;
    const compressed = entry.deflate ? deflateRawSync(entry.data) : Buffer.from(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return new Uint8Array(Buffer.concat([...localParts, centralDir, eocd]));
}

function paprikaEntry(name: string, deflate = false): ZipFixtureEntry {
  const recipe = {
    uid: 'test-uid',
    name,
    description: 'A test recipe.',
    ingredients: '1 cup flour\n2 eggs',
    directions: 'Mix everything.\n\nBake until done.',
    notes: 'Use a warm oven.',
    source_url: 'https://example.com/recipe',
    image_url: 'https://example.com/photo.jpg',
    servings: '4',
    servings_min: 4,
    prep_time: '10 min',
    cook_time: '20 min',
    total_time: '30 min',
    categories: ['Desserts', ' Baking '],
    rating: 4,
    photo_data: 'ignored-large-photo-data',
  };
  return {
    name: `${name}.paprikarecipe`,
    data: gzipSync(Buffer.from(JSON.stringify(recipe), 'utf8')),
    deflate,
  };
}

describe('parsePaprikaFile', () => {
  it('parses gzipped recipe entries from a deflated zip archive', async () => {
    const zip = buildZip([
      paprikaEntry('Cake', true),
      paprikaEntry('Soup', true),
    ]);

    const recipes = await parsePaprikaFile(zip);
    expect(recipes).toHaveLength(2);
    expect(recipes[0].title).toBe('Cake');
    expect(recipes[1].title).toBe('Soup');
  });

  it('parses stored zip entries and ignores non-recipe files', async () => {
    const zip = buildZip([
      { name: '__MACOSX/._Cake.paprikarecipe', data: Buffer.from('junk') },
      paprikaEntry('Cake', false),
      { name: 'readme.txt', data: Buffer.from('hello') },
    ]);

    const recipes = await parsePaprikaFile(zip);
    expect(recipes).toHaveLength(1);
    expect(recipes[0].title).toBe('Cake');
  });

  it('maps paprika fields into lazy recipe data', async () => {
    const recipes = await parsePaprikaFile(buildZip([paprikaEntry('Cake', true)]));
    const [recipe] = recipes;

    expect(recipe.title).toBe('Cake');
    expect(recipe.originalServings).toBe(4);
    expect(recipe.sourceUrl).toBe('https://example.com/recipe');
    expect(recipe.headerImage).toBe('https://example.com/photo.jpg');
    expect(recipe.tags).toEqual(['desserts', 'baking']);
    expect(recipe.rating).toBe(4);
    expect(recipe.rawText).toContain('A test recipe.');
    expect(recipe.rawText).toContain('Source: https://example.com/recipe');
    expect(recipe.rawText).toContain('Servings: 4');
    expect(recipe.rawText).toContain('Ingredients:\n1 cup flour\n2 eggs');
    expect(recipe.rawText).toContain('Directions:\nMix everything.\n\nBake until done.');
    expect(recipe.rawText).toContain('Notes:\nUse a warm oven.');
    expect(recipe.rawText).toContain('![Cake](https://example.com/photo.jpg)');
  });

  it('parses serving ranges and notes from Paprika data', async () => {
    const data = gzipSync(
      Buffer.from(
        JSON.stringify({
          name: 'Side Dish',
          ingredients: 'Salt',
          servings: '10-12 servings as side',
          servings_min: 10,
          servings_max: 12,
        }),
        'utf8',
      ),
    );
    const [recipe] = await parsePaprikaFile(new Uint8Array(data));

    expect(recipe.originalServings).toBe(10);
    expect(recipe.servingsMax).toBe(12);
    expect(recipe.servingsNote).toBe('as side');
    expect(recipe.rawText).toContain('Servings: 10-12 servings as side');
  });

  it('parses a non-numeric serving unit as a note', async () => {
    const data = gzipSync(
      Buffer.from(
        JSON.stringify({
          name: 'Croquettes',
          ingredients: 'Potato',
          servings: '24 croquettes',
        }),
        'utf8',
      ),
    );
    const [recipe] = await parsePaprikaFile(new Uint8Array(data));

    expect(recipe.originalServings).toBe(24);
    expect(recipe.servingsMax).toBeUndefined();
    expect(recipe.servingsNote).toBe('croquettes');
  });

  it('parses a serving range from the servings text when numeric bounds are absent', async () => {
    const data = gzipSync(
      Buffer.from(
        JSON.stringify({
          name: 'Range',
          ingredients: 'Salt',
          servings: '4 to 6',
        }),
        'utf8',
      ),
    );
    const [recipe] = await parsePaprikaFile(new Uint8Array(data));

    expect(recipe.originalServings).toBe(4);
    expect(recipe.servingsMax).toBe(6);
    expect(recipe.servingsNote).toBeUndefined();
  });

  it('parses a single gzipped .paprikarecipe file', async () => {
    const data = gzipSync(Buffer.from(JSON.stringify({ name: 'Single', ingredients: 'Salt' }), 'utf8'));
    const recipes = await parsePaprikaFile(new Uint8Array(data));
    expect(recipes).toHaveLength(1);
    expect(recipes[0].title).toBe('Single');
    expect(recipes[0].originalServings).toBe(1);
    expect(recipes[0].headerImage).toBeUndefined();
  });

  it('rejects files that are not paprika exports', async () => {
    await expect(parsePaprikaFile(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(
      'not a valid Paprika recipe export',
    );
  });

  it('rejects zip archives without recipe entries', async () => {
    const zip = buildZip([{ name: 'readme.txt', data: Buffer.from('hello') }]);
    await expect(parsePaprikaFile(zip)).rejects.toThrow('No Paprika recipes were found');
  });

  it('reports invalid recipe entries with their filename', async () => {
    const zip = buildZip([{ name: 'Broken.paprikarecipe', data: gzipSync(Buffer.from('{}', 'utf8')) }]);
    await expect(parsePaprikaFile(zip)).rejects.toThrow('Broken.paprikarecipe');
  });
});

describe('paprikaRecipeToRecipe', () => {
  it('creates a lazily imported recipe with title and raw text', async () => {
    const [parsed] = await parsePaprikaFile(buildZip([paprikaEntry('Cake', true)]));
    const recipe = paprikaRecipeToRecipe(parsed, 'recipe-1', 1234);

    expect(recipe).toMatchObject({
      id: 'recipe-1',
      sourceUrl: 'https://example.com/recipe',
      rawText: parsed.rawText,
      rating: 4,
      needsParsing: true,
      createdAt: 1234,
      updatedAt: 1234,
    });
    expect(recipe.content).toEqual({
      title: 'Cake',
      originalServings: 4,
      ingredients: [],
      sections: [],
      headerImage: 'https://example.com/photo.jpg',
      tags: ['desserts', 'baking'],
    });
  });

  it('preserves serving range and note when creating a lazy recipe', async () => {
    const data = gzipSync(
      Buffer.from(
        JSON.stringify({
          name: 'Side Dish',
          ingredients: 'Salt',
          servings: '10-12 as side',
        }),
        'utf8',
      ),
    );
    const [parsed] = await parsePaprikaFile(new Uint8Array(data));
    const recipe = paprikaRecipeToRecipe(parsed, 'recipe-2', 1234);

    expect(recipe.content).toMatchObject({
      originalServings: 10,
      servingsMax: 12,
      servingsNote: 'as side',
    });
  });
});

function savedRecipe(title: string, sourceUrl?: string): Recipe {
  return {
    id: title,
    content: {
      title,
      originalServings: 1,
      ingredients: [],
      sections: [],
    },
    sourceUrl,
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('isDuplicatePaprikaRecipe', () => {
  it('matches when both title and URL match', () => {
    expect(
      isDuplicatePaprikaRecipe(
        { title: 'Cake', sourceUrl: 'https://example.com/recipe' },
        [savedRecipe('Cake', 'https://example.com/recipe')],
      ),
    ).toBe(true);
  });

  it('matches when a URL is missing from either recipe', () => {
    expect(
      isDuplicatePaprikaRecipe(
        { title: 'Cake' },
        [savedRecipe('Cake', 'https://example.com/recipe')],
      ),
    ).toBe(true);
    expect(
      isDuplicatePaprikaRecipe(
        { title: 'Cake', sourceUrl: 'https://example.com/recipe' },
        [savedRecipe('Cake')],
      ),
    ).toBe(true);
    expect(
      isDuplicatePaprikaRecipe(
        { title: 'Cake' },
        [savedRecipe('Cake')],
      ),
    ).toBe(true);
  });

  it('does not match when titles match but URLs are both present and different', () => {
    expect(
      isDuplicatePaprikaRecipe(
        { title: 'Cake', sourceUrl: 'https://example.com/one' },
        [savedRecipe('Cake', 'https://example.com/two')],
      ),
    ).toBe(false);
  });

  it('does not match when titles differ even if URLs match', () => {
    expect(
      isDuplicatePaprikaRecipe(
        { title: 'Cake', sourceUrl: 'https://example.com/recipe' },
        [savedRecipe('Other Cake', 'https://example.com/recipe')],
      ),
    ).toBe(false);
  });

  it('normalizes title case and trailing URL slashes', () => {
    expect(
      isDuplicatePaprikaRecipe(
        { title: ' cake ', sourceUrl: 'https://example.com/recipe/' },
        [savedRecipe('Cake', 'https://example.com/recipe')],
      ),
    ).toBe(true);
  });
});
