# Changelog

## [2.0.0] - 2026-12-30

Reading is now by invitation. Nobody needs an OpenRouter key any more: the server has one, and the owner invites people.

**Before deploying:** set the Worker secrets `OPENROUTER_API_KEY` and `OWNER_CODE`, see the README.

### Added
- Invitations: the owner makes a link per person, can switch it off or replace it, and can pick a classic, language and level that open first
- A limit of $3 per person per month. At the limit, everything already translated stays readable, and the owner can give $3 extra
- People page for the owner: who read when, what it cost, and one model for everyone
- Translations are shared between readers, stored under a hash without the original text
- Easier: rewrites one sentence a level lower
- Save this chapter, for reading without internet
- Continue on another device where you stopped
- Try a paragraph on the welcome page, without an invitation
- The language of the book can be corrected in settings

### Changed
- The reader has real pages. Swipe, use the arrows or the keyboard; past the last page comes the next chapter
- Tap a word for its meaning, hold a sentence for the original, tap the original to go back, hold it for an explanation
- One slim bar instead of two; the level can be changed from it
- Levels are real steps with a limit on sentence length, and even Caveman is correct grammar
- The level picker shows the same sentence at every level
- Text waiting for its translation is the pale original instead of grey blocks
- The library starts with the book you are reading
- Buttons are deep teal, so white text on them is readable
- Word meanings are looked up with the original sentence next to them, which makes them more accurate

### Fixed
- Chapters that share one file are all in the chapter list
- Covers and pictures inside SVG or inside a paragraph are shown
- A sentence that ends with a quotation mark is no longer joined to the next one
- A sentence that fails is tried again by itself; a limit, a lost connection or a refused key is said once, in one place

### Removed
- The API key field, the model choice per reader and the cost estimates per book

## [1.29.1] - 2026-12-30

### Security
- An explanation can no longer run code in the app. A manipulated book could make the model answer with HTML that read the stored API key; explanations now keep only plain formatting
- The site only runs its own scripts and only talks to itself and OpenRouter

### Added
- An empty server and database next to the site. Nothing uses them yet: they are released first because Cloudflare cannot roll back past the release that creates a database

## [1.29.0] - 2026-10-03

### Added
- A pause button on the landing illustrations; the choice is remembered in this browser

### Fixed
- A rejected API key's "Invalid API key" message is no longer replaced a moment later by the key-format hint, on the welcome page and in settings
- The in-memory word translation cache now stays within its limit even while the open sentence's words are kept

### Changed
- Test suite runs in about 13 minutes instead of 79, with the same use cases covered

## [1.28.2] - 2026-10-03

### Fixed
- With Turbo Mode on, tapping another word in the open sentence no longer blanks its word-by-word translation to "..." and fetches it again

## [1.28.1] - 2026-10-02

### Fixed
- Landing illustrations stay still, instead of failing, in browsers without visibility tracking
- Each landing illustration uses its own internal references, so two on one page can't interfere

## [1.28.0] - 2026-10-02

### Changed
- The landing page illustrations move gently and pause when off screen, in a background tab, or when the device asks for reduced motion
- The Connect button shimmers softly once a key is entered, like Save in settings
- The landing headline no longer slides in; the page appears at once

### Fixed
- The pending Save button's tap area above and below the button works again while it shimmers

## [1.27.1] - 2026-10-02

### Fixed
- The landing page no longer implies that nothing leaves your device: it now says the text being translated goes to OpenRouter

## [1.27.0] - 2026-10-02

### Changed
- The welcome screen is now a landing page: a headline and the API key form up front, illustrated sections on level-adapted rewriting, tap-to-peek and your private in-browser shelf
- The key field no longer grabs focus on load, so phones show the page before the keyboard

## [1.26.0] - 2026-10-02

### Changed
- Point out a wrongly shaped API key while you type (keys start with `sk-or-`), before the online check on Connect or Save
- Show a spinner, and announce it to screen readers, while a classic is loading or an upload is being processed
- Mark the selected proficiency level with a check, not only a tint
- Let the reader's text size follow the browser's own text-size setting as well as the slider
- Say why you landed back in the library when a book is no longer there

### Fixed
- Larger tap targets for compact card actions, switch rows, category pills, theme segments and dialog header buttons, without any two targets overlapping
- A long press on a compact action no longer swallows the next tap
- Cards, the upload area and buttons no longer stay highlighted after a tap on touch screens
- A failed load no longer shows two Retry buttons at once; retry from the dialog closes it smoothly
- Only one classic imports at a time; a tap on another Read while one is loading says which book is still loading
- Chapter headings, the progress bar and loading placeholders have proper semantics for assistive technology; word tooltips read their text aloud again
- The update badge uses the same soft focus halo as everything else

