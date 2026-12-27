import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { releaseNotes } from "../scripts/release-notes.mjs";

const body = "### English\n\n#### Added\n\n- A shortcut.\n\n### 简体中文\n\n#### 新增\n\n- 新增快捷键。\n";
const entry = "## [1.0.1] - 2026-12-26\n\n" + body;

test("release notes exclude neighbouring entries and ignore headings inside fences", () => {
  const text = "## [Unreleased]\n\n~~~md\n" + entry + "~~~\n\n" + entry + "\n## [1.0.0] - 2026-12-25\n";
  assert.equal(releaseNotes(text.replaceAll("\n", "\r\n"), "1.0.1"), body);
});

test("rejects missing, duplicate, undated or incomplete bilingual notes", () => {
  for (const bad of ["", entry + entry, entry.replace(" - 2026-12-26", ""), entry.replace("简体中文", "English"),
                     entry.replace("- 新增快捷键。", ""), entry.replace("- A shortcut.", "")]) {
    assert.throws(() => releaseNotes(bad, "1.0.1"));
  }
});

test("the current version has a standalone bilingual release body", async () => {
  const read = file => readFile(new URL("../" + file, import.meta.url), "utf8");
  const { version } = JSON.parse(await read("package.json"));
  const notes = releaseNotes(await read("CHANGELOG.md"), version);
  assert.ok(notes.startsWith("### English\n"));
  assert.equal(notes.split("### 简体中文\n").length, 2);
});
