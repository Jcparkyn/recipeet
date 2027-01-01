export interface RecipeContent {
  title: string;
  originalServings: number;
  servingsMax?: number;
  servingsNote?: string;
  ingredients: Ingredient[];
  sections: Section[];
  equipment?: Equipment[];
  leftovers?: string;
  videoUrl?: string;
  headerImage?: string;
  tags?: string[];
}

export interface Equipment {
  name: string;
  quantity?: number;
  notes?: string;
}

export type RecipeRating = 1 | 2 | 3 | 4 | 5;

export interface Recipe {
  id: string;
  content: RecipeContent;
  sourceUrl?: string;
  rawText?: string;
  rating?: RecipeRating;
  notes?: string;
  /** Imported lazily: only title and raw text are stored until the recipe is parsed. */
  needsParsing?: boolean;
  createdAt: number;
  updatedAt: number;
}

import type { RealtimeItem } from '@openai/agents/realtime';

export interface ProgressSnapshot {
  currentServings: number;
  checkedSteps: string[];
  checkedIngredients: string[];
  currentCookingSection: number;
}

export interface RecipeProgress {
  recipeId: string;
  currentServings: number;
  checkedShoppingItems: string[];
  checkedSteps: string[];
  checkedIngredients: string[];
  currentCookingSection: number;
  ingredientUnitModes: Record<string, number>;
  chatMessages: RealtimeItem[];
  lastSentProgressSnapshot: string | null;
}

export interface Ingredient {
  key: string;
  name: string;
  notes?: string;
  category?: string;
}

export interface Section {
  id: string;
  title: string;
  order: number;
  steps: Step[];
  images?: string[];
}

export interface Step {
  id: string;
  label?: string;
  instruction: string;
  segments?: InstructionSegment[];
  notes?: string;
  handsOnTime?: number;
  waitTime?: number;
}

export type InstructionSegment = TextSegment | IngredientSegment;

export interface TextSegment {
  type: 'text';
  text: string;
}

export interface IngredientSegment {
  type: 'ingredient';
  ingredientKey: string;
  quantity?: number;
  unit: string;
}

export type QuantityKind = 'gram' | 'ml' | 'count';

export interface Quantity {
  value: number;
  kind: QuantityKind;
}

export interface LLMSettings {
  apiKey: string;
  baseUrl: string;
  model: string;
  parseInstructions: string;
}

export const DEFAULT_LLM_SETTINGS: LLMSettings = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-6.1-terra',
  parseInstructions: '',
};
