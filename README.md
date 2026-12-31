# @zmskco/dsh-mindmap

[![npm version](https://img.shields.io/npm/v/@zmskco/dsh-mindmap.svg)](https://www.npmjs.com/package/@zmskco/dsh-mindmap)

**mindmap** is a native, keyboard-first mind-map workspace for **DeepSeek Harness (DSH)**. The package is named [`@zmskco/dsh-mindmap`](https://www.npmjs.com/package/@zmskco/dsh-mindmap); its display name is **mindmap**. It adds a **mindmap** entry to the global left sidebar and opens as a dedicated full-page workspace powered by DSH's own slots, locale service, document portal and theme tokens. New maps are stored in the active session's workspace, and an individual map imported from disk keeps its original path and auto-saves there.

![A colorful mind map branching around one central idea](docs/preview.svg)

## Features

- **Keyboard-first editing** — grow a complete map with Tab, Enter, F2, arrows, Delete, copy/cut/paste, undo/redo and fold. Editing stays inline on the canvas.
- **Automatic layout** — Balanced, Free, Right and Left structures. Balanced topics keep ranges together; Free keeps each main topic on its chosen side.
- **Four-sided connectors** — Parent/child lines choose top, bottom, left or right edges from the two boxes' actual positions. Ordinary branches keep entering and leaving through their side edges; when a topic is dragged above, below or to the other side of its parent, the line switches to the facing edges and curves outside the boxes instead of passing behind them. Relationship arrows pick their edges from the actual positions too.
- **Auto-align and free positioning** — With auto-align on, dragging a topic onto another topic makes it a child, and dropping it between siblings reorders it. Turn auto-align off to place topics freely with manual offsets; **Reset layout** clears them.
- **Notes** — Markdown notes opened from the topic corner mark, the Note button, or Ctrl/⌘+Shift+N, with a live preview. Notes travel with their topic and never consume canvas space.
- **Callouts, highlights and folding** — Short bubble callouts above topics, theme-aware highlight halos, and clickable collapse badges that show how many topics are hidden.
- **Summaries and boundaries** — Select one or more siblings (Ctrl/⌘-click), then add a summary brace or a titled boundary. Both span the full range from the first to the last selected sibling, follow reordering, and move as a unit with their topics.
- **Relationships** — Connect any two topics, even on different branches, with a curved, labeled arrow.
- **Markdown clipboard and outlines** — Ctrl/⌘+C and Ctrl/⌘+X copy the selected branch as a Markdown bullet list (notes become blockquotes). Ctrl/⌘+V turns a clipboard outline into children of the selected topic and joins Markdown notes back to topics.
- **Import and export** — JSON keeps the complete map or the whole library. Markdown excels at quick capture and outline exchange. Use **Import & export** in the top bar or map panel. Importing one JSON map from disk keeps its original path and edits save in place; library and Markdown-outline imports create independent new maps.
- **Six built-in themes** — Classic, Pastel, Ocean, Sunset, Forest and Monochrome, each with a complete paper, branch, summary, boundary, relationship, callout and highlight palette.
- **Multiple maps** — Tabs under the top bar show every open map and switch between them; **New map** adds another tab from five starting points (Blank, Project plan, Weekly review, Decision, Welcome tour), and **Recent** floats a panel listing `.mindmap.json` files in the current workspace's `mindmaps` folder with each map's name, path and last edited time. JSON import and export handle single maps and whole libraries.
- **Native DSH fit** — Uses host light/dark tokens for all chrome, the host locale service for English and Simplified Chinese, and the host document portal for dialogs and notices. Its only requests go to the local DSH Host's authenticated file route for workspace and imported files; it makes no external network requests and loads no CDN assets.

## Install

Requires DSH **0.4.1-alpha.1** or a compatible 0.4.x release (`engines.dsh: ^0.4.1-alpha.1`).

1. In DSH open **Plugins → Add plugin** and install `@zmskco/dsh-mindmap`.
2. Click **mindmap** in the left sidebar's global panels.

To install from a local source directory, open **Plugins → Add plugin** and select this package directory (`D:\Learn\dsh-mindmap` in the current checkout).

For a linked local checkout, rebuild and recompose the profile after changing source:

```sh
npm install
npm run build
```

Then re-enable/refresh the installed bundle from **Plugins**, or call the plugin manager's recompose action. The browser bundle is `client.js`; no CDN, font or image download is needed.

## Using the workspace

### Maps and layout

- The top bar holds the editable map title, file or local save status, undo/redo, **New map**, **Recent**, **Import & export**, **Shortcuts** (keyboard icon + text) and the inspector toggle.
- Open maps appear as tabs directly under the top bar; clicking a tab switches maps without reloading disk copies. **Recent** floats a panel listing `.mindmap.json` files in the active session workspace's `mindmaps` folder, showing each map's name, path and last edited time.
- The **Map** tab of the inspector (导图) holds the title, structure, theme, auto-align switch, reset action, statistics, and the current map's workspace file path and save status.
- Click **Auto layout / Free positions** at the bottom right of the canvas to flip the placement mode.
- The map canvas fills the full workspace width; the left library sidebar has been removed. On narrower desktop windows (below about 2000 CSS px) the inspector starts closed. Open it from the top-bar panel button; a note shortcut or the note marker opens it automatically.

### Keyboard shortcuts

Shortcuts work while the canvas has focus. While you are typing, Enter, Tab and Escape edit text instead.

| Keys | Action |
|---|---|
| Tab / Insert | Add a child |
| Enter | Add a sibling below (adds a child when the central topic is selected) |
| Shift+Enter | Add a sibling above |
| F2 / Space | Edit the selected topic, boundary title or relationship label |
| Ctrl/⌘+Shift+N | Add or edit the selected topic's note |
| Delete / Backspace | Delete the selection (multi-selection deletes every selected topic) |
| Ctrl/⌘+D | Duplicate the selection; on the central topic, duplicate the whole map |
| Ctrl/⌘+/ | Collapse or expand the branch |
| Arrow keys | Move the selection spatially / structurally |
| Shift+Arrow keys | Extend the selection to the next topic (keyboard multi-select) |
| Alt+Up / Alt+Down | Move a topic or boundary with its topics among siblings |
| Alt+Left / Alt+Right | Promote or demote (mirrored on the left side) |
| Ctrl/⌘+C, Ctrl/⌘+X | Copy or cut the selected branch as Markdown |
| Ctrl/⌘+V | Paste a Markdown outline as children of the selection |
| Ctrl/⌘+Z, Ctrl/⇧Z or Ctrl+Y | Undo / redo |
| F | Fit the whole map |
| ? | Open the shortcut sheet |

While editing text: Enter saves, Tab saves and adds a child, Shift+Enter adds a line, and Escape cancels. When editing a callout, Enter saves and Shift+Enter adds a line too.

### Selecting several siblings

Click the first topic, then Ctrl/⌘-click additional siblings. Keyboard users can hold Shift and press an arrow key to extend the selection instead. The inspector shows the count. **Summary** and **Boundary** are enabled for selected topics on the same side that share one parent. A summary cannot overlap another summary; boundaries may nest completely but cannot partially overlap.

### Drag and drop

- Hover another topic's middle to make the dragged topic its child. Highlight appears in the selection color.
- Hover the area between sibling topics to place it before or after the highlighted row.
- Dropping on the central topic makes the dragged topic a main topic again. In the Free structure, the side of the drop point decides its side.
- With **Auto-align** off, dropping in empty space stores a manual offset instead.

### Import and export

The Import & export dialog offers:

- **Export a copy (JSON)** for this map or the whole library. Download files omit local paths and viewport state.
- **Copy as Markdown** / **Download Markdown** for the current map.
- **Import from disk** for JSON, by file path. Absolute paths work directly; with an active session workspace, relative paths resolve against that workspace directory.
- **Import a Markdown outline** from the text box, either as children under the selected topic or as a new map.

Importing one map file reads and validates it on the Host first, then opens it as the current map; edits save back to the same path about 0.35 s later. Importing a library file turns its entries into independent new maps, each saved under the workspace `mindmaps` folder; Markdown-outline imports also create new workspace files. Entries that are not valid maps are skipped, the number of imported maps is reported, and a file with no valid maps keeps the dialog open with an error. The Map tab also lists every summary, boundary and relationship, so they can be selected and edited without pointing at the canvas.

Markdown output is a nested bullet list with tabs. Notes become blockquotes under their items. Callouts, summaries, boundaries, highlights, manual offsets and relationships stay only in JSON.

## Data and limitations

- **New maps save in the session workspace.** The workspace is the current main-view session's working directory: its projected `workingDirectory` first, then its `cwd`, then the path of the workspace group that owns it. New maps, duplicates, template maps and maps created from a Markdown outline are saved as `<workspace>/mindmaps/<title>.mindmap.json`; name collisions get `-2`, `-3` and so on. The Map tab shows the current map's file path and save status.
- **Imported single maps edit in place.** Importing one JSON map by path keeps its original absolute disk path. It is read from disk when first opened; every later edit is written back about 0.35 s later; reopening the panel or refreshing reads that file again. If the browser cache still holds an edit that was not yet written to disk, reopening writes that edit back instead of replacing it with older disk content. If the file is missing, invalid or cannot be written, the top bar and inspector show an error while the cached browser copy stays editable.
- **Library and outline imports are copies.** Importing a library JSON turns each map into an independent new map saved as its own workspace file; the library file's path is not retained. Maps created from, or extended with, a pasted Markdown outline also save as workspace files.
- **Without an active workspace, storage falls back to local.** If no main-view session provides a directory (for example, with no session open), maps stay in this browser only and the top bar says **Local only**. Once a session workspace becomes available, maps not yet bound to a file are created there automatically.
- **Browser cache is still kept.** The `dsh-mindmap:v1` key in `localStorage` holds the map contents and file-path index, normally written within ~0.2 s, and serves as an offline or read-failure cache. It does not sync across browsers, devices, profiles or users. Clearing site data or using a private window removes the browser cache and path index, but disk files remain and can be imported again by path. Closing the panel flushes disk writes and the cache snapshot that were still inside the debounce window.
- **Failures are visible.** With a workspace or bound file, the top bar and inspector show that file's loading, saving, saved, missing or error state; a failed disk write keeps the cached copy and raises an error. Without a workspace, the browser-local save status is used, and a failed cache write also raises a notice.
- **No external-change merging.** A bound file is read when the map is first opened or the view is reopened. If another program changes the same file while DSH has it open, the next auto-save overwrites that external change.
- **File operations belong to the local Host.** Reads and writes run in the Host process serving DSH and can reach only paths that process can access; remote execution hosts are not supported, and file operations always use the local Host. One request is limited to 20 MiB and one map file to 16 MiB; exceeding either shows a file error. Files reached through symbolic links are not accepted for import or save, so the link itself is never replaced.
- **Built-in themes only.** There is no custom-theme editor or theme JSON import/export yet.
- **Fixed shortcuts.** The shortcut sheet reflects the defaults; remapping is not included.
- **No Obsidian vault integration.** Markdown notes support links, but the Obsidian `[[...]]` link suggester, vault attachment embeds and multi-map Excalidraw drawings are not part of this workspace.
- **No raster/vector image export.** Use JSON or Markdown for interchange.
- **HTML in notes is not rendered.** Markdown is escaped and rendered safely; only http(s) and mailto links are made clickable.
- **Relationships stay within one map.** Separate maps have no cross-map relationship arrows.
- **Connector ports are automatic.** Parent/child lines and relationship arrows pick their edges as topics move; there is no per-line control to pin a particular endpoint.
- **Undo history is session-local** (80 snapshots for the current map) and resets when switching maps.
- **Canvas accessibility is application-style.** The canvas announces the current selection, supports arrow-key navigation, Shift+arrow multi-select and the object list in the Map tab. Dragging, free positioning and pointer-based hit targets on the drawing still need a pointing device.

## Architecture

- `client.js` is the single browser artifact. It is produced by `scripts/build.mjs` and registers a lazy factory through `window.__ModuleLoader__.load` under the `@zmskco/dsh-mindmap` module id. Only `react` is external; every other module is bundled.
- `index.js` is the Host half and registers the owner-authenticated `POST /api/mindmap/file` route. `src/host-files.js` implements path resolution, single-map validation, exclusive creation of unique names under `<workspace>/mindmaps`, overwrites via a temporary file plus rename, and re-checks before every write that the target is still a single map (refusing to replace a library or an unrelated JSON file). A repeated create for the same map returns its existing file while the Host is running instead of making a duplicate. `src/fileClient.js` is the browser caller.
- `src/fileSync.js` handles disk synchronization: creating files, binding paths, initial reads and validation, distinguishing cached dirty edits from disk-confirmed content with persisted fingerprints and writing the dirty copy back, debounced serialized auto-save, forced flushing when the view closes, and deduplicated error notices. `src/workspacePath.js` resolves the directory from the current main-view session (including a subagent Session opened in the main view) and its workspace group.
- `src/model.js` owns the normalized map document and all pure edit operations.
- `src/layout.js` is pure geometry (adapted from Excalidraw Mind Map, MIT). `src/measure.js` measures text deterministically and feeds that geometry, so inline editing, drag hit-testing and rendered boxes agree.
- `src/outline.js` converts Markdown outlines in both directions.
- `src/state.js` is a reducer with undo/redo, selection, editing state, library actions, import normalization, file-path metadata, disk-hydration state merging and storage. Disk files and JSON exports omit runtime path and viewport metadata.
- `src/Canvas.jsx`, `Inspector.jsx`, `Dialogs.jsx` and `MindmapApp.jsx` make up the React UI. `src/styles.js` contains the theme-token-only host chrome.
- `src/locales.js` holds the English and Simplified Chinese UI dictionaries. `locale/*.json` holds the plugin-manager metadata and detail links.

## Development and verification

```sh
npm install
npm test          # 108 tests: model, state, layout, measurement, outline, locales, Host file route, file sync and DOM integration
npm run build     # bundle src/ into client.js
npm run check     # build, then run every test
```

The suite includes two jsdom integration tests that load the built `client.js` and mount the registered main page through the real module wrapper. The original smoke test covers inline editing and undo, summaries and map creation, notes, the export dialog, and pointer and keyboard paths. The file-backed UI test talks to the real Host file handler and verifies that a new map lands in the session workspace's `mindmaps` folder, that viewport-only changes do not write or make the canvas jump back to the selected topic, that an imported single map keeps its original path and saves in place, that reopening reads from disk without overwriting it, and that an edit made just before the panel unmounts is flushed. Separate unit tests cover the Host file route, the synchronizer and file-aware reducer states, including local edits after a failed read, dirty-cache reloads, delete-then-import, UNC path aliases, symbolic links, library-path protection, repeated-create deduplication, subagent ancestor resolution, in-flight writes at unmount, and recovery from a failed Windows replace. Layout tests also cover left-descendant side inheritance and selecting top, bottom, left or right connector edges from the boxes' positions. The plugin was also exercised in the running DSH 0.4.0-rc.1 Web GUI: left-sidebar entry, template creation, inline keyboard editing, child and sibling creation, mouse reparenting, inspector updates, and map deletion all worked. A second live check confirmed that a new map was created in `D:\Learn\dsh-mindmap\mindmaps`, renamed and written back; that a map imported from a temporary directory kept its original path and wrote its edit back to the same file; and that the verification maps and temporary file were removed while the original three maps and their workspace files remained. The connector fix was checked in the same GUI as well: left-side descendants now connect from the parent's left edge to the child's right edge, topics moved above or below their parent use the top or bottom edges, and lines no longer pass behind boxes. For DSH 0.4.1-alpha.1 the manifest requirement was raised to `engines.dsh: ^0.4.1-alpha.1`, and the plugin's slot registrations, locale service calls, theme tokens, session and workspace projections and Host file route were re-checked against that version's source and the running profile's live slot catalogue; rebuilding keeps all 108 tests passing.

## Credits

The automatic layout, balanced side splitting and Markdown outline grammar are adapted from [Excalidraw Mind Map](https://github.com/Dzoukr/ExcalidrawMindmapObsidianPlugin) by Roman Provazník (MIT). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). All other source, artwork, icons, translations and tests are original.

## License

MIT. See [LICENSE](LICENSE).
