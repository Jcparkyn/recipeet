import { RealtimeAgent } from '@openai/agents/realtime';
import { tool } from '@openai/agents/realtime';
import { z } from 'zod';
import type { Recipe, RecipeProgress, ProgressSnapshot, Step } from './types';
import { formatQuantity } from './scaling';
import { formatStepText, groupIngredients } from './ingredients';
import { scaleServingsMax } from './servings';

export interface ChatTools {
  setStep: (stepId: string, checked: boolean) => string;
  goToSection: (sectionIndex: number) => void;
  getProgress: () => RecipeProgress;
}

function findStep(recipe: Recipe, stepId: string): Step | undefined {
  for (const s of recipe.content.sections) {
    const step = s.steps.find((st) => st.id === stepId);
    if (step) return step;
  }
  return undefined;
}

function stepLabel(recipe: Recipe, stepId: string): string {
  const step = findStep(recipe, stepId);
  if (step) return step.label || step.instruction.slice(0, 40);
  return stepId;
}

function findNextUncheckedStep(p: { checkedSteps: string[] }, recipe: Recipe): string | null {
  for (const s of recipe.content.sections) {
    for (const step of s.steps) {
      if (!p.checkedSteps.includes(step.id)) return step.id;
    }
  }
  return null;
}

function buildProgressContext(p: RecipeProgress, recipe: Recipe): string {
  const section = recipe.content.sections[p.currentCookingSection];
  const nextStepId = findNextUncheckedStep(p, recipe);

  return `Current progress:
- Current section: ${p.currentCookingSection}${section ? ` ("${section.title}")` : ''} of ${recipe.content.sections.length} sections
- Servings: ${p.currentServings}
- Completed steps (${p.checkedSteps.length}): ${p.checkedSteps.length > 0 ? p.checkedSteps.map((id) => stepLabel(recipe, id)).join(', ') : 'none'}
- Next step: ${nextStepId ? stepLabel(recipe, nextStepId) : 'all steps completed'}
- Checked ingredients: ${p.checkedIngredients.length > 0 ? p.checkedIngredients.join(', ') : 'none'}`;
}

function buildSystemPrompt(recipe: Recipe, progress: RecipeProgress): string {
  const currentServings = progress.currentServings;
  const ctx = {
    title: recipe.content.title,
    servings: currentServings,
    servingsMax: recipe.content.servingsMax != null
      ? scaleServingsMax(
          recipe.content.servingsMax,
          recipe.content.originalServings,
          currentServings,
        )
      : undefined,
    servingsNote: recipe.content.servingsNote,
    originalServings: recipe.content.originalServings,
    sections: recipe.content.sections.map((s, i) => ({
      index: i,
      title: s.title,
      steps: s.steps.map((step) => ({
        id: step.id,
        label: step.label,
        instruction: formatStepText(recipe.content, step, currentServings),
        handsOnTime: step.handsOnTime,
        waitTime: step.waitTime,
      })),
    })),
    ingredients: groupIngredients(
      recipe.content,
      currentServings,
      recipe.content.originalServings,
    ).map((ingredient) => ({
      name: ingredient.name,
      display:
        ingredient.quantity != null
          ? `${formatQuantity(ingredient.quantity)}${ingredient.unit ? ` ${ingredient.unit}` : ''}`
          : undefined,
      category: ingredient.category,
    })),
  };

  const contextJson = JSON.stringify(ctx, null, 2);
  const progressContext = buildProgressContext(progress, recipe);

  return `You are a helpful cooking assistant embedded in a recipe app.

RECIPE (all quantities below are already scaled to ${currentServings} servings):
${contextJson}

${progressContext}

You have tools to update the user's progress. Use them proactively when the user indicates they've completed something.

Guidelines:
- Answer in as few words as possible. The user is cooking and needs quick, actionable answers.
- No filler words/phrases, follow ups, or suggestions for what's next unless asked.
- When the user says they've completed a step, use the update_step tool to mark it done.
- If the user asks "what's next", read out the next step to them.
- Ingredient quantities in the recipe are already scaled — use them directly, do not recalculate.
- Do not repeat the full recipe unless asked.
- You can navigate between sections using go_to_section if needed.
- No formatting (bold, **, etc) - just plain text.

# Examples:

user: "what's next?"
good response: <read step text verbatim with quantities, no added fluff>
bad response: "<paraphrased step text>. Now you're ready to go!"
reason: Paraphrasing is bad, extra fluff is bad.

user: "what temperature should I set the oven?"
good reponse: "210 degrees Celcius, fan-forced."
bad response: "You should set the oven to 210 degrees, which will be just right for the vegetables! After that, ..."
reason: No fluff, no follow ups unless asked.

`;
}

