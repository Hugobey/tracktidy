import { useEffect, useRef, useState } from 'react';

/** Shown until a file or catalog picture is ready. It is not written into the MP3. */
export function CoverPlaceholder({ className }: { className: string }) {
  return (
    <span className={className ? `${className} cover-placeholder` : 'cover-placeholder'} data-testid="cover-placeholder" aria-hidden="true">
      <svg viewBox="0 0 32 32" focusable="false">
        <rect width="32" height="32" fill="#1c2433" />
        <rect x="6.5" y="13" width="2.4" height="6" rx="1.2" fill="#3978F6" />
        <rect x="10.6" y="10" width="2.4" height="12" rx="1.2" fill="#3978F6" />
        <rect x="14.8" y="7" width="2.4" height="18" rx="1.2" fill="#3978F6" />
        <rect x="19" y="10" width="2.4" height="12" rx="1.2" fill="#3978F6" />
        <rect x="23.1" y="13" width="2.4" height="6" rx="1.2" fill="#3978F6" />
      </svg>
    </span>
  );
}

/**
 * The picture for a track. The placeholder stays up while the image is missing,
 * still loading, or broken, then the real picture replaces it.
 */
export function CoverImage({ url, className, alt }: { url: string | null; className: string; alt: string }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [seen, setSeen] = useState(url);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  if (url !== seen) {
    setSeen(url);
    setReady(false);
    setFailed(false);
  }

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !url || failed) return;
    if (!img.complete) return;
    if (img.naturalWidth > 0) setReady(true);
    else setFailed(true);
  }, [url, failed]);

  if (!url || failed) return <CoverPlaceholder className={className} />;
  return (
    <span className={`${className} cover-slot`}>
      {ready ? null : <CoverPlaceholder className="cover-slot-ph" />}
      <img
        ref={imgRef}
        className={ready ? 'cover-slot-img' : 'cover-slot-img is-wait'}
        src={url}
        alt={ready ? alt : ''}
        onLoad={() => setReady(true)}
        onError={() => setFailed(true)}
      />
    </span>
  );
}
