import { useEffect, useRef } from 'react';

type Props = {
  reduced: boolean;
  source: string;
  artist: string;
  title: string;
  bpm: string;
  musicalKey: string;
  genre: string;
  file: string;
};

type CanvasProps = {
  reduced: boolean;
  seed?: number;
  bars?: number;
  className?: string;
};

function levelsFor(bars: number, seed: number): number[] {
  const values: number[] = [];
  for (let index = 0; index < bars; index += 1) {
    const hump = Math.sin(index * 0.17 + seed) * 0.35 + Math.sin(index * 0.05 + seed * 1.7) * 0.25;
    values.push(Math.min(1, Math.max(0.12, 0.45 + hump)));
  }
  return values;
}

function useAudioCanvas(reduced: boolean, bars: number, seed: number) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = ref.current;
    const context = node?.getContext('2d');
    if (!node || !context) return;

    const levels = levelsFor(bars, seed);
    let frame = 0;
    let visible = true;
    let width = 0;
    let height = 0;

    const fit = () => {
      const rect = node.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, Math.min(rect.height, 640));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      node.width = Math.floor(width * dpr);
      node.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height);
      const gap = width < 80 ? 1 : width < 640 ? 2 : 3;
      const barWidth = Math.max(1, (width - gap * (bars - 1)) / bars);
      const scan = reduced ? 0.42 : (time / 2800) % 1;
      for (let index = 0; index < bars; index += 1) {
        const drift = reduced ? 0 : Math.sin(time / 900 + index * 0.22 + seed) * 0.16;
        const level = Math.min(1, Math.max(0.08, levels[index] + drift));
        const barHeight = Math.max(3, level * height * 0.62);
        const x = index * (barWidth + gap);
        const near = Math.abs(index / bars - scan) < 0.04;
        context.shadowColor = near ? 'rgba(57, 120, 246, 0.95)' : 'transparent';
        context.shadowBlur = near ? 14 : 0;
        context.fillStyle = near ? '#3978f6' : 'rgba(142, 176, 255, 0.78)';
        const y = (height - barHeight) / 2;
        if (typeof context.roundRect === 'function') {
          context.beginPath();
          context.roundRect(x, y, barWidth, barHeight, barWidth / 2);
          context.fill();
        } else {
          context.fillRect(x, y, barWidth, barHeight);
        }
      }
      context.shadowBlur = 0;
      if (visible && !reduced) frame = window.requestAnimationFrame(draw);
    };

    const start = () => {
      window.cancelAnimationFrame(frame);
      if (!visible || document.hidden) return;
      frame = window.requestAnimationFrame(draw);
    };

    fit();
    start();

    const observed = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else window.cancelAnimationFrame(frame);
      },
      { threshold: 0.08 },
    );
    observed.observe(node);

    const resized = new ResizeObserver(() => {
      fit();
      if (reduced || !visible) draw(0);
    });
    resized.observe(node);

    const onHide = () => {
      if (document.hidden) window.cancelAnimationFrame(frame);
      else start();
    };
    document.addEventListener('visibilitychange', onHide);

    return () => {
      window.cancelAnimationFrame(frame);
      observed.disconnect();
      resized.disconnect();
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [bars, reduced, seed]);

  return ref;
}

/** Small decorative waveform in the same blue as the editor. */
export function AudioCanvas({ reduced, seed = 0, bars = 40, className }: CanvasProps) {
  const ref = useAudioCanvas(reduced, bars, seed);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

/** Signature trace: a scanned waveform with the file settling into tags. Canvas is decorative. */
export function LandingTrace({ reduced, source, artist, title, bpm, musicalKey, genre, file }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useAudioCanvas(reduced, 112, 0.4);

  useEffect(() => {
    const box = host.current;
    if (!box || reduced) return;
    const fine = window.matchMedia('(pointer: fine)').matches;
    if (!fine) return;
    const move = (event: PointerEvent) => {
      const rect = box.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      box.style.setProperty('--shift-x', x.toFixed(3));
      box.style.setProperty('--shift-y', y.toFixed(3));
    };
    const leave = () => {
      box.style.setProperty('--shift-x', '0');
      box.style.setProperty('--shift-y', '0');
    };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerleave', leave);
    return () => {
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerleave', leave);
    };
  }, [reduced]);

  return (
    <div className="stage" ref={host}>
      <canvas ref={canvas} aria-hidden="true" />
      <svg className="flows" viewBox="0 0 640 420" aria-hidden="true">
        <path d="M120 90 C 220 90, 250 180, 430 168" />
        <path d="M430 210 C 360 250, 280 300, 180 320" />
      </svg>
      <article className="glass float float-source">
        <p>Source file</p>
        <strong>{source}</strong>
      </article>
      <article className="glass float float-meta">
        <AudioCanvas reduced={reduced} seed={1.2} bars={16} className="card-wave" />
        <div>
          <p>{artist}</p>
          <strong>{title}</strong>
          <span>
            {bpm} BPM · {musicalKey} · {genre}
          </span>
        </div>
      </article>
      <article className="glass float float-file">
        <p>Written name</p>
        <strong>{file}</strong>
      </article>
    </div>
  );
}
