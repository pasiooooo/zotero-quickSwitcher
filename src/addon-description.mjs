// SPDX-License-Identifier: AGPL-3.0-or-later
import en from "../addon/_locales/en/messages.json" with { type: "json" };
import zh from "../addon/_locales/zh_CN/messages.json" with { type: "json" };
import { locale } from "./i18n.mjs";

// Zotero reads the manifest before the plugin starts. While running, use the
// same effective language as the launcher, only on our own add-on instance.
export function bindAddonDescription(addon) {
  if (!Object.isExtensible(addon) || Object.hasOwn(addon, "description")) return;
  const get = () => (locale() === "zh-CN" ? zh : en).addonDescription.message;
  Object.defineProperty(addon, "description", { configurable: true, enumerable: true, get });

  // Already rendered cards do not listen for description changes.
  const refresh = () => {
    for (const win of Services.wm.getEnumerator("zotero:basicViewer")) {
      try {
        if (win.closed || win.viewerOriginalURI !== "chrome://mozapps/content/extensions/aboutaddons.html") continue;
        const doc = win.document.querySelector("browser")?.contentDocument;
        const node = doc?.querySelector('addon-card[addon-id="' + addon.id + '"] .addon-description');
        if (node) node.textContent = addon.description;
      } catch (error) {
        // A viewer can close during a settings change or plugin shutdown.
        Zotero.logError(error);
      }
    }
  };
  return {
    refresh,
    destroy() {
      if (Object.getOwnPropertyDescriptor(addon, "description")?.get !== get) return;
      delete addon.description;
      refresh();
    },
  };
}
