import { For, Show, createMemo, createSignal } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import Fuse from 'fuse.js';
import { paths } from '@/lib/paths';
import { recipes } from '@/lib/storage';
import type { Recipe } from '@/lib/types';
import { formatMinutes, totalHandsOnTime } from '@/lib/time';
import StarRating from '@/components/StarRating';
import styles from './RecipeList.module.css';

function SearchIcon() {
  return (
    <svg class={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg class={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.35a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08A1.7 1.7 0 0 0 10.12 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08c.14.62.68 1.06 1.32 1.06H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51.92Z" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg class={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function formatRecipeDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function ingredientPreview(recipe: Recipe, count: number): string {
  const names = recipe.content.ingredients.slice(0, count).map((ing) => ing.name);
  const extra = recipe.content.ingredients.length - names.length;
  return extra > 0 ? `${names.join(' · ')} · +${extra}` : names.join(' · ');
}

export default function RecipeList() {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal('');

  const fuse = createMemo(
    () =>
      new Fuse<Recipe>(recipes.slice(), {
        keys: [
          { name: 'content.title', weight: 2 },
          { name: 'content.ingredients.name', weight: 1 },
        ],
        threshold: 0.4,
        ignoreLocation: true,
      }),
  );

  const filtered = createMemo(() => {
    const q = query().trim();
    if (!q) return recipes.slice();
    return fuse().search(q).map((result) => result.item);
  });

  const time = (recipe: Recipe) => totalHandsOnTime(recipe.content);
  const trimmedQuery = () => query().trim();
  const totalLabel = () => String(recipes.length).padStart(2, '0');
  const entryCount = () => String(filtered().length).padStart(2, '0');

  return (
    <div class={styles.page}>
      <header class={styles.header}>
        <div class={styles.topRow}>
          <span class={styles.wordmark}>Recipeet</span>
          <button
            class={styles.settingsBtn}
            type="button"
            onClick={() => navigate(paths.settings)}
            aria-label="Settings"
          >
            <GearIcon />
          </button>
        </div>

        <div class={styles.titleRow}>
          <h1 class={styles.title}>Recipes</h1>
          <span class={styles.total} aria-label={`${recipes.length} recipes`}>
            {totalLabel()}
          </span>
        </div>

        <Show when={recipes.length > 0}>
          <div class={styles.searchRow}>
            <label class={styles.searchBox}>
              <SearchIcon />
              <input
                type="search"
                class={styles.searchInput}
                placeholder="Search recipes or ingredients"
                aria-label="Search recipes"
                value={query()}
                onInput={(e) => setQuery(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setQuery('');
                }}
              />
            </label>
            <button
              class={styles.addBtn}
              type="button"
              onClick={() => navigate(paths.import)}
              aria-label="Add recipe"
            >
              <PlusIcon />
            </button>
          </div>
        </Show>
      </header>

      <main class={styles.main}>
        <Show
          when={recipes.length > 0}
          fallback={
            <div class={styles.empty}>
              <span class={styles.emptyRule} aria-hidden="true" />
              <p class={styles.emptyTitle}>No recipes yet.</p>
              <p class={styles.emptyText}>Add your first recipe to start your cookbook.</p>
              <button class={styles.cta} type="button" onClick={() => navigate(paths.import)}>
                Add a recipe
              </button>
            </div>
          }
        >
          <Show
            when={filtered().length > 0}
            fallback={
              <div class={styles.empty}>
                <span class={styles.emptyRule} aria-hidden="true" />
                <p class={styles.emptyTitle}>No entries found.</p>
                <p class={styles.emptyText}>No recipes match “{trimmedQuery()}”.</p>
              </div>
            }
          >
            <div class={styles.listHead}>
              <span>{trimmedQuery() ? 'Search results' : 'All recipes'}</span>
              <span>
                {entryCount()} {filtered().length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <ol class={styles.list}>
              <For each={filtered()}>
                {(recipe) => {
                  const preview = () => ingredientPreview(recipe, 2);
                  return (
                    <li class={styles.listItem}>
                      <button
                        class={styles.row}
                        type="button"
                        onClick={() => navigate(paths.recipe(recipe.id))}
                      >
                        <span class={styles.body}>
                          <span class={styles.rowTitle}>{recipe.content.title}</span>
                          <Show when={recipe.rating}>
                            {(rating) => (
                              <span class={styles.ratingLine}>
                                <StarRating value={rating()} size="sm" />
                              </span>
                            )}
                          </Show>
                          <Show when={preview()}>
                            <span class={styles.ingredients}>{preview()}</span>
                          </Show>
                        </span>
                        <span class={styles.meta}>
                          <Show
                            when={time(recipe) > 0}
                            fallback={<span class={styles.time}>—</span>}
                          >
                            <span class={styles.time}>{formatMinutes(time(recipe))}</span>
                          </Show>
                          <span class={styles.servings}>
                            {recipe.content.originalServings} servings
                          </span>
                          <span class={styles.date}>{formatRecipeDate(recipe.createdAt)}</span>
                        </span>
                      </button>
                    </li>
                  );
                }}
              </For>
            </ol>
          </Show>
        </Show>
      </main>
    </div>
  );
}
