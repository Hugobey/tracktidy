import { useEffect, useRef, useState } from 'react';
import { filesFromDrop } from '../lib/library-files.ts';
import { useTrackSession } from '../session/session-context.ts';
import { FileDrop } from './FileDrop.tsx';

type Props = {
  onClose: () => void;
};

export function UploadModal({ onClose }: Props) {
  const session = useTrackSession();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState(false);
  const dragDepth = useRef(0);
  const acceptRef = useRef(session.acceptFiles);

  useEffect(() => {
    acceptRef.current = session.acceptFiles;
  });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const button = dialogRef.current?.querySelector('button.btn-primary');
    if (button instanceof HTMLElement) button.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setHot(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
    };
    const onDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setHot(false);
    };
    const onDrop = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      if (!transfer || (transfer.files.length === 0 && transfer.items.length === 0)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setHot(false);
      const fallback = [...transfer.files];
      void filesFromDrop(transfer)
        .then((files) => {
          const chosen = files.length > 0 ? files : fallback;
          if (chosen.length > 0) acceptRef.current(chosen);
        })
        .catch(() => {
          if (fallback.length > 0) acceptRef.current(fallback);
        });
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <div
      className="upload-layer"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        tabIndex={-1}
        ref={dialogRef}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="upload-modal-bar">
          <button type="button" className="btn btn-quiet upload-close" onClick={onClose}>
            Close
          </button>
        </div>
        <FileDrop
          hot={hot}
          error={session.importError}
          titleId="upload-title"
          onFile={session.openFile}
          onPlaylist={session.openPlaylist}
        />
      </div>
    </div>
  );
}
