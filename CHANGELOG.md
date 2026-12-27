# Changelog

[Release note guide / 发布说明规范](docs/release-notes.md)

[1.0.1]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v1.0.1
[1.0.0]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v1.0.0
[0.3.3]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.3.3
[0.3.2]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.3.2
[0.3.1]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.3.1
[0.3.0]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.3.0
[0.2.12]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.12
[0.2.11]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.11
[0.2.10]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.10
[0.2.9]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.9
[0.2.8]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.8
[0.2.7]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.7
[0.2.6]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v0.2.6

## [Unreleased]

## [1.0.1] - 2026-12-26

### English

**Open collections in new tabs or windows and keep your current search.**

In Zotero 11, press `Alt+/` to open the collection switcher, select a collection and use these defaults.

| Shortcut | Action |
| --- | --- |
| `Shift+Enter` | Open in New Window |
| `Ctrl+Enter` (`Cmd+Enter` on macOS) | Open in New Tab |
| `Enter` | Open in place |

#### Added

- Open libraries, collections, saved searches and RSS feeds. Each selection gets its own tab, with the first one active. `Shift+Enter` groups them in a single new window. The original tab keeps its search and results.

#### Upgrade Notes

- Updated the shortcut hints and both settings languages. Upgrades preserve custom bindings. To restore the previous `Shift+Enter` action, select **Parent collection** under **Switchers → Collection → Enter actions**.
- Zotero 10 keeps its previous defaults. `Shift+Enter` opens the parent collection and `Ctrl+Enter` stays unassigned. In the filing picker, `Ctrl/Cmd+Enter` still creates a collection.
- WebDAV settings remain readable by older versions.

### 简体中文

**在新标签页或新窗口打开目录，同时保留当前搜索结果。**

在 Zotero 11 中按 `Alt+/` 打开目录切换器，选中目录后按以下快捷键。

| 快捷键 | 默认动作 |
| --- | --- |
| `Shift+Enter` | 在新窗口打开 |
| `Ctrl+Enter`（macOS 用 `Cmd+Enter`） | 在当前窗口的新标签页打开 |
| `Enter` | 在原位置进入目录 |

#### 新增

- 支持文库、目录、保存搜索和 RSS。多选时每项打开一个标签页，先显示第一项。`Shift+Enter` 会将这些标签页放在同一个新窗口。原标签页保留搜索条件和结果。

#### 升级说明

- 目录切换器底部提示和中英文设置已同步更新。升级沿用自定义键位。要恢复以前的 `Shift+Enter` 行为，在「切换 → 目录 → 回车动作」中选择「上级目录」。
- Zotero 10 保持原有默认值，`Shift+Enter` 进入上级目录，`Ctrl+Enter` 未分配。「加入目录」面板仍用 `Ctrl/Cmd+Enter` 新建目录。
- WebDAV 同步文件保留旧版可读的设置。

[Validation / 验证记录](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v1.0.1/docs/zotero-11-validation.md) · [Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v1.0.0...v1.0.1)

### SHA-256

```text
782210cff0cd772d7758c6c9207805205a88349f12e28bc79d0a6c59c126bea9  zotero-quickswitcher-1.0.1.xpi
514ff02050ef16079742eca97aa4d4d863b33dd663115ef72bd6de2cdee038e1  zotero-quickswitcher-1.0.1-source.zip
```

## [1.0.0] - 2026-12-26

### English

