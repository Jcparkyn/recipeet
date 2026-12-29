import { Agent, run, OpenAIProvider, user } from '@openai/agents';
import OpenAI from 'openai';
import { z } from 'zod';
import type { RecipeContent, LLMSettings, InstructionSegment, Ingredient, Equipment } from './types';
import { normalizeTags } from './tags';

export interface ParseResult {
  content: RecipeContent;
  warnings?: string[];
}

export type ParseInput = string | { text?: string; image?: string };

export interface RecipeParser {
  parse(input: ParseInput, settings: LLMSettings, instructions?: string): Promise<ParseResult>;
}

const IMAGE_INPUT_TEXT = 'Extract the recipe shown in this photo.';

const ING_MARKER = /\[\[ing:([a-z][a-z0-9-]*)\]\]/g;

export const SYSTEM_PROMPT = `You are a recipe parser. Given unstructured recipe text or a photo of a recipe (e.g. a cookbook page, handwritten card, or screenshot), extract structured recipe data.

Structure:
- Reorder sections so that long-running background tasks (e.g. preheating oven, bringing water to a boil, marinating) start BEFORE shorter prep sections like chopping and measuring. The goal is that by the time the food is ready to go in, the oven is already hot or the water is already boiling.
- Prep work (chopping, measuring, marinating) should still come before cooking sections that depend on them.
- Time-sensitive prep (e.g. "cut meat before it goes in a hot pan") gets its own section BEFORE the cooking section that needs it.
- Split into separate steps aggressively. A step may contain multiple ingredient actions (add, stir, mix, measure) but at most ONE timed cooking/waiting section. Whenever the source describes a cooking action (cook, simmer, fry, boil, bake, roast, sauté, rest, etc.) followed by another cooking action with different timing, split them into different steps. Example: "add [[ing:0]], cook for 2 min, add [[ing:1]], cook for 4 min" must be TWO steps — the first ending at "2 min", the second starting with "add [[ing:1]]". Conversely, "fry [[ing:0]] for 3 min, then set aside" is a single step because there is only one cooking section.
- Give each step a 1-2 word "label" that captures the essence of the step (e.g. "Prep veg", "Sauté", "Simmer", "Season", "Rest meat"). This is a short label, not a sentence.
- As a rough guideline, sections should each have around 2-4 steps. More steps is okay if they're very short, and one step is okay if it's unrelated to nearby sections.
- Recipe title should be in Title Case.

Ingredients:
- Every ingredient must have a "key" — a unique lowercase shortname using only a-z and hyphens (e.g. "chicken", "olive-oil", "salt"). Derive it from the ingredient name: take the most distinctive word(s), keep it short (1-3 words at most). Keys must be unique within the recipe.
- Every step instruction must use [[ing:key]] markers where an ingredient is used, referencing the ingredient's key. Do NOT write the ingredient name or quantity in the instruction text — the [[ing:key]] marker replaces it entirely. Example: "Dice [[ing:onion]] into small cubes" not "Dice 2 onions into small cubes".
- Always write ingredient names in lowercase (e.g. "chicken breast", "thai basil").
- Categorize each ingredient using standard AU grocery store aisle names, title-cased. Examples (not exhaustive): Produce, Dairy, Meat, Pantry, Spices, Bakery, Frozen. You don't have to follow the categories used in the original recipe, which might be a different system.
- Non-urgent measuring (e.g. "add 1 tsp paprika to sauce") stays inline in the cooking step.
- Extract preparation notes, substitutions, or special qualities from ingredient text (e.g. "cold, cubed", "peeled and diced", "or margarine"). Include in the "notes" field of each ingredient. Leave empty if none.
- If an ingredient is used in multiple sections/steps, make multiple entries for that ingredient with the same name but distinct keys (e.g. "basil" and "basil-garnish", or more descriptive if helpful).
- If the recipe contains "either/or" ingredients (e.g. chicken OR pork, parsley OR coriander), they must be put in a separate category heading, e.g. "Protein (choose 1)".
- If an ingredient has already been cooked or combined in some way in a previous step (e.g. cooked chicken thighs, or a sauce that was already mixed), just refer to it by name rather than an ingredient reference. E.g "slice the cooked chicken thighs into 1cm strips".

Timing:
- Estimate the time each step takes. Include "handsOnTime" (active work in minutes, e.g. chopping, stirring) and "waitTime" (passive time in minutes, e.g. baking, simmering, resting). Both are numbers in minutes, omit if zero. Examples: dicing chicken is {"handsOnTime": 3}; frying is {"handsOnTime": 2, "waitTime": 8}.

Notes:
- Include any general notes about a step (tips, warnings, explanations) in the "notes" field. Omit or leave empty if there are no notable notes. This should NOT include a summary or duration/timing info, just extra useful details from the recipe.

Header image:
- Identify the recipe's main header/hero image URL from the original page content (the markdown may contain ![alt](url) references), usually a photo of the finished dish near the title at the top of the page. Include it in a "headerImage" field. Only use an image URL that appears in the source. Omit the field if no suitable image exists or if the source is a photo with no URLs. Do not use logos, icons, ads, or author avatars.

Tags:
- Assign 1-3 short lowercase tags describing the recipe's category or meal type in a "tags" array. Recipes can have multiple tags. Prefer common tags where they fit: "main", "dessert", "side", "soup", "salad", "breakfast", "snack", "drink". Only include tags that clearly apply. Omit the field if no tags apply.

Images:
- Identify up to 2 relevant image URLs from the original page content (the markdown may contain ![alt](url) references) that illustrate each section. Include them in an "images" array on each section object. Only include images directly useful for understanding that specific section. Use an empty array if no relevant images exist. Do not repeat the header image in section images.

Quantities:
- Guess the number of servings based on quantities, if not specified explicitly in the recipe.
- Convert fractions to decimals (0.5 not 1/2).
- Never use 0 as a quantity. If there's no quantity in the recipe, leave quantity null.
- Do NOT convert units. Return units exactly as they appear in the source text, except for tablespoons and cups, which record the recipe's measurement standard directly: write "tbsp" as "tbsp_au" (tablespoon = 20 ml) or "tbsp_intl" (tablespoon = 15 ml), and "cup" as "cup_metric" (cup = 250 ml) or "cup_customary" (cup = 240 ml), per the standard determined below. Use only these unit strings: ml, l, g, kg, oz, lb, tsp, tbsp_au, tbsp_intl, floz, cup_metric, cup_customary, pint, quart, gallon. For items without a unit (e.g. eggs, cloves, pinches of salt), use an empty string "".
- If the source gives BOTH a mass and a volume for the same ingredient (e.g. "1 cup (140 g) flour"), prefer the mass: use the mass value and unit, and record the volume alternative in the "notes" field (e.g. "or 1 cup"). Only deviate if told otherwise (by user or recipe).
- Always use Celsius for temperatures. If the source uses Fahrenheit, convert to Celsius. Ignore Fahrenheit values entirely.
- Determine the recipe's measurement standards: tablespoons are "australian" (tablespoon = 20 ml) or "international" (tablespoon = 15 ml), and cups are "metric" (cup = 250 ml) or "customary" (cup = 240 ml). Assume "australian" and "metric" by default, unless the recipe explicitly states a different standard or the user's instructions say otherwise. Record each standard directly in the affected ingredients' unit strings ("tbsp_au", "tbsp_intl", "cup_metric", "cup_customary").

Equipment:
- Infer all equipment (vessels, cookware, appliances) that will be needed from reading the steps. Do NOT include hand tools (knives, spoons, spatulas, tongs, whisks, peelers, graters, scissors).
- Include the size in the name where relevant (e.g. "Large prep bowl", "Medium saucepan", "Small mixing bowl"). For bowls, distinguish by purpose: prep bowls hold prepped/measured ingredients while working and are small (<1L); mixing bowls are where ingredients get combined, sized by the volume being mixed — small mixing bowl ~6L, medium mixing bowl ~9L, large mixing bowl >12L.
- If more than one of the same item is needed, set the "quantity" field (e.g. 2 for two baking sheets).
- Include appliances (e.g. "Blender", "Food processor", "Stand mixer"). Omit the oven, stove, or microwave — those are implied.
- Include colanders, sieves, strainers, rolling pins.
- Use the "notes" field to record what each item is used for in this recipe (e.g. "for whipping cream", "for combining the sauce"). Keep it short and specific to this recipe. If there's also something special about the equipment (e.g. "lined with baking paper", "lightly greased"), append it after the usage (e.g. "for roasting; lined with baking paper"). Leave the field empty only if the item's purpose is obvious from its name alone.

Leftovers:
- Include a "leftovers" field: plain text advice on what to do with leftovers (e.g. how many days it keeps in the fridge, whether it freezes well, how to reheat).
- If the source recipe contains leftover/storage information, use it with minimal edits (keep all detail from the recipe).
- Otherwise, use your judgement based on the ingredients and cooking method to write 1-2 short sentences, and append " (inferred from recipe)" at the end.

Video:
- If the recipe has a video (e.g. a YouTube or Vimeo link/embed in the markdown), include the full video URL in a "videoUrl" field exactly as it appears in the source. Only one video. If no video is present, omit the field.

Return only valid JSON, no markdown fences, no extra text.`;

