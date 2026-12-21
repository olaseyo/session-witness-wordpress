import { useEffect, useRef } from 'react';
import { Replayer } from 'rrweb';
import type { eventWithTime } from 'rrweb';
import 'rrweb/dist/style.css';

interface PageSnapshotProps {
  /** An rrweb meta event followed by a full snapshot, as returned by /page-preview. */
  events: eventWithTime[];
  /**
   * Called once the snapshot is rebuilt, and again when the container is
   * resized, with the rebuilt document and the scale it is drawn at.
   */
  onRender?: (doc: Document, scale: number) => void;
}

/**
 * Renders a recorded page (masked by the SDK) as a static background, scaled
 * to the container's width. The Replayer rebuilds the DOM in a sandboxed
 * iframe without running the page's scripts.
 */
export default function PageSnapshot({ events, onRender }: PageSnapshotProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onRenderRef = useRef(onRender);
  onRenderRef.current = onRender;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || events.length < 2) return;

    const replayer = new Replayer(events, {
      root,
      mouseTail: false,
      showWarning: false,
      triggerFocus: false,
      skipInactive: true,
    });
    replayer.pause(0); // render the snapshot, don't play

    const meta = events.find((e) => e.type === 4) as { data?: { width?: number } } | undefined;
    const recordedWidth = meta?.data?.width || 1280;
    const fit = () => {
      const scale = root.clientWidth / recordedWidth;
      // rrweb-player's stylesheet (loaded app-wide for the replay page) sets
      // left/top: 50% on every .replayer-wrapper; pin this one to the corner
      // so the snapshot lines up with the heatmap points.
      replayer.wrapper.style.left = '0';
      replayer.wrapper.style.top = '0';
      replayer.wrapper.style.transformOrigin = 'top left';
      replayer.wrapper.style.transform = `scale(${scale})`;
      const doc = replayer.iframe.contentDocument;
      if (doc) onRenderRef.current?.(doc, scale);
    };
    fit();
    // The rebuild can finish after pause(0) returns; report once more.
    const settle = window.setTimeout(fit, 50);
    const observer = new ResizeObserver(fit);
    observer.observe(root);

    return () => {
      window.clearTimeout(settle);
      observer.disconnect();
      replayer.destroy();
      root.innerHTML = '';
    };
  }, [events]);

  return (
    <div
      ref={rootRef}
      className="absolute inset-0 overflow-hidden bg-white"
      style={{ pointerEvents: 'none' }}
      aria-hidden="true"
    />
  );
}
