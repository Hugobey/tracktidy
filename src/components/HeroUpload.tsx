import type { MouseEvent, RefObject } from 'react';
import { Upload } from 'lucide-react';

const AUDIO_ACCEPT = '.mp3,.wav,.aif,.aiff,.flac,.m4a,.mp4,.aac,.ogg,.opus,audio/*';

type Props = {
  hot: boolean;
  dropped: RefObject<boolean>;
  onChoose: () => void;
  titleId: string;
  regionId?: string;
  chooseId?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onFiles?: (files: FileList) => void;
};

export function HeroUpload({ hot, dropped, onChoose, titleId, regionId, chooseId, inputRef, onFiles }: Props) {
  function openFromCard(event: MouseEvent<HTMLElement>) {
    if (dropped.current) return;
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, input, label')) return;
    onChoose();
  }

  return (
    <div
      id={regionId}
      className={hot ? 'drop-card is-hot' : 'drop-card'}
      role="region"
      aria-labelledby={titleId}
      onClick={openFromCard}
    >
      <span className="drop-glyph" aria-hidden="true">
        <Upload size={28} strokeWidth={1.75} />
      </span>
      <p className="drop-title" id={titleId}>
        {hot ? 'Release to read them' : 'Drop MP3s here'}
      </p>
      <p className="drop-note">One track opens the editor. Several tracks open the crate. Nothing is uploaded.</p>
      <button id={chooseId} className="btn btn-primary" type="button" onClick={onChoose}>
        Choose tracks
      </button>
      {inputRef && onFiles ? (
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
      ) : null}
    </div>
  );
}
