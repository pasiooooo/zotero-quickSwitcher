// SPDX-License-Identifier: AGPL-3.0-or-later
import { element as h, icon } from "./dom.mjs";
import { plainText } from "./core.mjs";
import { t, locale } from "./i18n.mjs";
import { captureWorkspace } from "./workspaces.mjs";

export function workspaceSummary(entry) {
  const windows = entry.windows.length, tabs = entry.windows.reduce((n, win) => n + win.tabs.length, 0);
  return [windows === 1 ? t("1 个窗口") : t("{count} 个窗口", { count: windows }),
    tabs === 1 ? t("1 个标签页") : t("{count} 个标签页", { count: tabs })].join(" · ");
}

const titleOf = tab => plainText(tab.title) || t({ note: "笔记", library: "文库", reader: "无题名" }[tab.type]);

export function workspaceTabDetail(tab) {
  if (tab.type === "library") return tab.query?.rawText || tab.query?.text || tab.state?.quickSearch || "";
  const page = tab.primaryViewState?.pageIndex;
  return Number.isInteger(page) && page >= 0 ? t("第 {page} 页", { page: page + 1 }) : "";
}

// One page per launcher. Switching pages leaves the search, selection and
// scroll position intact. The inline editor also works in the tab switcher.
export class WorkspacePage {
  constructor(launcher) {
    this.launcher = launcher;
    this.store = launcher.app.workspaces;
    this.doc = launcher.doc;
    this.refresh = () => {
      if (!this.busy && !this.action && this.open) this.render("", false, this.doc.hasFocus());
    };
    this.generation = 0;
    this.page = h(this.doc, "section", { class: "qs-workspace", hidden: true, l10n: { "aria-label": "工作空间" } });
    this.editor = h(this.doc, "div", { class: "qs-space-editor", hidden: true });
    launcher.dialog.append(this.page);
    launcher.tabOptions.after(this.editor);
  }
  button(action, label, run, glyph, style = "") {
    const button = h(this.doc, "button", { type: "button", class: "qs-space-button " + style,
      "data-action": action, onclick: () => { if (!this.busy) run(); } });
    if (glyph) button.append(icon(this.doc, glyph));
    button.append(h(this.doc, "span", { l10n: { text: label } }));
    return button;
  }
  show(action) {
    this.close(false);
    this.open = action !== "quick";
    this.quick = !this.open;
    this.launcher.closeTargets();
    this.launcher.dialog.classList.toggle("qs-space-open", this.open);
    this.launcher.dialog.classList.toggle("qs-space-quick", this.quick);
    if (this.open) {
      this.page.hidden = false;
      this.store.listeners.add(this.refresh);
      this.render();
    }
    if (action === "save" || this.quick) this.edit("save");
    this.focusTarget()?.focus();
  }
  close(focus = true) {
    if (this.restoring) this.launcher.allowOutsideFocus = this.previousFocusPolicy;
    this.restoring = false;
    this.generation++;
    this.busy = this.open = this.quick = false;
    this.store.listeners.delete(this.refresh);
    this.page.hidden = this.editor.hidden = true;
    this.action = this.input = this.editing = this.cancel = this.snapshot = null;
    this.launcher.dialog.classList.remove("qs-space-open", "qs-space-quick");
    this.launcher.tabOptions.after(this.editor);
    this.page.replaceChildren(); this.editor.replaceChildren();
    if (focus) this.launcher.input.focus({ preventScroll: true });
  }
  focusTarget() {
    return this.input || this.cancel || this.page.querySelector('[aria-selected="true"]')
      || this.page.querySelector('[data-action="save"]:enabled') || this.page.querySelector("button");
  }
  render(message = "", error = false, focus = true) {
    this.snapshot = null;
    const { doc, store, page } = this;
    const entries = [...store.entries].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    const entry = entries.find(entry => entry.name === this.name) || entries[0];
    this.name = entry?.name;
    const back = this.button("back", "标签页", () => this.close(), "back");
    const save = this.button("save", "保存当前工作空间", () => this.edit("save"), "save");
    save.disabled = !!store.unavailable;
    const header = h(doc, "div", { class: "qs-space-header" }, [
      back, h(doc, "h2", { l10n: { text: "工作空间" } }), save]);
    const body = h(doc, "div", { class: "qs-space-content" });
    if (!entry) {
      const empty = h(doc, "div", { class: "qs-space-empty" }, [
        icon(doc, "display"), h(doc, "strong", { l10n: { text: store.unavailable ? "工作空间数据无效，已保留原文件" : "还没有保存工作空间" } })]);
      if (!store.unavailable) empty.append(h(doc, "span", { l10n: { text: "保存所有窗口、标签页、检索条件和阅读位置，下次可一起打开。" } }));
      body.append(empty);
    } else {
      const list = h(doc, "div", { class: "qs-space-list", role: "listbox", l10n: { "aria-label": "选择工作空间" } });
      const detail = h(doc, "div", { class: "qs-space-detail" });
      const choose = (next, focus) => {
        this.name = next.name;
        for (const [i, option] of [...list.children].entries()) {
          const selected = entries[i] === next;
          option.setAttribute("aria-selected", String(selected)); option.tabIndex = selected ? 0 : -1;
          if (selected && focus) option.focus();
        }
        this.detail(detail, next);
      };
      for (const saved of entries) {
        list.append(h(doc, "button", { type: "button", role: "option", title: saved.name,
          onclick: () => choose(saved, true), onkeydown: event => {
            const at = entries.indexOf(saved);
            const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: entries.length - 1 }[event.key];
            if (!Number.isInteger(to)) return;
            event.preventDefault(); event.stopPropagation();
            choose(entries[Math.min(entries.length - 1, Math.max(0, to))], true);
          } }, [h(doc, "strong", { text: saved.name }), h(doc, "span", { text: workspaceSummary(saved) })]));
      }
      body.append(list, detail);
      choose(entry, false);
    }
    this.status = h(doc, "div", { class: "qs-space-status" + (error ? " error" : ""), role: "status",
      text: message || t("恢复时会打开新窗口，现有窗口保持不变。") });
    page.replaceChildren(header, this.editor, body, this.status);
    const target = this.focusTarget();
    if (focus) target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }
  detail(container, entry, previewOnly = false) {
    const doc = this.doc;
    const date = new Date(entry.savedAt);
    const heading = h(doc, "div", { class: "qs-space-title" }, [h(doc, "strong", { text: entry.name, title: entry.name })]);
    if (previewOnly) heading.append(h(doc, "span", { text: workspaceSummary(entry) }));
    else if (Number.isFinite(entry.savedAt) && Number.isFinite(date.getTime())) {
      heading.append(h(doc, "span", { text: date.toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) }));
    }
    const preview = h(doc, "div", { class: "qs-space-preview", tabindex: 0,
      role: "region", "aria-label": entry.name + " · " + workspaceSummary(entry) });
    for (const win of entry.windows) {
      const home = win.tabs.find(tab => tab.home) || win.tabs.find(tab => tab.home === undefined && tab.pinned && tab.type === "library");
      const caption = home ? titleOf(home) : t(win.tabs.some(tab => tab.type === "library") ? "文库"
        : win.tabs.every(tab => tab.type === "note") ? "笔记" : "阅读器");
      const query = home && workspaceTabDetail(home);
      preview.append(h(doc, "div", { class: "qs-window-heading" }, [icon(doc, home ? "folder" : "display"),
        h(doc, "span", { class: "qs-window-name", text: caption, title: caption }),
        query ? h(doc, "span", { class: "qs-tab-detail", text: query, title: query }) : null,
        win.active ? h(doc, "span", { class: "qs-current-dot", role: "img", l10n: { "aria-label": "当前窗口" } }) : null]));
      for (const tab of win.tabs) {
        if (tab === home) continue;
        const title = titleOf(tab), detail = workspaceTabDetail(tab);
        const line = h(doc, "div", { class: "qs-space-tab", title: [title, detail].filter(Boolean).join(" · ") }, [
          icon(doc, { library: "folder", note: "sources", reader: "fulltext" }[tab.type]),
          h(doc, "span", { text: title })]);
        if (detail) line.append(h(doc, "small", { text: detail }));
        if (tab.pinned) line.append(icon(doc, "pin"));
        if (tab.selected) line.append(h(doc, "span", { class: "qs-current-dot", role: "img", l10n: { "aria-label": "当前标签页" } }));
        preview.append(line);
      }
    }
    if (previewOnly) { container.replaceChildren(heading, preview); return; }
    const actions = h(doc, "div", { class: "qs-space-actions" }, [
      this.button("restore", "恢复", () => this.submit("restore", entry), null, "qs-primary"),
      this.button("rename", "重命名", () => this.edit("rename", entry)),
      this.button("update", "更新", () => this.edit("update", entry)),
      this.button("delete", "删除", () => this.edit("delete", entry), null, "qs-danger")]);
    container.replaceChildren(heading, preview, actions);
  }
  edit(action, entry) {
    if (this.open && (action === "save" || action === "update")) {
      const { app, win } = this.launcher;
      try { this.snapshot = captureWorkspace(app, app.mainWindowFor(win)); }
      catch (error) { this.render(error.message, true); return; }
    }
    this.action = action; this.editing = entry;
    this.editor.hidden = false;
    this.editor.replaceChildren();
    if (this.open) {
      const body = this.page.querySelector(".qs-space-content");
      if (this.snapshot) {
        const detail = h(this.doc, "div", { class: "qs-space-detail" });
        this.detail(detail, { name: t("本次保存的内容"), windows: this.snapshot }, true);
        body.replaceChildren(detail);
      } else body.inert = true;
      this.status.hidden = true;
      this.page.querySelector(".qs-space-header").inert = true;
    }
    const { doc } = this;
    const line = h(doc, "div", { class: "qs-space-form" });
    const named = action === "save" || action === "rename";
    if (named) {
      this.input = h(doc, "input", { type: "text", autocomplete: "off", l10n: {
        placeholder: "请输入工作空间名称", "aria-label": "请输入工作空间名称" } });
      this.input.value = entry?.name || "";
      line.append(this.input);
    } else {
      line.append(h(doc, "span", { class: "qs-space-confirm" }, [h(doc, "strong", { text: entry.name }),
        h(doc, "span", { l10n: { text: action === "delete" ? "删除这个工作空间收藏？已打开的窗口不受影响。" : "用当前所有窗口和标签页替换这个收藏？" } })]));
    }
    this.cancel = this.button("cancel", "取消", () => this.cancelEdit());
    const confirm = this.button("confirm", { save: "保存", rename: "重命名", update: "更新", delete: "删除" }[action],
      () => this.submit(action, entry), null, action === "delete" ? "qs-danger" : "qs-primary");
    line.append(this.cancel, confirm);
    this.notice = h(doc, "div", { class: "qs-space-status", role: "status",
      text: action === "save" ? t("保存所有窗口、标签页、检索条件和阅读位置。") : "" });
    this.editor.append(line, this.notice);
    this.focusTarget()?.focus();
    this.input?.select();
  }
  cancelEdit() {
    if (this.quick) return this.close();
    this.action = this.input = this.editing = this.cancel = null;
    this.editor.hidden = true; this.editor.replaceChildren();
    this.render();
  }
  async submit(action, entry) {
    if (this.busy) return;
    const { launcher, store, generation } = this;
    const name = this.input?.value.trim(), owner = launcher.app.mainWindowFor(launcher.win);
    const restoring = action === "restore";
    const notice = restoring ? this.status : this.notice;
    if (restoring) {
      this.restoring = true;
      this.previousFocusPolicy = launcher.allowOutsideFocus;
      launcher.allowOutsideFocus = true;
      notice.textContent = t("正在恢复工作空间");
    }
    this.busy = true;
    try {
      if (restoring) {
        const result = await store.restore(entry.name);
        if (result?.skipped) Services.prompt.alert(owner, t("工作空间"), t("已跳过 {count} 个不可用的标签页或目录", { count: result.skipped }));
        if (generation === this.generation) launcher.hide({ restoreFocus: false });
        return;
      }
      if (this.snapshot) await store.saveSnapshot(entry?.name ?? name, this.snapshot, action === "update", entry);
      else if (action === "save") await store.save(name, owner);
      else if (action === "rename") await store.rename(entry.name, name, entry);
      else if (action === "delete") await store.remove(entry.name, entry);
      if (generation !== this.generation) return;
      if (name) this.name = name;
      const message = t(action === "delete" ? "已删除工作空间" : "已保存");
      if (this.quick) { this.close(); launcher.notify(message); }
      else {
        this.action = this.input = this.editing = this.cancel = null;
        this.editor.hidden = true; this.editor.replaceChildren();
        this.render(message);
      }
    } catch (error) {
      if (generation !== this.generation) return;
      notice.classList.add("error");
      notice.textContent = error.message || t("打开失败");
      this.focusTarget()?.focus();
    } finally {
      if (generation === this.generation) {
        if (restoring) launcher.allowOutsideFocus = this.previousFocusPolicy;
        this.busy = this.restoring = false;
      }
    }
  }
  keydown(event) {
    event.stopPropagation();
    if (event.isComposing || event.defaultPrevented || this.busy) return;
    const key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      if (this.action) this.cancelEdit(); else this.close();
    } else if (key === "Enter" && this.input && event.target === this.input) {
      event.preventDefault();
      this.submit(this.action, this.editing);
    } else if (key === "Enter" && !this.action && event.target.matches?.('[role="option"]')) {
      event.preventDefault();
      const entry = this.store.entries.find(entry => entry.name === this.name);
      if (entry && !event.repeat) this.submit("restore", entry);
    } else if (key === "Tab") {
      const scope = this.action && !this.snapshot ? this.editor : this.page;
      const controls = [...scope.querySelectorAll('button:enabled,input,[tabindex="0"]')].filter(n => n.tabIndex >= 0 && !n.closest("[hidden],[inert]"));
      const i = controls.indexOf(event.target);
      event.preventDefault();
      controls[(i + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
    }
  }
}
