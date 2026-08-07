import { onCleanup, onMount } from 'solid-js';

/**
 * Keeps the screen awake while the component is mounted by requesting a
 * Screen Wake Lock and re-acquiring it whenever the tab becomes visible
 * again (locks are released by the browser when the page is hidden).
 */
export function useWakeLock() {
  onMount(() => {
    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;

    async function acquire() {
      if (disposed || !('wakeLock' in navigator)) return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (disposed) {
          lock.release();
          return;
        }
        sentinel = lock;
        lock.addEventListener('release', () => {
          sentinel = null;
        });
      } catch {
        sentinel = null;
      }
    }

    async function release() {
      const lock = sentinel;
      sentinel = null;
      if (lock) {
        try {
          await lock.release();
        } catch {
          // already released
        }
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') acquire();
    }

    acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);

    onCleanup(() => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      release();
    });
  });
}
