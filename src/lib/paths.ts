const base = import.meta.env.BASE_URL.replace(/\/+$/, '');

function url(path: string): string {
  return `${base}${path}`;
}

function encodeSegment(value: string): string {
  return encodeURIComponent(value);
}

export const paths = {
  home: () => url('/'),
  import: url('/import'),
  settings: url('/settings'),
  recipe: (id: string) => url(`/recipe/${encodeSegment(id)}`),
  cook: (id: string) => url(`/recipe/${encodeSegment(id)}/cook`),
  edit: (id: string) => url(`/recipe/${encodeSegment(id)}/edit`),
};
