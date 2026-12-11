# Casefile

Casefile is a browser-only investigation workspace. Arrange photographs, PDF documents, web links, text notes, and other files on a canvas. Connect cards with red ropes, search across notes and tags, or review evidence by date in the timeline.

## Run

Serve the checkout with Python 3.

```sh
python3 -m http.server 3000 --bind 0.0.0.0
```

Open `http://localhost:3000/`. The sample case is fictional. Use the plus button beside Case Files to start a new case.

## Build or use offline

```sh
python3 build.py
```

Deploy the contents of `site/` to any static host. GitHub Actions builds this folder for GitHub Pages. For a portable offline copy, open `site/casefile.html` directly in a modern browser. The single file contains the app and sample artwork.

## Save and share

Edits are stored in the current browser using local storage. Casefile has no accounts, backend, database, or external runtime dependencies. Browser storage can fill up quickly with attachments. If that happens, the board stays available in memory and prompts you to export before closing.

Use **Export → Download case file** to save a JSON file with all attachments and connections. Upload that file manually to Google Drive or share it independently. Anyone with a copy can restore it via **Import case**. Exports contain the original evidence, so use appropriate sharing permissions. Google Drive may require its own account to upload.
