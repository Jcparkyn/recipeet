import { createMemo, createSignal, For, onSettled, reconcile, Show } from 'solid-js';
import { useParams, useNavigate } from '@solidjs/router';
import { paths } from '@/lib/paths';
import {
  recipes,
  getProgress,
  removeRecipe,
  settings,
  updateRecipe,
  updateRecipeAnnotation,
  updateProgress,
} from '@/lib/storage';
import { runImport, type ImportRequest } from '@/lib/importRecipe';
import type { Ingredient, Recipe, RecipeRating } from '@/lib/types';
import { scaleQuantity, formatQuantity } from '@/lib/scaling';
import { getToggledDisplay, toQuantity } from '@/lib/conversions';
import { formatMinutes, totalHandsOnTime } from '@/lib/time';
import { scaleServingsMax } from '@/lib/servings';
import { normalizeTag, normalizeTags } from '@/lib/tags';
import ServingsScaler from '@/components/ServingsScaler';
import VideoEmbed from '@/components/VideoEmbed';
import ConfirmDialog from '@/components/ConfirmDialog';
import RecipeMenu from '@/components/RecipeMenu';
import StarRating from '@/components/StarRating';
import { useAiChatBottomBar } from '@/components/RecipeShell';
import { useWakeLock } from '@/lib/wakeLock';
import styles from './RecipeDetail.module.css';

interface GroupedIngredient {
  name: string;
  unit: string;
  quantity?: number;
  keys: string[];
  parts: number[];
  notes?: string;
  category?: string;
}

function formatRecipeDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export default function RecipeDetail() {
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
      {(r) => <RecipeDetailContent recipe={r()} recipeId={recipeId()} />}
    </Show>
  );
}

