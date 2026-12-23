import { useEffect, useState } from 'react';

/** Shown when the file and the catalogs both have no picture. It is not written into the MP3. */
export function CoverPlaceholder({ className }: { className: string }) {
  return (
    <span className={`${className} cover-placeholder`} data-testid="cover-placeholder" aria-hidden="true">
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

/** The picture for a track. A missing or broken image becomes the placeholder. */
export function CoverImage({ url, className, alt }: { url: string | null; className: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [url]);
  if (!url || failed) return <CoverPlaceholder className={className} />;
  return <img className={className} src={url} alt={alt} onError={() => setFailed(true)} />;
}
