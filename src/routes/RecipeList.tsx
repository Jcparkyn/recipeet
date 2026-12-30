import { For, Show, createMemo, createSignal } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import Fuse from 'fuse.js';
import { paths } from '@/lib/paths';
import { recipes } from '@/lib/storage';
import type { Recipe } from '@/lib/types';
import { formatMinutes, totalHandsOnTime } from '@/lib/time';
import { formatServings } from '@/lib/servings';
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

const TOP_TAG_COUNT = 5;

export default function RecipeList() {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal('');
  const [selectedTags, setSelectedTags] = createSignal<string[]>([]);
  const [showAllTags, setShowAllTags] = createSignal(false);

  const fuse = createMemo(
    () =>
      new Fuse<Recipe>(recipes.slice(), {
        keys: [
          { name: 'content.title', weight: 2 },
          { name: 'content.ingredients.name', weight: 1 },
          { name: 'rawText', weight: 0.5 },
        ],
        threshold: 0.4,
        ignoreLocation: true,
      }),
  );

  const tagCounts = createMemo(() => {
    const counts = new Map<string, number>();
    for (const recipe of recipes) {
      for (const tag of new Set(recipe.content.tags ?? [])) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
  });

  const allTags = createMemo(() => tagCounts().map(([tag]) => tag));

  const visibleTags = createMemo(() => {
    const tags = showAllTags()
      ? allTags().slice()
      : tagCounts().slice(0, TOP_TAG_COUNT).map(([tag]) => tag);
    for (const tag of selectedTags()) {
      if (!tags.includes(tag)) tags.push(tag);
    }
    return tags;
  });

  const hasMoreTags = createMemo(() => allTags().length > TOP_TAG_COUNT);

  const filtered = createMemo(() => {
    const q = query().trim();
    const selected = selectedTags();
    const results = q ? fuse().search(q).map((result) => result.item) : recipes.slice();
    if (selected.length === 0) return results;
    return results.filter((recipe) => {
      const tags = recipe.content.tags ?? [];
      return selected.every((tag) => tags.includes(tag));
    });
  });

  function toggleTagFilter(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  const time = (recipe: Recipe) => totalHandsOnTime(recipe.content);
  const trimmedQuery = () => query().trim();
  const totalLabel = () => String(recipes.length).padStart(2, '0');
  const entryCount = () => String(filtered().length).padStart(2, '0');
  const listLabel = () => {
    if (trimmedQuery()) return 'Search results';
    if (selectedTags().length > 0) return 'Filtered recipes';
    return 'All recipes';
  };
  const emptyText = () => {
    const q = trimmedQuery();
    const hasTags = selectedTags().length > 0;
    if (q && hasTags) return `No recipes match “${q}” with the selected tags.`;
    if (q) return `No recipes match “${q}”.`;
    if (hasTags) return 'No recipes match the selected tags.';
    return 'No recipes found.';
  };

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
          <Show when={visibleTags().length > 0}>
            <div class={styles.tagFilters} role="group" aria-label="Filter recipes by tag">
              <For each={visibleTags()}>
                {(tag) => {
                  const active = () => selectedTags().includes(tag);
                  return (
                    <button
                      class={[styles.tagFilter, { [styles.tagFilterActive]: active() }]}
                      type="button"
                      aria-pressed={active() ? 'true' : 'false'}
                      onClick={() => toggleTagFilter(tag)}
                    >
                      {tag}
                    </button>
                  );
                }}
              </For>
              <Show when={hasMoreTags()}>
                <button
                  class={styles.tagMore}
                  type="button"
                  aria-expanded={showAllTags() ? 'true' : 'false'}
                  onClick={() => setShowAllTags((v) => !v)}
                >
                  {showAllTags() ? 'Less' : 'More tags'}
                </button>
              </Show>
            </div>
          </Show>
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
                <p class={styles.emptyText}>{emptyText()}</p>
              </div>
            }
          >
            <div class={styles.listHead}>
              <span>{listLabel()}</span>
              <span>
                {entryCount()} {filtered().length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <ol class={styles.list}>
              <For each={filtered()}>
                {(recipe) => {
                  const tags = () => recipe.content.tags ?? [];
                  return (
                    <li class={styles.listItem}>
                      <button
                        class={[
                          styles.row,
                          { [styles.rowWithImage]: Boolean(recipe.content.headerImage) },
                        ]}
                        type="button"
                        onClick={() => navigate(paths.recipe(recipe.id))}
                      >
                        <Show when={recipe.content.headerImage}>
                          {(url) => (
                            <img
                              class={styles.thumb}
                              src={url()}
                              alt=""
                              loading="lazy"
                            />
                          )}
                        </Show>
                        <span class={styles.body}>
                          <span class={styles.rowTitle}>{recipe.content.title}</span>
                          <Show when={recipe.rating}>
                            {(rating) => (
                              <span class={styles.ratingLine}>
                                <StarRating value={rating()} size="sm" />
                              </span>
                            )}
                          </Show>
                          <Show when={tags().length > 0}>
                            <span class={styles.tags}>
                              <For each={tags()}>
                                {(tag) => <span class={styles.tag}>{tag}</span>}
                              </For>
                            </span>
                          </Show>
                        </span>
                        <span class={styles.meta}>
                          <Show
                            when={!recipe.needsParsing}
                            fallback={
                              <>
                                <span class={styles.pending}>Not loaded</span>
                                <span class={styles.date}>{formatRecipeDate(recipe.createdAt)}</span>
                              </>
                            }
                          >
                            <Show
                              when={time(recipe) > 0}
                              fallback={<span class={styles.time}>—</span>}
                            >
                              <span class={styles.time}>{formatMinutes(time(recipe))}</span>
                            </Show>
                            <span class={styles.servings}>
                              {formatServings(
                                recipe.content.originalServings,
                                recipe.content.servingsMax,
                                recipe.content.servingsNote,
                              )}
                            </span>
                            <span class={styles.date}>{formatRecipeDate(recipe.createdAt)}</span>
                          </Show>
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