function RecipeDetailContent(props: { recipe: Recipe; recipeId: string }) {
  const navigate = useNavigate();
  const recipe = () => props.recipe;
  useWakeLock();
  const [showMenu, setShowMenu] = createSignal(false);
  const [showDelete, setShowDelete] = createSignal(false);
  const [showReset, setShowReset] = createSignal(false);
  const [reimportStage, setReimportStage] = createSignal<'fetching' | 'parsing' | null>(null);
  const [reimportError, setReimportError] = createSignal<string | null>(null);
  const [expandedNotes, setExpandedNotes] = createSignal<Set<string>>(new Set());

  function toggleNotes(id: string) {
    setExpandedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const [editing, setEditing] = createSignal(false);
  const [editValue, setEditValue] = createSignal('');
  let titleInputRef!: HTMLInputElement;

  const [notesDraft, setNotesDraft] = createSignal(recipe().notes ?? '');
  const [editingNotes, setEditingNotes] = createSignal(false);
  let notesInputRef!: HTMLTextAreaElement;

  const [addingTag, setAddingTag] = createSignal(false);
  const [tagDraft, setTagDraft] = createSignal('');
  let tagInputRef: HTMLInputElement | undefined;

  const allTags = createMemo(() => {
    const tags = new Set<string>();
    for (const r of recipes) {
      for (const tag of r.content.tags ?? []) tags.add(tag);
    }
    return [...tags].sort((a, b) => a.localeCompare(b));
  });

  function setRating(rating: RecipeRating | undefined) {
    updateRecipeAnnotation(recipe().id, (r) => {
      if (rating === undefined) delete r.rating;
      else r.rating = rating;
    });
  }

  function updateTags(mutate: (tags: string[]) => string[]) {
    updateRecipeAnnotation(recipe().id, (r) => {
      const next = mutate([...(r.content.tags ?? [])]);
      if (next.length > 0) r.content.tags = next;
      else delete r.content.tags;
    });
  }

  function startAddTag() {
    setTagDraft('');
    setAddingTag(true);
    queueMicrotask(() => tagInputRef?.focus());
  }

  function commitTag() {
    const tag = normalizeTag(tagDraft());
    setAddingTag(false);
    setTagDraft('');
    if (!tag) return;
    updateTags((tags) => (tags.includes(tag) ? tags : [...tags, tag]));
  }

  function cancelAddTag() {
    setAddingTag(false);
    setTagDraft('');
  }

  function removeTag(tag: string) {
    updateTags((tags) => tags.filter((t) => t !== tag));
  }

  function startNotesEdit() {
    setNotesDraft(recipe().notes ?? '');
    setEditingNotes(true);
    queueMicrotask(() => {
      if (!notesInputRef) return;
      notesInputRef.focus();
      const end = notesInputRef.value.length;
      notesInputRef.setSelectionRange(end, end);
    });
  }

  function commitNotes() {
    const trimmed = notesDraft().trim();
    const next = trimmed || undefined;
    setNotesDraft(trimmed);
    setEditingNotes(false);
    if (next === recipe().notes) return;
    updateRecipeAnnotation(recipe().id, (r) => {
      if (next === undefined) delete r.notes;
      else r.notes = next;
    });
  }

  function cancelNotes() {
    setNotesDraft(recipe().notes ?? '');
    setEditingNotes(false);
  }

  function startEdit() {
    setEditValue(recipe().content.title);
    setEditing(true);
    queueMicrotask(() => titleInputRef?.select());
  }

  function commitEdit() {
    const newTitle = editValue().trim();
    if (newTitle && newTitle !== recipe().content.title) {
      updateRecipe(recipe().id, (r) => { r.content.title = newTitle; });
    }
    setEditing(false);
  }

  function cancelEdit() {
    setEditing(false);
  }

  function handleTitleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit();
    } else if (e.key === 'Escape') {
      cancelEdit();
    }
  }

  const progress = createMemo(() => getProgress(props.recipeId));
  const servings = () => progress()?.currentServings ?? recipe().content.originalServings;
  const servingsMax = createMemo(() => {
    const content = recipe().content;
    if (content.servingsMax == null) return undefined;
    return scaleServingsMax(content.servingsMax, content.originalServings, servings());
  });

  const equipment = () => recipe().content.equipment;
  const handsOnTime = () => totalHandsOnTime(recipe().content);
  const isPending = () => recipe().needsParsing === true;

  const hasProgress = createMemo(() => {
    const p = progress();
    if (!p) return false;
    return (
      p.currentServings !== recipe().content.originalServings ||
      p.checkedShoppingItems.length > 0 ||
      p.checkedSteps.length > 0 ||
      p.checkedIngredients.length > 0 ||
      p.currentCookingSection !== 0 ||
      Object.keys(p.ingredientUnitModes).length > 0 ||
      p.chatMessages.length > 0
    );
  });

  function setServings(n: number) {
    updateProgress(recipe().id, (p) => { p.currentServings = n; });
  }

  function handleDelete() {
    setShowMenu(false);
    setShowDelete(true);
  }

  async function handleReimport(request: ImportRequest) {
    setShowMenu(false);
    setReimportError(null);
    setReimportStage(request.type === 'url' ? 'fetching' : 'parsing');
    try {
      const previous = recipe();
      const wasPending = previous.needsParsing === true;
      const previousTitle = previous.content.title;
      const previousHeaderImage = previous.content.headerImage;
      const previousTags = [...(previous.content.tags ?? [])];
      const imported = await runImport(request, settings(), setReimportStage);
      updateRecipe(recipe().id, (r) => {
        reconcile(imported.content, (item: { key?: string; id?: string }) => item.key ?? item.id)(
          r.content,
        );
        if (wasPending) {
          r.content.title = previousTitle;
          if (!r.content.headerImage && previousHeaderImage) {
            r.content.headerImage = previousHeaderImage;
          }
          const mergedTags = normalizeTags([
            ...previousTags,
            ...(r.content.tags ?? []),
          ]);
          if (mergedTags) r.content.tags = mergedTags;
          else delete r.content.tags;
        }
        if (imported.sourceUrl) r.sourceUrl = imported.sourceUrl;
        r.rawText = imported.rawText;
        delete r.needsParsing;
      });
    } catch (err) {
      console.error('Recipe re-import failed:', err);
      setReimportError(err instanceof Error ? err.message : 'Failed to re-import recipe');
    } finally {
      setReimportStage(null);
    }
  }

  function handleLoadPendingRecipe() {
    const rawText = recipe().rawText?.trim();
    if (!rawText) {
      setReimportError('This recipe has no text to load.');
      return;
    }
    void handleReimport({ type: 'paste', content: rawText });
  }

  function handleReimportUrl() {
    const url = recipe().sourceUrl;
    if (!url) return;
    void handleReimport({ type: 'url', url });
  }

  function handleReimportRawText() {
    const rawText = recipe().rawText;
    if (!rawText?.trim()) return;
    void handleReimport({ type: 'paste', content: rawText });
  }

  const grouped = createMemo(() =>
    groupIngredients(recipe().content.ingredients, servings(), recipe().content.originalServings),
  );
  const allKeys = () => recipe().content.ingredients.map((i) => i.key);
  const checked = () => new Set(progress()?.checkedShoppingItems ?? []);
  const checkedCount = () => progress()?.checkedShoppingItems.length ?? 0;
  const totalCount = () => allKeys().length;

  function toggleItem(key: string) {
    updateProgress(recipe().id, (p) => {
      const idx = p.checkedShoppingItems.indexOf(key);
      if (idx === -1) p.checkedShoppingItems.push(key);
      else p.checkedShoppingItems.splice(idx, 1);
    });
  }

  function toggleCategory(ingredients: GroupedIngredient[]) {
    const allChecked = ingredients.every((g) => g.keys.every((key) => checked().has(key)));
    const include = !allChecked;
    updateProgress(recipe().id, (p) => {
      for (const ing of ingredients) {
        for (const key of ing.keys) {
          const idx = p.checkedShoppingItems.indexOf(key);
          if (include && idx === -1) p.checkedShoppingItems.push(key);
          else if (!include && idx !== -1) p.checkedShoppingItems.splice(idx, 1);
        }
      }
    });
  }

  const cats = createMemo(() => {
    const g = grouped();
    const map = new Map<string, GroupedIngredient[]>();
    const other: GroupedIngredient[] = [];
    for (const item of g) {
      if (item.category) {
        const existing = map.get(item.category);
        if (existing) {
          existing.push(item);
        } else {
          map.set(item.category, [item]);
        }
      } else {
        other.push(item);
      }
    }
    const sorted = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const result: { category: string; items: GroupedIngredient[] }[] = [];
    for (const [cat, items] of sorted) {
      result.push({ category: cat, items });
    }
    if (other.length > 0) result.push({ category: 'Other', items: other });
    return result;
  });

  const { setExtras, setCookMode } = useAiChatBottomBar();

  const extras = (
    <>
      <Show when={hasProgress()}>
        <button class={styles.btnReset} type="button" onClick={() => setShowReset(true)}>
          Reset
        </button>
      </Show>
      <button
        class={styles.btn}
        type="button"
        onClick={() => navigate(paths.cook(recipe().id))}
      >
        <span>Start cooking</span>
        <span class={styles.startArrow} aria-hidden="true">→</span>
      </button>
    </>
  );

  onSettled(() => {
    setCookMode(false);
    setExtras(extras);
  });

  return (
    <div class={styles.page}>
      <div class={styles.topBar}>
        <button
          class={styles.back}
          type="button"
          onClick={() => navigate(paths.home())}
          aria-label="Back to recipes"
        >
          <span class={styles.backArrow} aria-hidden="true">←</span>
          Recipes
        </button>
        <span class={styles.wordmark}>Recipeet</span>
        <button
          class={styles.menuBtn}
          type="button"
          onClick={() => setShowMenu(true)}
          aria-label="Recipe options"
        >
          ···
        </button>
      </div>

      <main class={styles.main}>
        <Show when={recipe().content.headerImage}>
          {(url) => (
            <img
              class={styles.headerImage}
              src={url()}
              alt={recipe().content.title}
              loading="lazy"
            />
          )}
        </Show>
        <header class={styles.hero}>
          {editing() ? (
            <input
              ref={(el) => { titleInputRef = el; }}
              class={styles.titleInput}
              type="text"
              value={editValue()}
              onInput={(e) => setEditValue(e.currentTarget.value)}
              onBlur={commitEdit}
              onKeyDown={handleTitleKeyDown}
            />
          ) : (
            <h1 class={styles.title}>{recipe().content.title}</h1>
          )}
          <Show when={recipe().sourceUrl}>
            {(url) => (
              <a class={styles.source} href={url()} target="_blank" rel="noopener noreferrer">
                {url()}
              </a>
            )}
          </Show>

          <div class={styles.metaStrip}>
            <div class={styles.metaItem}>
              <span class={styles.metaLabel}>Hands-on</span>
              <span class={[styles.metaValue, styles.metaAccent]}>
                {handsOnTime() > 0 ? formatMinutes(handsOnTime()) : '—'}
              </span>
            </div>
            <div class={styles.metaItem}>
              <span class={styles.metaLabel}>Added</span>
              <span class={styles.metaValue}>{formatRecipeDate(recipe().createdAt)}</span>
            </div>
          </div>
        </header>

        <div class={styles.personal}>
          <div class={styles.ratingRow}>
            <span class={styles.metaLabel}>Rating</span>
            <StarRating value={recipe().rating} onChange={setRating} />
          </div>
          <div class={styles.tagRow}>
            <span class={styles.metaLabel}>Tags</span>
            <div class={styles.tagList}>
              <For each={recipe().content.tags ?? []}>
                {(tag) => (
                  <span class={styles.tagChip}>
                    <span>{tag}</span>
                    <button
                      type="button"
                      class={styles.tagRemove}
                      onClick={() => removeTag(tag)}
                      aria-label={`Remove tag ${tag}`}
                    >
                      <svg viewBox="0 0 10 10" aria-hidden="true">
                        <path
                          d="M2 2l6 6M8 2L2 8"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.4"
                          stroke-linecap="round"
                        />
                      </svg>
                    </button>
                  </span>
                )}
              </For>
              <Show
                when={addingTag()}
                fallback={
                  <button type="button" class={styles.tagAdd} onClick={startAddTag}>
                    + Add tag
                  </button>
                }
              >
                <input
                  ref={(el) => { tagInputRef = el; }}
                  class={styles.tagInput}
                  type="text"
                  list="recipe-tag-suggestions"
                  placeholder="e.g. dessert"
                  aria-label="New tag"
                  value={tagDraft()}
                  onInput={(e) => setTagDraft(e.currentTarget.value)}
                  onBlur={commitTag}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitTag();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelAddTag();
                    }
                  }}
                />
              </Show>
              <datalist id="recipe-tag-suggestions">
                <For each={allTags()}>
                  {(tag) => <option value={tag} />}
                </For>
              </datalist>
            </div>
          </div>
          <Show
            when={editingNotes() || recipe().notes}
            fallback={
              <button type="button" class={styles.notesAdd} onClick={startNotesEdit}>
                Add notes
              </button>
            }
          >
            <Show
              when={editingNotes()}
              fallback={
                <div class={styles.notesRow}>
                  <span class={styles.metaLabel}>Notes</span>
                  <button
                    type="button"
                    class={styles.notesText}
                    onClick={startNotesEdit}
                    title="Edit notes"
                  >
                    {recipe().notes}
                  </button>
                </div>
              }
            >
              <div class={styles.notesEdit}>
                <label class={styles.metaLabel} for="recipe-user-notes">
                  Notes
                </label>
                <textarea
                  ref={(el) => { notesInputRef = el; }}
                  id="recipe-user-notes"
                  class={styles.notesInput}
                  rows={3}
                  placeholder="What worked, what you'd change next time…"
                  value={notesDraft()}
                  onInput={(e) => setNotesDraft(e.currentTarget.value)}
                  onBlur={commitNotes}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelNotes();
                    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              </div>
            </Show>
          </Show>
        </div>

        <Show when={isPending()}>
          <section class={styles.section} aria-labelledby="load-recipe-title">
            <div class={styles.sectionHead}>
              <h2 id="load-recipe-title" class={styles.sectionTitle}>Not loaded yet</h2>
            </div>
            <div class={styles.pendingCard}>
              <p class={styles.pendingText}>
                This recipe was imported from Paprika with its original text. Load it to extract
                ingredients, steps, and timings.
              </p>
              <button
                type="button"
                class={styles.loadRecipeBtn}
                onClick={handleLoadPendingRecipe}
                disabled={reimportStage() !== null}
              >
                {reimportStage() !== null ? 'Loading…' : 'Load Recipe'}
              </button>
              <Show when={recipe().rawText?.trim()}>
                {(raw) => <pre class={styles.rawText}>{raw()}</pre>}
              </Show>
            </div>
          </section>
        </Show>

        <Show when={!isPending()}>
          <Show when={recipe().content.videoUrl}>
            {(url) => (
              <div class={styles.videoWrap}>
                <VideoEmbed url={url()} />
              </div>
            )}
          </Show>

          <ServingsScaler
            value={servings()}
            max={servingsMax()}
            note={recipe().content.servingsNote}
            onChange={setServings}
          />

        <section class={styles.section} aria-labelledby="ingredients-title">
          <div class={[styles.sectionHead, styles.sectionHeadIngredients]}>
            <h2 id="ingredients-title" class={styles.sectionTitle}>Ingredients</h2>
            <span class={styles.sectionCount}>
              {String(recipe().content.ingredients.length).padStart(2, '0')} items
            </span>
          </div>

          <div class={styles.ingToolbar}>
            <div
              class={styles.bar}
              role="progressbar"
              aria-label="Ingredients checked"
              aria-valuemin="0"
              aria-valuemax={totalCount()}
              aria-valuenow={checkedCount()}
            >
              <div
                class={styles.barFill}
                style={{ width: `${totalCount() > 0 ? (checkedCount() / totalCount()) * 100 : 0}%` }}
              />
            </div>
            <span class={styles.progressLabel}>
              {checkedCount()} / {totalCount()} checked
            </span>
          </div>

          {cats().map((cat) => {
            const allChecked = cat.items.every((item) =>
              item.keys.every((key) => checked().has(key)),
            );
            return (
              <div class={styles.category}>
                <button
                  class={styles.catHeader}
                  type="button"
                  onClick={() => toggleCategory(cat.items)}
                  aria-pressed={allChecked ? 'true' : 'false'}
                >
                  <span class={[styles.checkBtn, { [styles.checked]: allChecked }]}>
                    {allChecked ? '✓' : ''}
                  </span>
                  <span class={styles.catTitle}>{cat.category}</span>
                </button>
                <ul class={styles.ingredientList}>
                  {cat.items.map((item) => {
                    const itemChecked = item.keys.every((key) => checked().has(key));
                    const firstKey = item.keys[0];
                    const hasQty = item.quantity != null;
                    const qty = () => hasQty ? toQuantity(item.quantity, item.unit) : undefined;
                    const modeIdx = () => progress()?.ingredientUnitModes[firstKey] ?? 0;
                    const toggled = () =>
                      getToggledDisplay(qty(), item.unit, modeIdx(), item.name);
                    const hasToggle = () => toggled().totalModes > 1;
                    return (
                      <li
                        class={[styles.ingredient, { [styles.ingDone]: itemChecked }]}
                      >
                        <button
                          class={[styles.checkBtn, { [styles.checked]: itemChecked }]}
                          type="button"
                          onClick={() => {
                            for (const key of item.keys) toggleItem(key);
                          }}
                          aria-label={item.name}
                        >
                          {itemChecked ? '✓' : ''}
                        </button>
                        <button
                          class={styles.ingName}
                          type="button"
                          onClick={() => {
                            for (const key of item.keys) toggleItem(key);
                          }}
                        >
                          {item.name}
                          {item.notes && item.notes.length < 50 && (
                            <span class={styles.ingNotes}>{item.notes}</span>
                          )}
                          {item.notes && item.notes.length >= 50 && (
                            <span
                              class={
                                expandedNotes().has(firstKey)
                                  ? styles.ingNotes
                                  : styles.ingNotesToggle
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleNotes(firstKey);
                              }}
                            >
                              {expandedNotes().has(firstKey)
                                ? item.notes
                                : 'notes'}
                            </span>
                          )}
                          {item.parts.length > 1 && (
                            <span class={styles.ingParts}>
                              ({item.parts
                                .map((part) => {
                                  const partQty = toQuantity(part, item.unit);
                                  const d = getToggledDisplay(
                                    partQty,
                                    item.unit,
                                    modeIdx(),
                                    item.name,
                                  );
                                  return `${formatQuantity(d.display.quantity)}${d.display.unit}`;
                                })
                                .join('+')})
                            </span>
                          )}
                        </button>
                        <Show when={hasQty}>
                          <button
                            class={[styles.ingQty, { [styles.hasToggle]: hasToggle() }]}
                            type="button"
                            onClick={() => {
                              if (hasToggle()) {
                                updateProgress(recipe().id, (p) => {
                                  p.ingredientUnitModes[firstKey] = modeIdx() + 1;
                                });
                              }
                            }}
                            aria-label="Toggle unit"
                            disabled={!hasToggle()}
                          >
                            {item.parts.length > 1 && (
                              <span class={styles.qtyStar}>*</span>
                            )}
                            <span class={styles.unitText}>
                              {formatQuantity(toggled().display.quantity)}{' '}
                              {toggled().display.unit}
                            </span>
                          </button>
                        </Show>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>

        <Show when={equipment()}>
          {(eq) => {
            const items = createMemo(eq);
            return (
              <section class={styles.section}>
                <div class={styles.sectionHead}>
                  <h2 class={styles.sectionTitle}>Equipment</h2>
                  <span class={styles.sectionCount}>
                    {String(items().length).padStart(2, '0')} items
                  </span>
                </div>
                <ul class={styles.equipmentList}>
                  {items().map((item) => (
                    <li class={styles.equipmentItem}>
                      <span class={styles.equipmentName}>
                        {item.name}
                        {item.quantity && item.quantity > 1 && (
                          <span class={styles.equipmentSize}> ×{item.quantity}</span>
                        )}
                        {item.notes && (
                          <span class={styles.equipmentNotes}> — {item.notes}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          }}
        </Show>

          <Show when={recipe().content.leftovers}>
            {(text) => (
              <section class={styles.section}>
                <div class={styles.sectionHead}>
                  <h2 class={styles.sectionTitle}>Leftovers</h2>
                </div>
                <p class={styles.leftovers}>{text()}</p>
              </section>
            )}
          </Show>
        </Show>
      </main>

      {showMenu() && (
        <RecipeMenu
          onEdit={() => {
            setShowMenu(false);
            navigate(paths.edit(recipe().id));
          }}
          onRename={() => {
            setShowMenu(false);
            startEdit();
          }}
          onReimportUrl={recipe().sourceUrl ? handleReimportUrl : undefined}
          onReimportRawText={recipe().rawText?.trim() ? handleReimportRawText : undefined}
          onDelete={handleDelete}
          onClose={() => setShowMenu(false)}
        />
      )}

      <Show when={reimportStage()}>
        {(stage) => (
          <div class={styles.importOverlay} role="alertdialog" aria-busy="true" aria-live="polite">
            <div class={styles.importDialog}>
              <p class={styles.importMessage}>
                {stage() === 'fetching'
                  ? 'Fetching recipe from URL…'
                  : isPending()
                    ? 'Loading recipe…'
                    : 'Re-importing recipe…'}
              </p>
            </div>
          </div>
        )}
      </Show>

      {reimportError() != null && (
        <div class={styles.importOverlay} onClick={() => setReimportError(null)}>
          <div class={styles.importDialog} onClick={(e) => e.stopPropagation()}>
            <p class={styles.importError}>{reimportError()}</p>
            <button
              class={styles.importDismiss}
              type="button"
              onClick={() => setReimportError(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {showDelete() && (
        <ConfirmDialog
          message="Delete this recipe?"
          onConfirm={() => {
            setShowDelete(false);
            removeRecipe(recipe().id);
            navigate(paths.home());
          }}
          onCancel={() => setShowDelete(false)}
        />
      )}

      {showReset() && (
        <ConfirmDialog
          message="Reset all progress for this recipe?"
          confirmLabel="Reset"
          onConfirm={() => {
            setShowReset(false);
            updateProgress(recipe().id, (p) => {
              p.currentServings = recipe().content.originalServings;
              p.checkedShoppingItems.length = 0;
              p.checkedSteps.length = 0;
              p.checkedIngredients.length = 0;
              p.currentCookingSection = 0;
              p.ingredientUnitModes = {};
              p.chatMessages.length = 0;
              p.lastSentProgressSnapshot = null;
            });
          }}
          onCancel={() => setShowReset(false)}
        />
      )}
    </div>
  );
}

function groupIngredients(
  ingredients: Ingredient[],
  targetServings: number,
  originalServings: number,
): GroupedIngredient[] {
  const map = new Map<string, GroupedIngredient>();
  for (const ing of ingredients) {
    const key = `${ing.name.toLowerCase().trim()}|${ing.unit.toLowerCase().trim()}`;
    const scaled = scaleQuantity(
      ing.quantity,
      originalServings,
      targetServings,
    );
    const existing = map.get(key);
    if (existing) {
      if (existing.quantity != null && scaled != null) {
        existing.quantity += scaled;
      } else {
        existing.quantity = existing.quantity ?? scaled;
      }
      if (scaled != null) existing.parts.push(scaled);
      existing.keys.push(ing.key);
    } else {
      map.set(key, {
        name: ing.name,
        unit: ing.unit,
        quantity: scaled,
        keys: [ing.key],
        parts: scaled != null ? [scaled] : [],
        notes: ing.notes,
        category: ing.category,
      });
    }
  }
  return [...map.values()];
}
