# Zotero Quick Switcher release notes

[Changelog](../CHANGELOG.md) · [Latest example](https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v1.0.1) · [简体中文](#编写规则)

Use `CHANGELOG.md` as the source for GitHub Releases. The title is **Zotero Quick Switcher vX.Y.Z**. The body starts at `### English` and ends before the next level-two heading. Keep tags, binaries, release dates and checksums intact when correcting published text.

## Write an entry

1. Collect unreleased changes under `## [Unreleased]`. At release time, add the dated section below it, newest first. Add a `[X.Y.Z]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/vX.Y.Z` reference near the top of the file.
2. Start with any required user action, changed default, migration or data sharing. Otherwise lead with the most useful change. Say who is affected, what changed and what to do. Omit irrelevant headings and internal commit lists.
3. Use the same facts and sequence in both languages. Keep code, filenames, shortcuts and version ranges exact. Prefer **Added**, **Improved**, **Changed**, **Fixed** and **Removed**. Use **Upgrade Notes**, **Compatibility**, **Privacy**, **Security**, **Known Issues** or **Validation** only when useful.
4. Use absolute links that also work on the release page. Pin instructions to their tag and keep any reference definitions within that version, using unique labels. Put shared checksums or comparison links once after the Chinese text. Preview the result and check both languages against the shipped version.

Run `node scripts/release-notes.mjs` to write `dist/release-notes.md` locally. It checks the version against the add-on manifest. Confirm the shortcuts on each supported Zotero version. Historical entries retain their original checksums. For new releases, build the XPI and source ZIP first. Put final SHA-256 values in a separate checksum file or append them to the generated notes after packaging. Keep the source ZIP’s own checksum out of its input files.

## Template

```markdown
## [X.Y.Z] - YYYY-MM-DD

### English

#### Upgrade Notes

- [Who needs to act, and which steps to follow.]

#### Fixed

- [What used to go wrong, under which conditions, and what happens now.]

### 简体中文

#### 升级说明

- [哪些用户需要操作，以及具体步骤。]

#### 修复

- [此前在什么情况下遇到什么问题，现在会怎样。]
```

## 编写规则

以 `CHANGELOG.md` 为唯一正文来源，标题统一用 **Zotero Quick Switcher vX.Y.Z**。待发布内容放在 `Unreleased` 下，发布时补齐版本、日期和文件顶部的版本链接，最新版本在前。GitHub 正文从 `### English` 开始，到下一个二级标题前结束。纠正文案时保留原标签、附件、发布日期和校验值。

- 优先交代用户必须做的事、默认行为变化、迁移和数据发送范围。其余内容按新增、改进、变更、修复、移除等归类，省去空标题和提交清单。
- 英文在前，简体中文在后。两种语言的事实、顺序、兼容范围和操作步骤一致。测试说明要区分实机、模拟和未验证范围。
- 链接使用绝对地址，历史指南指向对应标签。引用式链接在当前版本内定义，标签全文件唯一。共用的校验值和比较链接只在末尾写一次。核对发布页预览与实际附件。

运行 `node scripts/release-notes.mjs`，按源码中的插件清单核对版本，在本机生成 `dist/release-notes.md`。按支持的 Zotero 版本分别确认快捷键。历史条目保留原始校验值。新版本先生成 XPI 和源码 ZIP，再把两份附件的 SHA-256 写入独立校验文件或追加到生成的说明末尾。源码 ZIP 的校验值不能写回自身的打包输入。

## References

[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · [GitHub release notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes)
