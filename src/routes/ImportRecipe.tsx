import { createMemo, createSignal, For, Show } from 'solid-js';
import { createStore } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { paths } from '@/lib/paths';
import { settings, addRecipe, addRecipes, recipes } from '@/lib/storage';
import { runImport, type ImportRequest } from '@/lib/importRecipe';
import { preparePhoto } from '@/lib/image';
import {
  isDuplicatePaprikaRecipe,
  parsePaprikaFile,
  paprikaRecipeToRecipe,
  type ParsedPaprikaRecipe,
} from '@/lib/paprika';
import { formatServings } from '@/lib/servings';
import type { Recipe } from '@/lib/types';
import styles from './ImportRecipe.module.css';

interface ImportState {
  status: 'idle' | 'preparing' | 'fetching' | 'parsing' | 'error';
  error: unknown;
  errorDismissed: boolean;
}

type Tab = 'url' | 'paste' | 'photo' | 'paprika';

export default function ImportRecipe() {
  const navigate = useNavigate();

  const [tab, setTab] = createSignal<Tab>('url');
  const [text, setText] = createSignal('');
  const [url, setUrl] = createSignal('');
  const [instructions, setInstructions] = createSignal('');
  const [photo, setPhoto] = createSignal<string | null>(null);
  const [paprikaFile, setPaprikaFile] = createSignal<File | null>(null);
  const [paprikaRecipes, setPaprikaRecipes] = createSignal<ParsedPaprikaRecipe[] | null>(null);
  const [selectedPaprika, setSelectedPaprika] = createSignal<Set<number>>(new Set());
  let cameraInput: HTMLInputElement | undefined;
  let galleryInput: HTMLInputElement | undefined;
  let paprikaInput: HTMLInputElement | undefined;

  const [importState, setImportState] = createStore<ImportState>({
    status: 'idle',
    error: null,
    errorDismissed: false,
  });

  const duplicatePaprika = createMemo(() => {
    const parsed = paprikaRecipes();
    const duplicates = new Set<number>();
    if (!parsed) return duplicates;
    parsed.forEach((recipe, index) => {
      if (isDuplicatePaprikaRecipe(recipe, recipes)) duplicates.add(index);
    });
    return duplicates;
  });

  const selectablePaprika = createMemo(() => {
    const parsed = paprikaRecipes();
    if (!parsed) return [];
    const duplicates = duplicatePaprika();
    return parsed.flatMap((recipe, index) =>
      duplicates.has(index) ? [] : [{ recipe, index }],
    );
  });

  const savedPaprika = createMemo(() => {
    const parsed = paprikaRecipes();
    if (!parsed) return [];
    const duplicates = duplicatePaprika();
    return parsed.filter((_, index) => duplicates.has(index));
  });

  async function handleImport(request: ImportRequest) {
    setImportState(() => ({
      status: request.type === 'url' ? 'fetching' : 'parsing',
      error: null,
      errorDismissed: false,
    }));

    try {
      const imported = await runImport(request, settings(), (stage) => {
        setImportState((s) => { s.status = stage; });
      });

      const now = Date.now();
      const recipe: Recipe = {
        id: String(now),
        content: imported.content,
        sourceUrl: imported.sourceUrl,
        rawText: imported.rawText,
        createdAt: now,
        updatedAt: now,
      };

      addRecipe(recipe);
      navigate(paths.recipe(recipe.id));
    } catch (err) {
      console.error('Recipe import failed:', err);
      setImportState((s) => { s.status = 'error'; s.error = err; s.errorDismissed = false; });
    }
  }

  function handlePaprikaImport() {
    const parsed = paprikaRecipes();
    if (!parsed) return;
    const selected = selectedPaprika();
    const duplicates = duplicatePaprika();
    const chosen = parsed.filter(
      (_, index) => selected.has(index) && !duplicates.has(index),
    );
    if (chosen.length === 0) return;

    setImportState(() => ({
      status: 'idle',
      error: null,
      errorDismissed: false,
    }));

    try {
      const now = Date.now();
      const imported = chosen.map((recipe, index) =>
        paprikaRecipeToRecipe(recipe, `${now}-${index}`, now),
      );
      addRecipes(imported);
      navigate(paths.home());
    } catch (err) {
      console.error('Paprika import failed:', err);
      setImportState((s) => {
        s.status = 'error';
        s.error = err;
        s.errorDismissed = false;
      });
    }
  }

  function togglePaprikaRecipe(index: number) {
    if (duplicatePaprika().has(index)) return;
    setSelectedPaprika((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function selectAllPaprika() {
    const parsed = paprikaRecipes();
    if (!parsed) return;
    const duplicates = duplicatePaprika();
    setSelectedPaprika(new Set(
      parsed.flatMap((_, index) => duplicates.has(index) ? [] : [index]),
    ));
  }

  function deselectAllPaprika() {
    setSelectedPaprika(new Set<number>());
  }

  function currentRequest(): ImportRequest | null {
    const notes = instructions().trim() || undefined;

    if (tab() === 'url') {
      const u = url().trim();
      return u ? { type: 'url', url: u, instructions: notes } : null;
    }
    if (tab() === 'paste') {
      const content = text().trim();
      return content ? { type: 'paste', content, instructions: notes } : null;
    }
    const p = photo();
    return p ? { type: 'photo', image: p, instructions: notes } : null;
  }

  function canSubmit() {
    if (tab() === 'paprika') {
      return paprikaRecipes() !== null && selectedPaprika().size > 0;
    }
    return currentRequest() !== null;
  }

  function handleLoad() {
    if (tab() === 'paprika') {
      handlePaprikaImport();
      return;
    }
    const request = currentRequest();
    if (!request) return;
    void handleImport(request);
  }

  async function loadPhoto(file: File) {
    setImportState((s) => {
      s.status = 'preparing';
      s.error = null;
      s.errorDismissed = false;
    });

    try {
      const prepared = await preparePhoto(file);
      setPhoto(prepared);
      setImportState((s) => { s.status = 'idle'; });
    } catch (err) {
      console.error('Photo preparation failed:', err);
      setImportState((s) => {
        s.status = 'error';
        s.error = err;
        s.errorDismissed = false;
      });
    }
  }

  function handleFileChange(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) void loadPhoto(file);
  }

  async function handlePaprikaFileChange(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    setPaprikaFile(file);
    setPaprikaRecipes(null);
    setSelectedPaprika(new Set<number>());
    setImportState(() => ({
      status: 'parsing',
      error: null,
      errorDismissed: false,
    }));

    try {
      const parsed = await parsePaprikaFile(await file.arrayBuffer());
      const duplicates = new Set(
        parsed.flatMap((recipe, index) =>
          isDuplicatePaprikaRecipe(recipe, recipes) ? [index] : [],
        ),
      );
      setPaprikaRecipes(parsed);
      setSelectedPaprika(new Set(
        parsed.flatMap((_, index) => duplicates.has(index) ? [] : [index]),
      ));
      setImportState((s) => { s.status = 'idle'; });
    } catch (err) {
      console.error('Paprika file read failed:', err);
      setPaprikaFile(null);
      setImportState((s) => {
        s.status = 'error';
        s.error = err;
        s.errorDismissed = false;
      });
    }
  }

  const loading = () =>
    importState.status === 'preparing' ||
    importState.status === 'fetching' ||
    importState.status === 'parsing';

  return (
    <div class={styles.page}>
      <header class={styles.header}>
        <button class={styles.back} onClick={() => navigate(paths.home())} aria-label="Back">
          ←
        </button>
        <h1 class={styles.title}>Add Recipe</h1>
        <div class={styles.spacer} />
      </header>

      <div class={styles.tabs}>
        <button
          class={[styles.tab, { [styles.active]: tab() === 'url' }]}
          onClick={() => setTab('url')}
        >
          Import URL
        </button>
        <button
          class={[styles.tab, { [styles.active]: tab() === 'paste' }]}
          onClick={() => setTab('paste')}
        >
          Paste Text
        </button>
        <button
          class={[styles.tab, { [styles.active]: tab() === 'photo' }]}
          onClick={() => setTab('photo')}
        >
          Photo
        </button>
        <button
          class={[styles.tab, { [styles.active]: tab() === 'paprika' }]}
          onClick={() => setTab('paprika')}
        >
          Paprika
        </button>
      </div>

      <main class={styles.main}>
        <div class={styles.form}>
          {tab() === 'url' ? (
            <input
              class={styles.urlInput}
              type="url"
              placeholder="https://example.com/recipe"
              value={url()}
              onInput={(e) => setUrl(e.currentTarget.value)}
            />
          ) : tab() === 'paste' ? (
            <textarea
              class={styles.textarea}
              placeholder="Paste your recipe here..."
              value={text()}
              onInput={(e) => setText(e.currentTarget.value)}
              rows={16}
            />
          ) : tab() === 'photo' ? (
            <div class={styles.photoTab}>
              <input
                ref={(el) => { cameraInput = el; }}
                class={styles.fileInput}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFileChange(e.currentTarget)}
              />
              <input
                ref={(el) => { galleryInput = el; }}
                class={styles.fileInput}
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.currentTarget)}
              />
              <div class={styles.photoActions}>
                <button
                  type="button"
                  class={styles.photoBtn}
                  onClick={() => cameraInput?.click()}
                  disabled={loading()}
                >
                  Take Photo
                </button>
                <button
                  type="button"
                  class={styles.photoBtn}
                  onClick={() => galleryInput?.click()}
                  disabled={loading()}
                >
                  Choose from Gallery
                </button>
              </div>
              <Show when={photo()}>
                {(p) => (
                  <div class={styles.previewWrap}>
                    <img
                      class={styles.preview}
                      src={p()}
                      alt="Selected recipe photo preview"
                    />
                    <button
                      type="button"
                      class={styles.removeBtn}
                      onClick={() => setPhoto(null)}
                      disabled={loading()}
                    >
                      Remove photo
                    </button>
                  </div>
                )}
              </Show>
            </div>
          ) : (
            <div class={styles.paprikaTab}>
              <input
                ref={(el) => { paprikaInput = el; }}
                class={styles.fileInput}
                type="file"
                accept=".paprikarecipes,.paprikarecipe"
                onChange={(e) => handlePaprikaFileChange(e.currentTarget)}
              />
              <button
                type="button"
                class={styles.photoBtn}
                onClick={() => paprikaInput?.click()}
                disabled={loading()}
              >
                Choose Paprika export
              </button>
              <Show when={paprikaFile()}>
                {(file) => <p class={styles.fileName}>{file().name}</p>}
              </Show>
              <Show when={paprikaRecipes()}>
                <div class={styles.paprikaListWrap}>
                  <div class={styles.paprikaListHeader}>
                      <span>
                        {selectedPaprika().size} of {selectablePaprika().length} selected
                      </span>
                      <div class={styles.paprikaListActions}>
                        <button
                          type="button"
                          class={styles.paprikaActionBtn}
                          onClick={selectAllPaprika}
                          disabled={loading() || selectablePaprika().length === 0}
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          class={styles.paprikaActionBtn}
                          onClick={deselectAllPaprika}
                          disabled={loading() || selectedPaprika().size === 0}
                        >
                          Deselect all
                        </button>
                      </div>
                    </div>
                    <ul class={styles.paprikaList}>
                      <For each={selectablePaprika()}>
                        {(entry) => {
                          const checked = () => selectedPaprika().has(entry.index);
                          return (
                            <li>
                              <label
                                class={[
                                  styles.paprikaItem,
                                  { [styles.paprikaItemSelected]: checked() },
                                ]}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked()}
                                  onChange={() => togglePaprikaRecipe(entry.index)}
                                  disabled={loading()}
                                />
                                <span class={styles.paprikaItemTitle}>{entry.recipe.title}</span>
                                <Show
                                  when={
                                    entry.recipe.originalServings > 1 ||
                                    entry.recipe.servingsMax != null
                                  }
                                >
                                  <span class={styles.paprikaItemMeta}>
                                    {formatServings(
                                      entry.recipe.originalServings,
                                      entry.recipe.servingsMax,
                                    )}
                                  </span>
                                </Show>
                              </label>
                            </li>
                          );
                        }}
                      </For>
                    </ul>
                    <Show when={savedPaprika().length > 0}>
                      <details class={styles.paprikaSaved}>
                        <summary class={styles.paprikaSavedSummary}>
                          Already saved ({savedPaprika().length})
                        </summary>
                        <ul class={styles.paprikaSavedList}>
                          <For each={savedPaprika()}>
                            {(recipe) => (
                              <li class={styles.paprikaSavedItem}>
                                <span class={styles.paprikaSavedTitle}>{recipe.title}</span>
                                <Show
                                  when={
                                    recipe.originalServings > 1 ||
                                    recipe.servingsMax != null
                                  }
                                >
                                  <span class={styles.paprikaItemMeta}>
                                    {formatServings(
                                      recipe.originalServings,
                                      recipe.servingsMax,
                                    )}
                                  </span>
                                </Show>
                              </li>
                            )}
                          </For>
                        </ul>
                      </details>
                  </Show>
                </div>
              </Show>
              <p class={styles.hint}>
                Recipes are added with their original text. Open a recipe to load its
                ingredients and steps when you need it.
              </p>
            </div>
          )}

          <Show when={tab() !== 'paprika'}>
            <textarea
              class={styles.textarea}
              rows={3}
              placeholder="Optional: extra instructions for parsing this recipe"
              value={instructions()}
              onInput={(e) => setInstructions(e.currentTarget.value)}
            />
          </Show>
          <button
            class={styles.loadBtn}
            onClick={handleLoad}
            disabled={loading() || !canSubmit()}
          >
            {loading()
              ? 'Loading...'
              : tab() === 'paprika'
                ? `Import ${selectedPaprika().size} ${selectedPaprika().size === 1 ? 'Recipe' : 'Recipes'}`
                : 'Load Recipe'}
          </button>
        </div>

        {importState.error != null && !importState.errorDismissed && (
          <div class={styles.error}>
            <p>{(importState.error as Error).message ?? "Error importing recipe"}</p>
            <button onClick={() => setImportState((s) => { s.errorDismissed = true; })}>Dismiss</button>
          </div>
        )}
      </main>
    </div>
  );
}
