import { Portal } from 'solid-js/web';
import styles from './RecipeMenu.module.css';

interface Props {
  onEdit: () => void;
  onRename: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function RecipeMenu(props: Props) {
  return (
    <Portal>
      <div class={styles.overlay} onClick={props.onClose}>
        <div class={styles.dialog} onClick={(e) => e.stopPropagation()}>
          <p class={styles.title}>Recipe Options</p>
          <button class={styles.option} onClick={props.onEdit}>
            Edit Recipe
          </button>
          <button class={styles.option} onClick={props.onRename}>
            Rename Recipe
          </button>
          <button class={styles.optionDanger} onClick={props.onDelete}>
            Delete Recipe
          </button>
          <button class={styles.cancel} onClick={props.onClose}>
            Cancel
          </button>
        </div>
      </div>
    </Portal>
  );
}
