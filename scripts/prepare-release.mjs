import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { releaseNotes } from "./release-notes.mjs";

// Build from a committed tree so the downloadable source matches the XPI.
export function prepareRelease(root, tag) {
  const read = file => readFileSync(resolve(root, file));
  const json = file => JSON.parse(read(file));
  const sha256 = file => createHash("sha256").update(read("dist/" + file)).digest("hex");
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const { name, version } = json("package.json");
  const lock = json("package-lock.json");
  const manifest = json("addon/manifest.json");
  assert.equal(name, "zotero-quickswitcher");
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  for (const entry of [lock, lock.packages[""]]) {
    assert.equal(entry.name, name);
    assert.equal(entry.version, version, "Lockfile version mismatch");
  }
  assert.equal(manifest.version, version, "Manifest version mismatch");
  if (tag !== undefined) {
    assert.equal(tag, `v${version}`, "The release tag must match package.json");
    assert.equal(git("rev-parse", `refs/tags/${tag}^{commit}`), git("rev-parse", "HEAD"),
      "The release tag must point to the checked-out commit");
    assert.equal(git("rev-parse", "origin/main:updates.json"), git("rev-parse", "HEAD:updates.json"),
      "The update feed on main must match the release commit");
  }
  const stem = `${name}-${version}`;
  const xpi = stem + ".xpi";
  const source = stem + "-source.zip";
  const id = manifest.applications.zotero.id;
  const updates = json("updates.json").addons[id].updates;
  assert.equal(updates.length, 1);
  assert.equal(updates[0].version, version);
  assert.equal(updates[0].update_link, `${manifest.homepage_url}/releases/download/v${version}/${xpi}`);
  assert.equal(updates[0].update_hash, "sha256:" + sha256(xpi), "XPI digest mismatch");
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "",
    "Commit the release inputs and updated feed before preparing a source archive");

  // Historical entries refer to the original assets. Only the generated copy
  // gets the checksums for this build, after the source ZIP is complete.
  const notes = releaseNotes(read("CHANGELOG.md").toString("utf8"), version)
    .split(/^### SHA-256$/m)[0].trimEnd();
  git("archive", "--format=zip", "--output=dist/" + source, "HEAD");
  const sums = [xpi, source].map(file => `${sha256(file)}  ${file}\n`).join("");
  writeFileSync(resolve(root, "dist/SHA256SUMS.txt"), sums);
  writeFileSync(resolve(root, "dist/release-notes.md"),
    notes + "\n\n### SHA-256\n\n```text\n" + sums + "```\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tag = process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME ?? "" : undefined;
  prepareRelease(resolve(import.meta.dirname, ".."), tag);
  console.log("Verified the update feed and prepared source, release notes and checksums in dist/");
}
