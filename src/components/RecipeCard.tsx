import type { Recipe } from '@/lib/types';
import { formatMinutes, totalHandsOnTime } from '@/lib/time';
import styles from './RecipeCard.module.css';

interface Props {
  recipe: Recipe;
  onClick: () => void;
}

export default function RecipeCard(props: Props) {
  const date = () => new Date(props.recipe.createdAt).toLocaleDateString();
  const handsOnTime = () => totalHandsOnTime(props.recipe.content);

  return (
    <div class={styles.card} onClick={props.onClick}>
      <div class={styles.body}>
        <h3 class={styles.title}>{props.recipe.content.title}</h3>
        <span class={styles.meta}>
          {props.recipe.content.originalServings} servings
          {handsOnTime() > 0 && <> &middot; {formatMinutes(handsOnTime())}</>} &middot;{' '}
          {date()}
        </span>
      </div>
    </div>
  );
}
