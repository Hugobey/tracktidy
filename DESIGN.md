# TrackTidy

The homepage uses the same blue product identity as the editor (`/app`). Layout rules live under `.landing`. Colour, type, the logo, and buttons are the app tokens. Do not restyle `/app` or `/pro` from this file.

## Positioning

TrackTidy helps DJs understand, clean, and prepare music they already have. It is the prep room before Rekordbox or Serato, not a player, not a streaming service, and not a recognition engine.

Three directions were weighed:

1. Booth utility. Accurate, and too small for a brand that may grow.
2. Prep room. Understand the file, clean the tags, leave with a consistent library. Matches the code, and leaves room for a later suite.
3. Library operating system. Implies set building, recommendations, and sync. The product does none of those.

Direction 2 is the one in the page.

## Visual theme

The homepage matches the editor: obsidian `#111318`, blue `#3978F6`, the rounded waveform mark, pill buttons, and 22px radius. The signature is a scanned canvas waveform in the same blue as the file view. Glass is used on the floating track cards and the scrolled navigation, not on every section. No photographs, sleeve art, or booth photos.

Mood: the product itself. Density: balanced. Layout: asymmetric hero, then a single column of plates.

References used as craft, not as templates: OpenDesign anti-slop rules, animation-discipline durations, the glassmorphism system's blur-and-hairline recipe (not its palette), and a hand-written canvas trace instead of Three.js or GSAP. TagWave and Vibes set the ambition for product-in-the-first-screen. They are not copied.

## Color palette

| Role | Value |
| --- | --- |
| Background | `#111318` |
| Text | `#F3F5F8` |
| Body | `#AEB7C5` |
| Blue | `#3978F6` |
| Blue lift | `#5B90F8` |
| Wave bars | `#8EB0FF` |
| Radius | 22px |
| Buttons | pill |

Primary actions use the app blue gradient. The waveform scan is the same blue. No chartreuse, no `#6366F1`, and no second accent hue.

## Typography

Loaded faces only. Syne 700 for display. Outfit 400/500 for UI. IBM Plex Mono for filenames, BPM, key, and indexes.

| Role | Size |
| --- | --- |
| Display | clamp(46px, 5.4vw, 72px), line-height 0.92, tracking -0.048em |
| Section | clamp(30px, 3.4vw, 46px) |
| Plate title | 22px Syne |
| Body | 16px / 1.45 |
| Data | 12–13px Plex Mono |

One `h1`. Do not set Inter, Roboto, or Arial on a heading.

## Components

- Primary button: the app pill, blue gradient, white text.
- Secondary button: the app ghost pill.
- Glass card: hairline, translucent fill, blur above 800px, solid plate below. Radius 18px.
- Segment control: Before / After, pressed state is blue.
- Waveform: canvas, rounded bars, blue scan. The hero, each demo row, the preview strip, and the compatibility panel each have one. They pause off-screen, when the tab is hidden, and when reduced motion is requested. No real-world images.
- FAQ: hairline rows, two 1px rules as the mark, collapsed on load.

## Layout

Content width 1120px. Section gap 88px, 64px under 800px. Hero is a narrow column of type beside a wide stage. Under 1100px the stage stacks under the type. Under 980px the cards leave absolute positioning.

Sections, in order: navigation, hero, the folder problem, the transformation, the three-step flow, the feature plates, compatibility, price, FAQ, close, footer.

Below 1100px the navigation becomes three rows: logo and Explore TrackTidy, the section links on their own wrapping line, then Library and Upgrade. The hero stacks under the same breakpoint. The trace stage is 400px tall there, so the three cards stay inside a laptop viewport. The header Explore control records product entry. The hero Explore control records the hero primary click.

## Depth

The page sits on the app background: blue radial washes and the faint vertical grid. Blur is limited to the scrolled nav and the three hero cards, and it is removed under 800px. The logo keeps its blue drop shadow.

## Motion

150ms for hover and press. 400ms for a section entering. The waveform loop is ambient and pauses when it is not visible. Reduced motion draws the bars once and shows the messy filenames already settled. No scroll hijack. No video background.

## Do

- Use the four tracks already in `DEMO_LIBRARY`. Do not invent a sample crate.
- Say tempo is measured, key is estimated, and genre comes from the tag or, if empty, from the filename, album, or comment.
- Say MP3 only, 100 MB, original file not overwritten, audio not re-encoded, no Rekordbox or Serato sync.
- Say Pro is $7.99 for a month: the rest of the crate, bulk edits, and a ZIP. The editor is free. The first 50 crate rows stay editable. A free drop past 50 opens the upgrade card once and says why the rest stay locked. Downloading a crate track or a ZIP stays on Pro. Do not mention a renewal.
- Keep `#upload` redirecting to `/app`. Do not mount a file input on `/`.

## Do not

- Do not claim recognition, recommendations, set building, automatic crates, remix detection, or a DJ-software integration.
- Do not use emoji icons, a left-border card, a pill button, a violet gradient, or an invented metric.
- Do not restyle `/app` or `/pro`.
- Do not add Three.js, GSAP, or another webfont for the homepage.

## Responsive

Above 980px the hero, the three steps, the feature mosaic, the compatibility row, and the price are multi-column. Below that they stack. The waveform becomes a 200px band and the track cards sit under it. Targets for buttons, segments, and FAQ rows are at least 44px.

## Agent note

The closed I-Lang palette (`monochrome_dark` plus `electric_blue` and Inter) was not used. The brief asked for an original music identity and forbade a generic SaaS page. Syne, Outfit, and Plex Mono were already in the app, so no new font dependency was added.

When you edit the homepage, stay in `src/pages/LandingPage.tsx`, `src/components/LandingTrace.tsx`, and `src/styles/landing.css`. If a token changes, change it here too.
