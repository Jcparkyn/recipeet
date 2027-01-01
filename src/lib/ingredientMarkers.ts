export interface IngredientMarker {
  key: string;
  quantity?: number;
  unit: string;
}

export type IngredientMarkerParseResult =
  | { ok: true; marker: IngredientMarker }
  | { ok: false; error: string };

const KEY_PATTERN = /^[a-z][a-z0-9-]*$/;

/**
 * Parses the inside of an `[[ing:...]]` marker.
 * Supported forms: `key`, `key|quantity`, `key|quantity|unit`.
 */
export function parseIngredientMarkerBody(body: string): IngredientMarkerParseResult {
  const parts = body.split('|');
  if (parts.length > 3) {
    return {
      ok: false,
      error: 'expected key, key|quantity, or key|quantity|unit',
    };
  }

  const key = parts[0].trim();
  if (!KEY_PATTERN.test(key)) {
    return {
      ok: false,
      error:
        'ingredient key must start with a lowercase letter and use only lowercase letters, numbers, or hyphens',
    };
  }

  let quantity: number | undefined;
  const rawQuantity = (parts[1] ?? '').trim();
  if (rawQuantity.length > 0) {
    const parsed = Number(rawQuantity);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, error: 'quantity must be a positive number' };
    }
    quantity = parsed;
  }

  const unit = (parts[2] ?? '').trim();

  return {
    ok: true,
    marker: {
      key,
      ...(quantity != null ? { quantity } : {}),
      unit,
    },
  };
}

export function formatIngredientMarker(
  key: string,
  quantity?: number,
  unit = '',
): string {
  const trimmedUnit = unit.trim();
  if (quantity == null) {
    return trimmedUnit ? `[[ing:${key}||${trimmedUnit}]]` : `[[ing:${key}]]`;
  }
  return trimmedUnit
    ? `[[ing:${key}|${quantity}|${trimmedUnit}]]`
    : `[[ing:${key}|${quantity}]]`;
}
