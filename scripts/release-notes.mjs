import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function releaseNotes(markdown, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Expected a version such as 1.0.1");
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const headings = [];
  let fence;
  for (const [index, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
    } else if (marker) {
      fence = marker[1];
    } else if (line.startsWith("## ")) {
      headings.push(index);
    }
  }
  const sections = headings.filter(i => lines[i].split(" ")[1] === `[${version}]`);
  if (sections.length !== 1 || !/ - \d{4}-\d{2}-\d{2}$/.test(lines[sections[0]])) {
    throw new Error(`Expected one dated CHANGELOG.md entry for ${version}`);
  }
  const [start] = sections;
  const end = headings.find(i => i > start);
  const body = lines.slice(start + 1, end).join("\n").trim();
  const parts = body.split(/^### /m);
  if (parts[0] || !parts[1]?.startsWith("English\n") || !parts[2]?.startsWith("简体中文\n")
      || parts.slice(1, 3).some(text => !/^- \S/m.test(text))
      || parts.slice(3).some(text => !text.startsWith("SHA-256\n")) || parts.length > 4) {
    throw new Error("Expected English and 简体中文 with change bullets, then optional SHA-256");
  }
  return body + "\n";
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = resolve(import.meta.dirname, "..");
  const read = file => readFile(resolve(root, file), "utf8");
  const { version } = JSON.parse(await read("package.json"));
  if (JSON.parse(await read("addon/manifest.json")).version !== version) throw new Error("Version mismatch");
  const notes = releaseNotes(await read("CHANGELOG.md"), version);
  await mkdir(resolve(root, "dist"), { recursive: true });
  await writeFile(resolve(root, "dist/release-notes.md"), notes);
  console.log(`Prepared Zotero Quick Switcher v${version} in dist/release-notes.md`);
}
