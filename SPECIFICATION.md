# Gratis Reader: specification

> Read any book in the language you are learning, rewritten for your level.

The feeling to protect: **a book you read, where one touch helps**. Not a translation tool. Translation is deliberately not literal: a toddler gets a toddler's sentence.

## Pages

| Address | What | Who |
| --- | --- | --- |
| `/` | Welcome, invitation field, a paragraph to try (saved text, costs nothing) | Everyone |
| `/#invite=…` | Signs in, then opens `/welcome` or `/library` | Invited |
| `/welcome` | The book the owner picked | Invited, first visit |
| `/library` | Current book, own books, 1,857 classics, add an EPUB | Invited |
| `/read/:id` | The reader | Invited |
| `/people` | Invite, costs, limits, model | Owner |

## Reader

**Touch**

| On | Tap | Hold |
| --- | --- | --- |
| A word | Its meaning, with Original · Easier · Explain | |
| A translated sentence | | The original |
| An original sentence | Back to the translation | Explanation |

- A resting mouse shows a meaning too. Every action also has a button, so nothing depends on holding.
- **Easier** rewrites one sentence a level lower and is remembered. **My level** undoes it.
- **Pages** are CSS columns. Nothing scrolls down. The place in the book is a sentence, not a page number: text size, screen size and arriving translations move the page numbers, never the reader.
- **Waiting text** is the pale original.

**Levels**

| Level | Longest sentence | Words |
| --- | --- | --- |
| A0 Caveman | 4 words | 200 most common |
| A1 Toddler | 7 | 500 |
| A2 Primary Schooler | 12 | 1,500 |
| B1-B2 High Schooler | 20 | Everyday |
| C1-C2 Adult | The author's | All |

Grammar is correct at every level. The rules live in `src/modules/prompts.js`, for the app and the server.

## Translating

- **What**: the words on the page and twice as many after them, also into the next chapter. Nothing else, unless the reader saves a chapter or turns on Turbo Mode.
- **How**: whole sentences, at most 8 of one paragraph per request, with the paragraph as context, at most 5 requests at once.
- **Order of looking**: this device → shared on the server → the model.
- **Failure**: a missing sentence is tried again alone after 3, 10, 30 and 60 seconds. Limit reached, switched off, signed out or no credit stops everything with one notice.

## Server

One Worker (`worker/`) next to the static site, one SQLite Durable Object (`Ledger`).

| Endpoint | For |
| --- | --- |
| `POST /api/join` · `POST /api/leave` · `GET /api/me` | Invitation in, HttpOnly cookie out |
| `POST /api/translate` · `/words` · `/explain` | Reading. Fixed prompts: the server is no general door to the model |
| `GET` · `PUT /api/places` | Continue on another device |
| `GET` · `POST /api/people`, `POST /api/people/change`, `PUT /api/model` | Owner only; others get 404 |

- **Money**: $3 per person per month (`worker/ledger.js`). Counted from the price OpenRouter reports, including what a linked provider key is charged. Shared translations are free. The bill comes after the answer, so a reader has at most 10 paid requests running: only those can go over the limit.
- **Stored**: hashes of invitations, never the invitations; amounts per month; places; translations and meanings under a hash of sentence, languages, level and prompt. A place names a classic by its Gutenberg number, an upload by a number made from the file; the owner's page shows neither.
- **Not stored**: original text, chapter names, titles of uploaded books, who read which translation, explanations (they quote the original).
- Only requests from the site itself are accepted.
- An invitation opened by someone who is already signed in asks before it changes who is reading.

## On the device

| Where | What |
| --- | --- |
| IndexedDB | Books, covers, parsed chapters, translations, meanings, explanations, places |
| localStorage | Name, display settings, last language and level |
| Service worker | The app itself, so it opens offline |

## Known limits

- One device is for one person: whoever signs in sees the books already on it. Places are never sent to the server under another name.
- With two devices reading at the same moment, the last page turned wins.

## Not planned

Accounts with passwords, payments, MOBI, PDF, reading aloud, word lists, bookmarks.
