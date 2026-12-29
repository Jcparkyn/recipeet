import { createSignal, Show } from 'solid-js';
import { createStore } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { paths } from '@/lib/paths';
import { settings, addRecipe } from '@/lib/storage';
import { runImport, type ImportRequest } from '@/lib/importRecipe';
import { preparePhoto } from '@/lib/image';
import type { Recipe } from '@/lib/types';
import styles from './ImportRecipe.module.css';

interface ImportState {
  status: 'idle' | 'preparing' | 'fetching' | 'parsing' | 'error';
  error: unknown;
  errorDismissed: boolean;
}

type Tab = 'url' | 'paste' | 'photo';

export default function ImportRecipe() {
  const navigate = useNavigate();

  const [tab, setTab] = createSignal<Tab>('url');
  const [text, setText] = createSignal('');
  const [url, setUrl] = createSignal('');
  const [instructions, setInstructions] = createSignal('');
  const [photo, setPhoto] = createSignal<string | null>(null);
  let cameraInput: HTMLInputElement | undefined;
  let galleryInput: HTMLInputElement | undefined;

  const [importState, setImportState] = createStore<ImportState>({
    status: 'idle',
    error: null,
    errorDismissed: false,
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

  function handleLoad() {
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
          ) : (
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
          )}

          <textarea
            class={styles.textarea}
            rows={3}
            placeholder="Optional: extra instructions for parsing this recipe"
            value={instructions()}
            onInput={(e) => setInstructions(e.currentTarget.value)}
          />
          <button
            class={styles.loadBtn}
            onClick={handleLoad}
            disabled={loading() || !currentRequest()}
          >
            {loading() ? 'Loading...' : 'Load Recipe'}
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
