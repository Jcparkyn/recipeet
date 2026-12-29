import { Errored, Loading } from 'solid-js';
import { Router } from './router';
import styles from './App.module.css';

function ErrorFallback(err: () => unknown, reset: () => void) {
  const error = err();
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div class={styles.error}>
      <p>{message || 'Something went wrong'}</p>
      <button class={styles.retryBtn} onClick={reset}>Try again</button>
    </div>
  );
}

export default function App() {
  return (
    <div class={styles.app}>
      <Errored fallback={ErrorFallback}>
        <Router>
          {(props) => (
            <Loading fallback={<p>Loading…</p>}>
              {props.children}
            </Loading>
          )}
        </Router>
      </Errored>
    </div>
  );
}
