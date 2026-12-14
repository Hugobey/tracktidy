import { useRef } from 'react';
import { ErrorBanner } from './ErrorBanner.tsx';

type Props = {
  hot: boolean;
  error: string | null;
  titleId?: string;
  onFile: (file: File, extra: boolean) => void;
  onPlaylist: (files: File[]) => void;
};

export function FileDrop({ hot, error, titleId, onFile, onPlaylist }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  function take(list: FileList | null) {
    const files = list ? [...list] : [];
    if (files.length === 0) return;
    if (files.length === 1) onFile(files[0], false);
    else onPlaylist(files);
  }

  return (
    <div className="hero-drop">
      <div
        className={hot ? 'drop-well drop-hot' : error ? 'drop-well drop-error' : 'drop-well'}
        onClick={(event) => {
          const target = event.target;
          if (target instanceof Element && target.closest('button, a, input, label')) return;
          inputRef.current?.click();
        }}
        data-testid="hero-upload"
      >
        <p className="drop-title" id={titleId}>
          {hot ? 'Release to read them' : 'Drop MP3s here'}
        </p>
        <p className="drop-copy">One track opens the editor. Several tracks open the crate.</p>
        <div className="upload-actions">
          <button className="btn btn-primary" type="button" onClick={() => inputRef.current?.click()}>
            Upload tracks
          </button>
        </div>
      </div>
      {error ? (
        <ErrorBanner title="Could not import" testId="drop-error">
          {error}
        </ErrorBanner>
      ) : null}
      <input
        ref={inputRef}
        className="file-input"
        type="file"
        aria-label="Upload tracks"
        accept=".mp3,.wav,.aif,.aiff,.flac,.m4a,.mp4,.aac,.ogg,.opus,audio/*"
        multiple
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}
