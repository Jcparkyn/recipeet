import { createMemo } from 'solid-js';
import styles from './VideoEmbed.module.css';

const DIRECT_VIDEO = /\.(mp4|webm|ogg|mov|m4v|ogv)(\?.*)?$/i;

export function getYoutubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      return u.pathname.split('/').find(Boolean) || null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const id = u.searchParams.get('v');
      if (id) return id;
      const segments = u.pathname.split('/').filter(Boolean);
      if (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') {
        return segments[1] || null;
      }
    }
  } catch {
    // not a URL, fall through
  }
  return null;
}

export default function VideoEmbed(props: { url: string }) {
  const youtubeId = createMemo(() => getYoutubeId(props.url));
  const isDirectVideo = createMemo(() => DIRECT_VIDEO.test(props.url));

  return (
    <>
      {youtubeId() ? (
        <div class={styles.video}>
          <iframe
            class={styles.iframe}
            src={`https://www.youtube.com/embed/${youtubeId()}?rel=0&modestbranding=1&playsinline=1&showinfo=0&iv_load_policy=3`}
            title="Recipe video"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
          />
        </div>
      ) : isDirectVideo() ? (
        <div class={styles.video}>
          <video class={styles.iframe} src={props.url} controls />
        </div>
      ) : null}
    </>
  );
}