## [1.25.0] - 2026-10-01

### Changed
- Add a System theme that follows the device's light or dark mode (default for new installs; saved choices are kept); dark mode uses a deep-blue palette
- Show books as compact rows on phones, with cover, title and actions visible at a glance
- Use clear icons throughout (settings menu, back, close, chapter arrows) instead of text symbols that some devices could not draw
- Restyle buttons as small pills with larger tap areas; compact card actions show their label on hover, keyboard focus or a long press
- Show keyboard focus as a soft halo, and turn off animations when the device asks for reduced motion
- Make Turbo Mode a switch row, the theme a segmented control, and proficiency levels a radio group with tinted selection
- Ask before removing a book, clearing the cache, removing the API key or re-translating, in a styled dialog; removing a book or clearing the cache requires ticking an acknowledgement
- Show unsaved, saving and saved states when changing the API key, with inline errors for a rejected key and a retry dialog when OpenRouter cannot be reached
- Offer retry when the classic library or a chapter fails to load, and an empty-state action for an empty library or chapter
- Add short help ("i") for the API key, proficiency levels, Turbo Mode and model choice

### Fixed
- Add books with the keyboard: the upload area is reachable by Tab and opens the file picker with Enter
- Choose a language or chapter with the keyboard: searchable lists support arrow keys, Enter and Escape
- Keep focus inside dialogs and return it to the button that opened them; the first-open language dialog offers a way back to the library

## [1.24.1] - 2026-10-01

### Fixed
- Keep the reader mounted when its prefetched code arrives after a book was already opened
- Load chapter images whose file names contain "%"; image paths are decoded once
- Resolve each chapter image once, so repeated images cannot leak blob URLs
- Re-check the reading window before sending a queued paragraph batch, so scrolled-away sentences are not translated

## [1.24.0] - 2026-10-01

### Fixed
- Keep every translation request of a reader under one ceiling of five, including failure retries and forced re-translation
- Serve hashed assets, covers and EPUBs with long-lived cache headers; deploys now use a wrangler version that applies `_headers`
- Show illustrations inside chapters; they pointed at paths outside the book
- Stop library covers from failing to load after returning from the reader
- Give every book its own reader state, so switching books never reuses the previous chapter
- Open books as fast as before the bundle split: the reader is prefetched while idle instead of suspending the route on click (first open had slowed from ~0.35s to ~1.5s)

### Changed
- Version translation and gloss cache keys by prompt, so a future prompt change can re-translate without clearing storage; existing cached translations stay valid

## [1.23.0] - 2026-10-01

### Changed
- Speed up the reader: one shared word segmenter with memoised segments, cheaper
  viewport scans, lighter word spans, and fewer full-page re-renders during Turbo lookups
- Position word tooltips with inline styles instead of a new stylesheet rule per scroll frame
- Split sentences without re-slicing the paragraph at every punctuation mark
- Reopen books from cached structure and chapters instead of re-parsing the EPUB
- Open imported Gutenberg books from the import's parse instead of a second one
- Keep cached translations when a book is removed; they are reused on re-import
- Load the EPUB parser, reader, and onboarding on demand; initial script ~249KB → ~114KB gzipped
- Serve fonts from the app itself (no render-blocking Google Fonts round trips); cache them offline
- Ship a minified, client-only Gutenberg catalogue (`data/gutenberg_catalog.json` keeps the full records) and cache it offline
- Fetch the catalogue once per page load instead of on every library visit
- Keep the Classic Library grid responsive while typing: deferred search, pre-indexed fields, memoised cards
- Serve a 400px cover variant so cards stay sharp on high-density screens
- Translate with a sliding pool of five requests instead of lock-step batches, and read all cached sentences of the window in one IndexedDB transaction
- Honour Retry-After on rate limits, stop retrying a sentence after five failures, count billed empty responses, and cap runaway completions
- Recover from a failed page chunk download by reloading once; refresh the catalogue on later library visits when it changed
- Ask OpenAI reasoning models for low reasoning effort: same translation quality in a blinded study, about half the cost
- Translate the sentences of a paragraph in one request (up to eight) and look up all words of a sentence in one request; anything a batch answer misses falls back to single requests, and cache entries stay per sentence and per word

