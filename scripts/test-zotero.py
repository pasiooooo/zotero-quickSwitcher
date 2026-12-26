"""Run the stock client, an old XPI or the candidate in a fresh, offline profile."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
ADDON = "zotero-quickswitcher@local"


def make_pdf(path, rectangles):
    """Five distinct vector pages with a bookmark pointing to page three."""
    objects = [
        "<< /Type /Catalog /Pages 2 0 R /Outlines 3 0 R >>",
        "<< /Type /Pages /Count 5 /Kids [5 0 R 7 0 R 9 0 R 11 0 R 13 0 R] >>",
        "<< /Type /Outlines /First 4 0 R /Last 4 0 R /Count 1 >>",
        "<< /Title (Results) /Parent 3 0 R /Dest [9 0 R /Fit] >>",
    ]
    for page in range(5):
        color = "0.2 0.4 0.8" if rectangles < 1000 else "0.8 0.3 0.2"
        stream = f"{color} rg 20 740 {60 + page * 80} 50 re f\n" + "".join(
            f"{20 + (i * 29) % 548} {24 + (i * 17 + page * 8) % 680} 6 3 re f\n" for i in range(rectangles))
        objects.append("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 820] /Resources << >>"
                       f" /Contents {len(objects) + 2} 0 R >>")
        objects.append(f"<< /Length {len(stream)} >>\nstream\n{stream}endstream")
    with path.open("wb") as out:
        out.write(b"%PDF-1.5\n")
        table = ["0000000000 65535 f \n"]
        for number, obj in enumerate(objects, 1):
            table.append(f"{out.tell():010} 00000 n \n")
            out.write(f"{number} 0 obj\n{obj}\nendobj\n".encode("ascii"))
        start = out.tell()
        out.write((f"xref\n0 {len(table)}\n" + "".join(table) +
                   f"trailer\n<< /Size {len(table)} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n").encode("ascii"))


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("xpi", type=Path, nargs="?", help="Omit for a stock Zotero control")
parser.add_argument("--exe", type=Path, default=Path(r"C:\Program Files\Zotero\zotero.exe"))
parser.add_argument("--baseline", action="store_true", help="Only exercise native selection")
parser.add_argument("--upgrade-from", type=Path)
parser.add_argument("--description-locale", metavar="LOCALE", help="Check the plugin card in this Zotero language only")
args = parser.parse_args()
if args.description_locale and args.baseline:
    parser.error("--description-locale and --baseline are separate checks")
exe = args.exe.resolve(strict=True)
app = exe.parent / "app"
ini = (app / "application.ini").read_text(encoding="utf8")
version = re.search(r"^Version=(10|11)\.", ini, re.M)
if not version:
    parser.error("Expected Zotero 10 or 11")
modern = version[1] == "11"
folder = ROOT / ".work" / "zotero"
folder.mkdir(exist_ok=True, parents=True)
base = Path(tempfile.mkdtemp(dir=folder, prefix=f"z{version[1]}-"))
print(base, flush=True)
profile, data = base / "profile", base / "data"
extensions = profile / "extensions"
extensions.mkdir(parents=True)
data.mkdir()
prefs = {
    "extensions.zotero.dataDir": str(data), "extensions.zotero.useDataDir": True,
    "extensions.autoDisableScopes": 0, "extensions.enabledScopes": 15,
    "extensions.zotero.firstRun": False, "extensions.zotero.firstRun2": False,
    "extensions.zotero.skipDefaultData": True, "extensions.zotero.httpServer.enabled": False,
    "extensions.zotero.sync.autoSync": False, "extensions.zotero.automaticScraperUpdates": False,
    "extensions.zotero.warnOnUnsafeDataDir": False, "extensions.zotero.checkForUpdates": False,
    "extensions.zotero.quickswitcher.syncEnabled": False,
    "extensions.zotero.quickswitcher.globalShortcut": "",
    "extensions.zotero.quickswitcher.clipboardSearch": False,
    "extensions.update.enabled": False, "app.update.auto": False, "app.update.enabled": False,
    "datareporting.healthreport.uploadEnabled": False, "toolkit.telemetry.enabled": False,
    "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": 1,
    "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 1,
    "intl.locale.requested": args.description_locale or "en-US",
}
if args.description_locale and args.xpi:
    # Simulate an existing install with a different UI language from Zotero.
    language = "en-US" if args.description_locale.startswith("zh-") else "zh-CN"
    (profile / "prefs.js").write_text(f'user_pref("extensions.zotero.quickswitcher.language", "{language}");\n',
                                      encoding="utf8")
# Never run the Office installers from a test profile.
with zipfile.ZipFile(app / "omni.ja") as archive:
    # Bundled styles may still be extracting on first launch.
    (data / "styles").mkdir()
    (data / "styles/apa.csl").write_bytes(archive.read("styles/apa.csl"))
    if b'getBoolPref("skipInstallation")' not in archive.read("resource/word-processor-plugin-installer.mjs"):
        raise RuntimeError("Unrecognized Office installer")
    for name in archive.namelist():
        if name.startswith("integration/") and name.endswith("/resource/installer.mjs"):
            branch = re.search(rb"""EXTENSION_PREF_BRANCH\s*=\s*["'](extensions\.\w+\.)["']""", archive.read(name))
            if not branch:
                raise RuntimeError(f"Unknown integration preference in {name}")
            prefs[branch[1].decode() + "skipInstallation"] = True
(profile / "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n"
                                         for k, v in prefs.items()), encoding="utf8")
