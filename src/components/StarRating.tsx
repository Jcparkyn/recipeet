import { For, createSignal } from 'solid-js';
import type { RecipeRating } from '@/lib/types';
import styles from './StarRating.module.css';

const STARS: readonly RecipeRating[] = [1, 2, 3, 4, 5];

interface StarRatingProps {
  value?: RecipeRating;
  onChange?: (value: RecipeRating | undefined) => void;
  size?: 'sm' | 'md';
}

export default function StarRating(props: StarRatingProps) {
  const [hovered, setHovered] = createSignal<RecipeRating>();
  const interactive = () => props.onChange !== undefined;
  const filled = (star: RecipeRating) => star <= (hovered() ?? props.value ?? 0);

  return (
    <div
      class={[styles.rating, props.size === 'sm' ? styles.sm : styles.md]}
      role={interactive() ? 'group' : 'img'}
      aria-label={
        interactive()
          ? 'Your rating'
          : props.value
            ? `${props.value} out of 5 stars`
            : 'Not rated'
      }
      onMouseLeave={() => setHovered(undefined)}
    >
      <For each={STARS}>
        {(star) =>
          interactive() ? (
            <button
              type="button"
              class={[styles.star, styles.interactive, { [styles.filled]: filled(star) }]}
              aria-label={`${star} star${star === 1 ? '' : 's'}`}
              aria-pressed={props.value === star ? 'true' : 'false'}
              onMouseEnter={() => setHovered(star)}
              onClick={() => {
                setHovered(undefined);
                props.onChange?.(props.value === star ? undefined : star);
              }}
            >
              ★
            </button>
          ) : (
            <span class={[styles.star, { [styles.filled]: filled(star) }]} aria-hidden="true">
              ★
            </span>
          )
        }
      </For>
    </div>
  );
}
