# Zotero Quick Switcher user guide

[Home](../README.md) · **English** · [简体中文](usage.zh-CN.md)

Zotero Quick Switcher is a keyboard launcher for Zotero. Use one panel to find a paper, switch to a PDF you have open, jump to a collection or run a command. Search results show the matching text and the collections each paper belongs to.

[Installation and updates](#install-en) · [Quick start](#start-en) · [Search syntax](#syntax-en) · [Windows and workspaces](#windows-en) · [Settings and sync](#sync-en) · [Development](#dev-en)

**Collection shortcuts in 1.0.1** — In Zotero 11, press `Alt+/` and select a collection. Press `Shift+Enter` to open it in a new window or `Ctrl/Cmd+Enter` to open it in a new tab in the current window. Your original tab keeps its search and results.

![A search for canopy in 2025 returns three papers. The first two are selected. The third belongs to both Canopy mapping and Journal club.](demo/search-en.png)

The screenshot shows `canopy year:2025` in Zotero 11. The results show papers by [Velasquez-Camacho et al.](https://doi.org/10.1016/j.ufug.2025.129117), [Fu et al.](https://doi.org/10.1016/j.scs.2025.106857) and [Olson et al.](https://doi.org/10.1016/j.compag.2025.110200). The metadata comes from Crossref. The collections were created for this demo.

## Features

| Feature | What it does |
| --- | --- |
| Library search | Search the current library or all libraries, including RSS items. Combine filters for author, year, tag, publication, item type and collection. |
| Match highlighting | See what matched in the results, Zotero’s item list and the item details pane. Read snippets from abstracts, notes, annotations or attachment text. |
| Collection paths | See every collection an item belongs to. Shared parent paths appear once; direct memberships stand out. |
| Reading and previews | Preview a PDF, switch tabs or jump to a heading in the current view or a split pane. The outline follows your reading position and keeps parent headings visible when you search. |
| Workspaces (Zotero 11) | Save tabs, searches and reading positions across windows. Restore them in new windows while keeping your current work open. |
| Collections and commands | Open a collection, saved search or RSS feed. Run commands available from Zotero and its plugins in the current context. |
| Clipboard and batch actions | Open, locate or file several papers at once. Copy their PDFs, or copy citations and bibliography entries in your chosen CSL style. |
| Saved searches | Save a query, nest it under a collection or another saved search in the same library, or drag it to reorder it. WebDAV can sync this layout. |

<a id="install-en"></a>

## Installation and updates

**Quick Switcher 1.0.1** supports **Zotero 10.0.7 and later 10.x releases, and Zotero 11.x**. Native field syntax, cross-window controls and workspaces require Zotero 11. In Zotero 10, use [prefixes](#syntax-en) such as `@`, `#` and `:`. [See the compatibility tests](zotero-11-validation.md).

1. Download [zotero-quickswitcher-1.0.1.xpi][xpi]. If your browser offers to install the extension, right-click the link and choose **Save Link As**.
2. In Zotero, open **Tools → Plugins**, click the gear, choose **Install Plugin From File**, and select the `.xpi`.
3. Press `Alt+O` to open search. To change the shortcuts, search scope or appearance, open **Zotero Quick Switcher** in Zotero’s settings.

**Upgrading from an earlier version?** In **Tools → Plugins**, choose **Check for Updates** from the gear menu. Zotero reads the [update feed][updates]. You can also install the new XPI over your existing version.

<a id="start-en"></a>

## Quick start

Press `Alt+O`. Leave the search box empty to see recent reading. To find papers on canopy published in 2025, type `canopy year:2025` in Zotero 11 or `canopy :(2025)` in Zotero 10. Press `↓` to move into the results, or use `Alt+↑` and `Alt+↓` to select a paper. `Enter` opens its preferred PDF or EPUB, switches to the attachment’s tab if it’s already open, or selects the item in the library if it has no reader attachment. `Esc` closes the panel.

With the cursor in the search box and the first result selected, press `↑` to recall the previous query. Use `↑` and `↓` to browse; going past the newest query brings back your draft. The last 30 item searches stay on this device, including field filters and any selected scope.

If you copied plain text in the last three seconds, regular search shows it in gray. Press Space to keep the text, `Enter` to accept and act on it, or start typing to discard it. Under **Search → Use recently copied text**, you can turn suggestions off or set the time limit to between 1 and 60 seconds. Advanced search and the dedicated switchers don’t read the clipboard. Unaccepted suggestions stay out of your query history.

In Zotero 11, try [`by:Olson year:2025`](#fields-en) to search by author and year, or [`color:blue`](#hits-en) to see blue annotations. Press [`Alt+Shift+;`](#windows-en) to save your windows and reading positions as a workspace.

### Default shortcuts

| Shortcut | Mode | What it does |
| --- | --- | --- |
| `Alt+Shift+O` | Global search | Open a separate search window from another app while Zotero is running. |
| `Alt+O` | Item search | Find papers, read matching passages and preview PDFs. |
| `Alt+F` | Advanced search | Edit the current query in Zotero’s native condition editor. |
| `Alt+;` | Tab switcher | Filter open tabs, grouped by window in Zotero 11. |
| `Alt+Shift+;` | Workspaces | Open the workspace manager in Zotero 11 to preview, save or restore workspaces. |
| `Alt+'` | PDF outline | Find a heading and jump to it in the current view or a split pane. |
| `Alt+/` | Collection switcher | Find a library, collection, saved search or RSS feed and preview its items. |
| `Alt+P` | Command palette | Type a command name, or use `@` to pick Zotero or a plugin as the source. Press `Enter` to run the command. |

To change a shortcut, click it in settings and press the new combination. `Esc` cancels. On macOS, use `Option` for `Alt`. The global shortcut has its own setting; press `Backspace` or `Delete` while recording to disable it. On Windows the separate window opens on the screen containing the pointer. Drag its border to resize it or press `Esc` to hide it. Calling it up again reuses the same window.

The tab, outline and collection switchers use plain text, not the query syntax. The collection switcher starts at the selected collection or one containing the PDF you’re reading.

<a id="windows-en"></a>

### Windows and workspaces (Zotero 11)

- **Switch tabs.** Press `Alt+;` to find a library, collection, saved search, reader or note tab. A single window has no window number. Select the pinned library or collection heading and press `Enter` to return to the library. With multiple windows you can sort by recent use, limit results to this window or move an unpinned tab to another window. The `;(*)` item filter searches open documents only.
- **Send results to a library tab.** Click **Show all results in Zotero** to use the current library view. `Ctrl/Cmd`-click opens a new library tab and `Shift`-click opens a new window. Use the adjacent `▾` to pick an existing library tab or create one in a specific window. Navigate with the arrow keys, confirm with `Enter` or dismiss with `Esc`. Sending results to an existing tab replaces its query.
- **Save a workspace.** Press `Alt+;`, click the bookmark button, enter a name and press `Enter`. This saves all main windows and keeps the tab filter and selection in place.
- **Manage and restore.** Press `Alt+Shift+;` to open Workspaces. Use `↑/↓` to preview tabs, searches and PDF pages in each window. Press `Enter` to restore. You can also rename, update or delete a workspace here. In `Alt+P`, search for “workspace” or a saved name for direct access.
- **What gets saved.** Restoring opens new windows with the saved tab order, pins, active tabs, collections, filters and reading positions. Existing windows stay open. Missing items and collections are skipped. Only manual saves update `quickswitcher-workspaces.json` in the local Zotero profile. This file stays outside WebDAV sync.

![The Canopy journal club workspace previews two windows and six tabs, including searches, a pinned PDF and reading positions.](demo/workspaces-en.png)

The windows, tab names and page numbers are examples. Blue dots mark the active window and the selected tab in each window at the time of saving.

### Following the PDF outline

Press `Alt+'` to open the outline at the section you’re reading. In split view, it uses the active pane. Subheadings are indented and page numbers line up on the right. Searching highlights matches in heading text and keeps the parent headings, so you can tell two sections with the same name apart.

Both the switcher and Zotero’s outline sidebar leave the active heading alone while it’s in the top half of the viewport. When it moves outside that area, it scrolls to the top. Once the sidebar reaches the bottom, automatic scrolling stops there; you can still navigate with `↑` and `↓`.

### What Enter does

| Mode | `Enter` | `Shift+Enter` | `Ctrl/Cmd+Enter` | `Alt+Enter` |
| --- | --- | --- | --- | --- |
| Item search | Open the reader attachment | Open the PDF in a new window | Select the item in the first collection it belongs to | Open the DOI, or the URL if there’s no DOI |
| Tab switcher | Switch to the tab | Open the PDF in a new window | Unassigned | Open the DOI, or the URL if there’s no DOI |
| PDF outline | Jump to the heading | Open the heading in a split pane | Unassigned | Unassigned |
| Collection switcher (Zotero 11) | Open the collection | Open in New Window | Open in New Tab | Unassigned |
| Collection switcher (Zotero 10) | Open the collection | Open its parent | Unassigned | Unassigned |

In Zotero 11, select several collections or saved searches in the collection switcher (`Alt+/`). `Shift+Enter` opens them together in one new window. `Ctrl/Cmd+Enter` keeps them in the current window. Both shortcuts open one tab per selection and show the first tab.

Upgrading preserves custom collection shortcuts. To keep using `Shift+Enter` for the parent, choose **Parent collection** under **Switchers → Collection → Enter actions**.

In Zotero 11, `Shift+Enter` can open a second copy of an open PDF in a new window while preserving your place in the original. Library, collection, saved-search and note tabs offer only the switch action.

Under **Search** and **Switchers**, you can reassign a combination, leave it blank or give the same action more than one shortcut. In item search and the tab switcher, you can also assign a shortcut to copy a PDF, citation or bibliography. The outline splits the reader side by side or top to bottom according to the window’s proportions. Click the `×` at the top right of the split to return to one pane.

### Selecting and filing several items

These shortcuts work in item search and in the tab, outline and collection switchers:

- Use an arrow key to move to the results, then press `Space` to toggle the current row. Arrow keys retain the checked rows as you move. `Ctrl/Cmd+Space` and `Ctrl/Cmd+click` also toggle a row; `Shift+↑/↓` and `Shift+click` select a range.
- After checking an item or moving to the results with an arrow key, press `Ctrl/Cmd+A` to select every match, including results that haven’t loaded yet. Click the query box or use `←/→` to move the text cursor to resume editing. `Space` then types a space and `Ctrl/Cmd+A` selects the query text.
- If an action fails for some items, they stay selected for another try. Changing the query or selection stops the rest of the batch. When locating several papers, the plugin opens a collection containing the first paper, selects the papers visible there and leaves the others pending.

To file several papers together, select them and click the folder with a plus sign at the bottom right. Type a collection name or part of its parent path. If you enter several words, all must match. Press `Enter` to add the papers to the highlighted collection. To create a top-level collection, type its name and press `Ctrl/Cmd+Enter`. The picker accepts regular collections in the same library only. Filing keeps the papers’ existing memberships and doesn’t add duplicates. Finishing or cancelling with `Esc` returns you to your search and selection.

<details>
<summary>File the two selected papers in Journal club</summary>

![Filtering by the parent collection Canopy studies with Journal club highlighted. The preview shows one paper already there and the footer shows two selected for filing.](demo/file-en.png)

</details>

### Copying PDFs, citations and bibliographies

| Shortcut | What it copies in item search or the tab switcher |
| --- | --- |
| `Ctrl/Cmd+C` | The selected papers’ local PDF files. If you highlighted query text and didn’t check any results, it copies the text instead. |
| `Ctrl/Cmd+Shift+A` | An in-text citation in the current CSL style. |
| `Ctrl/Cmd+Shift+C` | A bibliography in the current CSL style. |

PDFs go on the clipboard as files, so the receiving app must support pasting files. Citations and bibliographies are available as both HTML and plain text. Batch copying removes duplicates; when a local PDF is missing, that item stays selected for another try.

Use the CSL menu at the bottom of the panel to switch styles for the current task. The **Citations** settings tab lets you set the default CSL, language and app rules. On Windows, for example, assign a short style to `powerpnt.exe` and GB/T 7714 to `winword.exe`. On macOS, use `Microsoft PowerPoint` and `Microsoft Word`. Install the styles in Zotero first. Rules use the app you were in before opening the launcher; they don’t read document titles. A manual choice takes precedence. If the plugin can’t identify the app, it uses the default style.

Set the citation font and point size independently. For 20 pt, enter `20` and choose **Keep Source Formatting** when pasting into Word or PowerPoint. If both fields are blank, the plugin copies the CSL rich text as generated without specifying a font or size.

PPT CSL Recommend：

- [Zotero丨专门用于PPT引用文献的格式 - Achuan-2](https://www.achuan-2.top/post/zotero-gun-format-for-ppt-reference-literature-1usphn.html)
- [适合制作PowerPoint报告时候使用的Zotero引文样式 | BIO-SPRING](https://bio-spring.top/post/2016/10/25/2016-10-25-zotero-author-journal-year-style/)

<a id="syntax-en"></a>

## Search syntax

By default, search covers titles, creators, years, DOIs, citation keys, tags and full abstracts. Under **Text sources**, you can also include notes, annotations and attachment full text. The author filter includes editors, contributors and other creators. It accepts Chinese and English names, full pinyin and Xiaohe double pinyin. Both `duan` and `dr` can find `段`. Typing `段` searches written names only, so it won’t pick up `Andrew` or the homophone `端`.

| Default prefix | Filter | Example |
| --- | --- | --- |
| `@` | Author or other creator | `@(Olson)` |
| `#` | Zotero item tag | `#("to read")` |
| `/` | Collection, library, saved search or RSS feed | `/("Canopy mapping")` |
| `:` | Year | `:(2024 OR 2025)` |
| `!` | Journal, publication or publisher | `!("Sustainable Cities and Society")` |
| `%` | Item type | `%(journalArticle)` |
| `'` | PDF outline heading | `'(Methods)` |
| `;` | Papers in open tabs | `;(*)` |
| `>` | Current collection, when typed first | `>canopy` |
| Space | All fields and text sources for this search | Press Space once before typing the keywords |

### Completing and leaving a filter

A tinted background marks each filter. After you type `by:` or `@`, the completion bar shows up to three top matches and the full list stays available below.

| Goal | Keys |
| --- | --- |
| Accept a suggestion | Choose with `Alt+←/→` and press `Tab`. In the full list, use `↑/↓` and `Enter`. |
| Keep a partial value and move on | Press Space at the end of a regular filter. With no suggestion, `Tab` ends the filter or cancels an empty one. |
| Type spaces inside a filter | Type `by:(` or `@(`. The closing parenthesis appears automatically. Type `Derek El` between the parentheses. |
| Leave a group or edit it again | Just before the closing parenthesis, press `→` or `)` to move past it. Press `←` to return. In the middle of a word, `Tab` leaves the field unchanged. |
| Remove an empty pair | Press Backspace between the parentheses. Pairing and deletion also work for ordinary groups. |

For example, `by:(Derek El) :(2024) fault` combines a partial author name, a year and a keyword. Try `tag:(to read)` or `folder:(field notes)` for tags and collections. You can change prefixes in settings. The collection, outline and tab prefixes follow the main key of their respective switcher shortcuts.

The plugin’s `by:(Derek El)` matches partial names. Use `by:("Derek Elsworth")` or `@("Derek Elsworth")` for a full name. In Zotero 11’s native `by:"Derek El"` syntax, the quotes keep the words together and the creator field still uses “contains”.

Type `#` to browse tags in the selected library or libraries. Press `Enter` on a tag to find items with that exact tag, or type `#review` to match tag names containing “review”. Combine `#("to read")` with `:(2025)` to narrow your reading list by year.

All keywords must match by default. Use uppercase `AND`, `OR`, `NOT` and parentheses to combine conditions. In free text, lowercase or mixed-case words stay literal, as in `Earthquakes and Friction Laws`. Double quotes preserve a phrase or field value and make uppercase operators literal too. Unquoted conditions accept `*` and `?`. To search for a prefix or parenthesis literally, escape it with a backslash, as in `\@Draft` or `\(`.

```text
canopy "urban heat"
canopy @(Olson) :(2024 OR 2025)
/("Canopy mapping") AND /("Journal club")
(canopy OR photogrammetry) NOT !("Sustainable Cities and Society")
```

<a id="fields-en"></a>

### Native fields and combined filters

In Zotero 11, press `Alt+O` and try `by:Ellsworth year:2015-2024` or `/(Seismicity) by:Ellsworth year:2015-2024 #(review)`. Native field names work alongside custom prefixes. Zotero parses fully native queries. Mixed queries also accept lowercase `and` and `or` between conditions. Typing `by:` opens the same author list as `@`. Try `year:`, `journal:`, `publisher:`, `tag:`, `type:` or `folder:` for other pickers. In the horizontal completion bar, use `Alt+←/→` to choose and `Tab` to complete. In Zotero 10, use `@(Ellsworth) :(2015-2024)`.

| Filter | Matches |
| --- | --- |
| `:(2015-2024)`, `:(>=2020)` | Publication years, including both ends of a range. Comparisons also accept `>`, `<`, `>=` and `<=`. |
| `added:2026-12` | Items added in that month. |
| `has:pdf`, `has:!pdf` | Items with or without a PDF. Trashed PDFs and other file formats do not count. |
| `has:annotation`, `color:blue` | Items with annotations, or with a blue annotation. |
| `notes:>=2` | Items with at least two notes. |
| `empty:DOI` | Items with an empty DOI field. |

<a id="hits-en"></a>

### Results and previews

Matching notes and annotations appear under their parent item. Explicit note, annotation and color searches expand matches automatically. Click the count to collapse or reopen the list. Press `Alt+Shift+→` in the search box to focus the first match. Annotations include a color, page and excerpt. An annotation counts once even if its text and comment both match. Use `↑/↓` to choose a match, click or press `Enter` to open it, and press `Esc` to return to the input. `Alt+↑/↓` still selects papers.

Results show the title, creators, year, publication and collection tree. Click an author, year, publication or any collection in a path to add it to the query. `Ctrl/Cmd+click` a highlighted collection to open it, select the paper and show its other memberships. The same gesture on an ordinary parent path opens that collection. Attachments, child notes and annotations use the top-level item’s collection paths.

Results fill the pane unless there are too few matches to fill one screen. The next batch starts loading about halfway through the current one. Item lists in tag, author and collection previews use the height of the preview pane instead.

Expand the preview to see metadata, matching passages and the PDF. PDF pages load on demand: a tab preview shows the page you’re reading, and an outline preview shows the page for the selected heading.

### Web of Science queries

Click **Show expression and edit filters** at the right of the search box to inspect the full expression. Ordinary keywords stay in the input.

With the default settings, `Earthquakes and Friction Laws` copies as `TS=(Earthquakes and Friction Laws)`, and `canopy :(2025)` copies as `(TS=(canopy) AND PY=(2025))`. Put a title in double quotes to search for it as an exact phrase in WoS. The copy omits Zotero tags, collections, tabs and outline filters, and keeps the Boolean grouping of the remaining conditions. If only a year remains or the expression can’t be converted safely, the panel explains why and leaves the clipboard untouched. WoS coverage and matching rules differ from your local library’s, so results can differ.

## Advanced search and saved searches

Press `Alt+F` or click the advanced search button beside the query to open Zotero’s native condition editor. Edit fields, operators or groups, then save the query as a dynamic search. Collapsing and reopening the editor keeps your edits. If there are more than five rows of conditions, scroll within the editor. For a cross-library query, choose one library before saving.

Native conditions update as items and memberships change. Author aliases and wildcard collection or tag names expand when you save. Run the query and save it again to include new matching names. The launcher can save open-tab, PDF outline and `has:!pdf` filters as dynamic searches. These filters require the plugin at runtime and cannot be edited in Zotero’s native advanced editor. They return no results when the plugin is disabled or its rules haven’t synced yet.

### Moving and sorting saved searches

Drag the **saved search itself** in Zotero’s left-hand library tree. Drop it on the center of a collection or saved-search row in the same library to nest it there. To reorder, drag to the upper or lower edge and release when the insertion line appears. Drop it on the library name to return it to the top level. To undo a custom placement, right-click the search and choose **Reset search location**.

Moving a saved search leaves its conditions and the papers it finds unchanged. To file the current results, drag one or more items from the launcher or from Zotero’s item list into a collection. Future matches won’t be added to the collection automatically.

<a id="sync-en"></a>

## Settings and sync

The five tabs are **General**, **Search**, **Citations**, **Switchers** and **Commands**. **General** contains appearance, panel size and WebDAV sync. Export, import and reset appear only at the bottom of that tab. Search, pickers and switchers share the same width, 62% of the current window by default. Previews open inside the panel. Narrow windows keep at least 360 pixels for the panel when space permits. Restoring the last query is off by default.

In Zotero 11, change the workspace shortcut under **Switchers → Tabs**. Press `Backspace` or `Delete` while recording to disable it. This shortcut stays on the current device.

Set **Interface language** to **Follow Zotero**, **English** or **简体中文**. The Quick Switcher description under **Tools → Plugins** updates immediately. While the plugin is disabled, Zotero chooses the language. Re-enabling the plugin restores your choice.

Search works without WebDAV. To sync across devices, enter the server URL, username and credentials on each device. The plugin keeps credentials in local secure storage. You can turn off settings sync separately.

| Data | Where it goes |
| --- | --- |
| Item metadata, native search conditions and collection memberships | Zotero syncs these. |
| Saved-search layout, extended query rules and portable settings, including Enter actions, citation font and size, and CSL rules | The plugin syncs these over WebDAV. |
| Workspaces and their shortcut, WebDAV username and credentials, device ID, global shortcut, query history and recent reading | Stay on the device and are left out of configuration exports. |

Layout changes take effect locally right away, including when you’re offline. With automatic sync enabled, the plugin checks every 60 seconds by default, merges conflicting changes and reports any errors. The server URL doesn’t sync, but it does appear in manually exported settings. Check that file before sharing it.

<a id="dev-en"></a>

## Development

Use Node.js 22.12 or newer and Python 3 (`python` on Windows, `python3` on macOS/Linux, or set `PYTHON` to your interpreter). From the repository root:

```sh
npm ci
npm run build
```

The installable file is in `dist/`. Its download URL and SHA-256 are in `updates.json`. `src/` holds the plugin logic, `addon/` the install manifest and interface resources, and `scripts/` the checks and packaging tools. Run `npm run check` for syntax and manifest checks or `npm test` for the regression suite in `tests/`. `npm run verify` runs the checks, tests and build in order. The `.xpi` includes no test files.

## Limitations and feedback

PDF previews, outlines and file copying need a locally readable attachment. Full-text search is limited to what Zotero has indexed. Pinyin searches can match different people with the same name or pronunciation; check the title and publication to tell them apart. The command palette can list only commands that Zotero or a plugin exposes.

The global shortcut is available only on Windows and macOS and may conflict with other apps. The global shortcut on a Mac and pasting into Word or PowerPoint haven’t been verified in those environments. To [report an issue][issues], include your Zotero and plugin versions, operating system, steps to reproduce and any relevant shortcuts. You usually don’t need to share your library or a screenshot containing personal information.

## License

Licensed under [AGPL-3.0-or-later][license]. The XPI includes the full license, along with [Zotero’s copyright and trademark notices and the MIT license for `pinyin-pro`][third-party].

[xpi]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v1.0.1/zotero-quickswitcher-1.0.1.xpi
[releases]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/latest
[updates]: https://raw.githubusercontent.com/pasiooooo/zotero-quickSwitcher/main/updates.json
[issues]: https://github.com/pasiooooo/zotero-quickSwitcher/issues
[license]: ../LICENSE
[third-party]: ../addon/content/THIRD-PARTY-LICENSES.txt
[ppt-ref]: https://www.achuan-2.top/post/zotero-gun-format-for-ppt-reference-literature-1usphn.html
[author-journal-year]: https://bio-spring.top/post/2016/10/25/2016-10-25-zotero-author-journal-year-style/
