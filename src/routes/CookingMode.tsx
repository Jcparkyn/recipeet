import { createMemo, createSignal, onSettled, Show, For } from 'solid-js';
import { useParams, useNavigate } from '@solidjs/router';
import { paths } from '@/lib/paths';
import { recipes, getProgress, updateProgress } from '@/lib/storage';
import { scaleQuantity, formatQuantity } from '@/lib/scaling';
import { getToggledDisplay, toQuantity } from '@/lib/conversions';
import { useAiChatBottomBar } from '@/components/RecipeShell';
import { useWakeLock } from '@/lib/wakeLock';
import styles from './CookingMode.module.css';

export default function CookingMode() {
  const params = useParams();
  const navigate = useNavigate();
  const recipeId = createMemo(() => params.id ?? '');
  const recipe = createMemo(() => recipes.find((r) => r.id === recipeId()));
  const progress = createMemo(() => getProgress(recipeId()));

  return (
    <Show
      when={recipe() && progress() && !recipe()?.needsParsing}
      fallback={
        <div class={styles.page}>
          <Show
            when={recipe()?.needsParsing}
            fallback={
              <>
                <p>Recipe not found</p>
                <button onClick={() => navigate(paths.home())}>Go back</button>
              </>
            }
          >
            <p>This recipe hasn't been loaded yet.</p>
            <button onClick={() => navigate(paths.recipe(recipeId()))}>Go to recipe</button>
          </Show>
        </div>
      }
    >
      <CookingModeContent recipeId={recipeId()} />
    </Show>
  );
}

