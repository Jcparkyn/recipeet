import { createSignal, createContext, useContext, createMemo, Show, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useParams } from '@solidjs/router';
import { recipes } from '@/lib/storage';
import AiChat from './AiChat';
import styles from './RecipeShell.module.css';

const AiChatBottomBarContext = createContext<{
  setExtras: (el: JSX.Element | null) => void;
  setCookMode: (v: boolean) => void;
  isCookMode: Accessor<boolean>;
}>();

export function useAiChatBottomBar() {
  return useContext(AiChatBottomBarContext);
}

export default function RecipeShell(props: { children?: JSX.Element }) {
  const params = useParams();
  const recipeId = createMemo(() => params.id ?? '');
  const isPending = createMemo(
    () => recipes.find((recipe) => recipe.id === recipeId())?.needsParsing === true,
  );
  const [extras, setExtras] = createSignal<JSX.Element | null>(null);
  const [isCookMode, setCookMode] = createSignal(false);

  const ctx = { setExtras, setCookMode, isCookMode };

  return (
    <AiChatBottomBarContext value={ctx}>
      <div class={styles.shell}>
        <div class={styles.content}>
          {props.children}
        </div>
        <Show when={!isPending()}>
          <AiChat recipeId={recipeId()} isCookMode={isCookMode()}>
            {extras()}
          </AiChat>
        </Show>
      </div>
    </AiChatBottomBarContext>
  );
}
