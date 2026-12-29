import { getParser, type ParseInput } from './parser';
import { fetchUrlContent } from './jina';
import type { LLMSettings, RecipeContent } from './types';

export type ImportRequest =
  | { type: 'paste'; content: string; instructions?: string }
  | { type: 'url'; url: string; instructions?: string }
  | { type: 'photo'; image: string; instructions?: string };

export type ImportStage = 'fetching' | 'parsing';

export interface ImportedRecipe {
  content: RecipeContent;
  sourceUrl?: string;
  rawText?: string;
}

export async function runImport(
  request: ImportRequest,
  settings: LLMSettings,
  onStage?: (stage: ImportStage) => void,
): Promise<ImportedRecipe> {
  onStage?.(request.type === 'url' ? 'fetching' : 'parsing');

  if (!settings.apiKey) {
    throw new Error('Please set your API key in Settings first');
  }

  let input: ParseInput;
  let sourceUrl: string | undefined;
  let rawText: string | undefined;

  if (request.type === 'paste') {
    input = request.content;
    rawText = request.content;
  } else if (request.type === 'url') {
    input = await fetchUrlContent(request.url);
    sourceUrl = request.url;
    rawText = input;
    onStage?.('parsing');
  } else {
    input = { image: request.image };
  }

  const parser = getParser();
  const parsed = await parser.parse(input, settings, request.instructions);

  return {
    content: request.type === 'photo'
      ? { ...parsed.content, headerImage: undefined }
      : parsed.content,
    sourceUrl,
    rawText,
  };
}
