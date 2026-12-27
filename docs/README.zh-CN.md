# Zotero Quick Switcher

<img align="right" src="../addon/content/icon.svg" width="76" alt="">

[English](../README.md) · **简体中文**

**用快捷键找论文、切换标签页，把选中的文献归入目录。**

`Zotero 10.0.7–11.x` · [`v1.0.1`](https://github.com/pasiooooo/zotero-quickSwitcher/releases/tag/v1.0.1) · [AGPLv3+](../LICENSE)

**[下载 XPI](https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v1.0.1/zotero-quickswitcher-1.0.1.xpi)** · [快速上手](#快速上手) · [使用指南](usage.zh-CN.md) · [更新日志](../CHANGELOG.md)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="demo/filing-zh.png">
  <img src="demo/filing-zh.gif" alt="检索 canopy 并限定 2025 年，勾选两篇论文，一次加入「组会讨论」目录。">
</picture>

*把五条结果筛到三条，再把两篇论文加入「组会讨论」。在 Zotero 11 中用示例条目录制。[查看静态图](demo/filing-zh.png)*

## 安装

1. 从[最新发布页](https://github.com/pasiooooo/zotero-quickSwitcher/releases/latest)的 **Assets** 下载 `zotero-quickswitcher-1.0.1.xpi`，请勿选择源码压缩包。
2. 在 Zotero 中打开「工具 → 插件」，把 `.xpi` 拖入窗口并确认安装。

如果浏览器提示安装扩展，请右键点击附件并选择「链接另存为」。macOS 用户请把下文的 **Alt** 换成 **Option**。

## 快速上手

1. 按 `Alt+O`。留空可查看最近阅读，也可以试试下表中的检索式。
2. 按 `↓` 进入结果列表。按 `Enter` 打开 PDF 或 EPUB，已经打开的会直接切换过去。没有阅读附件时会定位文库条目。
3. 需要批量归档时，按 `Space` 逐篇勾选，点击带加号的文件夹，输入目录名称并按 `Enter`。文献在其他目录中的归属会保留。

| 操作 | Zotero 11 | Zotero 10 |
| --- | --- | --- |
| 查找 2025 年关于 canopy 的论文 | `canopy year:2025` | `canopy :(2025)` |
| 切换打开的标签页 | `Alt+;`，支持跨窗口 | `Alt+;` |
| 在原处打开目录 | `Alt+/` 后按 `Enter` | `Alt+/` 后按 `Enter` |
| 选中目录后按 `Shift+Enter` | 在新窗口打开 | 跳到父目录 |
| 选中目录后按 `Ctrl/Cmd+Enter` | 在新标签页打开 | 默认未分配 |

升级会保留已有的自定义目录快捷键。用 `Alt+'` 搜索 PDF 大纲，用 `Alt+P` 查找命令。

## 接着上次的进度读

在 Zotero 11 按 `Alt+Shift+;`，可以预览、保存或恢复工作空间。恢复时会在新窗口打开已保存的标签页和阅读位置，现有窗口保持不变。

工作空间、最近阅读和最近 30 条检索记录保存在本机。可选的 WebDAV 同步可传输通用设置和保存搜索的布局。若不想看到剪贴板建议，可关闭「检索 → 使用最近复制的文字」。

[检索语法](usage.zh-CN.md#syntax-zh) · [工作空间](usage.zh-CN.md#windows-zh) · [同步](usage.zh-CN.md#sync-zh) · [开发](usage.zh-CN.md#dev-zh) · [第三方声明](../addon/content/THIRD-PARTY-LICENSES.txt)

[反馈问题](https://github.com/pasiooooo/zotero-quickSwitcher/issues) · 请注明 Zotero 版本、操作系统、快捷键和示例检索式。请用示例数据代替私人文库内容。

## pasiooooo 的其他 Zotero 插件

[EchoRead](https://github.com/pasiooooo/zotero-echoRead) · [Suppl](https://github.com/pasiooooo/zotero-suppl)
