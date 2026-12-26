/** Visible homepage answers. Kept in one place so the page and the FAQ structured data match. */
export const LANDING_FAQ = [
  {
    q: 'What is TrackTidy?',
    a: 'TrackTidy helps DJs clean and organise track information. It reads the tags already in an MP3, measures BPM, estimates musical key, and lets you edit those details and the filename before you download.',
  },
  {
    q: 'How does TrackTidy analyse my tracks?',
    a: 'Analysis runs in this browser. TrackTidy reads the ID3 tags, then decodes the audio to measure tempo and estimate key. It does not send the file to a service that recognises an unknown track from the sound.',
  },
  {
    q: 'Can TrackTidy detect BPM and musical key?',
    a: 'If BPM is missing, TrackTidy measures it from the audio. Musical key is an estimate, filled in when the key tag is empty. Results vary with the mix and the recording. You can correct both before export.',
  },
  {
    q: 'Can I edit artist, title and other metadata?',
    a: 'You can edit artist, title, remix, album, genre, BPM, and key. More than one genre can be stored. Artwork can be kept, removed, or replaced.',
  },
  {
    q: 'Can I rename my tracks automatically?',
    a: 'A filename template builds the download name from the fields you keep, including artist, title, BPM, and key. Presets are included, and the pattern can be changed. The name is shown before the file is written.',
  },
  {
    q: 'Does TrackTidy modify my original audio files?',
    a: 'The MP3 you picked is not overwritten. TrackTidy prepares a separate download. The audio is not re-encoded. The download uses the tags and filename you confirm. Rewriting the tag can drop cue points and uncommon frames.',
  },
  {
    q: 'Which audio formats are supported?',
    a: 'MP3 only, up to 100 MB. WAV, AIFF, FLAC, M4A, and OGG files are refused on this device and are not sent anywhere.',
  },
  {
    q: 'Does TrackTidy work with Rekordbox?',
    a: 'Export a cleaned MP3 and import that file into Rekordbox the same way you import any other track. There is no direct Rekordbox connection and no automatic library sync. Rekordbox may not read every tag exactly as TrackTidy shows it.',
  },
  {
    q: 'Do I need to create an account?',
    a: 'No. There is no account and no password. Pro, if you buy it, is remembered in this browser. You can restore it later with the email used at checkout.',
  },
  {
    q: 'Is TrackTidy free?',
    a: 'The editor for one MP3 is free, and that file can be downloaded. In the crate, the first 50 tracks stay editable. Further tracks stay locked until Track Tidy Pro. Pro is $7.99 for a month. It opens the rest of the crate and bulk edits. Downloading a crate track, or a ZIP of the crate, stays on Pro.',
  },
  {
    q: 'Are my music files uploaded to a server?',
    a: 'The MP3 is read and analysed in this browser. TrackTidy does not upload the file or its filename to a TrackTidy server. A copy can be stored in this browser so you can open it again. When artist and title are filled in, those words are sent to TrackTidy, which asks Discogs, iTunes, Deezer, and Last.fm for a cover and does not keep them. A cover that comes back replaces the picture in the file. If none comes back, the picture already in the file stays. Match names runs when a track is added to the crate, and again if you click Match names. It sends the song title, and the artist name when the filename or the tags contain one, to TrackTidy, which asks those same catalogs. The album and the genre that come back are written on the track. A folder or playlist name in the album tag is replaced with that album. The audio is not sent. Analytics on a normal visit do not include audio, filenames, or tag values.',
  },
] as const;
