import type { Ingredient, RecipeContent, Step } from './types';
import { formatQuantity, scaleQuantity } from './scaling';

export interface IngredientUsage {
  ingredientKey: string;
  quantity?: number;
  unit: string;
}

export interface GroupedIngredient {
  key: string;
  name: string;
  unit: string;
  quantity?: number;
  parts: number[];
  notes?: string;
  category?: string;
}

export function getIngredientUsages(
  content: Pick<RecipeContent, 'ingredients' | 'sections'>,
): Map<string, IngredientUsage[]> {
  const byKey = new Map<string, IngredientUsage[]>();
  const knownKeys = new Set(content.ingredients.map((ingredient) => ingredient.key));

  for (const section of content.sections) {
    for (const step of section.steps) {
      for (const segment of step.segments ?? []) {
        if (segment.type !== 'ingredient') continue;
        if (!knownKeys.has(segment.ingredientKey)) continue;
        const usages = byKey.get(segment.ingredientKey) ?? [];
        usages.push({
          ingredientKey: segment.ingredientKey,
          quantity: segment.quantity,
          unit: segment.unit,
        });
        byKey.set(segment.ingredientKey, usages);
      }
    }
  }

  return byKey;
}

export function groupIngredients(
  content: Pick<RecipeContent, 'ingredients' | 'sections'>,
  targetServings: number,
  originalServings: number,
): GroupedIngredient[] {
  const usagesByKey = getIngredientUsages(content);
  const groups = new Map<string, GroupedIngredient>();

  function addUsage(ingredient: Ingredient, usage?: IngredientUsage) {
    const unit = usage?.unit ?? '';
    const groupKey = `${ingredient.key}|${unit.toLowerCase().trim()}`;
    const scaled = scaleQuantity(usage?.quantity, originalServings, targetServings);
    const existing = groups.get(groupKey);

    if (existing) {
      if (existing.quantity != null && scaled != null) {
        existing.quantity += scaled;
      } else {
        existing.quantity = existing.quantity ?? scaled;
      }
      if (scaled != null) existing.parts.push(scaled);
      return;
    }

    groups.set(groupKey, {
      key: ingredient.key,
      name: ingredient.name,
      unit,
      quantity: scaled,
      parts: scaled != null ? [scaled] : [],
      notes: ingredient.notes,
      category: ingredient.category,
    });
  }

  for (const ingredient of content.ingredients) {
    const usages = usagesByKey.get(ingredient.key);
    if (!usages || usages.length === 0) {
      addUsage(ingredient);
    } else {
      for (const usage of usages) addUsage(ingredient, usage);
    }
  }

  return [...groups.values()];
}

export function formatStepText(
  content: Pick<RecipeContent, 'ingredients' | 'originalServings'>,
  step: Step,
  targetServings: number,
): string {
  if (!step.segments || step.segments.length === 0) return step.instruction;

  const namesByKey = new Map(content.ingredients.map((ingredient) => [ingredient.key, ingredient.name]));
  let text = '';

  for (const segment of step.segments) {
    if (segment.type === 'text') {
      text += segment.text;
      continue;
    }

    const name = namesByKey.get(segment.ingredientKey) ?? segment.ingredientKey;
    const scaled = scaleQuantity(segment.quantity, content.originalServings, targetServings);
    const usage =
      scaled != null
        ? `${formatQuantity(scaled)}${segment.unit ? ` ${segment.unit}` : ''} ${name}`
        : name;

    if (text.length > 0 && !/\s$/.test(text)) text += ' ';
    text += usage;
  }

  return text;
}