### Fixed
- Release EPUB archives after upload and failed parses so cover object URLs do not leak
- Apply the Kosovar Gheg translation guidance whenever the target language name contains "Gheg"; it was defined but never sent

## [1.22.0] - 2026-09-30

### Added
- Add GPT-6 Luna, Gemini 3.8 Flash, and Claude Sonnet 5.5 to Settings

### Changed
- Default new settings to GPT-6 Luna; preserve saved model choices
- Refresh cost estimates for current models

### Fixed
- Repair obsolete saved Claude and Gemini model IDs

## [1.21.1] - 2026-09-14

### Fixed
- Bound translation to visible words plus twice that word count ahead
- Keep Turbo word lookups inside the budget, including long sentences
- Fill read-ahead across chapter boundaries without translating whole chapters
- Preserve in-flight translations when the reading window changes
- Resume skipped translations when readers scroll away and back during a cache read

## [1.21.0] - 2026-09-08

### Added
- Add opt-in Turbo Mode in Settings, with cost confirmation and background word-by-word lookups for visible sentences

### Changed
- Include completed word lookups in per-book token usage and estimated cost
- Document current OpenAI model costs and retain GPT-4o Mini as the default pending translation-quality evaluation

## [1.20.0] - 2026-09-08

### Changed
- Prioritize word-by-word lookup with source and explanation actions
- Link word-by-word selections to their words in the book text

### Fixed
- Show cached sentence counts offline and bound translation request time

### Removed
- Remove the common-words sidebar and its tally lookups

## [1.19.0] - 2026-08-02

### Added
- Show meaning and word-by-word translations on word taps (uncommitted)

## [1.18.1] - 2026-08-01

### Fixed
- Keep word tooltips in view and hide them behind reader chrome
- Settle whitespace-only translation responses as unavailable

## [1.18.0] - 2026-08-01

### Added
- Show contextual source-language tooltips above tapped reader words

### Changed
- Keep the bottom sheet fragment-level without inferred word alignment

## [1.17.0] - 2026-08-01

### Added
- Add persistent word sheet with aligned simplified fragments (uncommitted)

### Changed
- Replace tap/hold gestures with word selection and explicit Explain (uncommitted)

### Fixed
- Stop failed meaning requests from retrying without user action (uncommitted)
- Reuse readable cached meanings when alignment is unavailable (uncommitted)

## [1.16.2] - 2026-06-22

### Fixed
- Keep long-press meaning lookups from replacing sentences with ellipses

## [1.16.1] - 2026-06-22

### Fixed
- Keep Android touch-cancelled sentence long-presses revealing meaning

## [1.16.0] - 2026-05-31

### Added
- Show the build commit hash in settings (uncommitted)

### Fixed
- Keep touch long-press from opening explanations directly (uncommitted)

## [1.15.0] - 2026-05-31

### Added
- Add reader vocabulary panel with viewport-sized, segmenter-backed word list (uncommitted)

### Fixed
- Hide collapsed reader vocabulary panel from assistive technology (uncommitted)

## [1.14.0] - 2026-05-31

### Added
- Add manual sentence re-translation from explanation modal (uncommitted)

### Fixed
- Retry failed sentence translations with backoff (uncommitted)

## [1.13.2] - 2026-05-31

### Fixed
- Harden forced PWA update reload timing and repeat reload suppression (uncommitted)

## [1.13.1] - 2026-05-31

### Fixed
- Make stale PWA clients recover through reload and force update (uncommitted)

## [1.13.0] - 2026-05-29

### Changed
- Show long-pressed sentence meanings instead of originals inline

## [1.12.1] - 2026-05-27

### Changed
- Limit reader word tooltips to click and tap triggers (uncommitted)

## [1.12.0] - 2026-05-27

### Changed
- Make reader word and sentence tooltips persistent and tap-dismissable (uncommitted)

## [1.11.0] - 2026-05-26

### Changed
- Switch reader gestures to click, double-click, and long-press (uncommitted)

## [1.10.6] - 2026-05-25

### Fixed
- Harden PWA update badge reload, accessibility, and registration behavior

## [1.10.5] - 2026-05-25

### Added
- Show a click-to-update badge when a new PWA version is available

## [1.10.4] - 2026-05-25

### Fixed
- Avoid duplicate keyboard-triggered explanation lookups and focus churn (uncommitted)
- Clarify forced tooltip release and lookup pruning behavior (uncommitted)

## [1.10.3] - 2026-05-25

