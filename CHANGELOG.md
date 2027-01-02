# Changelog

All notable changes to x-zen are documented here. Versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

- Scale the clock with the side rail so the time fits narrow windows.
- Dress the settings popup in the same translucent green glass as the feed.

## 1.3.0 — 2027-01-01

- Hide search below 1,072 pixels with the other side tools instead of floating
  it over posts with its suggestions cut off at the bottom of the window. `/`
  opens Explore search there, as it does when X renders no sidebar.
- Fit search suggestions between the field and the bottom of the window so the
  whole list scrolls into view.
- Enlarge the clock and shrink the focus countdown.
- Give the focus, weather, and search frames one translucent green glass,
  including the suggestion list, and restore it on X's renamed search field.
- Read the feed, its sticky header, and the composer on one green paper, and
  share a hairline, elevation shadow, blur, and hover timing across frames.
- Reopen search suggestions when the focused field is clicked again after
  Escape closed them.
- Center the 15, 30, and 45 focus presets.

## 1.2.0 — 2026-12-17

- Require **Share approximate location** before weather refresh can request
  location. Ignore scripted clicks and allow retrying a failed cache deletion.
- Reveal controls on pages without a timeline and keep the latest reading
  settings if the popup changes them during startup.
- Keep organic posts visible when they quote a promoted post or reuse a
  previously hidden timeline row.
- Highlight the selected focus duration and show **Restart** as soon as a
  session ends, including after restoring a suspended tab.
- Ring the hourly bell on the local hour in time zones with half-hour or
  quarter-hour offsets.
- Keep native X search and suggestions accessible while hiding sidebar modules.
- Keep search compact directly below the weather widget, following its height
  and matching the left-side components' width and alignment.
- Remove the dark strip around Search and let the plant background show
  through the search field, feed, and sticky header.
- Give side tools and outline labels more room on wide and fullscreen
  displays without changing the saved feed width.
- Refine right-side post labels with fixed 11-pixel medium-weight text,
  no text shadow, and solid contrast instead of container transparency.
- Add local weather illustrations for clear, cloudy, foggy, rainy, snowy, and
  stormy conditions without additional network requests.
- Polish search typography and field height, keep widget text fully opaque,
  and use quieter border highlights instead of fading entire cards on hover.
- Balance weather headings and icon placement, improve light-theme icon
  contrast, and keep outline markers stationary without glow on hover.
- Reveal the feed, native search, and widgets together with a 450 ms fade.
  Honor reduced-motion preferences and reveal X after 2.5 seconds if startup
  readiness fails, rather than leaving the page blank.

- Reduce the Home and Refresh cooldown from five seconds to four seconds.
- Recover from an invalidated extension context on Home/Refresh clicks by
  reloading the stale tab, including synchronous storage API failures.
- Make Home scroll to the top before refreshing. A click at the top refreshes
  under the existing cooldown; scrolling alone does not start the cooldown.

- Hide redesigned sponsored cards that omit their disclosure and timestamp but
  carry an ad-click identifier in their own attachments. Preserve timestamped
  organic posts, quoted posts, and tracking links appearing only in post text.
- Rescan ad classification when card links or accessible landmark IDs change,
  restoring visibility when a virtual row is reused for an ordinary post.

## 1.1.0 — 2026-12-15

- Expand the feed-width range to 560–1,200 pixels and use a 900-pixel default
  for users without a saved width.
- Add a persistent 15–24-pixel post-text setting, defaulting to 18 pixels.
  Apply it to timeline and post-detail text without enlarging media dialogs.
- Give smaller desktop windows more reading space by hiding side widgets
  below 1,072 pixels and moving Home and sound controls to the bottom.
- Keep the clock and date inside the narrower gadget rail used by wide feeds.
- Restore cleanup on X's redesigned app-frame layout: remove the right rail,
  navigation clutter, Grok actions, and floating Chat/Grok launchers.
- Apply feed width to the inner virtual timeline as well as the outer column;
  use X's theme background behind posts for a distraction-free reading surface.
- Restore control readiness, native Home routing, and “Show posts” updates on
  the redesigned timeline.
- Detect promoted posts through their own accessible landmarks, clear stale
  markers on recycled rows, and restore outline navigation and post excerpts.
- Recognize redesigned profile hover cards and preserve media-viewer isolation.
- Reduce the popup to its settings and save status so it fits without scrolling.
- Keep the plant background on a fixed, non-interactive viewport layer so it
  remains visible when X's timeline scrolls beyond its viewport-height body.
  Hide that layer in media viewers and restore it when they close.
- Prevent popup settings and timer actions from overwriting preferences before
  storage initialization; restore persisted settings after failed saves.