export function buildProgressSnapshot(p: RecipeProgress): ProgressSnapshot {
  return {
    currentServings: p.currentServings,
    checkedSteps: [...p.checkedSteps],
    checkedIngredients: [...p.checkedIngredients],
    currentCookingSection: p.currentCookingSection,
  };
}

export function buildProgressDiff(
  prev: ProgressSnapshot | null,
  current: RecipeProgress,
  recipe: Recipe,
): string | null {
  if (!prev) {
    return buildProgressContext(current, recipe);
  }

  const diffs: string[] = [];

  if (prev.currentServings !== current.currentServings) {
    diffs.push(`Servings changed: ${prev.currentServings} -> ${current.currentServings}`);
  }

  if (prev.currentCookingSection !== current.currentCookingSection) {
    const prevSection = recipe.content.sections[prev.currentCookingSection];
    const curSection = recipe.content.sections[current.currentCookingSection];
    diffs.push(`Section changed: ${prev.currentCookingSection}${prevSection ? ` ("${prevSection.title}")` : ''} -> ${current.currentCookingSection}${curSection ? ` ("${curSection.title}")` : ''}`);
  }

  const removedSteps = prev.checkedSteps.filter((s) => !current.checkedSteps.includes(s));
  const addedSteps = current.checkedSteps.filter((s) => !prev.checkedSteps.includes(s));
  if (removedSteps.length > 0 || addedSteps.length > 0) {
    const parts: string[] = [];
    if (addedSteps.length > 0) parts.push(`completed: ${addedSteps.map((id) => stepLabel(recipe, id)).join(', ')}`);
    if (removedSteps.length > 0) parts.push(`unchecked: ${removedSteps.map((id) => stepLabel(recipe, id)).join(', ')}`);
    diffs.push(`Steps ${parts.join('; ')}`);
  }

  const removedIngredients = prev.checkedIngredients.filter((i) => !current.checkedIngredients.includes(i));
  const addedIngredients = current.checkedIngredients.filter((i) => !prev.checkedIngredients.includes(i));
  if (removedIngredients.length > 0 || addedIngredients.length > 0) {
    const parts: string[] = [];
    if (addedIngredients.length > 0) parts.push(`checked: ${addedIngredients.join(', ')}`);
    if (removedIngredients.length > 0) parts.push(`unchecked: ${removedIngredients.join(', ')}`);
    diffs.push(`Ingredients ${parts.join('; ')}`);
  }

  const prevNextStep = findNextUncheckedStep({ checkedSteps: prev.checkedSteps }, recipe);
  const curNextStep = findNextUncheckedStep(current, recipe);
  if (prevNextStep !== curNextStep) {
    diffs.push(`Next step: ${curNextStep ? stepLabel(recipe, curNextStep) : 'all steps completed'}`);
  }

  if (diffs.length === 0) return null;

  return `The following progress has been made and saved since the last chat message. No action required, but consider this in your response.\n\n${diffs.join('\n')}`;
}

export function createRecipeAgent(
  recipe: Recipe,
  progress: RecipeProgress,
  tools: ChatTools,
): RealtimeAgent {
  const instructions = buildSystemPrompt(recipe, progress);

  const toolsList = [
    tool({
      name: 'update_step',
      description: 'Mark a step as checked (done) or unchecked.',
      parameters: z.object({
        stepId: z.string().describe('The ID of the step to update'),
        checked: z.boolean().describe('True to mark as done, false to mark as not done'),
      }),
      execute: async ({ stepId, checked }) => {
        return tools.setStep(stepId, checked);
      },
    }),

    tool({
      name: 'get_progress',
      description: 'Get the current cooking progress including servings. Only use as a last resort if progress isn\'t clear from existing conversation history.',
      parameters: z.object({}),
      execute: async () => {
        const p = tools.getProgress();
        return buildProgressContext(p, recipe);
      },
    }),

    tool({
      name: 'go_to_section',
      description: 'Navigate to a specific section by zero-based index. The first section is 0.',
      parameters: z.object({
        sectionIndex: z.number().int().min(0).describe('Zero-based index of the section'),
      }),
      execute: async ({ sectionIndex }) => {
        tools.goToSection(sectionIndex);
        return `Navigated to section ${sectionIndex}.`;
      },
    }),
  ];

  return new RealtimeAgent({
    name: 'Cooking Assistant',
    instructions,
    tools: toolsList,
  });
}