### Fixed
- Smooth word tooltip switching and focus affordances (uncommitted)
- Simplify tooltip scroll, hover, and lookup pruning edge cases (uncommitted)

## [1.10.2] - 2026-05-25

### Fixed
- Harden explanation word tooltip decoration and dismissal (uncommitted)
- Track word lookup aborts across cache checks (uncommitted)

## [1.10.1] - 2026-05-25

### Fixed
- Stabilize word tooltip lookups and slow dictionary responses (uncommitted)
- Clamp, dismiss, and reliably decorate explanation word tooltips (uncommitted)

## [1.10.0] - 2026-05-24

### Changed
- Use tap word tooltips, short-hold original, and 2s explanations (uncommitted)

### Fixed
- Fix translation prompt context heading typo (uncommitted)

## [1.9.1] - 2026-05-06

### Changed
- Use URL fragments for `openrouter_api_key` handoff instead of query params.

## [1.9.0] - 2026-05-06

### Added
- Add `openrouter_api_key` onboarding bypass with validation/loading (uncommitted)

## [1.8.0] - 2026-05-03

### Added
- Add A0 Caveman language level for extremely simple translations (uncommitted)

## [1.7.5] - 2026-04-20

### Fixed
- Guard against Vite SPA fallback serving HTML for missing epub files (uncommitted)
- Null-safety in epub parser for image-heavy epubs crashing epubjs (uncommitted)
- Self-heal stale IndexedDB entries by re-fetching Gutenberg epubs from static assets (uncommitted)
- Gutenberg script excludes failed downloads and validates catalog against disk (uncommitted)
- Replace 36 bloated epubs with noimages variants, remove 49 orphaned catalog entries (uncommitted)

## [1.7.4] - 2026-04-20

### Changed
- Enforce 25 MiB size limit on Gutenberg epub downloads (uncommitted)
- Try noimages/older-format epub alternatives, then mobi, before skipping (uncommitted)
- Exclude oversized books from catalog JSON and clean up their files (uncommitted)

## [1.7.0] - 2026-04-20

### Added
- Multi-size WebP cover variants in Gutenberg script (xs/sm/md) (uncommitted)
- `--variants-only` flag to regenerate variants from cached covers (uncommitted)
- `npm run gutenberg:variants` convenience script (uncommitted)

## [1.6.0] - 2026-04-20

### Added
- Gutenberg Classic Library section on library page with 128 public domain books
- Book detail modal with summary, subjects, bookshelves, and metadata
- One-click import of Gutenberg books into user's library for reading

## [1.5.0] - 2026-04-02

### Added
- Token usage & cost display in reader footer (per-book, persisted in IDB)
- Model-aware cost estimation with common OpenRouter model pricing
- E2E tests: token display, read-ahead stress (9 new, 356 total)

### Changed
- `chat_completion` now returns `{ content, usage }` object (internal)

## [1.4.0] - 2026-04-02

### Added
- Translation read-ahead buffer: pre-translate next 2 chapters ahead
- E2E tests: state transitions, read-ahead, full round-trip (11 new, 347 total)

## [1.3.22] - 2026-04-02

### Fixed
- API key validation no longer swallows network errors (unreachable catch block)
- Settings key update shows network error toast instead of "invalid key"
- Settings key update shows toast on whitespace-only input (was silent)

### Added
- E2E tests: onboarding, network errors, settings key flows, reader resilience, full walkthrough (36 new, 336 total)

## [1.3.21] - 2026-04-02

### Fixed
- Add offline banner to library page (was only on reader page) (uncommitted)
- Remove test fixture book.epub leaked into public/ directory (uncommitted)

### Added
- E2E tests: offline banner, build hygiene, settings drawer, themes (8 new, 300 total)

## [1.3.20] - 2026-04-02

### Fixed
- Reject oversized EPUB uploads with 200MB file size limit (uncommitted)

### Added
- E2E tests: 53 new tests covering security, data flow, state transitions, production scenarios, cross-feature interactions, console warnings, API shapes, timing, error resilience (292 total)

## [1.3.19] - 2026-04-02

### Fixed
- Failed translation requests silently discarded with no logging
- Tooltip overflows viewport on narrow mobile screens (320px)

### Added
- E2E tests: error resilience, mobile tooltip, rapid nav, TOC, search, settings persistence, progress restore, overlay blocking, routing, levels, metadata (12 new, 239 total)

## [1.3.18] - 2026-04-02

