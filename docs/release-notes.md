# Zotero Quick Switcher release notes

[Changelog](../CHANGELOG.md) · [Latest example](https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v1.0.1) · [简体中文](#编写规则)

Use `CHANGELOG.md` as the source for GitHub Releases. The title is **Zotero Quick Switcher vX.Y.Z**. The body starts at `### English` and ends before the next level-two heading. Keep tags, binaries, release dates and checksums intact when correcting published text.

On pushes to `main` and on pull requests, [CI / verify](../.github/workflows/ci.yml) runs the tests and checks the built XPI with read-only repository permissions. Pushing a version tag starts the separate [release workflow](../.github/workflows/release.yml).

## Write an entry

1. Collect unreleased changes under `## [Unreleased]`. At release time, add the dated section below it, newest first. Add a `[X.Y.Z]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/vX.Y.Z` reference near the top of the file.
2. Start with any required user action, changed default, migration or data sharing. Otherwise lead with the most useful change. Say who is affected, what changed and what to do. Omit irrelevant headings and internal commit lists.
3. Use the same facts and sequence in both languages. Keep code, filenames, shortcuts and version ranges exact. Prefer **Added**, **Improved**, **Changed**, **Fixed** and **Removed**. Use **Upgrade Notes**, **Compatibility**, **Privacy**, **Security**, **Known Issues** or **Validation** only when useful.
4. Use absolute links that also work on the release page. Pin instructions to their tag and keep any reference definitions within that version, using unique labels. Put shared checksums or comparison links once after the Chinese text. Preview the result and check both languages against the shipped version.

## Prepare a release

1. Match the version in `package.json`, `package-lock.json` and `addon/manifest.json`. Preview the bilingual entry with `node scripts/release-notes.mjs`. Check the shortcuts on each supported Zotero version.
2. Run `npm ci` and `npm run verify`. Review and commit the generated `updates.json` with the change. From that clean commit, run `npm run release:prepare` to inspect the XPI, source ZIP, `SHA256SUMS.txt` and `release-notes.md` in `dist/`. These commands run locally.
3. Push the commit to `main` and check CI. When ready to publish, push its matching stable tag `vX.Y.Z`. The tag workflow runs the same checks again and compares the tagged update feed with `origin/main`. A separate job publishes the verified XPI and source ZIP with the bilingual notes.

The ZIP contains only files from the Git commit. Both SHA-256 values go into the generated notes after packaging. Leave historical checksums unchanged and keep the new ZIP’s own hash out of its inputs.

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

推送 `main` 或提交拉取请求时，[CI / verify](../.github/workflows/ci.yml) 使用仓库只读权限运行测试并校验构建出的 XPI。推送版本标签会触发独立的[发布工作流](../.github/workflows/release.yml)。

以 `CHANGELOG.md` 为唯一正文来源，标题统一用 **Zotero Quick Switcher vX.Y.Z**。待发布内容放在 `Unreleased` 下，发布时补齐版本、日期和文件顶部的版本链接，最新版本在前。GitHub 正文从 `### English` 开始，到下一个二级标题前结束。纠正文案时保留原标签、附件、发布日期和校验值。

- 优先交代用户必须做的事、默认行为变化、迁移和数据发送范围。其余内容按新增、改进、变更、修复、移除等归类，省去空标题和提交清单。
- 英文在前，简体中文在后。两种语言的事实、顺序、兼容范围和操作步骤一致。测试说明要区分实机、模拟和未验证范围。
- 链接使用绝对地址，历史指南指向对应标签。引用式链接在当前版本内定义，标签全文件唯一。共用的校验值和比较链接只在末尾写一次。核对发布页预览与实际附件。

## 发布步骤

1. 同步 `package.json`、`package-lock.json` 和 `addon/manifest.json` 的版本。用 `node scripts/release-notes.mjs` 预览双语正文，并在支持的 Zotero 版本上分别确认快捷键。
2. 运行 `npm ci` 和 `npm run verify`，核对生成的 `updates.json` 并随改动提交。在干净的提交上运行 `npm run release:prepare`，检查 `dist/` 下的 XPI、源码 ZIP、`SHA256SUMS.txt` 和 `release-notes.md`。这些命令只在本地运行。
3. 将提交推到 `main` 并检查 CI。准备好发布后，再为该提交推送匹配的稳定版标签 `vX.Y.Z`。标签工作流会重新验证，并比对标签和 `origin/main` 上的更新清单。独立的发布任务会把验证过的 XPI、源码 ZIP 和双语正文发布到 GitHub。

源码 ZIP 只包含 Git 提交内的文件。两个附件的 SHA-256 在打包完成后写入生成的说明。保留历史校验值，新 ZIP 的校验值不能写回其打包输入。

## Before committing or publishing

Keep repeatable checks and shareable examples in `docs/`. Use synthetic fixtures in tests. Store private plans, real papers, library exports, profiles, screenshots from personal accounts and raw run logs outside the checkout, even in a private repository. Review images and release attachments by hand.

Run `node scripts/check-public.mjs --staged` to inspect the staged changes, or omit `--staged` to check every tracked file in the index as CI does. To enable the local check on each commit, run `git config --local core.hooksPath .githooks` in a fresh clone. If you already use hooks, integrate the check into your existing hook.

## 提交和发布前

`docs/` 保留可复用的操作和验证步骤，测试优先使用合成数据。私人计划、真实论文、文库导出、用户配置、个人账号截图和原始日志都存放在仓库外。私有仓库采用相同标准。运行 `node scripts/check-public.mjs --staged` 检查已暂存的改动。省略 `--staged` 可检查完整暂存快照。图片、研究语境和发布附件仍需人工复核。

## References

[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · [GitHub release notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes)
