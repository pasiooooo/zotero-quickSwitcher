import test from "node:test";
import { execFileSync } from "node:child_process";

test("XPI packaging is deterministic, ignores unlisted files and fails on missing runtime files", () => {
  const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
  execFileSync(python, ["-B", "-c", String.raw`
from pathlib import Path
import json, shutil, subprocess, sys, tempfile, zipfile
root = Path.cwd()
with tempfile.TemporaryDirectory() as temp:
    stage = Path(temp) / "addon"
    shutil.copytree(root / "addon", stage)
    target = Path(temp) / "plugin.xpi"
    command = [sys.executable, root / "scripts/package_xpi.py", stage, target]
    def pack():
        return subprocess.run(command, input=b"fixture bundle", capture_output=True)
    assert pack().returncode == 0
    before = target.read_bytes()
    (stage / "content/unlisted.js").write_text("must stay local")
    (stage / ".env").write_text("not a release file")
    assert pack().returncode == 0 and before == target.read_bytes()
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None
        assert archive.read("content/quickswitcher.js") == b"fixture bundle"
        pkg = json.loads((root / "package.json").read_text(encoding="utf-8"))
        manifest = json.loads(archive.read("manifest.json"))
        assert manifest["version"] == pkg["version"] and manifest["author"] == pkg["author"]
        assert manifest["default_locale"] == "en"
        assert manifest["description"] == "__MSG_addonDescription__"
        for language, word in [("en", "Switch"), ("zh_CN", "文献快切")]:
            localized = json.loads(archive.read(f"_locales/{language}/messages.json"))
            assert word in localized["addonDescription"]["message"]
        assert manifest["homepage_url"] == pkg["repository"]["url"].removesuffix(".git")
        zotero = manifest["applications"]["zotero"]
        assert zotero["id"] == "zotero-quickswitcher@local"
        assert zotero["update_url"] == manifest["homepage_url"].replace("github.com", "raw.githubusercontent.com") + "/main/updates.json"
        assert archive.read("LICENSE") == (root / "LICENSE").read_bytes()
        assert "content/THIRD-PARTY-LICENSES.txt" in archive.namelist()
        for name in set(archive.namelist()) - {"LICENSE", "content/quickswitcher.js"}:
            assert archive.read(name) == (stage / name).read_bytes(), name
        assert "content/unlisted.js" not in archive.namelist() and ".env" not in archive.namelist()
    messages = stage / "_locales/zh_CN/messages.json"
    original = messages.read_bytes()
    messages.unlink()
    assert pack().returncode != 0 and before == target.read_bytes()
    messages.write_bytes(original)
    (stage / "content/preferences.js").unlink()
    assert pack().returncode != 0 and before == target.read_bytes()
`]);
});