### Fixed
- Word tooltip dismiss timer not cleaned on unmount (state update after unmount)
- Sentence splitter has no fallback for very long unpunctuated text (>500 chars)
- EPUB parser skips table elements instead of recursing into cells
- No Unicode NFC normalization on extracted text (cache key mismatches)
- IndexedDB opens a new connection on every operation (now cached)
- PWA manifest missing `start_url` field

### Added
- E2E tests: dismiss timer, long text split, NFC, IDB caching, manifest, navigation, settings, toggle, themes, deletion, onboarding (15 new, 227 total)

## [1.3.17] - 2026-04-02

### Fixed
- Add aria-label="Close" to settings drawer and explanation popover close buttons
- Add role="dialog" and aria-modal="true" to language selection modal

### Added
- E2E tests: aria-labels on close buttons, dialog role, accessible button names (5 new, 212 total)

## [1.3.16] - 2026-04-02

### Fixed
- npm install fails due to peer dependency conflicts (ERESOLVE)
- Downgrade @eslint/js from ^10 to ^9 (matches eslint 9)
- Downgrade globals from ^17 to ^15 (matches airier peer dep)
- Add overrides for vite-plugin-pwa to accept vite 8 (plugin works, peerDeps declaration behind)
- Remove duplicate "dept" entry in sentence splitter abbreviation list

### Added
- E2E tests: MOBI rejection, cover image, default model, level prompts, cache keys, explanation content, offline banner, language change, swipe nav, masked key, cache confirm, progress format, system prompt rules, toggle highlight, settings position (16 new, 207 total)

## [1.3.15] - 2026-04-02

### Fixed
- Sentence splitter now handles CJK punctuation (。！？) as sentence boundaries
- Mixed CJK/Latin text splits correctly at Latin periods before CJK chars
- OpenRouter API key validation has 15s timeout to prevent hanging
- OpenRouter chat completion has 60s fallback timeout when no signal provided
- OpenRouter JSON parse failure gives clear error instead of crash
- EPUB parser uses direct children for list items (fixes nested list flattening)
- Tooltip overflow protected with max-width, hidden overflow, and ellipsis
- Remove dead Unicode ellipsis check from sentence splitter

### Added
- E2E tests: CJK splitting, mixed scripts, API timeout/JSON safety, tooltip overflow, progress cleanup, overlay keyboard blocking, abbreviations, decimals, empty input (19 new, 191 total)

## [1.3.14] - 2026-04-02

### Fixed
- Arrow keys no longer navigate chapters when settings/explanation/language modal is open
- Model change in settings now propagates to translation effect (translate_batch in deps)
- Explanation popover closes when language or level changes in settings
- Empty chapter now shows message instead of blank reading area

### Added
- E2E tests: overlay keyboard blocking, model change, empty chapter, theme, navigation (22 new, 160 total)

## [1.3.13] - 2026-04-02

### Fixed
- Word tooltip now visible on mobile touch-and-hold (force_visible prop)
- TOC flattened from nested epubjs tree, dropdown matches by href not index
- EPUB upload validation is now case-insensitive (.EPUB, .Epub accepted)

### Added
- E2E tests: TOC labels, epub validation, word tooltip (115 total)

## [1.3.12] - 2026-04-02

### Fixed
- Destroy epubjs Book instance on unmount to prevent memory leaks
- API key Save/Cancel buttons now meet 44px touch target spec

## [1.3.11] - 2026-04-02

### Fixed
- EPUB parser skips script/style/noscript/svg/math/canvas/template tags
- Swipe navigation suppressed during long-press to prevent accidental chapter nav
- Chapter load failures now show user-visible error instead of blank page

### Added
- E2E tests: tag filtering, chapter error feedback, long-press stability (112 total)

## [1.3.10] - 2026-04-02

### Fixed
- Sentence splitter no longer breaks on initials like "J.K." or "U.S.A."
- Sentence splitter now splits on quote boundaries (e.g., 'said Bob. "How?"')
- Sepia theme accent color changed from cyan to warm goldenrod

### Added
- E2E tests: sepia accent color, sentence splitter initials (109 total)

## [1.3.9] - 2026-04-02

### Fixed
- Translation cache entries now properly cleaned on book delete (book_ prefix mismatch)
- Word lookup requests cancelled via AbortController on rapid hover and unmount

### Added
- E2E tests: cache cleanup on delete, word hover abort, level labels, progress accuracy (107 total)

## [1.3.8] - 2026-04-02

