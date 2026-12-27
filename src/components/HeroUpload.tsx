import type { MouseEvent, RefObject } from 'react';
import { Upload } from 'lucide-react';

const AUDIO_ACCEPT = '.mp3,.wav,.aif,.aiff,.flac,.m4a,.mp4,.aac,.ogg,.opus,audio/*';

type Props = {
  hot: boolean;
  dropped: RefObject<boolean>;
  inputRef: RefObject<HTMLInputElement | null>;
  onChoose: () => void;
  onFiles: (files: FileList) => void;
};

export function HeroUpload({ hot, dropped, inputRef, onChoose, onFiles }: Props) {
  function openFromCard(event: MouseEvent<HTMLElement>) {
    if (dropped.current) return;
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, input, label')) return;
    onChoose();
  }

  return (
    <div
      id="upload"
      className={hot ? 'drop-card is-hot' : 'drop-card'}
      role="region"
      aria-labelledby="hero-drop-title"
      onClick={openFromCard}
    >
      <span className="drop-glyph" aria-hidden="true">
        <Upload size={28} strokeWidth={1.75} />
      </span>
      <p className="drop-title" id="hero-drop-title">
        {hot ? 'Release to read them' : 'Drop MP3s here'}
      </p>
      <p className="drop-note">One track opens the editor. Several tracks open the crate. Nothing is uploaded.</p>
      <button id="hero-choose" className="btn btn-primary" type="button" onClick={onChoose}>
        Choose tracks
      </button>
      <input
        ref={inputRef}
        className="file-input"
        type="file"
        aria-label="Choose tracks"
        tabIndex={-1}
        accept={AUDIO_ACCEPT}
        multiple
        onChange={(event) => {
          const chosen = event.target.files;
          if (chosen && chosen.length > 0) onFiles(chosen);
          event.target.value = '';
        }}
      />
    </div>
  );
}