function CookingModeContent(props: { recipeId: string }) {
  const navigate = useNavigate();
  useWakeLock();

  const recipe = createMemo(() => {
    const r = recipes.find((item) => item.id === props.recipeId);
    if (!r) throw new Error('Recipe not found');
    return r;
  });
  const progress = createMemo(() => {
    const p = getProgress(props.recipeId);
    if (!p) throw new Error('Progress not found');
    return p;
  });

  const sections = createMemo(() => recipe()?.content.sections ?? []);
  const currentIdx = createMemo(() => progress()?.currentCookingSection ?? 0);
  const currentSection = createMemo(() => sections()[currentIdx()]);
  const currentImages = createMemo(() => currentSection()?.images?.filter(Boolean) ?? []);
  const checkedSteps = createMemo(() => new Set(progress()?.checkedSteps));
  const checkedIngredients = createMemo(() => new Set(progress()?.checkedIngredients));

  const sectionChecked = createMemo(() => {
    const section = currentSection();
    if (!section) return false;
    return section.steps.length > 0 && section.steps.every((step) => checkedSteps().has(step.id));
  });

  const isLastSection = createMemo(() => currentIdx() >= sections().length - 1);
  const isFirstSection = createMemo(() => currentIdx() <= 0);
  const handsOnTimes = createMemo(() => {
    const allSections = sections();
    const checkSteps = checkedSteps();
    const idx = currentIdx();
    let completedTime = 0;
    let totalTime = 0;
    for (let i = 0; i < allSections.length; i++) {
      for (const step of allSections[i].steps) {
        const time = step.handsOnTime ?? 0;
        totalTime += time;
        if (i < idx || (i === idx && checkSteps.has(step.id))) {
          completedTime += time;
        }
      }
    }
    const percent = totalTime === 0
      ? ((idx + 1) / allSections.length) * 100
      : (completedTime / totalTime) * 100;
    return { completedTime, totalTime, percent };
  });

  const [completed, setCompleted] = createSignal(false);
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

  const ingredientLookup = createMemo(() => {
    const map = new Map<string, string>();
    for (const ing of recipe()?.content.ingredients ?? []) {
      map.set(ing.key, ing.name);
    }
    return map;
  });

  const targetServings = createMemo(() => progress()?.currentServings ?? 1);
  const originalServings = createMemo(() => recipe()?.content.originalServings ?? 1);

  function toggleIngredient(ingredientKey: string) {
    updateProgress(props.recipeId, (pp) => {
      const idx = pp.checkedIngredients.indexOf(ingredientKey);
      if (idx === -1) pp.checkedIngredients.push(ingredientKey);
      else pp.checkedIngredients.splice(idx, 1);
    });
  }

  function toggleStep(stepId: string) {
    updateProgress(props.recipeId, (pp) => {
      const idx = pp.checkedSteps.indexOf(stepId);
      if (idx === -1) pp.checkedSteps.push(stepId);
      else pp.checkedSteps.splice(idx, 1);
    });
  }

  function toggleSection() {
    const section = currentSection();
    if (!section) return;
    const checking = !sectionChecked();
    updateProgress(props.recipeId, (pp) => {
      for (const step of section.steps) {
        const idx = pp.checkedSteps.indexOf(step.id);
        if (checking && idx === -1) pp.checkedSteps.push(step.id);
        else if (!checking && idx !== -1) pp.checkedSteps.splice(idx, 1);
      }
    });
  }

  function goTo(idx: number) {
    const r = recipe();
    if (r && idx >= 0 && idx < r.content.sections.length) {
      updateProgress(r.id, (pp) => { pp.currentCookingSection = idx; });
    }
  }

  function next() {
    if (isLastSection()) {
      setCompleted(true);
    } else {
      goTo(currentIdx() + 1);
    }
  }

  function prev() {
    goTo(currentIdx() - 1);
  }

  const { setExtras, setCookMode } = useAiChatBottomBar();

  const navBar = (
    <div class={styles.navBar}>
      <button
        class={[styles.navBtn, { [styles.disabled]: isFirstSection() }]}
        onClick={prev}
        disabled={isFirstSection()}
      >
        ❮
      </button>
      <div class={styles.dots}>
        <For each={sections()}>
          {(_, i) => (
            <button
              class={[styles.dot, { [styles.active]: i() === currentIdx() }]}
              onClick={() => goTo(i())}
              aria-label={`Go to section ${i() + 1}`}
            />
          )}
        </For>
      </div>
      <button
        class={[styles.navBtn, { [styles.primary]: isLastSection() }]}
        onClick={next}
      >
        {isLastSection() ? '✓' : '❯'}
      </button>
    </div>
  );

  onSettled(() => {
    setCookMode(true);
    setExtras(navBar);
  });

  return (
    <Show when={!completed()} fallback={
      <div class={styles.donePage}>
        <div class={styles.doneContent}>
          <h1>Done!</h1>
          <p>You finished cooking {recipe().content.title}</p>
          <button
            class={styles.doneBtn}
            onClick={() => navigate(paths.recipe(recipe().id))}
          >
            Back to recipe
          </button>
        </div>
      </div>
    }>
      <div class={styles.page}>
        <header class={styles.header}>
          <button class={styles.back} onClick={() => navigate(paths.recipe(recipe().id))} aria-label="Back">
            ←
          </button>
          <div class={styles.headerCenter}>
            <span class={styles.sectionCount}>
              Section {currentIdx() + 1} of {sections().length}
            </span>
            <div class={styles.progressRow}>
              <span class={styles.progressLabel}>{handsOnTimes().completedTime}m</span>
              <div class={styles.progressBar}>
                <div
                  class={styles.progressFill}
                  style={{ width: `${handsOnTimes().percent}%` }}
                />
              </div>
              <span class={styles.progressLabel}>{handsOnTimes().totalTime - handsOnTimes().completedTime}m</span>
            </div>
          </div>
          <div class={styles.spacer} />
        </header>

        <main class={styles.main}>
          <div>
            <div class={styles.sectionHeader} onClick={toggleSection}>
              <button
                class={[styles.stepCheck, { [styles.checked]: sectionChecked() }]}
                aria-label={sectionChecked() ? 'Uncheck section' : 'Check section'}
              >
                {sectionChecked() ? '✓' : ''}
              </button>
              <h2 class={styles.sectionTitle}>{currentSection()?.title ?? ''}</h2>
            </div>

            <ul class={styles.steps}>
              <For each={currentSection()?.steps ?? []}>
                {(step) => {
                  const checked = () => checkedSteps().has(step.id);
                  const hasTimes = () => (step.handsOnTime ?? 0) > 0 || (step.waitTime ?? 0) > 0;
                  return (
                    <li class={styles.step}>
                      <button
                        class={[styles.stepCheck, { [styles.checked]: checked() }]}
                        onClick={() => toggleStep(step.id)}
                        aria-label={checked() ? 'Uncheck' : 'Check'}
                      >
                        {checked() ? '✓' : ''}
                      </button>
                      <span
                        class={[styles.stepInstruction, { [styles.done]: checked() }]}
                      >
                        <Show when={step.label}>
                          <strong class={styles.stepLabel}>{step.label}: </strong>
                        </Show>
                        <Show
                          when={step.segments}
                          fallback={step.instruction}
                        >
                           <For each={step.segments}>
                             {(seg) => {
                              const isText = createMemo(() => seg.type === 'text');
                              const text = createMemo(() => seg.type === 'text' ? seg.text : '');
                              const modeKey = createMemo(() => seg.type === 'ingredient' ? seg.ingredientKey : '');
                              const ingName = createMemo(() =>
                                seg.type === 'ingredient' ? ingredientLookup().get(seg.ingredientKey) ?? '' : '',
                              );
                              const segUnit = createMemo(() => seg.type === 'ingredient' ? seg.unit : '');
                              const scaledQty = createMemo(() => {
                                const qty = seg.type === 'ingredient' ? seg.quantity : undefined;
                                return scaleQuantity(qty, originalServings(), targetServings());
                              });
                              const hasQty = createMemo(() => scaledQty() != null);
                              const segQty = createMemo(() =>
                                hasQty() ? toQuantity(scaledQty(), segUnit()) : undefined,
                              );
                              const isChecked = createMemo(() => checkedIngredients().has(modeKey()));
                              const modeIdx = createMemo(() => progress()?.ingredientUnitModes[modeKey()] ?? 0);
                              const toggled = createMemo(() =>
                                getToggledDisplay(segQty(), segUnit(), modeIdx(), ingName()),
                              );
                              const hasToggle = createMemo(() => toggled().totalModes > 1);
                              return (
                                <Show when={!isText()} fallback={text()}>
                                  <>
                                    <Show when={hasQty()}>
                                      <button
                                        class={[styles.unitToggle, { [styles.hasToggle]: hasToggle() }]}
                                        onClick={() => {
                                          if (hasToggle()) {
                                            updateProgress(recipe().id, (pp) => {
                                              pp.ingredientUnitModes[modeKey()] = modeIdx() + 1;
                                            });
                                          }
                                        }}
                                        aria-label="Toggle unit"
                                        disabled={!hasToggle()}
                                      >
                                        <span class={styles.unitText}>
                                          {formatQuantity(toggled().display.quantity)} {toggled().display.unit}
                                        </span>
                                      </button>
                                    </Show>
                                    {' '}
                                    <span
                                      class={[styles.ingredientLink, { [styles.checked]: isChecked() }]}
                                       onClick={() => toggleIngredient(modeKey())}
                                    >
                                      {ingName()}
                                    </span>
                                  </>
                                </Show>
                              );
                            }}
                          </For>
                        </Show>
                        {hasTimes() && (
                          <>{(step.handsOnTime ?? 0) > 0 && <span class={styles.timeHands}>Hands-on: {step.handsOnTime}m</span>}{(step.waitTime ?? 0) > 0 && <span class={styles.timeWait}>Wait: {step.waitTime}m</span>}</>
                        )}
                        {step.notes && step.notes.length < 50 && (
                          <span class={styles.stepNotes}>{step.notes}</span>
                        )}
                        {step.notes && step.notes.length >= 50 && (
                          <span
                            class={
                              expandedNotes().has(step.id)
                                ? styles.stepNotes
                                : styles.stepNotesToggle
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleNotes(step.id);
                            }}
                          >
                            {expandedNotes().has(step.id)
                              ? step.notes
                              : 'notes'}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                }}
              </For>
            </ul>

            <Show when={currentImages().length > 0}>
              <div class={styles.sectionImages}>
                {currentImages().map((url) => (
                  <img class={styles.sectionImage} src={url} alt="" loading="lazy" />
                ))}
              </div>
            </Show>
          </div>
        </main>
      </div>
    </Show>
  );
}