### Fixed
- Add .catch() on get_progress() to prevent app hang if IndexedDB fails
- Explanation popover now closes when navigating to a different chapter
- Guard against division-by-zero on empty spine in progress calculation
- Load Merriweather font from Google Fonts (was offered in settings but not loaded)

### Added
- E2E tests for popover-close-on-nav and Merriweather font (102 total)

## [1.3.7] - 2026-04-02

### Added
- E2E tests: offline banner, explanation popover content, model setting, drag-drop zone, chapter loading (100 total)

## [1.3.6] - 2026-04-02

### Fixed
- Theme validation rejects invalid values from corrupt localStorage
- Remove unused `visible_ids` parameter from translation hook

## [1.3.5] - 2026-04-02

### Fixed
- EPUB title fallback now strips `.epub` only at end of filename (regex)
- Drag-and-drop highlight no longer flickers on child elements (enter/leave counter)
- Concurrent file uploads blocked while one is already processing

### Added
- E2E tests for title fallback and upload guard (94 total)

## [1.3.4] - 2026-04-02

### Fixed
- Book deletion now cleans up orphaned translations and progress from IndexedDB
- Reading progress saved on tab close/navigation via pagehide handler
- TOC dropdown no longer overflows on narrow mobile viewports (320px)
- Long content no longer overflows reading area horizontally

### Added
- E2E test for deleted book redirect (92 total)

## [1.3.3] - 2026-04-02

### Fixed
- Catch-all route redirects unknown URLs instead of blank page
- Nonexistent book_id now redirects to library instead of loading forever
- React StrictMode race condition in book loading state
- Corrupt localStorage no longer crashes app on startup
- Timer cleanup on Sentence unmount prevents memory leaks

### Added
- E2E tests for route catch-all, missing book, corrupt storage (91 total)

## [1.3.2] - 2026-04-02

### Fixed
- Language default changed from code "es" to full name "Spanish"
- PWA manifest now references actual icon files (SVG + PNG 192/512)

### Added
- PWA icons: 192x192 and 512x512 PNG generated from SVG
- E2E tests for language default and PWA icon accessibility (88 total)

## [1.3.1] - 2026-04-02

### Fixed
- System prompt role now matches spec ("language teacher")
- Chapter loading indicator no longer stuck on missing spine item
- Unmount-safe async in reading progress restoration

### Added
- 35-test browser walkthrough covering all app flows (85 total)

## [1.3.0] - 2026-04-02

### Added
- Tap-edge chapter navigation — click left/right 12% of reading area
- E2E test for tap-edge navigation (51 total)

## [1.2.1] - 2026-04-01

### Added
- E2E tests for swipe nav, word hover, tap resilience, settings persistence (50 total)
- E2E tests for offline cache, font family change, invalid key rejection

### Fixed
- API key update in settings now validates before saving

## [1.2.0] - 2026-04-01

### Added
- Mobile word tooltips via touch-and-hold on translated words
- API key view (masked) and update in settings drawer
- Full-chapter translation (removed 50-sentence cap)
- E2E tests for level/language change and API key management (42 total)

### Fixed
- React hooks called after conditional early return in Sentence component

## [1.1.0] - 2026-04-01

### Added
- E2E test suite with Playwright (34 tests across 6 spec files)
- Swipe navigation for mobile chapter browsing
- Escape key returns to library from reader
- Richer progress display showing chapter position (X / Y · Z%)

### Fixed
- EPUB TOC pages rendering as garbled text (nav element not recursed)
- Missing space between adjacent sentences in reader
- Translation requests firing too rapidly during fast navigation (added 300ms debounce)
- Favicon 404 error (switched from missing .ico to .svg)

## [1.0.0] - 2026-04-01

### Added
- Onboarding flow with OpenRouter API key validation
- Book library with EPUB upload via drag-and-drop or file picker
- EPUB parsing with metadata extraction (title, author, cover, TOC)
- Custom sentence-level reader with chapter navigation
- LLM translation engine via OpenRouter with 4 proficiency levels (A1–C2)
- Translation caching in IndexedDB for offline access
- Tap-to-toggle between translated and original sentences
- Word hover tooltips with on-demand dictionary lookup
- Long-press explanation popover with phrase-by-phrase breakdown
- Settings drawer (font size, font family, theme, language, level, model)
- Three reading themes: light, dark, sepia
- Reading progress persistence per book
- Keyboard navigation (arrow keys for chapters, Escape to close)
- PWA support with service worker and offline banner
- Mobile-responsive layout with 44pt touch targets
