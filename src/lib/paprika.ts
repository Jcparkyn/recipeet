import { gunzipSync, strFromU8, unzipSync } from 'fflate';
import { z } from 'zod';
import { normalizeTags } from './tags';
import type { Recipe, RecipeContent, RecipeRating } from './types';

const paprikaRecipeSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().nullable().optional(),
  ingredients: z.string().nullable().optional(),
  directions: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  source_url: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  servings: z.string().nullable().optional(),
  servings_min: z.number().nullable().optional(),
  servings_max: z.number().nullable().optional(),
  prep_time: z.string().nullable().optional(),
  cook_time: z.string().nullable().optional(),
  total_time: z.string().nullable().optional(),
  categories: z.array(z.string()).nullable().optional(),
  rating: z.number().nullable().optional(),
});

type PaprikaRecipeJson = z.infer<typeof paprikaRecipeSchema>;

export interface ParsedPaprikaRecipe {
  title: string;
  rawText: string;
  originalServings: number;
  servingsMax?: number;
  servingsNote?: string;
  sourceUrl?: string;
  headerImage?: string;
  tags?: string[];
  rating?: RecipeRating;
}

function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed);
}

function cleanOptional(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

interface ParsedServings {
  servings: number;
  servingsMax?: number;
  servingsNote?: string;
}

const SERVINGS_RANGE_REGEX = /(\d+(?:\.\d+)?)(?:\s*(?:[-–—]|\bto\b)\s*(\d+(?:\.\d+)?))?/i;
const GENERIC_SERVINGS_TOKEN = /^(?:servings?|serves?|yields?|makes?|people|persons?|portions?|size)$/i;

function parsePositiveNumber(value: number | null | undefined): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  return undefined;
}

function cleanServingsNote(text: string): string | undefined {
  const tokens = text
    .replace(/[()[\]{}:;,\-–—/.]+/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);

  while (tokens.length > 0 && GENERIC_SERVINGS_TOKEN.test(tokens[0])) tokens.shift();
  while (tokens.length > 0 && GENERIC_SERVINGS_TOKEN.test(tokens[tokens.length - 1])) tokens.pop();

  const note = tokens.join(' ').trim();
  return note || undefined;
}

function parseServings(recipe: PaprikaRecipeJson): ParsedServings {
  const servingsText = recipe.servings?.trim() ?? '';
  const match = servingsText.match(SERVINGS_RANGE_REGEX);
  let textMin: number | undefined;
  let textMax: number | undefined;
  let remainder = servingsText;

  if (match) {
    const first = Number(match[1]);
    if (Number.isFinite(first) && first > 0) textMin = first;
    if (match[2]) {
      const second = Number(match[2]);
      if (Number.isFinite(second) && second > 0) textMax = second;
    }
    const start = match.index ?? 0;
    remainder = `${servingsText.slice(0, start)} ${servingsText.slice(start + match[0].length)}`;
  }

  const fieldMin = parsePositiveNumber(recipe.servings_min);
  const fieldMax = parsePositiveNumber(recipe.servings_max);

  let min = fieldMin ?? textMin;
  let max = fieldMax ?? textMax;
  if (min === undefined) {
    min = max ?? 1;
    max = undefined;
  }
  if (max !== undefined && max <= min) {
    max = undefined;
  }

  return {
    servings: min,
    servingsMax: max,
    servingsNote: cleanServingsNote(remainder),
  };
}

function formatParsedServings(parsed: ParsedServings): string {
  const range = parsed.servingsMax != null && parsed.servingsMax > parsed.servings
    ? `${parsed.servings}-${parsed.servingsMax}`
    : String(parsed.servings);
  return parsed.servingsNote ? `${range} ${parsed.servingsNote}` : range;
}

function parseRating(rating: number | null | undefined): RecipeRating | undefined {
  if (rating == null || !Number.isInteger(rating)) return undefined;
  return rating >= 1 && rating <= 5 ? (rating as RecipeRating) : undefined;
}

function buildRawText(recipe: PaprikaRecipeJson, parsed: {
  sourceUrl?: string;
  headerImage?: string;
  servings: ParsedServings;
  categories: string[];
}): string {
  const title = recipe.name.trim();
  const blocks: string[] = [title];

  const description = cleanOptional(recipe.description);
  if (description) blocks.push(description);

  const metadata: string[] = [];
  const source = cleanOptional(recipe.source);
  if (parsed.sourceUrl) {
    metadata.push(`Source: ${parsed.sourceUrl}`);
  } else if (source) {
    metadata.push(`Source: ${source}`);
  }
  if (
    recipe.servings?.trim() ||
    recipe.servings_min != null ||
    recipe.servings_max != null ||
    parsed.servings.servingsNote
  ) {
    metadata.push(`Servings: ${recipe.servings?.trim() || formatParsedServings(parsed.servings)}`);
  }
  const prepTime = cleanOptional(recipe.prep_time);
  if (prepTime) metadata.push(`Prep time: ${prepTime}`);
  const cookTime = cleanOptional(recipe.cook_time);
  if (cookTime) metadata.push(`Cook time: ${cookTime}`);
  const totalTime = cleanOptional(recipe.total_time);
  if (totalTime) metadata.push(`Total time: ${totalTime}`);
  if (parsed.categories.length > 0) {
    metadata.push(`Categories: ${parsed.categories.join(', ')}`);
  }
  if (parsed.headerImage) {
    metadata.push(`![${title}](${parsed.headerImage})`);
  }
  if (metadata.length > 0) blocks.push(metadata.join('\n'));

  const ingredients = cleanOptional(recipe.ingredients);
  if (ingredients) blocks.push(`Ingredients:\n${ingredients}`);

  const directions = cleanOptional(recipe.directions);
  if (directions) blocks.push(`Directions:\n${directions}`);

  const notes = cleanOptional(recipe.notes);
  if (notes) blocks.push(`Notes:\n${notes}`);

  return blocks.join('\n\n').trim();
}