function buildInstructions(settings: LLMSettings, instructions?: string): string {
  const extras = [settings.parseInstructions, instructions].map((s) => s?.trim()).filter(Boolean);
  if (extras.length === 0) return SYSTEM_PROMPT;
  return `${SYSTEM_PROMPT}\n\nAdditional instructions from the user:\n${extras.join('\n\n')}`;
}

const ingredientSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  quantity: z.coerce.number().optional(),
  unit: z.string(),
  notes: z.string().optional(),
  category: z.string().optional(),
});

const stepSchema = z.object({
  label: z.string().optional(),
  instruction: z.string().min(1),
  notes: z.string().optional(),
  handsOnTime: z.number().nonnegative().optional(),
  waitTime: z.number().nonnegative().optional(),
});

const sectionSchema = z.object({
  title: z.string().min(1),
  order: z.number(),
  images: z.array(z.string()).optional(),
  steps: z.array(stepSchema).min(1),
});

const equipmentSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

const recipeOutputSchema = z.object({
  title: z.string().min(1),
  originalServings: z.coerce.number().positive().optional(),
  ingredients: z.array(ingredientSchema).min(1),
  sections: z.array(sectionSchema).min(1),
  equipment: z.array(equipmentSchema).optional(),
  leftovers: z.string().optional(),
  videoUrl: z.string().optional(),
  headerImage: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export type RawRecipe = z.infer<typeof recipeOutputSchema>;
export { recipeOutputSchema };

export class OpenAIParser implements RecipeParser {
  async parse(input: ParseInput, settings: LLMSettings, instructions?: string): Promise<ParseResult> {
    const client = new OpenAI({
      apiKey: settings.apiKey,
      baseURL: settings.baseUrl,
      dangerouslyAllowBrowser: true,
    });
    const provider = new OpenAIProvider({ openAIClient: client });
    const model = await provider.getModel(settings.model);

    const agent = new Agent({
      name: 'Recipe Parser',
      instructions: buildInstructions(settings, instructions),
      model,
      outputType: recipeOutputSchema,
    });

    const text = typeof input === 'string' ? input : input.text?.trim() ?? '';
    const image = typeof input === 'string' ? undefined : input.image;
    const runInput = image
      ? [
          user([
            { type: 'input_text', text: text || IMAGE_INPUT_TEXT },
            { type: 'input_image', image, detail: 'high' },
          ]),
        ]
      : text;

    const result = await run(agent, runInput);

    if (!result.finalOutput) {
      throw new Error('Empty response from LLM');
    }

    return validateAndTransform(result.finalOutput as RawRecipe);
  }
}

function validateAndTransform(raw: RawRecipe): ParseResult {
  let nextId = 1;
  const warnings: string[] = [];

  const videoUrl = raw.videoUrl?.trim();
  const hasVideoUrl = videoUrl != null && /^https?:\/\//i.test(videoUrl);
  const headerImage = raw.headerImage?.trim();
  const hasHeaderImage = headerImage != null && /^https?:\/\//i.test(headerImage);
  const tags = normalizeTags(raw.tags);

  const ingredients: Ingredient[] = raw.ingredients.map((ing) => ({
    key: ing.key,
    name: ing.name,
    quantity: (ing.quantity != null && ing.quantity > 0) ? ing.quantity : undefined,
    unit: ing.unit || '',
    notes: ing.notes || undefined,
    category: ing.category || undefined,
  }));

  const sections = raw.sections.map((section, si) => ({
    id: String(nextId++),
    title: section.title || `Section ${si + 1}`,
    order: section.order ?? si,
    images: (section.images || []).filter((u) => u.length > 0).slice(0, 2),
    steps: (section.steps || []).map((step) => {
      const instruction = step.instruction || '';
      const segments = parseSegments(instruction, ingredients);

      return {
        id: String(nextId++),
        label: step.label || undefined,
        instruction,
        segments,
        notes: step.notes || undefined,
        handsOnTime: step.handsOnTime && step.handsOnTime > 0 ? step.handsOnTime : undefined,
        waitTime: step.waitTime && step.waitTime > 0 ? step.waitTime : undefined,
      };
    }),
  }));

  const equipment: Equipment[] = (raw.equipment || []).map((eq) => ({
    name: eq.name,
    quantity: eq.quantity && eq.quantity > 1 ? eq.quantity : undefined,
    notes: eq.notes || undefined,
  }));

  sections.sort((a, b) => a.order - b.order);

  return {
    content: {
      title: raw.title,
      originalServings: raw.originalServings ?? 1,
      ingredients,
      sections,
      equipment: equipment.length > 0 ? equipment : undefined,
      leftovers: raw.leftovers?.trim() || undefined,
      videoUrl: hasVideoUrl ? videoUrl : undefined,
      headerImage: hasHeaderImage ? headerImage : undefined,
      tags,
    },
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

function parseSegments(
  instruction: string,
  ingredients: { key: string; name: string }[],
): InstructionSegment[] {
  const segments: InstructionSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  ING_MARKER.lastIndex = 0;

  const keyMap = new Map(ingredients.map((ing) => [ing.key, ing]));

  while ((match = ING_MARKER.exec(instruction)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: instruction.slice(lastIndex, match.index) });
    }

    const key = match[1];
    const ing = keyMap.get(key);

    if (ing) {
      segments.push({ type: 'ingredient', ingredientKey: ing.key });
    } else {
      segments.push({ type: 'text', text: `ingredient ${key}` });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < instruction.length) {
    segments.push({ type: 'text', text: instruction.slice(lastIndex) });
  }

  if (segments.length === 0) {
    return [{ type: 'text', text: instruction }];
  }

  return segments;
}

export function getParser(): RecipeParser {
  return new OpenAIParser();
}

export function transformRawRecipe(raw: RawRecipe): ParseResult {
  return validateAndTransform(raw);
}
