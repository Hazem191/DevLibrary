# DevLibrary

A personal technical knowledge base for Windows 10 and 11. Paste lessons from ChatGPT or anywhere
else, organise them into libraries, categories, topics and lessons, track what you have learned,
study from them with a built-in timer, and print proper study books.

Everything is local. No account, no cloud, no telemetry.

---

## What it does

- **Libraries → categories → topics → lessons.** Every lesson holds rich text, tags, related
  lessons, an understanding score and a learning status.
- **Learning status per lesson** (not started / in progress / learned / needs revision) with an
  understanding score, so the app knows what you actually know.
- **Revision Center**: lessons come back for review on a spaced schedule you control.
- **Study timer**, always in the top bar: start, pause, إنهاء, and an optional target in minutes.
  It counts up, so the time saved is the time you actually studied, not the target. Each session is
  saved against the lesson or stage you were in, and you can also add time by hand for studying you
  did before the timer existed.
- **Study Log**: minutes today, over the last 7 days and in total, broken down per stage and per
  day, with the recent sessions listed and removable.
- **Quick Capture**: dump a thought or a pasted snippet now, file it into a lesson later.
- **Code snippets** library with syntax highlighting.
- **Search** across everything, keyboard-first (Ctrl+K).
- **Export Center**: print or export a library, topic or selection as a study book (HTML, PDF,
  DOCX, Markdown).
- **Arabic and English interface**, right-to-left layout, Arabic-first strings.

## How to run it

This is a portable build: there is no installer and nothing is written outside your user folder.

1. Unzip `DevLibrary-1.4.1-Windows-x64.zip`.
2. Open the folder and run `DevLibrary.exe`.
3. Windows SmartScreen may warn you the first time because the build is not code-signed: choose
   *More info* → *Run anyway*.

Your data lives in `%APPDATA%\DevLibrary\data` as a single SQLite file, with automatic backups in
`%APPDATA%\DevLibrary\data\backups`. To move the app, copy that folder with it.

## Development

```bash
npm install          # Electron and the packaging tool are dev dependencies
npm start            # run the app from source
npm run pack:win     # build the portable Windows folder into dist/
```

The source is plain JavaScript: Electron main process in `src/main`, the renderer in
`src/renderer` (no framework, no bundler), the preload bridge in `src/preload.js`.
Data is a single SQLite file handled by `sql.js` in `src/main/db.js`; the schema and its
upgrades live there. `tools/pack-win.js` stages a production-only copy, prunes what the app
never loads, and packages it with `@electron/packager`.

## Requirements

Windows 10 or 11, 64-bit. No runtime to install, no internet connection needed.

## Notes

- The app stores everything locally; it never sends anything anywhere.
- A fresh install starts empty apart from the app's own welcome library.