qa = dict(profile=str(profile), data=str(data), base=str(base), id=ADDON,
          baseline=args.baseline or not args.xpi, modern=modern, descriptionLocale=args.description_locale)
if not qa["baseline"] and not args.description_locale:
    make_pdf(base / "light.pdf", 300)
    make_pdf(base / "dense.pdf", 10000)
if args.upgrade_from and not args.xpi:
    parser.error("--upgrade-from needs a candidate XPI")
for xpi in filter(None, (args.upgrade_from, args.xpi)):
    with zipfile.ZipFile(xpi) as z:
        manifest = json.loads(z.read("manifest.json"))
        if z.testzip() or manifest["applications"]["zotero"]["id"] != ADDON:
            raise RuntimeError("Invalid Quick Switcher XPI")
    if xpi == args.xpi:
        qa.update(version=manifest["version"], sha256=hashlib.sha256(xpi.read_bytes()).hexdigest())
    else:
        qa.update(previous=manifest["version"], upgrade=str(args.xpi.resolve()))
if args.xpi:
    shutil.copyfile(args.upgrade_from or args.xpi, extensions / (ADDON + ".xpi"))
probe = "qs-tests@offline.test"
qa["probe"] = probe
manifest = {
    "name": "Quick Switcher isolated tests", "version": "1.0", "manifest_version": 2,
    "description": "Local tests", "author": "QA", "homepage_url": "https://example.invalid",
    "applications": {"zotero": {"id": probe, "strict_min_version": "10.0",
                                 "strict_max_version": "11.*", "update_url": "https://example.invalid/update.json"}},
}
with zipfile.ZipFile(extensions / (probe + ".xpi"), "w") as z:
    z.writestr("manifest.json", json.dumps(manifest))
    z.writestr("bootstrap.js", "const QA = " + json.dumps(qa) + ";\n" +
               "\n".join((ROOT / "tests/zotero" / file).read_text(encoding="utf8")
                         for file in ("driver.js", "reader.js", "preferences.js")))
temp = base / "temp"
temp.mkdir()
env = dict(os.environ, MOZ_NO_REMOTE="1", MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH="1440",
           MOZ_HEADLESS_HEIGHT="960", MOZ_CRASHREPORTER_DISABLE="1", TMP=str(temp), TEMP=str(temp))
cmd = [str(exe), "-no-remote", "-new-instance", "-profile", str(profile), "-datadir", str(data),
       "-offline", "-headless", "-purgecaches", "-debug-text" if modern else "-ZoteroDebugText"]
with (base / "host.log").open("wb") as log:
    process = subprocess.run(cmd, cwd=exe.parent, env=env, stdout=log, stderr=log,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=150)
report = json.loads((base / "report.json").read_text(encoding="utf8"))
# A background item panel can throw after an otherwise successful selection.
# Check the whole client log, including startup, plugin unload and shutdown.
lines = (base / "host.log").read_text(encoding="utf8", errors="replace").splitlines()
report["runtimeErrors"] = [line for line in lines if re.search(
    r"\b(?:TypeError|ReferenceError|RangeError|SyntaxError):|can't access dead object", line)]
if args.description_locale and args.xpi and len(report["runtimeErrors"]) == 1:
    # Some Zotero builds throw in BasicViewer when opening Tools → Plugins.
    # Only classify it as native if a fresh control reproduces it exactly.
    error = report["runtimeErrors"][0]
    if ("chrome://global/content/elements/browser-custom-element.mjs" in error
            and error.endswith(".gBrowser.getTabForBrowser is not a function")):
        control = subprocess.check_output([sys.executable, "-X", "utf8", __file__, "--exe", str(exe),
                                           "--description-locale", args.description_locale], encoding="utf8")
        directory, _, result = control.partition("\n")
        stock = json.loads(result)
        if stock["build"] == report["build"] and stock["runtimeErrors"] == report["runtimeErrors"]:
            report["viewerControl"] = directory
            report["viewerErrors"], report["runtimeErrors"] = report["runtimeErrors"], []
report["exitCode"] = process.returncode
report["pass"] = bool(report.get("pass") and not process.returncode
                      and (qa["baseline"] or not report["runtimeErrors"]))
(base / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8")
print(json.dumps(report, ensure_ascii=False, indent=2))
if not report["pass"]:
    raise SystemExit(1)