- Keep timer, weather, timeline cleanup, and outline behavior working across
  back/forward-cache restoration.
- Stop outline mutation feedback loops and unnecessary rescans caused by widgets.
  Handle empty promoted landmarks and route changes without DOM mutations.
- Preserve weather errors, cancel disabled requests, reject stale responses, and
  bound weather network requests to twelve seconds.
- Serialize hourly alarm changes, share offscreen creation, and prevent stale
  enable/disable operations from playing sound or overriding newer state.
- Reserve space for the timer when the native right rail is restored; hide the
  outline in that mode rather than overlapping the native sidebar.
- Refresh the store description and promotional tiles, replace the anonymized
  feed screenshot, and add a reading-settings screenshot for the new controls.

## 1.0.10 — 2026-08-24

- Make the hourly bell opt-in per browser session: the sound control starts
  disabled each time Chrome starts and no longer persists across visits.
- Fix hourly bell playback on Chrome builds that do not expose storage APIs
  to offscreen documents; the background worker now gates playback and the
  audio layer only obeys play/stop messages.
- Fix a race where enabling the hourly bell could cancel its own preview
  chime.
- Show the approximate city in the weather card using the same rounded
  coordinates already shared with Open-Meteo.

## 1.0.9 — 2026-08-22

- Reduce the Home and Refresh cooldown from six seconds to five seconds.
- Make Home and Refresh automatically apply X's “Show xx posts” update when it
  appears after X receives the refresh request.
- Keep the right-side tweet outline in feed order without rebuilding its list
  or collapsing rows during brief X timeline remounts.
- Prevent the weather card from overlapping the account control, keep weather
  disabled when an in-flight update finishes, synchronize it across X tabs,
  expose the Pomodoro's current duration to assistive technology, and label the
  feed-width slider for screen readers.

## 1.0.8 — 2026-08-21

- Completed the x-zen brand rollout across the extension interface, internal
  namespaces, documentation, website, release artifacts, and store assets.
- Rebuilt the promotional tiles with the x-zen name and aligned public links
  with the renamed repository and GitHub Pages site.
- Recreated extension-owned alarms under the x-zen namespace during upgrades so
  obsolete scheduled entries cannot remain active.

## 1.0.7 — 2026-08-21

- Replaced the refresh-and-sparkle logo with a calathea-inspired leaf mark and
  carried it through every extension icon and promotional tile.
- Use the visible X article title in the outline instead of a generic media-post
  label.
- Block preview and scheduled gong playback at both the background and audio
  layers whenever hourly sound is disabled.

## 1.0.6 — 2026-08-21

- Refreshed the logo, extension icons, popup, screenshot, and promotional
  artwork with a cohesive mint-and-coral visual system and editable SVG sources.
- Kept Home, sound, Pomodoro, weather, Refresh, and the tweet outline aligned
  beside the feed across laptop and external-display widths.
- Reduced the bottom account control to its avatar so X's verified badge,
  account text, and overflow menu cannot overlap the feed.
- Reveal the extension interface as one stable group after the feed is ready,
  avoiding staggered or sliding components during reload.
- Added reproducible privacy-masked store capture tooling and automated graphic
  dimension checks.

## 1.0.5 — 2026-08-21

- Hide the plant background, focus gadgets, outline, floating controls, and
  moved account control while X displays a photo or video viewer.
- Restore the normal x-zen canvas and controls when the media viewer closes.

## 1.0.4 — 2026-08-20

- Replaced the enabled sound control's bright green with a muted dark blue so
  it keeps the same quiet visual hierarchy as Home.

## 1.0.3 — 2026-08-20

- Fixed annotated-tag verification in the release workflow by fetching tag
  history, and upgraded the pinned GitHub actions to their Node.js 24 releases.

## 1.0.2 — 2026-08-20

- Added a pinned GitHub Actions workflow that verifies, security-scans, builds,
  checksums, and publishes releases from matching signed version tags.

## 1.0.1 — 2026-08-20

- Included `README.md` in the downloadable extension ZIP so installation and
  usage instructions remain available after extraction.

## 1.0.0 — 2026-08-20

- Centered, adjustable X feed with the right rail and distracting controls
  removed.
- Six-second Home and feed-refresh cooldown with shake feedback.
- Fixed tweet-outline navigation with compact post labels.
- Local clock, 15/30/45-minute Pomodoro timer, and opt-in local weather.
- Peaceful blurred plant canvas with translucent side components.
- Disabled-by-default hourly singing-bowl control with local alarm playback.
- Privacy documentation, reproducible checks, and a clean Semgrep security
  scan across the tracked source.
