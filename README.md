# Zotero Quick Switcher

<img align="right" src="addon/content/icon.svg" width="76" alt="">

**English** · [简体中文](docs/README.zh-CN.md)

**Find papers, switch tabs and organize your library with keyboard shortcuts.**

`Zotero 10.0.7–11.x` · [`v1.0.1`](https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v1.0.1) · [AGPLv3+](LICENSE)

**[Download XPI](https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v1.0.1/zotero-quickswitcher-1.0.1.xpi)** · [Quick start](#quick-start) · [Guide](docs/usage.md) · [Changelog](CHANGELOG.md)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/demo/filing-en.png">
  <img src="docs/demo/filing-en.gif" alt="Narrow a canopy search to 2025, select two papers and file both in Journal club.">
</picture>

*Narrow five results to three and add two papers to Journal club. Recorded in Zotero 11 with sample records. [Still image](docs/demo/filing-en.png)*

## Installation

1. Download `zotero-quickswitcher-1.0.1.xpi` from **Assets** on the [latest release](https://github.com/pasiooooo/zotero-quickSwitcher/releases/latest). Skip the source archives.
2. In Zotero, open **Tools → Plugins** and drag the `.xpi` file into the window. Confirm the installation.

If your browser offers to install the XPI, right-click the asset and choose **Save Link As**. On macOS use **Option** in place of **Alt**.

## Quick start

1. Press `Alt+O`. Leave the box empty to see recent reading, or try a search below.
2. Press `↓` to enter the results. Press `Enter` to open the PDF or EPUB, switch to its open tab or locate the item if it has no reader attachment.
3. To file several papers, check each with `Space`, click the folder with the plus sign and type a collection name. Press `Enter` to add them without removing them from other collections.

| Try this | Zotero 11 | Zotero 10 |
| --- | --- | --- |
| Find papers about canopy from 2025 | `canopy year:2025` | `canopy :(2025)` |
| Switch to an open tab | `Alt+;` across windows | `Alt+;` |
| Open a collection here | `Alt+/` then `Enter` | `Alt+/` then `Enter` |
| With a collection selected, press `Shift+Enter` | Open in a new window | Go to the parent collection |
| With a collection selected, press `Ctrl/Cmd+Enter` | Open in a new tab | Unassigned by default |

Custom collection shortcuts survive upgrades. Use `Alt+'` for the PDF outline and `Alt+P` to find a command.

## Pick up where you left off

In Zotero 11, press `Alt+Shift+;` to preview, save or restore a workspace. Restoring reopens saved tabs and reading positions in new windows. Existing windows stay open.

Workspaces, recent reading and the last 30 searches stay on this device. Optional WebDAV sync covers portable settings and saved-search layouts. To disable suggestions from recently copied text, turn off **Search → Use recently copied text**.

[Search syntax](docs/usage.md#syntax-en) · [Workspaces](docs/usage.md#windows-en) · [Sync](docs/usage.md#sync-en) · [Development](docs/usage.md#dev-en) · [Third-party notices](addon/content/THIRD-PARTY-LICENSES.txt)

[Report a problem](https://github.com/pasiooooo/zotero-quickSwitcher/issues) · Include your Zotero version, operating system, shortcut and a sample query. Replace private library details with examples.

## More Zotero plugins by pasiooooo

[EchoRead](https://github.com/pasiooooo/zotero-echoRead) · [Suppl](https://github.com/pasiooooo/zotero-suppl)