function parsePaprikaRecipeJson(value: unknown): ParsedPaprikaRecipe {
  const parsed = paprikaRecipeSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error('The recipe data in this Paprika export is invalid.');
  }

  const recipe = parsed.data;
  const sourceUrl = isHttpUrl(recipe.source_url) ? recipe.source_url.trim() : undefined;
  const headerImage = isHttpUrl(recipe.image_url) ? recipe.image_url.trim() : undefined;
  const categories = (recipe.categories ?? []).map((c) => c.trim()).filter(Boolean);
  const tags = normalizeTags(categories);
  const parsedServings = parseServings(recipe);
  const rating = parseRating(recipe.rating);
  const rawText = buildRawText(recipe, { sourceUrl, headerImage, servings: parsedServings, categories });

  return {
    title: recipe.name.trim(),
    rawText,
    originalServings: parsedServings.servings,
    servingsMax: parsedServings.servingsMax,
    servingsNote: parsedServings.servingsNote,
    sourceUrl,
    headerImage,
    tags,
    rating,
  };
}

function parsePaprikaRecipeData(data: Uint8Array, entryName: string): ParsedPaprikaRecipe {
  try {
    const jsonData = data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b
      ? gunzipSync(data)
      : data;
    return parsePaprikaRecipeJson(JSON.parse(strFromU8(jsonData)));
  } catch (err) {
    throw new Error(`Could not read recipe "${entryName}" from the Paprika export.`, { cause: err });
  }
}

function parsePaprikaZip(bytes: Uint8Array): ParsedPaprikaRecipe[] {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter(file) {
        const normalized = file.name.replace(/\\/g, '/');
        return !normalized.startsWith('__MACOSX/') &&
          !normalized.endsWith('/') &&
          normalized.toLowerCase().endsWith('.paprikarecipe');
      },
    });
  } catch (err) {
    throw new Error('That file is not a valid Paprika recipe export.', { cause: err });
  }

  const names = Object.keys(entries);
  if (names.length === 0) {
    throw new Error('No Paprika recipes were found in that file.');
  }

  return names.map((name) => parsePaprikaRecipeData(entries[name], name));
}

export async function parsePaprikaFile(input: ArrayBuffer | Uint8Array): Promise<ParsedPaprikaRecipe[]> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 2) {
    throw new Error('That file is not a valid Paprika recipe export.');
  }

  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return [parsePaprikaRecipeData(bytes, 'recipe.paprikarecipe')];
  }

  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return parsePaprikaZip(bytes);
  }

  throw new Error('That file is not a valid Paprika recipe export.');
}

export function paprikaRecipeToRecipe(
  recipe: ParsedPaprikaRecipe,
  id: string,
  now = Date.now(),
): Recipe {
  const content: RecipeContent = {
    title: recipe.title,
    originalServings: recipe.originalServings,
    ...(recipe.servingsMax != null ? { servingsMax: recipe.servingsMax } : {}),
    ...(recipe.servingsNote ? { servingsNote: recipe.servingsNote } : {}),
    ingredients: [],
    sections: [],
    headerImage: recipe.headerImage,
    tags: recipe.tags,
  };

  return {
    id,
    content,
    sourceUrl: recipe.sourceUrl,
    rawText: recipe.rawText,
    rating: recipe.rating,
    needsParsing: true,
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeTitleForMatch(title: string): string {
  return title.trim().toLowerCase();
}

function normalizeUrlForMatch(url: string | undefined): string | undefined {
  const trimmed = url?.trim();
  return trimmed ? trimmed.replace(/\/+$/, '') : undefined;
}

export function isDuplicatePaprikaRecipe(
  recipe: Pick<ParsedPaprikaRecipe, 'title' | 'sourceUrl'>,
  existingRecipes: readonly Recipe[],
): boolean {
  const title = normalizeTitleForMatch(recipe.title);
  const url = normalizeUrlForMatch(recipe.sourceUrl);

  return existingRecipes.some((existing) => {
    if (normalizeTitleForMatch(existing.content.title) !== title) return false;
    const existingUrl = normalizeUrlForMatch(existing.sourceUrl);
    if (!url || !existingUrl) return true;
    return url === existingUrl;
  });
}
