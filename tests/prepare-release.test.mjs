import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { prepareRelease } from "../scripts/prepare-release.mjs";

const pkg = { name: "zotero-quickswitcher", version: "1.2.3" };
const tag = "v1.2.3";
const stem = pkg.name + "-" + pkg.version;
const homepage = "https://example.invalid/test";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "quick-switcher-release-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root });
  const write = (file, text) => writeFileSync(join(root, file), text);
  const json = (file, data) => write(file, JSON.stringify(data));
  const read = file => readFileSync(join(root, file));
  mkdirSync(join(root, "dist"));
  mkdirSync(join(root, "addon"));
  json("package.json", pkg);
  json("package-lock.json", { ...pkg, packages: { "": pkg } });
  json("addon/manifest.json", { version: pkg.version, homepage_url: homepage, applications: { zotero: { id: "fixture" } } });
  write("dist/" + stem + ".xpi", "simulated package");
  json("updates.json", { addons: { fixture: { updates: [{
    version: pkg.version, update_link: homepage + "/releases/download/" + tag + "/" + stem + ".xpi",
    update_hash: "sha256:" + digest("simulated package"),
  }] } } });
  write("CHANGELOG.md", "## [1.2.3] - 2026-01-01\n\n### English\n\n- Change.\n\n### 简体中文\n\n- 变更。\n\n### SHA-256\n\nold sums\n");
  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  git("config", "commit.gpgSign", "false");
  git("config", "tag.gpgSign", "false");
  git("config", "core.autocrlf", "false");
  git("add", "package.json", "package-lock.json", "addon/manifest.json", "updates.json", "CHANGELOG.md");
  git("commit", "--quiet", "-m", "Synthetic release");
  git("tag", "-a", tag, "-m", "Fixture");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  return { root, git, read, write, json };
}

test("tag preparation uses committed source and puts both fresh hashes in the generated notes only", t => {
  const { root, read, write, git } = fixture(t);
  const original = read("CHANGELOG.md");
  write("local-only.txt", "not a release input");
  prepareRelease(root, tag);
  const zip = read("dist/" + stem + "-source.zip");
  assert.deepEqual(zip, git("archive", "--format=zip", "HEAD"));
  assert.ok(!zip.includes("local-only.txt"));
  const sums = read("dist/SHA256SUMS.txt").toString();
  assert.equal(sums, digest("simulated package") + "  " + stem + ".xpi\n" +
    digest(zip) + "  " + stem + "-source.zip\n");
  const notes = read("dist/release-notes.md").toString();
  assert.match(notes, /### English[\s\S]+### 简体中文/);
  assert.equal(notes.split("### SHA-256").length, 2);
  assert.ok(notes.includes(sums) && !notes.includes("old sums"));
  assert.deepEqual(read("CHANGELOG.md"), original);
});

test("mismatched tags, tampered assets, inconsistent lockfiles and dirty tracked files block preparation", t => {
  const { root, read, write, json } = fixture(t);
  for (const other of ["", "v1.2.4", "v1.2.3-rc.1"]) {
    assert.throws(() => prepareRelease(root, other), /release tag/);
  }
  write("dist/" + stem + ".xpi", "changed package");
  assert.throws(() => prepareRelease(root, tag), /digest mismatch/);
  write("dist/" + stem + ".xpi", "simulated package");
  const lock = JSON.parse(read("package-lock.json"));
  json("package-lock.json", { ...lock, version: "0.0.0" });
  assert.throws(() => prepareRelease(root, tag), /Lockfile version/);
  json("package-lock.json", lock);
  write("CHANGELOG.md", "uncommitted changes");
  assert.throws(() => prepareRelease(root, tag), /Commit the release inputs/);
});

test("a branch preview needs no remote, while a tag must match HEAD and the public update feed", t => {
  const { root, git, write } = fixture(t);
  git("update-ref", "-d", "refs/remotes/origin/main");
  prepareRelease(root);
  write("updates.json", "{}");
  git("commit", "--quiet", "-am", "Different feed on main");
  assert.throws(() => prepareRelease(root, tag), /checked-out commit/);
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("checkout", "--quiet", "--detach", tag);
  assert.throws(() => prepareRelease(root, tag), /update feed on main/);
});
