import { z } from 'zod';
import { parseIngredientMarkerBody } from './ingredientMarkers';

const ingredientSchema = z.object({
  key: z.string(),
  name: z.string(),
  notes: z.string().optional(),
  category: z.string().optional(),
});

const stepSchema = z.object({
  label: z.string().optional(),
  instruction: z.string(),
  notes: z.string().optional(),
  handsOnTime: z.number().optional(),
  waitTime: z.number().optional(),
});

const sectionSchema = z.object({
  title: z.string(),
  order: z.number(),
  images: z.array(z.string()).optional(),
  steps: z.array(stepSchema),
});

const equipmentSchema = z.object({
  name: z.string(),
  quantity: z.number().optional(),
  notes: z.string().optional(),
});

export const recipeShapeSchema = z.object({
  title: z.string(),
  originalServings: z.coerce.number().optional(),
  servingsMax: z.coerce.number().optional(),
  servingsNote: z.string().optional(),
  ingredients: z.array(ingredientSchema),
  sections: z.array(sectionSchema),
  equipment: z.array(equipmentSchema).optional(),
  leftovers: z.string().optional(),
  videoUrl: z.string().optional(),
  headerImage: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export type RawRecipe = z.infer<typeof recipeShapeSchema>;

export interface ValidationIssue {
  path: readonly (string | number)[];
  message: string;
}

export function validateRecipe(recipe: RawRecipe): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (recipe.title.length === 0) {
    issues.push({ path: ['title'], message: 'Title must not be empty' });
  }
  if (
    recipe.originalServings !== undefined &&
    (!Number.isFinite(recipe.originalServings) || recipe.originalServings <= 0)
  ) {
    issues.push({ path: ['originalServings'], message: 'Original servings must be greater than 0' });
  }
  if (
    recipe.servingsMax !== undefined &&
    (!Number.isFinite(recipe.servingsMax) || recipe.servingsMax <= 0)
  ) {
    issues.push({ path: ['servingsMax'], message: 'Maximum servings must be greater than 0' });
  } else if (
    recipe.servingsMax !== undefined &&
    recipe.originalServings !== undefined &&
    Number.isFinite(recipe.originalServings) &&
    recipe.servingsMax < recipe.originalServings
  ) {
    issues.push({
      path: ['servingsMax'],
      message: 'Maximum servings must be greater than or equal to original servings',
    });
  }
  if (recipe.ingredients.length === 0) {
    issues.push({ path: ['ingredients'], message: 'At least one ingredient is required' });
  }

  recipe.ingredients.forEach((ingredient, index) => {
    if (!/^[a-z][a-z0-9-]*$/.test(ingredient.key)) {
      issues.push({
        path: ['ingredients', index, 'key'],
        message: 'Key must start with a lowercase letter and use only lowercase letters, numbers, or hyphens',
      });
    }
    if (ingredient.name.length === 0) {
      issues.push({ path: ['ingredients', index, 'name'], message: 'Ingredient name must not be empty' });
    }
  });

  if (recipe.sections.length === 0) {
    issues.push({ path: ['sections'], message: 'At least one section is required' });
  }

  const ingredientKeys = new Set(recipe.ingredients.map((ingredient) => ingredient.key));

  recipe.sections.forEach((section, sectionIndex) => {
    if (section.title.length === 0) {
      issues.push({ path: ['sections', sectionIndex, 'title'], message: 'Section title must not be empty' });
    }
    if (section.steps.length === 0) {
      issues.push({ path: ['sections', sectionIndex, 'steps'], message: 'At least one step is required' });
    }

    section.steps.forEach((step, stepIndex) => {
      const basePath = ['sections', sectionIndex, 'steps', stepIndex] as const;
      if (step.instruction.length === 0) {
        issues.push({ path: [...basePath, 'instruction'], message: 'Step instruction must not be empty' });
      }
      for (const match of step.instruction.matchAll(/\[\[ing:([^[\]]*)\]\]/g)) {
        const parsed = parseIngredientMarkerBody(match[1]);
        if (!parsed.ok) {
          issues.push({
            path: [...basePath, 'instruction'],
            message: `Invalid ingredient usage marker "${match[0]}": ${parsed.error}`,
          });
        } else if (!ingredientKeys.has(parsed.marker.key)) {
          issues.push({
            path: [...basePath, 'instruction'],
            message: `Unknown ingredient key "${parsed.marker.key}" in usage marker`,
          });
        }
      }
      for (const field of ['handsOnTime', 'waitTime'] as const) {
        const value = step[field];
        if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
          issues.push({ path: [...basePath, field], message: 'Time must be 0 or greater' });
        }
      }
    });
  });

  (recipe.equipment ?? []).forEach((item, index) => {
    if (item.name.length === 0) {
      issues.push({ path: ['equipment', index, 'name'], message: 'Equipment name must not be empty' });
    }
    if (
      item.quantity !== undefined &&
      (!Number.isFinite(item.quantity) || !Number.isInteger(item.quantity) || item.quantity <= 0)
    ) {
      issues.push({ path: ['equipment', index, 'quantity'], message: 'Quantity must be a positive integer' });
    }
  });

  return issues;
}

export function formatValidationIssues(
  error: z.ZodError | readonly ValidationIssue[],
  heading = 'Validation failed',
): string {
  const allIssues = error instanceof z.ZodError ? error.issues : error;
  const maxIssues = 12;
  const issues = allIssues.slice(0, maxIssues).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)';
    return `- ${path}: ${issue.message}`;
  });
  const remaining = allIssues.length - maxIssues;
  if (remaining > 0) {
    issues.push(`- ...and ${remaining} more issue${remaining === 1 ? '' : 's'}`);
  }
  return `${heading}:\n${issues.join('\n')}`;
}
