import { createMemo, createSignal } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { paths } from '@/lib/paths';
import Fuse from 'fuse.js';
import { recipes } from '@/lib/storage';
import type { Recipe } from '@/lib/types';
import RecipeCard from '@/components/RecipeCard';
import styles from './RecipeList.module.css';

export default function RecipeList() {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal('');

  const fuse = createMemo(
    () =>
      new Fuse<Recipe>(recipes, {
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

  return (
    <div class={styles.page}>
      <header class={styles.header}>
        <h1 class={styles.title}>Recipeet</h1>
        <button
          class={styles.settingsBtn}
          onClick={() => navigate(paths.settings)}
          aria-label="Settings"
        >
          ⚙
        </button>
      </header>

      {recipes.length > 0 && (
        <div class={styles.searchWrap}>
          <input
            type="search"
            class={styles.search}
            placeholder="Search recipes..."
            aria-label="Search recipes"
            value={query()}
            onInput={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('');
            }}
          />
        </div>
      )}

      <main class={styles.main}>
        {recipes.length === 0 ? (
          <div class={styles.empty}>
            <p>No recipes yet</p>
            <button class={styles.cta} onClick={() => navigate(paths.import)}>
              + Add a Recipe
            </button>
          </div>
        ) : filtered().length === 0 ? (
          <div class={styles.empty}>
            <p>No recipes match "{query().trim()}"</p>
          </div>
        ) : (
          <div class={styles.grid}>
            {filtered().map((r) => (
              <RecipeCard
                recipe={r}
                onClick={() => navigate(paths.recipe(r.id))}
              />
            ))}
          </div>
        )}
      </main>

      {recipes.length > 0 && (
        <button
          class={styles.fab}
          onClick={() => navigate(paths.import)}
          aria-label="Add recipe"
        >
          +
        </button>
      )}
    </div>
  );
}
