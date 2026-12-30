<div align="center">

# Gratis Reader

**Read any book in the language you're learning, rewritten for your level.**

[**reader.gratis.sh**](https://reader.gratis.sh)

[![Deploy](https://github.com/actuallymentor/gratis-reader/actions/workflows/deploy-web.yml/badge.svg)](https://github.com/actuallymentor/gratis-reader/actions/workflows/deploy-web.yml)
[![Version](https://img.shields.io/github/package-json/v/actuallymentor/gratis-reader?label=version)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

---

## TL;DR

Open one of 1,857 Project Gutenberg classics or add an EPUB, choose a language and a level, read. An LLM rewrites each sentence for that level instead of translating it literally. Tap a word for its meaning, hold a sentence for the original.

Reading is by invitation: the owner runs one small server that holds the [OpenRouter](https://openrouter.ai) key and gives every reader a monthly limit. Readers need no key and no account.

## Features

- **Five levels**, from "Caveman" (A0) to "Adult" (C1–C2). Short and simple, always correct grammar.
- **Touch the text**: tap a word → meaning · hold a sentence → original · tap the original → back · hold the original → why it was translated this way.
- **Easier**: rewrite one difficult sentence a level lower.
- **Real pages**: swipe, tap the arrows or use the keyboard. Never scroll.
- **Invitations**: a link signs someone in, and can open a book in the language and level you picked for them.
- **Shared translations**: a sentence one reader translated is free and instant for the next.
- **Continue anywhere**: your place follows you to your other devices.
- **Offline**: installable; save a chapter and read it without internet.
- **Any language**, with dialects (e.g. Kosovar Gheg Albanian). **Light / dark / sepia / system** themes.

## Stack

| | |
| --- | --- |
| UI | React 19, styled-components, Zustand |
| Books | epub.js, IndexedDB |
| Server | One Cloudflare Worker with a SQLite Durable Object |
| LLM | OpenRouter chat completions, batched per paragraph |
| Build | Vite, vite-plugin-pwa |
| Tests | Playwright |
| Hosting | Cloudflare Workers, app and API on one address |

## Development

```sh
npm ci
npm run dev        # the app, http://localhost:5173
npm run server     # the API, reads OPENROUTER_API_KEY and OWNER_CODE from .env.local
npm test           # Playwright; starts the app, the API and a stand-in for OpenRouter
npm run build
```

Classic library catalogue:

```sh
npm run gutenberg            # fetch metadata + covers + EPUBs
npm run gutenberg:variants   # regenerate cover sizes only
npm run gutenberg:trim       # shrink the catalogue JSON only
```

## Deploy

Push a `package.json` version bump to `main`. GitHub Actions builds and deploys to Cloudflare. **Settings → Version** in the app shows the deployed commit.

GitHub secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

Worker secrets (Cloudflare dashboard → the Worker → Settings → Variables and Secrets):

| Secret | What |
| --- | --- |
| `OPENROUTER_API_KEY` | Pays for all reading. Give the key a monthly limit at OpenRouter as a second safety net, and include BYOK usage in it if you linked a provider key |
| `OWNER_CODE` | Your own password, 20+ letters, digits, `-` or `_`. Make one with `openssl rand -hex 24` |

Then open `https://<your site>/#invite=<OWNER_CODE>` once per device, and invite people under **Settings → People**.

## Notes

- Books stay on the reader's device. Only the sentences being read are sent, to the server and on to the model.
- The server keeps translations under a hash. It does not store the original text or who read it.
- Reading places are stored per person: a number for the book, the chapter and the position. Titles of uploaded books never leave the device.
- The monthly limit is in `worker/ledger.js`, the models to choose from in `worker/open_router.js`.
- [CHANGELOG.md](CHANGELOG.md) · [SPECIFICATION.md](SPECIFICATION.md)

## License

[MIT](LICENSE)
