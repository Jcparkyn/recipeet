import {
  Agent,
  MaxTurnsExceededError,
  OpenAIProvider,
  run,
  tool,
  type AgentInputItem,
  type FunctionToolResult,
  type Tool,
} from '@openai/agents';
import OpenAI from 'openai';
import { z } from 'zod';
import { formatValidationIssues, recipeShapeSchema, validateRecipe, type RawRecipe } from './recipeSchema';
import type { LLMSettings } from './types';

type RecipeAgentOutcome =
  | { status: 'accepted'; recipe: RawRecipe }
  | { status: 'reported'; message: string };

interface RawObjectSchema {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required: string[];
  additionalProperties: false;
}

function toToolParameters(schema: z.ZodType): RawObjectSchema {
  const raw = Object.fromEntries(
    Object.entries(z.toJSONSchema(schema) as Record<string, unknown>).filter(
      ([key]) => key !== '$schema',
    ),
  );
  raw.additionalProperties = false;
  return raw as unknown as RawObjectSchema;
}

const reportErrorInputSchema = z.object({
  message: z.string(),
});

const RECIPE_TOOL_PARAMETERS = toToolParameters(recipeShapeSchema);
const REPORT_ERROR_PARAMETERS = toToolParameters(reportErrorInputSchema);

function isRecipeOutcome(value: unknown): value is RecipeAgentOutcome {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    (value.status === 'accepted' || value.status === 'reported')
  );
}

function findOutcome(results: FunctionToolResult[]): RecipeAgentOutcome | undefined {
  const outcomes = results.flatMap((result) =>
    result.type === 'function_output' && isRecipeOutcome(result.output) ? [result.output] : [],
  );
  return (
    outcomes.find((outcome) => outcome.status === 'accepted') ??
    outcomes.find((outcome) => outcome.status === 'reported')
  );
}

interface RecipeAgentOptions {
  name: string;
  instructions: string;
  settings: LLMSettings;
  input: string | AgentInputItem[];
  extraTools?: Tool[];
  maxTurns?: number;
}

export async function runRecipeAgent(options: RecipeAgentOptions): Promise<RawRecipe> {
  const client = new OpenAI({
    apiKey: options.settings.apiKey,
    baseURL: options.settings.baseUrl,
    dangerouslyAllowBrowser: true,
  });
  const provider = new OpenAIProvider({ openAIClient: client });
  const model = await provider.getModel(options.settings.model);

  const submitRecipeTool = tool({
    name: 'submit_recipe',
    description: 'Submit the complete parsed recipe. Returns validation errors that must be fixed before calling again.',
    parameters: RECIPE_TOOL_PARAMETERS,
    execute: async (args): Promise<string | RecipeAgentOutcome> => {
      const parsed = recipeShapeSchema.safeParse(args);
      if (!parsed.success) {
        return formatValidationIssues(parsed.error, 'Recipe validation failed');
      }
      const issues = validateRecipe(parsed.data);
      if (issues.length > 0) {
        return formatValidationIssues(issues, 'Recipe validation failed');
      }
      return { status: 'accepted', recipe: parsed.data };
    },
  });

  const reportErrorTool = tool({
    name: 'report_error',
    description: 'Report that a recipe cannot be parsed from the input, with a short user-facing explanation.',
    parameters: REPORT_ERROR_PARAMETERS,
    execute: async (args): Promise<string | RecipeAgentOutcome> => {
      const parsed = reportErrorInputSchema.safeParse(args);
      if (!parsed.success) {
        return formatValidationIssues(parsed.error, 'Invalid error report');
      }
      const message = parsed.data.message.trim();
      if (message.length === 0) {
        return formatValidationIssues(
          [{ path: ['message'], message: 'Error message must not be empty' }],
          'Invalid error report',
        );
      }
      return { status: 'reported', message };
    },
  });

  const agent = new Agent({
    name: options.name,
    instructions: options.instructions,
    model,
    tools: [submitRecipeTool, reportErrorTool, ...(options.extraTools ?? [])],
    toolUseBehavior: (_context, toolResults) => {
      const outcome = findOutcome(toolResults);
      if (!outcome) return { isFinalOutput: false, isInterrupted: undefined };
      if (outcome.status === 'reported') throw new Error(outcome.message);
      return {
        isFinalOutput: true,
        isInterrupted: undefined,
        finalOutput: JSON.stringify(outcome.recipe),
      };
    },
  });

  let result;
  try {
    result = await run(agent, options.input, { maxTurns: options.maxTurns ?? 10 });
  } catch (err) {
    if (err instanceof MaxTurnsExceededError) {
      throw new Error(
        'Recipe parsing failed: the model did not produce a valid recipe or report an error in time.',
        { cause: err },
      );
    }
    throw err;
  }

  if (!result.finalOutput) {
    throw new Error('Recipe parsing failed: the model did not submit a recipe or report an error.');
  }
  try {
    return recipeShapeSchema.parse(JSON.parse(result.finalOutput));
  } catch (err) {
    throw new Error('Recipe parsing failed: the model did not submit a valid recipe.', { cause: err });
  }
}
