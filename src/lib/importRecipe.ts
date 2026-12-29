import { getParser } from './parser';
import { fetchUrlContent } from './jina';
import type { LLMSettings, RecipeContent } from './types';

export type ImportRequest =
  | { type: 'paste'; content: string }
  | { type: 'url'; url: string; instructions?: string };

export type ImportStage = 'fetching' | 'parsing';

export interface ImportedRecipe {
  content: RecipeContent;
  sourceUrl?: string;
  rawText: string;
}

export async function runImport(
  request: ImportRequest,
  settings: LLMSettings,
  onStage?: (stage: ImportStage) => void,
): Promise<ImportedRecipe> {
  onStage?.(request.type === 'url' ? 'fetching' : 'parsing');

  let content: string;
  let sourceUrl: string | undefined;

  if (request.type === 'paste') {
    content = request.content;
  } else {
    content = await fetchUrlContent(request.url);
    sourceUrl = request.url;
    onStage?.('parsing');
  }

  if (!settings.apiKey) {
    throw new Error('Please set your API key in Settings first');
  }

  const parser = getParser();
  const parsed = await parser.parse(
    content,
    settings,
    request.type === 'url' ? request.instructions : undefined,
  );

  return {
    content: parsed.content,
    sourceUrl,
    rawText: content,
  };
}