**1.0.0 supports Zotero 10.0.7 and later 10.x releases, and Zotero 11.x.** In **Tools → Plugins**, choose **Check for Updates** from the gear menu, or install the `.xpi` below over your current version. [Read the English guide](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v1.0.0/README.md#readme-en).

#### Added

- In Zotero 11, press `Alt+O` and try `by:Olson year:2025`. Mix native fields with Quick Switcher collection and tag filters. Filter by year range, comparison, date added, PDF availability, note count or missing fields. Try `has:!pdf`, `notes:>=2` or `empty:DOI`. In Zotero 10, use `@(Olson) :(2025)`.
- Searches for notes, annotations or `color:blue` expand matching passages automatically. Use `Alt+Shift+→` to enter the list and `Enter` to open a note or jump to a PDF annotation. Long passages no longer overlap the next result.
- `Alt+;` groups library, collection, saved search, reader and note tabs by window. The pinned library or collection serves as a heading. A single window has no number. Sort by recent use, limit results to the current window or move an unpinned tab to another window.
- Send results to an existing library tab, a new tab or a new window. `Shift+Enter` opens a copy of an open PDF in a new window while preserving your original reading position.
- Save all windows from the tab switcher. Press `Alt+Shift+;` to preview, restore, update, rename or delete workspaces. Restoring opens new windows, keeps your current work open and skips missing items. Workspaces and their shortcut stay on this device.

#### Improved

- `by:` and `@` open the same author list. Author, year, publication, tag, type and collection pickers show up to three top suggestions above the full list. Use `Alt+←/→` and `Tab` for suggestions, or `↑/↓` and `Enter` for the list.
- Filters have tinted backgrounds. Expand the full query when needed. Appending keywords reuses earlier work on filters, authors and results. Complex conditions are handled more consistently in advanced search, saved searches and Web of Science export.
- Search, field pickers and switchers share one panel width. Keyboard focus returns more reliably when you move back to the panel.

#### Fixed

- Space ends an ordinary filter. Type `by:(` to insert paired parentheses and enter a partial name with spaces. Step out with `→` or `)` and back in with `←`. The first opening parenthesis now appears immediately and no longer triggers the year picker after a field name.
- Pinyin and Xiaohe Shuangpin still find Chinese names. Typing a Chinese character such as 段 matches the original name, avoiding false matches on English names containing `dr` or other characters pronounced the same way.

#### Changed

- **General** is the first settings tab. It contains appearance, panel size, WebDAV sync and the controls for importing, exporting and resetting settings.

#### Validation

- All 641 Node tests passed. Windows tests in isolated, headless Zotero 10.0.11 and 11.0 profiles covered fresh installs, live upgrades from 0.3.3 and both plugin description languages. Further Zotero 11 checks covered parentheses, Chinese input and layout. [Validation scope and limitations](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v1.0.0/docs/zotero-11-validation.md).

### 简体中文

**1.0.0 支持 Zotero 10.0.7 及后续 10.x 版本和 Zotero 11.x。** 在「工具 → 插件」的齿轮菜单中选择「检查更新」，或下载下方的 `.xpi` 从文件安装。无需卸载旧版。[查看中文使用指南](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v1.0.0/README.md#readme-zh)

#### 新增

- 在 Zotero 11 中按 `Alt+O`，输入 `by:Olson year:2025` 按作者和年份筛选。原生字段可与目录、标签等插件条件混用。支持年份范围与比较、添加日期、PDF 有无、笔记数量和空字段等筛选，例如 `has:!pdf`、`notes:>=2` 和 `empty:DOI`。Zotero 10 仍可用 `@(Olson) :(2025)`。
- 搜索笔记、批注或 `color:blue` 时自动展开匹配片段。按 `Alt+Shift+→` 进入列表，按 `Enter` 打开笔记或跳到 PDF 批注。修复长文本与下一篇文献重叠的问题。
- `Alt+;` 按窗口列出文库、目录、保存搜索、阅读器和笔记。固定文库或目录显示在分隔线上，单窗口省略编号。可按最近使用排序、仅看当前窗口，或将未固定的标签页移到另一窗口。
- 检索结果可发送到已有文库标签页、新标签页或新窗口。按 `Shift+Enter` 可在新窗口打开已读 PDF 的副本，原窗口保留阅读位置。
- 在标签切换器中快速保存所有窗口，按 `Alt+Shift+;` 预览、恢复、更新、重命名或删除工作空间。恢复会新开窗口，保留当前工作，并跳过已失效的来源。工作空间和对应快捷键仅保存在本机。

#### 改进

- `by:` 和 `@` 共用作者面板。作者、年份、来源、标签、类型和目录面板都保留完整列表，上方最多显示三个补全候选。用 `Alt+←/→` 切换，`Tab` 接受，也可以用 `↑/↓` 和 `Enter` 选择列表项。
- 用底色标出条件，完整检索式按需展开。减少追加关键词时重复筛选、匹配作者和绘制结果的开销。改善复杂条件在高级搜索、保存搜索和 Web of Science 导出中的处理。
- 检索、字段候选和各切换页面共用面板宽度。改善从其他窗口返回面板时的键盘焦点恢复。

#### 修复

- 普通条件末尾按空格即可继续输入关键词。输入 `by:(` 会立即补齐括号，括号内可以输入带空格的部分姓名。按 `→` 或 `)` 跳出，按 `←` 返回编辑。修复了第一次按左括号无显示和字段括号误触年份筛选的问题。
- 全拼和小鹤双拼仍可查找中文作者。输入「段」只匹配姓名原文，避免误选含 `dr` 的英文姓名或同音字。

#### 变更

- 设置首页「通用」集中管理外观、尺寸和 WebDAV 同步。导入、导出和重置都在该页底部。

#### 验证范围

- 641 项 Node 测试通过。在 Windows 隔离配置的 Zotero 10.0.11 与 11.0 上验证了全新安装、从 0.3.3 免重启升级和中英文插件描述。另在 Zotero 11 验证了括号、输入法与面板布局。[测试范围与限制](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v1.0.0/docs/zotero-11-validation.md)

### SHA-256

```text
153169e61c4ab4387209e7c2016ad063f84f0d1e534f1daf36f18b3d6b7cc4ad  zotero-quickswitcher-1.0.0.xpi
afa8f359c65b3e73fdf43e1cb3d455c7bf4caa25a4f72572cd5a9a7be1fd1836  zotero-quickswitcher-1.0.0-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.3.3...v1.0.0)

## [0.3.3] - 2026-12-26

### English

Fixed an issue that kept the Quick Switcher description in Chinese under **Tools → Plugins**.

#### Fixed

- Select **English** or **简体中文** under **Interface language** in Quick Switcher. The description updates immediately, even if the plugin list is already open.
- Select **Follow Zotero** to use the same language as the Quick Switcher interface.
- While the plugin is disabled, Zotero chooses the description language. Re-enabling the plugin restores your choice.

#### Upgrade Notes

Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` below. Upgrades from 0.3.2 were verified on Windows with Zotero 10.0.11 and 11.0.

### 简体中文

修复了「工具 → 插件」中 Quick Switcher 的描述始终显示中文的问题。

#### 修复

- 在 Quick Switcher 的「界面语言」中选择 English 或简体中文，插件描述会立即切换，即使插件列表已经打开。
- 选择「跟随 Zotero」时，描述与 Quick Switcher 界面使用相同的语言。
- 停用插件后，Zotero 会按自身语言显示描述。重新启用后，描述会恢复为你选择的语言。

#### 升级说明

在「工具 → 插件」的齿轮菜单中选择「检查更新」，或下载下方的 `.xpi` 手动安装。已在 Windows 上的 Zotero 10.0.11 和 11.0 验证从 0.3.2 升级。

### SHA-256

```text
6bd7aec23cba90ff8e9ab1f60c1483b02a64a6860d468648c0147ecb804c1c36  zotero-quickswitcher-0.3.3.xpi
b099b57e905ed7741295ff18d212b76623f4071ee4730dfc29561eead509653c  zotero-quickswitcher-0.3.3-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.3.2...v0.3.3)

## [0.3.2] - 2026-12-26

### English

Quick Switcher now supports Zotero 11 and continues to support Zotero 10.0.7 and later 10.x releases.

#### Fixed

- Each library tab keeps its own collection selection and search filters. Fixed cases where clicking a collection left the item list unchanged or an earlier search overwrote more recent results.
- PDF previews prioritize the page you need and reserve space while it loads, keeping the abstract and collection paths steady. Fixed outline navigation in separate reader windows and after closing a split view.
- Fixed the `engine.free is not a function` error when copying citations and bibliographies.

#### Improved

- Aligned the settings colors, icon spacing and language selector with Zotero Suppl.

#### Upgrade Notes

Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` below. [Windows installation and upgrade checks](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v0.3.2/docs/zotero-11-validation.md).

### 简体中文

Quick Switcher 现已支持 Zotero 11，继续支持 Zotero 10.0.7 及之后的 10.x 版本。

#### 修复

- 在多个文库标签之间切换时，每个标签独立保留目录选择和搜索条件。修复点击目录后条目列表不刷新、快速切换时旧搜索覆盖新结果等问题。
- PDF 预览优先绘制当前需要的页面。切换文献时预留预览空间，减少摘要和目录的位置跳动。修复独立阅读窗口、大纲跳转和关闭分屏后再次跳转的问题。
- 修复复制引文和参考文献时出现的 `engine.free is not a function` 错误。

#### 改进

- 设置页的背景、选项、图标和语言菜单布局与 Zotero Suppl 保持一致。

#### 升级说明

在「工具 → 插件」的齿轮菜单中检查更新，或下载下方的 `.xpi` 手动安装。[查看 Windows 上的安装和升级测试](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v0.3.2/docs/zotero-11-validation.md)。

### SHA-256

```text
ecc241ff0dccfed60bb65a652e8a0fbdf83301de8f783528192a4484d25f54d2  zotero-quickswitcher-0.3.2.xpi
f88f1277ae59ee4b30dd99b40225e9cc0b490d417308f1be3f0fd9743e6cf266  zotero-quickswitcher-0.3.2-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.3.1...v0.3.2)

## [0.3.1] - 2026-12-17

### English

#### Improved

- The launcher, settings and library match details now follow the visual style of Zotero Suppl. The plugin list and settings share a blue gradient icon with a white magnifying glass and lightning bolt.
- A blue background marks selected papers, while an outline tracks the current preview row. Search highlights are easier to read in dark mode and notifications stay clear of the footer controls.
- The language menu sits at the top of settings. Use the arrow keys, Home and End to navigate the six tabs. Input fields move below their labels in narrow windows.
- The [bilingual README](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v0.3.1/README.md) shows how to filter by year and file several papers together, using three randomly sampled publications with DOI links.

#### Upgrade Notes

Supports Zotero 10.0.7 and later 10.x releases. Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` below.

### 简体中文

#### 改进

- 检索面板、设置页和文库中的匹配详情采用与 Zotero Suppl 一致的界面风格。插件列表和设置页共用蓝色渐变图标，白色放大镜中保留了闪电。
- 多选时，蓝色底纹标出已勾选的文献，细边框标出当前预览行。深色模式下的关键词高亮更清晰，提示消息不再遮挡底部按钮。
- 语言菜单移到设置页顶部。六个选项卡可用方向键、Home 和 End 切换，窄窗口下的输入框会移到标签下方。
- [中英文 README](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v0.3.1/README.md) 用三篇随机抽取的真实论文演示按年份检索和批量归档，附 DOI 链接。

#### 升级说明

支持 Zotero 10.0.7 及之后的 10.x 版本。在「工具 → 插件」的齿轮菜单中检查更新，或下载下方的 `.xpi` 手动安装。

### SHA-256

```text
d4dded1879bdfa0135ea9d99813cfff4fdc6e39f52376c36b7c09bf0b019989c  zotero-quickswitcher-0.3.1.xpi
65cad7df897a804065e6aaad39a46b770e34a670f2bc939c2341aba1d26451d0  zotero-quickswitcher-0.3.1-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.3.0...v0.3.1)

## [0.3.0] - 2026-12-11

### English

#### Improved

- Full-text previews reuse one highlight map per passage instead of building it for each search term. Search groups hits by top-level item before loading result metadata in batches. Queries that only need item IDs skip that load.

#### Changed

- The transparent icon is a magnifying glass with a small lightning bolt. It appears black in light themes and white in dark themes.

#### Validation

- Added regression tests for paging, selection, query syntax, WoS export and citation copying. See the [performance and regression notes](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v0.3.0/docs/perf-invariants.md) for benchmark results and commands.

#### Upgrade Notes

Supports Zotero 10.0.7 and later 10.x releases. Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` manually.

### 简体中文

#### 改进

- 全文命中预览复用同一段文字的高亮映射，不再为每个搜索词重复计算。搜索先归并到顶层条目，再批量加载结果所需的元数据；只取条目 ID 时不加载展示字段。

#### 变更

- 插件图标改成透明的放大镜和小闪电，浅色主题显示黑色，深色主题显示白色。

#### 验证范围

- 补充了分页、多选、查询语法、WoS 导出和引用复制的回归测试。[性能与回归记录](https://github.com/pasiooooo/zotero-quickSwitcher/blob/v0.3.0/docs/perf-invariants.md)包含基准数据和复跑命令。

#### 升级说明

支持 Zotero 10.0.7 及之后的 10.x 版本。可在「工具 → 插件」的齿轮菜单中检查更新，也可手动安装 `.xpi`。

### SHA-256

```text
79baec3c808a183cecc85c9f692fa8992355bfc71eff306de3466666ab295015  zotero-quickswitcher-0.3.0.xpi
b41be9c45fd22f6727681e3e7a23531dd69635debacd8b9708c6a34553a6dbec  zotero-quickswitcher-0.3.0-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.2.12...v0.3.0)

## [0.2.12] - 2026-12-11

### English

#### Changed

- Web of Science export groups keywords in the same text field. `Earthquakes and Friction Laws` now exports as `TS=(Earthquakes and Friction Laws)`. Boolean groups, field filters and quoted phrases keep their meaning. Put the title in double quotes to search for the exact phrase.
- The add-on icon now shows stacked papers and a gold magnifier so it is easier to spot in the plugin list.

#### Added

- Citations now has a font size setting in points, separate from the font. Enter `20` for 20 pt and choose **Keep Source Formatting** when pasting. Leave both settings blank to copy the rich text as generated by CSL.

#### Upgrade Notes

Supports Zotero 10.0.7 and later 10.x releases. Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` manually.

### 简体中文

#### 变更

- Web of Science 检索式合并同一文本字段中的关键词。`Earthquakes and Friction Laws` 现在导出为 `TS=(Earthquakes and Friction Laws)`；布尔分组、年份等字段条件和带引号的短语仍保留。要按完整题名匹配，可用双引号括住题名。
- 插件图标换成叠放的文献和金色放大镜，便于在插件列表中辨认。

#### 新增

- 「引用复制」新增字号（pt），与字体独立设置。例如字号填 `20`，粘贴时选择「保留源格式」。两项都留空时，插件不改动 CSL 生成的富文本。

#### 升级说明

支持 Zotero 10.0.7 及之后的 10.x 版本。可在「工具 → 插件」的齿轮菜单中检查更新，也可手动安装 `.xpi`。

### SHA-256

```text
3a520da7eed294c4375f856c3704da7f8ccc778ddef299527e1ec4bdb5810f7c  zotero-quickswitcher-0.2.12.xpi
b5df8ffccb68a2ca76425271ac7dae1404d4fb524f8a97add930e3a5157a35f9  zotero-quickswitcher-0.2.12-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.2.11...v0.2.12)

## [0.2.11] - 2026-12-11

### English

#### Changed

- Searching for `Earthquakes and Friction Laws` now keeps `and` as a search term. Use uppercase `AND`, `OR`, and `NOT` for Boolean queries. Lowercase and mixed-case forms are treated as text.
- Field names keep their conjunctions, words such as `OR-based` stay intact, and quoted phrases stay literal. The Web of Science export quotes literal Boolean keywords.

#### Upgrade Notes

Supports Zotero 10.0.7 and later 10.x releases. Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` manually.

### 简体中文

#### 变更

- 搜索 `Earthquakes and Friction Laws` 时，`and` 会保留为检索词。小写和混合大小写的 `and`、`or`、`not` 不再被误判；要组合布尔条件，请用大写 `AND`、`OR`、`NOT`。
- 字段名中的连词、`OR-based` 这类词和双引号内的短语按文字处理。复制到 Web of Science 时，按文字搜索的布尔关键词会带上引号。

#### 升级说明

支持 Zotero 10.0.7 及之后的 10.x 版本。在「工具 → 插件」的齿轮菜单中选择「检查更新」，或手动安装 `.xpi`。

### SHA-256

```text
4bb24480e22836fc853bca63e88d72606db49951dbc7dbb766df1ec339fa2c15  zotero-quickswitcher-0.2.11.xpi
2d5f52e43a86bf8e6c378c714ddbe0b0a381f712fe7992a413171ac1f7edd86d  zotero-quickswitcher-0.2.11-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.2.10...v0.2.11)

## [0.2.10] - 2026-12-05

### English

#### Added

- Move to the results with an arrow key, then press `Space` to check or uncheck the current result. The arrow keys keep your existing selections as you move.
- After checking a result or moving into the results with an arrow key, `Ctrl/Cmd+A` selects all matches, including those not yet shown. Click back into the search box to type spaces or select the query text as usual.

#### Upgrade Notes

Supports Zotero 10.0.7 and later 10.x releases. Choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` manually.

### 简体中文

#### 新增

- 用方向键进入结果后，按空格勾选或取消当前条目。再用方向键移动时，已选条目会保留，可以连续勾选多条。
- 已勾选条目或用方向键进入结果后，`Ctrl/Cmd+A` 选中所有匹配项，包括还没显示的结果。点回输入框编辑时，空格照常输入，`Ctrl/Cmd+A` 全选查询文字。

#### 升级说明

支持 Zotero 10.0.7 及之后的 10.x 版本。在「工具 → 插件」的齿轮菜单中选择「检查更新」，或手动安装 `.xpi`。

### SHA-256

```text
b38ec6d298198464f67d2d3ed13744503f45663831355d4138d948689a6aa78a  zotero-quickswitcher-0.2.10.xpi
fc9236a8853c3b5c978530e49657eff65ab919f243ab1562fa4626514742a3cd  zotero-quickswitcher-0.2.10-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.2.9...v0.2.10)

## [0.2.9] - 2026-12-05

### English

#### Added

- Citations has its own settings tab. You can set a font for citations and bibliography entries or leave the field blank. Choose **Keep Source Formatting** when pasting to retain the font along with CSL formatting such as bold and italics.
- The launcher remembers the last 30 item searches, including field filters and collection scope. With focus in the search box and the first result selected, press `↑` to open the history, then use `↑` and `↓` to browse it.
- `Ctrl/Cmd`-click toggles a result, and `Shift`-click selects a range. Drag one or more selected items into a collection in Zotero’s sidebar to file them.
- Saved searches can sit under other saved searches in the same library. Drop on the center of a row to nest the search, or on an edge to reorder it. This leaves the search conditions unchanged.
- WebDAV syncs saved-search layout and portable settings, including the citation font. Credentials, the global shortcut and query history stay on this device.

#### Upgrade Notes

Supports Zotero 10.0.7 and later 10.x releases. To upgrade, choose **Check for Updates** from the gear menu under **Tools → Plugins**, or install the `.xpi` manually.

### 简体中文

#### 新增

- 「引用复制」有了独立的设置页。可为引文和参考文献指定字体；留空不指定。用「保留源格式」粘贴时，字体会与 CSL 的粗体、斜体一起保留。
- 文献检索保留最近 30 条查询，包括字段条件和目录范围。光标停在输入框、选中第一条结果时，按 `↑` 调出历史，再用 `↑`、`↓` 翻看。
- `Ctrl/Cmd+点击` 可选中或取消单条结果，`Shift+点击` 可连选。把单条或多选结果拖入 Zotero 左侧目录即可归类。
- 保存搜索可以放在同一文库的另一条保存搜索下。拖到目标行中央即可嵌套，拖到边缘可以排序。调整位置不会更改查询条件。
- WebDAV 可同步保存搜索的布局和插件配置，包括引用字体。连接凭据、全局快捷键和查询历史仍保存在本机。

#### 升级说明

支持 Zotero 10.0.7 及之后的 10.x 版本。已有用户可在「工具 → 插件」的齿轮菜单中检查更新；手动安装请选择 `.xpi`。

### SHA-256

```text
53e9040e8ff1ccf4318b5c2b4a3fab5bd3d1528b673210eff4370a36e46fc97b  zotero-quickswitcher-0.2.9.xpi
f44463c22268e9d5d8c05701afcd0483004208dbac81d7e7dc04706753afad9f  zotero-quickswitcher-0.2.9-source.zip
```

[Full changelog / 完整变更](https://github.com/pasiooooo/zotero-quickSwitcher/compare/v0.2.8...v0.2.9)

## [0.2.8] - 2026-11-26

### English

#### Changed

- The Zotero plugin details now name [pasiooooo](https://github.com/pasiooooo) as the author and link to [this repository](https://github.com/pasiooooo/zotero-quickSwitcher). The build checks both fields against the package metadata.
- The XPI now includes the full AGPL license. The third-party notices retain Zotero’s copyright and trademark notices and the MIT license for `pinyin-pro`. There are no changes to plugin behavior.

#### Upgrade Notes

- If you use `0.2.6` or `0.2.7`, there’s no need to reinstall. The add-on ID and [update feed](https://raw.githubusercontent.com/pasiooooo/zotero-quickSwitcher/main/updates.json) are unchanged. To check now, open **Tools → Plugins** and choose **Check for Updates** from the gear menu. Supported versions are Zotero 10.0.7 and later 10.x releases.

### 简体中文

#### 变更

- Zotero 的插件详情现在显示作者 [pasiooooo](https://github.com/pasiooooo)，主页指向[本仓库](https://github.com/pasiooooo/zotero-quickSwitcher)。打包时会核对这两项，避免安装包和仓库信息不一致。
- XPI 现在附有完整的 AGPL 许可证。Zotero 的版权和商标声明与 `pinyin-pro` 的 MIT 许可保留在第三方声明中。插件功能没有变化。

#### 升级说明

- `0.2.6` 和 `0.2.7` 的用户不需要卸载重装。插件 ID 和[自动更新地址](https://raw.githubusercontent.com/pasiooooo/zotero-quickSwitcher/main/updates.json)都没变，可在「工具 → 插件」的齿轮菜单里检查更新。支持 Zotero 10.0.7 及之后的 10.x 版本。

### SHA-256

```text
8ad46a5e6fb18a253b0e1494f79e43f3bef22de9e3be8e9b21b1dc9ff9e24a9f  zotero-quickswitcher-0.2.8.xpi
71a46b1f1feee3e78d111e8c0c0c13e4110488b1dc9ec1c10b843d8ba2884ba7  zotero-quickswitcher-0.2.8-source.zip
```

## [0.2.7] - 2026-11-26

### English

#### Added

- Type `#` to browse Zotero item tags and press `Enter` to filter by the selected tag. Combine it with other filters, for example `#(review) :(2025)`.

#### Improved

- When you move between tags with the arrow keys, the current preview stays in place until the next one is ready. A slower request can no longer replace the preview for the selected tag.
- Result lists and item previews load enough rows to fill their own panes, or show every match if there are fewer. The next batch starts loading around the midpoint of the current one. There’s no fixed row count to configure.

#### Fixed

- Saved searches can be reordered as well as moved into collections. Drop a search in the middle of a collection to move it inside, or on the insertion line above or below a collection or saved search to place it there. This moves the search, not the items it finds.

#### Changed

- Restored the name **Zotero Quick Switcher**. The bilingual README now covers PDF outline tracking and highlighting, saved-search drag and drop, and two CSL styles for PowerPoint slides.

### 简体中文

#### 新增

- 输入 `#` 浏览 Zotero 条目标签，按 `Enter` 按所选标签筛选文献。标签可以和其他条件一起用，例如 `#(待读) :(2025)`。

#### 改进

- 用上下键快速切换标签时，面板会保留上一个预览，直到新标签的文献准备好；较晚返回的旧结果不会盖住当前选择。
- 结果列表和文献预览按各自的可见高度加载。先填满一屏，结果不够就全部显示；往下翻到当前这批的中段就开始加载下一批，不再使用固定条数。

#### 修复

- 修复保存搜索只能拖入目录、不能调整顺序的问题。拖到目录行中央可移入，拖到目录或另一个保存搜索的上、下边缘，可按插入线的位置排序。移动的是搜索，不是匹配到的文献。

#### 变更

- 恢复插件名 **Zotero Quick Switcher**。中英文 README 补充了 PDF 大纲跟随与标题高亮、保存搜索的拖放操作，以及适合 PowerPoint 的两种 CSL 引用样式。

### SHA-256

```text
35569504dfda3aacdfa74b5cfa89fc21659d021a117327d745683e9b9b1f9a83  zotero-quickswitcher-0.2.7.xpi
e9073ed749ccb0a132e26624a5c137106660311bc7502e84df342e477961d820  zotero-quickswitcher-0.2.7-source.zip
```

## [0.2.6] - 2026-11-25

### English

#### Changed

- Prepared Quick Switcher for public distribution.

### 简体中文

#### 变更

- 调整 Quick Switcher，供公开分发。

### SHA-256

```text
eddcd585123162d9187ed2c46731a4404d28171235046b058fe1534d89e9f211  zotero-quickswitcher-0.2.6.xpi
843dbe4cfefcc4c502a57ad984cd2c494c04d7bfc288609589f808c7728fc055  zotero-quickswitcher-0.2.6-source.zip
```
