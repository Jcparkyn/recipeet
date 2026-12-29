import { createMemo, createSignal, reconcile, Show } from 'solid-js';
import { useParams, useNavigate } from '@solidjs/router';
import { paths } from '@/lib/paths';
import { recipes, updateRecipe, addRecipe, settings } from '@/lib/storage';
import { editRecipe } from '@/lib/editRecipe';
import type { Recipe, RecipeContent } from '@/lib/types';
import styles from './EditRecipe.module.css';

type Status = 'idle' | 'running' | 'done' | 'error';

export default function EditRecipe() {
  const params = useParams();
  const navigate = useNavigate();
  const recipeId = createMemo(() => params.id ?? '');
  const recipe = createMemo(() => recipes.find((x) => x.id === recipeId()));

  return (
    <Show
      when={recipe()}
      fallback={
        <div class={styles.page}>
          <p>Recipe not found</p>
          <button onClick={() => navigate(paths.home())}>Go back</button>
        </div>
      }
    >
      {(r) => <EditRecipeContent recipe={r()} />}
    </Show>
  );
}

function EditRecipeContent(props: { recipe: Recipe }) {
  const navigate = useNavigate();
  const [prompt, setPrompt] = createSignal('');
  const [status, setStatus] = createSignal<Status>('idle');
  const [result, setResult] = createSignal<RecipeContent | null>(null);
  const [errorMsg, setErrorMsg] = createSignal('');

  async function handleSubmit() {
    const p = prompt().trim();
    if (!p) return;
    const s = settings();
    if (!s.apiKey) {
      setErrorMsg('Please set your API key in Settings first.');
      setStatus('error');
      return;
    }
    setStatus('running');
    setErrorMsg('');
    try {
      const content = await editRecipe(props.recipe, p, s);
      setResult(content);
      setStatus('done');
    } catch (err) {
      console.error('Recipe edit failed:', err);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update recipe');
      setStatus('error');
    }
  }

  function handleUpdateRecipe() {
    const content = result();
    if (!content) return;
    updateRecipe(props.recipe.id, (r) => {
      reconcile(content, (item: { key?: string; id?: string }) => item.key ?? item.id)(r.content);
    });
    navigate(paths.recipe(props.recipe.id));
  }

  function handleSaveAsNew() {
    const content = result();
    if (!content) return;
    const newRecipe: Recipe = {
      id: String(Date.now()),
      content,
      sourceUrl: props.recipe.sourceUrl,
      rawText: props.recipe.rawText,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    addRecipe(newRecipe);
    navigate(paths.recipe(newRecipe.id));
  }

  return (
    <div class={styles.page}>
      <header class={styles.header}>
        <button class={styles.back} onClick={() => navigate(paths.recipe(props.recipe.id))} aria-label="Back">
          ←
        </button>
        <h1 class={styles.title}>Edit Recipe</h1>
        <div class={styles.spacer} />
      </header>

      <main class={styles.main}>
        <Show when={status() === 'idle'}>
          <div class={styles.wrap}>
            <p class={styles.hint}>
              Describe how you want to change “{props.recipe.content.title}”. Include URLs to other recipes if you want to
              reference them.
            </p>
            <textarea
              class={styles.textarea}
              rows={12}
              placeholder="e.g. Make this vegetarian, double the garlic, and use the sauce from https://example.com/sauce"
              value={prompt()}
              onInput={(e) => setPrompt(e.currentTarget.value)}
            />
            <button
              class={styles.submitBtn}
              onClick={handleSubmit}
              disabled={!prompt().trim()}
            >
              Update with AI
            </button>
          </div>
        </Show>

        <Show when={status() === 'running'}>
          <div class={styles.statusWrap}>
            <p class={styles.loading}>Updating recipe…</p>
          </div>
        </Show>

        <Show when={status() === 'done'}>
          <div class={styles.wrap}>
            <h2 class={styles.doneTitle}>Updated recipe ready</h2>
            <p class={styles.doneSub}>“{result()?.title}”</p>
            <div class={styles.actions}>
              <button class={styles.cancelBtn} onClick={() => navigate(paths.recipe(props.recipe.id))}>
                Cancel
              </button>
              <button class={styles.secondaryBtn} onClick={handleSaveAsNew}>
                Save as New Recipe
              </button>
              <button class={styles.primaryBtn} onClick={handleUpdateRecipe}>
                Update Recipe
              </button>
            </div>
          </div>
        </Show>

        <Show when={status() === 'error'}>
          <div class={styles.wrap}>
            <p class={styles.error}>{errorMsg()}</p>
            <div class={styles.actions}>
              <button class={styles.cancelBtn} onClick={() => navigate(paths.recipe(props.recipe.id))}>
                Cancel
              </button>
              <button class={styles.primaryBtn} onClick={() => setStatus('idle')}>
                Try Again
              </button>
            </div>
          </div>
        </Show>
      </main>
    </div>
  );
}
