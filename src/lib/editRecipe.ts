import { Agent, run, OpenAIProvider } from '@openai/agents';
import { tool } from '@openai/agents';
import OpenAI from 'openai';
import { z } from 'zod';
import type { Recipe, RecipeContent, LLMSettings } from './types';
import { getParser, recipeOutputSchema, transformRawRecipe, SYSTEM_PROMPT, type RawRecipe } from './parser';
import { fetchUrlContent } from './jina';

const URL_REGEX = /https?:\/\/[^\s<>"']+/g;

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_REGEX) ?? [];
  const unique = new Set<string>();
  for (const match of matches) {
    const cleaned = match.replace(/[),.\]]+$/, '');
    if (cleaned) unique.add(cleaned);
  }
  return [...unique];
}

export function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function buildEditInstructions(recipe: Recipe): string {
  return `You are a recipe editor. The user wants to modify the recipe below. They will give you a request, which may include URLs to other recipes.

CURRENT RECIPE:
${JSON.stringify(recipe.content, null, 2)}

FORMATTING RULES (follow these when producing the updated recipe):
${SYSTEM_PROMPT}

INSTRUCTIONS:
- Produce a complete, updated version of the recipe that satisfies the user's request.
- Keep the structure, ingredient keys, steps, timings, and output format exactly as they are unless the request requires changing them.
- Preserve the ingredient key convention and the [[ing:key]] markers used in step instructions.
- If the user's request references URLs, use the fetch_recipe tool to read the recipes at those URLs and incorporate them as needed. Only fetch URLs that appear in the user's request.
- Return only the recipe JSON, no extra text.`;
}

export async function editRecipe(
  recipe: Recipe,
  prompt: string,
  settings: LLMSettings,
): Promise<RecipeContent> {
  const allowedUrls = new Set(extractUrls(prompt).map(normalizeUrl));

  const client = new OpenAI({
    apiKey: settings.apiKey,
    baseURL: settings.baseUrl,
    dangerouslyAllowBrowser: true,
  });
  const provider = new OpenAIProvider({ openAIClient: client });
  const model = await provider.getModel(settings.model);
  const parser = getParser();

  let fetchesRemaining = 4;

  const fetchRecipeTool = tool({
    name: 'fetch_recipe',
    description: "Fetch and parse a recipe from a URL that appears in the user's request. Use this to read recipes the user linked to.",
    parameters: z.object({
      url: z.string().describe("The full URL to fetch, exactly as it appears in the user's request"),
    }),
    execute: async ({ url }) => {
      if (fetchesRemaining <= 0) {
        return 'Refused: fetch limit reached. You may not fetch any more URLs.';
      }
      if (!allowedUrls.has(normalizeUrl(url))) {
        return `Refused: "${url}" was not found in the user's request. Only URLs the user provided may be fetched.`;
      }
      fetchesRemaining -= 1;
      try {
        const content = await fetchUrlContent(url);
        const parsed = await parser.parse(content, settings);
        return `Recipe from ${url}:\n${JSON.stringify(parsed.content, null, 2)}`;
      } catch (err) {
        return `Failed to fetch ${url}: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });

  const agent = new Agent({
    name: 'Recipe Editor',
    instructions: buildEditInstructions(recipe),
    model,
    outputType: recipeOutputSchema,
    tools: [fetchRecipeTool],
  });

  const result = await run(agent, prompt);

  if (!result.finalOutput) {
    throw new Error('Empty response from LLM');
  }

  return transformRawRecipe(result.finalOutput as RawRecipe).content;
}
