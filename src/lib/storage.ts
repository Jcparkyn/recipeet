import { createStore, flush } from 'solid-js';
import { createSignal } from 'solid-js';
import type { Recipe, RecipeContent, RecipeProgress, LLMSettings } from './types';
import { DEFAULT_LLM_SETTINGS } from './types';

const RECIPES_KEY = 'recipeet:recipes';
const PROGRESS_KEY = 'recipeet:progress';
const SETTINGS_KEY = 'recipeet:settings';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function migrateProgress(p: RecipeProgress): RecipeProgress {
  if (!p.ingredientUnitModes) p.ingredientUnitModes = {};
  if (!p.chatMessages) p.chatMessages = [];
  if (p.lastSentProgressSnapshot === undefined) p.lastSentProgressSnapshot = null;
  return p;
}

interface LegacyMeasurementFields {
  tbspType?: 'australian' | 'international';
  cupType?: 'customary' | 'metric';
}

function migrateRecipe(r: Recipe): Recipe {
  const c = r.content as RecipeContent & LegacyMeasurementFields;
  if (!c.tbspType && !c.cupType) return r;
  const { tbspType, cupType, ...rest } = c;
  const content: RecipeContent = {
    ...rest,
    ingredients: rest.ingredients.map((ing) => ({
      ...ing,
      unit: ing.unit === 'tbsp'
        ? tbspType === 'international' ? 'tbsp_intl' : 'tbsp_au'
        : ing.unit === 'cup'
          ? cupType === 'customary' ? 'cup_customary' : 'cup_metric'
          : ing.unit,
    })),
  };
  return { ...r, content };
}

export const [recipes, setRecipes] = createStore<Recipe[]>(
  loadJson<Recipe[]>(RECIPES_KEY, []).map(migrateRecipe),
);

export const [progresses, setProgress] = createStore<RecipeProgress[]>(
  loadJson<RecipeProgress[]>(PROGRESS_KEY, []).map(migrateProgress),
);

export const [settings, setInternalSettings] = createSignal<LLMSettings>(
  { ...DEFAULT_LLM_SETTINGS, ...loadJson<Partial<LLMSettings>>(SETTINGS_KEY, {}) },
);

export function setSettings(s: LLMSettings) {
  setInternalSettings(s);
  flush();
  persistSettings();
}

export function persistRecipes() {
  localStorage.setItem(RECIPES_KEY, JSON.stringify(recipes));
}

export function persistProgress() {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progresses));
}

export function persistSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings()));
}

function emptyProgress(recipe: Recipe): RecipeProgress {
  return {
    recipeId: recipe.id,
    currentServings: recipe.content.originalServings,
    checkedShoppingItems: [],
    checkedSteps: [],
    checkedIngredients: [],
    ingredientUnitModes: {},
    currentCookingSection: 0,
    chatMessages: [],
    lastSentProgressSnapshot: null,
  };
}

export function addRecipes(newRecipes: Recipe[]) {
  if (newRecipes.length === 0) return;
  setRecipes((draft) => {
    draft.unshift(...newRecipes);
  });
  setProgress((draft) => {
    draft.unshift(...newRecipes.map(emptyProgress));
  });
  flush();
  persistRecipes();
  persistProgress();
}

export function addRecipe(recipe: Recipe) {
  addRecipes([recipe]);
}

export function updateRecipe(id: string, mutate: (r: Recipe) => void) {
  setRecipes((draft) => {
    const idx = draft.findIndex((recipe) => recipe.id === id);
    if (idx !== -1) {
      mutate(draft[idx]);
      draft[idx].updatedAt = Date.now();
    }
  });
  flush();
  persistRecipes();
}

export function updateRecipeAnnotation(id: string, mutate: (r: Recipe) => void) {
  setRecipes((draft) => {
    const idx = draft.findIndex((recipe) => recipe.id === id);
    if (idx !== -1) mutate(draft[idx]);
  });
  flush();
  persistRecipes();
}

export function removeRecipe(id: string) {
  setRecipes((draft) => {
    const idx = draft.findIndex((r) => r.id === id);
    if (idx !== -1) draft.splice(idx, 1);
  });
  setProgress((draft) => {
    const idx = draft.findIndex((prog) => prog.recipeId === id);
    if (idx !== -1) draft.splice(idx, 1);
  });
  flush();
  persistRecipes();
  persistProgress();
}

export function getProgress(recipeId: string): RecipeProgress | undefined {
  return progresses.find((p) => p.recipeId === recipeId);
}

export function updateProgress(recipeId: string, mutate: (p: RecipeProgress) => void) {
  setProgress((draft) => {
    const idx = draft.findIndex((x) => x.recipeId === recipeId);
    if (idx !== -1) mutate(draft[idx]);
  });
  flush();
  persistProgress();
}

export function clearAll() {
  localStorage.removeItem(RECIPES_KEY);
  localStorage.removeItem(PROGRESS_KEY);
  setRecipes((draft) => {
    draft.length = 0;
  });
  setProgress((draft) => {
    draft.length = 0;
  });
  flush();
  persistRecipes();
  persistProgress();
}
