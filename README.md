# Zotero Quick Switcher

[中文](#readme-zh) · [English](#readme-en) · [下载 1.0.1 / Download 1.0.1 (.xpi)][xpi] · [更新记录 / Release notes][releases]

<a id="readme-zh"></a>

## 中文

Zotero Quick Switcher 是 Zotero 的键盘启动器。在同一个面板里，你可以查文献、切换正在读的 PDF、跳到目录或运行命令。检索结果会标出匹配的文字，也会列出文献实际所属的目录。

[安装与升级](#install-zh) · [快速上手](#start-zh) · [检索语法](#syntax-zh) · [窗口与工作空间](#windows-zh) · [设置与同步](#sync-zh) · [开发](#dev-zh)

**1.0.1 目录切换**　在 Zotero 11 中按 `Alt+/`，选中目录后按 `Shift+Enter` 在新窗口打开，按 `Ctrl/Cmd+Enter` 在当前窗口的新标签页打开。原标签页会保留搜索词和结果。

![检索 canopy 并限定 2025 年，三篇论文中已勾选前两篇。第三篇同时属于「树冠测绘」和「组会讨论」。](docs/demo/search-zh.png)

在 Zotero 11 中检索 `canopy year:2025`。图中依次为 [Velasquez-Camacho 等](https://doi.org/10.1016/j.ufug.2025.129117)、[Fu 等](https://doi.org/10.1016/j.scs.2025.106857) 和 [Olson 等](https://doi.org/10.1016/j.compag.2025.110200) 的论文。元数据来自 Crossref，目录和归档方式仅作演示。

### 功能

| 功能 | 用途 |
| --- | --- |
| 文献检索 | 搜索当前文库或所有文库，按作者、年份、标签、出版来源、类型和目录筛选，也可检索 RSS 条目。 |
| 匹配高亮 | 在结果、Zotero 条目列表和右侧信息栏标出匹配文字，查看摘要、笔记、批注或附件全文中的片段。 |
| 目录位置 | 显示文献的多处归属，共用的上级路径只显示一次，直接所属的目录会高亮。 |
| 阅读预览与切换 | 预览 PDF，切换标签页，按大纲标题跳转或分屏阅读。大纲会跟随当前章节，检索时保留上级标题。 |
| 工作空间（Zotero 11） | 保存多个窗口中的标签页、检索条件与阅读位置。恢复时新开窗口，保留手头的工作。 |
| 目录与命令 | 进入目录、保存搜索或 RSS，运行当前可用的 Zotero 和插件命令。 |
| 复制与批量操作 | 多选文献，批量打开、定位、加入目录，或按选定的 CSL 样式复制引文和参考文献；也可以直接复制 PDF 文件。 |
| 保存搜索 | 将常用查询存为动态搜索。可拖入同一文库的目录或另一条保存搜索，也可拖动排序。WebDAV 可同步这套布局。 |

<a id="install-zh"></a>

### 安装与升级

**Quick Switcher 1.0.1** 支持 **Zotero 10.0.7 及后续 10.x 版本、Zotero 11.x**。原生字段检索、跨窗口操作和工作空间需要 Zotero 11。Zotero 10 可继续使用 `@`、`#`、`:` 等[引导符](#syntax-zh)。[查看兼容性测试记录](docs/zotero-11-validation.md)

1. 下载 [zotero-quickswitcher-1.0.1.xpi][xpi]。如浏览器提示安装扩展，右键点击链接，选择「链接另存为」。
2. 在 Zotero 打开「工具 → 插件」，点击齿轮，选择「从文件安装插件」，选中下载的 `.xpi`。
3. 按 `Alt+O` 打开检索。在 Zotero 设置的 **Zotero Quick Switcher** 中可以修改快捷键、检索范围和外观。

**从旧版升级**　在「工具 → 插件」的齿轮菜单中选择「检查更新」，Zotero 会读取[更新清单][updates]。也可以按上面的步骤直接安装新版，无需卸载旧版。

<a id="start-zh"></a>

### 快速上手

按 `Alt+O` 打开检索面板。留空可查看最近阅读。要查找 2025 年含有 canopy 的文献，在 Zotero 11 输入 `canopy year:2025`，在 Zotero 10 输入 `canopy :(2025)`。用 `↓` 进入结果，也可用 `Alt+↑`、`Alt+↓` 选中文献。按 `Enter` 打开首选 PDF 或 EPUB。附件已经打开时切到已有标签页，没有阅读附件时在文库中选中条目。`Esc` 关闭面板。

光标在输入框、当前停在首条结果时，按 `↑` 调出上一条查询，再用 `↑`、`↓` 翻看历史。向下翻到头会回到这次的输入。本机保留最近 30 条文献查询，回调时一并恢复字段条件和已选范围。

普通检索默认以灰色提示最近 3 秒内复制的纯文本。按空格采用这段文字，按 `Enter` 采用并执行；直接输入会丢弃建议。可在「检索 → 使用最近复制的文字」关闭建议，或把有效时长改为 1 至 60 秒。高级搜索和独立切换模式不读取剪贴板，未确认的建议不写入查询历史。

在 Zotero 11 还可以输入 [`by:Olson year:2025`](#fields-zh) 按作者和年份查文献，或用 [`color:blue`](#hits-zh) 直接查看蓝色批注。按 [`Alt+Shift+;`](#windows-zh) 可将打开的窗口和阅读进度保存为工作空间。

#### 默认入口

| 快捷键 | 入口 | 用法 |
| --- | --- | --- |
| `Alt+Shift+O` | 全局检索 | Zotero 运行时，从其他应用唤起独立检索窗口。 |
| `Alt+O` | 文献检索 | 查找文献，查看匹配片段和 PDF 预览。 |
| `Alt+F` | 高级搜索 | 在 Zotero 原生条件编辑器中编辑当前查询。 |
| `Alt+;` | 标签页切换 | 筛选已打开的标签页，在 Zotero 11 中按窗口分组。 |
| `Alt+Shift+;` | 工作空间 | 在 Zotero 11 中直接打开管理页，查看、保存或恢复工作空间。 |
| `Alt+'` | 当前 PDF 大纲 | 查找章节标题，跳转或分屏阅读。 |
| `Alt+/` | 目录切换 | 筛选文库、目录、保存搜索和 RSS，预览其中的条目。 |
| `Alt+P` | 命令面板 | 输入命令名称，或用 `@` 选择 Zotero 或某个插件作为来源，按 `Enter` 执行。 |

在设置中点击快捷键，再按下新的组合；`Esc` 取消录入。macOS 上用 `Option` 对应 `Alt`。全局快捷键可单独更改，录入时按 `Backspace` 或 `Delete` 可停用。Windows 上的独立窗口在鼠标所在屏幕打开，可拖动边框调整大小；按 `Esc` 隐藏，下次唤起时复用该窗口。

标签页、大纲和目录是独立的切换模式，输入只筛选文字。目录切换从当前目录或正在读的 PDF 所属目录开始。

<a id="windows-zh"></a>

#### 窗口与工作空间（Zotero 11）

- **切换标签页**　按 `Alt+;` 查找文库、目录、保存搜索、阅读器或笔记标签页。单窗口时省略窗口编号。固定文库或目录的名称显示在分隔线上，选中它按 `Enter` 可返回文库。多窗口时可切换到「最近使用」或「仅当前窗口」，还可以将未固定的标签页移至其他窗口。文献检索中的 `;(*)` 只筛选打开的阅读文档。
- **发送检索结果**　在 `Alt+O` 里点「在 Zotero 显示全部结果」沿用当前文库视图。`Ctrl/Cmd` 点击新建文库标签页，`Shift` 点击新建窗口。旁边的 `▾` 可以指定已有窗口中的文库标签页，也能在指定窗口新建一页。用方向键选择、`Enter` 确认、`Esc` 返回。选择已有标签页会替换该页的查询。
- **保存**　在 `Alt+;` 面板右上角点书签图标，输入名称并按 `Enter`，即可保存所有主窗口。标签页列表会保留当前筛选和选中项。
- **管理与恢复**　按 `Alt+Shift+;` 打开工作空间，用 `↑/↓` 预览各窗口的标签页、搜索和 PDF 页码，按 `Enter` 恢复。也可以在这里重命名、更新或删除工作空间。按 `Alt+P` 搜索「工作空间」或已保存的名称也可进入。
- **保存范围**　恢复时会在新窗口中重建标签顺序、固定状态、当前标签、目录、筛选条件和阅读位置。原窗口保持打开，已删除的来源会跳过。工作空间仅在手动操作时写入本机 Zotero 配置目录的 `quickswitcher-workspaces.json`，不参与 WebDAV 同步。

![工作空间管理页显示「树冠研究 · 组会」的两个窗口和六个标签页，包含检索条件、固定的 PDF 和阅读页码。](docs/demo/workspaces-zh.png)

图中的窗口、标签页名称和页码为演示数据。蓝点标记保存时正在使用的窗口及各窗口选中的标签页。

#### PDF 大纲跟随与样式

按 `Alt+'` 打开大纲，面板会选中正在读的章节；分屏时以当前活动的阅读栏为准。子标题按层级缩进，右侧列出页码。输入关键词后只匹配标题文字，高亮命中词，并保留上级标题，方便区分不同章节下的同名小节。

面板和 Zotero 阅读器左侧的大纲都按段滚动：当前标题在视口上半部时不动，移出这一区域才将它滚到顶部。原生侧栏已经滚到底时，自动跟随不会再把它拉回去；按 `↑`、`↓` 仍可主动导航。

#### 回车动作

| 模式 | `Enter` | `Shift+Enter` | `Ctrl/Cmd+Enter` | `Alt+Enter` |
| --- | --- | --- | --- | --- |
| 文献检索 | 打开阅读附件 | 在新窗口打开 PDF | 进入文献的第一个所属目录并选中文献 | 打开 DOI，没有 DOI 时打开 URL |
| 标签页切换 | 切到该页 | 在新窗口打开 PDF | 未分配 | 打开 DOI，没有 DOI 时打开 URL |
| 大纲切换 | 跳到该节 | 在分屏中跳到该节 | 未分配 | 未分配 |
| 目录切换（Zotero 11） | 进入目录 | 在新窗口打开 | 在新标签页打开 | 未分配 |
| 目录切换（Zotero 10） | 进入目录 | 进入上级目录 | 未分配 | 未分配 |

在 Zotero 11 的目录切换器（`Alt+/`）里，可以同时勾选多个目录或保存搜索。`Shift+Enter` 把它们放进同一个新窗口，`Ctrl/Cmd+Enter` 在当前窗口打开。两种方式都是每个目录一个标签页，先显示第一个。

升级时保留自定义的目录键位。如果想让 `Shift+Enter` 继续进入上级目录，可在「切换 → 目录 → 回车动作」中选择「上级目录」。

在 Zotero 11，已经打开的 PDF 也可以用 `Shift+Enter` 在新窗口打开副本，原窗口保留阅读位置。选中文库、目录、保存搜索或笔记标签页时，面板只显示切换动作。

在「检索」和「切换」设置中可以重新分配这些组合、留空，或把同一动作分给多个组合。文献检索和标签页模式还可分配为复制 PDF、引文或参考文献。大纲分屏会按窗口比例选择左右或上下排列，点击分屏右上角的 `×` 可回到单栏。

#### 多选与批量操作

文献检索、标签页、大纲和目录面板都支持多选：

- 用方向键进入结果后，按 `Space` 勾选或取消当前条目，再用方向键移动可保留已选条目。也可以用 `Ctrl/Cmd+Space` 或 `Ctrl/Cmd+点击` 切换单条，用 `Shift+↑/↓` 或 `Shift+点击` 连选。
- 已勾选条目或用方向键进入结果后，按 `Ctrl/Cmd+A` 全选匹配项，包括尚未显示的结果。点回输入框或用 `←/→` 移动文字光标后，空格照常输入，`Ctrl/Cmd+A` 全选查询文字。
- 对多选结果执行动作时，失败项保留选择，方便重试。中途改变查询或选择会停止处理剩余条目。批量定位以第一篇文献的所属目录为准：能在该目录显示的文献一起选中，其余保留为未完成项。

要把几篇文献放进同一目录，先勾选文献，再点击右下角带加号的文件夹。输入目录名或上级路径，多个词用空格隔开，必须全部匹配。按 `Enter` 加入选中的已有目录；输入新名称后按 `Ctrl/Cmd+Enter`，会在文库顶层新建目录并加入文献。只能选同一文库的普通目录。文献原有的归属不变，也不会重复加入。完成或按 `Esc` 取消后，回到原查询和选择。

<details>
<summary>把选中的两篇论文加入「组会讨论」</summary>

![输入上级目录「树冠研究」，选中「组会讨论」。右侧预览显示目录中原有的一篇论文，底部显示已选中两篇待加入。](docs/demo/file-zh.png)

</details>

#### 复制 PDF、引文与参考文献

| 快捷键 | 文献检索或标签页模式下的复制内容 |
| --- | --- |
| `Ctrl/Cmd+C` | 所选文献的本机 PDF 文件。若只选中了查询文字、没有勾选结果，仍按普通文本复制。 |
| `Ctrl/Cmd+Shift+A` | 文内引文，使用当前 CSL 样式。 |
| `Ctrl/Cmd+Shift+C` | 参考文献表，使用当前 CSL 样式。 |

PDF 按文件复制，目标软件需支持粘贴文件。引文和参考文献同时提供 HTML 和纯文本。批量复制会去重，缺少本机 PDF 的条目保留以便重试。

面板底部的 CSL 菜单可临时切换样式。在独立的「引用复制」设置页，可设置默认 CSL、引用语言和按应用匹配的规则。例如，Windows 上可为 `powerpnt.exe` 选简短的样式，为 `winword.exe` 选 GB/T 7714；macOS 上对应的应用名是 `Microsoft PowerPoint` 和 `Microsoft Word`。样式需先安装到 Zotero。规则匹配唤起面板前使用的外部应用，不读取文档标题；手动选择优先，无法识别应用时用默认样式。

引用字体和字号（pt）可以分别设置。要以 20 pt 粘贴，字号填 `20`，在 Word 或 PowerPoint 中选「保留源格式」。两项都留空时，插件原样复制 CSL 生成的富文本，不额外指定字体或字号。

PPT CSL 推荐：

- [Zotero丨专门用于PPT引用文献的格式 - Achuan-2](https://www.achuan-2.top/post/zotero-gun-format-for-ppt-reference-literature-1usphn.html)
- [适合制作PowerPoint报告时候使用的Zotero引文样式 | BIO-SPRING](https://bio-spring.top/post/2016/10/25/2016-10-25-zotero-author-journal-year-style/)

<a id="syntax-zh"></a>

### 检索语法

默认搜索题名、创建者、年份、DOI、引用键、标签和完整摘要。在「正文来源」还可勾选笔记、批注和附件全文。作者条件也匹配编辑者、贡献者等创建者，支持中英文姓名、全拼和小鹤双拼。输入 `duan` 或 `dr` 可以找到姓段的作者。输入 `段` 只查姓名原文，不会经由双拼 `dr` 命中 `Andrew`，也不会匹配同音的「端」。

| 默认引导符 | 条件 | 示例 |
| --- | --- | --- |
| `@` | 作者或其他创建者 | `@(Olson)` |
| `#` | Zotero 条目标签 | `#(待读)` |
| `/` | 目录、文库、保存搜索或 RSS | `/(树冠测绘)` |
| `:` | 年份 | `:(2024 OR 2025)` |
| `!` | 期刊、出版来源或出版社 | `!("Sustainable Cities and Society")` |
| `%` | 条目类型 | `%(journalArticle)` |
| `'` | PDF 大纲标题 | `'(Methods)` |
| `;` | 已打开标签页中的文献 | `;(*)` |
| `>` | 开头限定当前目录 | `>canopy` |
| 空格 | 本次检索启用全部字段和正文来源 | 先按一次空格，再输入关键词 |

#### 如何补全或跳出条件

输入框用底色标出条件。输入 `by:` 或 `@` 后，横向补全栏最多显示 3 个最匹配的候选，下方保留完整列表。

| 想做什么 | 按键 |
| --- | --- |
| 接受补全 | 用 `Alt+←/→` 选择横向候选，按 `Tab` 确认。也可在完整列表中用 `↑/↓` 选择，按 `Enter` 确认。 |
| 保留部分输入并继续检索 | 在普通条件末尾按空格。没有候选时，`Tab` 也会结束条件。空条件按 `Tab` 取消。 |
| 在条件里输入空格 | 键入 `by:(` 或 `@(`，插件会补上 `)`，光标停在括号内。继续输入 `Derek El` 即可。 |
| 跳出括号或返回编辑 | 在右括号前按 `→` 或 `)` 跳出，按 `←` 回到括号内。光标在词中间时，按 `Tab` 可保留原文并跳出。 |
| 删除空括号 | 在一对空括号中间按退格。普通分组也会自动补齐和成对删除。 |

例如 `by:(Derek El) :(2024) fault` 会按部分姓名、年份和关键词共同筛选。`tag:(to read)` 和 `folder:(field notes)` 也支持这种写法。可以在设置中修改引导符，目录、大纲和标签页的引导符随对应快捷键的主键变化。

在插件作者条件里，`by:(Derek El)` 支持部分匹配，`by:("Derek Elsworth")` 和 `@("Derek Elsworth")` 匹配完整姓名。Zotero 11 原生写法 `by:"Derek El"` 的引号将多个词合为一段，作者字段仍使用「包含」。

输入 `#` 可浏览所选文库中的标签。按 `Enter` 选中某个标签，只看带该标签的文献；也可以直接输入 `#待读`，匹配名称含「待读」的标签。`#(待读) :(2025)` 可以进一步限定年份。

多个关键词默认同时匹配。要组合布尔条件，请用大写的 `AND`、`OR`、`NOT` 和括号。在自由文本中，小写或混合大小写的 `and`、`or`、`not` 按普通词检索，例如 `Earthquakes and Friction Laws`。双引号保留完整短语或字段值，其中的大写运算符也按文字搜索。未加引号的条件支持 `*` 和 `?`。要搜索引导符或括号本身，在前面加反斜杠，如 `\@Draft`、`\(`。

```text
canopy "urban heat"
canopy @(Olson) :(2024 OR 2025)
/(树冠测绘) AND /(组会讨论)
(canopy OR photogrammetry) NOT !("Sustainable Cities and Society")
```

<a id="fields-zh"></a>

#### 原生字段和组合条件

在 Zotero 11 的 `Alt+O` 输入 `by:Ellsworth year:2015-2024`，也可以写成 `/(诱发地震) by:Ellsworth year:2015-2024 #(精读)`。原生字段可以和自定义引导符共用。纯原生表达式采用 Zotero 的解析规则，混合表达式在条件之间也接受小写 `and`、`or`。输入 `by:` 会打开和 `@` 相同的作者列表。`year:`、`journal:`、`publisher:`、`tag:`、`type:`、`folder:` 也有对应的候选面板。这些面板和普通字段使用相同的 `Tab` 补全操作。Zotero 10 可用插件写法 `@(Ellsworth) :(2015-2024)`。

| 条件 | 用途 |
| --- | --- |
| `:(2015-2024)`、`:(>=2020)` | 按出版年份筛选，范围含两端。支持 `>`、`<`、`>=`、`<=`。 |
| `added:2026-12` | 在指定年月添加的条目。 |
| `has:pdf`、`has:!pdf` | 有或没有 PDF 附件。其他格式的附件不算 PDF，已移入回收站的 PDF 不计。 |
| `has:annotation`、`color:blue` | 有批注，或有蓝色批注。 |
| `notes:>=2` | 至少有两条笔记。 |
| `empty:DOI` | DOI 字段为空。 |

<a id="hits-zh"></a>

#### 结果与预览

笔记和批注按所属文献汇总。直接搜索笔记、批注或颜色时自动展开命中列表。点数量可以收起或重新展开，在输入框按 `Alt+Shift+→` 可直接进入列表。批注显示颜色、页码和片段，同一批注的正文和评论只计一次。用 `↑/↓` 选择，点击或按 `Enter` 打开笔记或跳到批注，按 `Esc` 返回输入框。`Alt+↑/↓` 继续用于选择文献。

结果列出题名、创建者、年份、出版来源和目录树。点击作者、年份、出版来源或路径中的任一目录，会把它加入查询。按住 `Ctrl/Cmd` 点击高亮的直接所属目录，会进入该目录、选中文献并标出文献的其他归属；用同一组合点击普通上级路径则打开该目录。附件、子笔记和批注沿用顶层文献的目录位置。

结果列表会先填满一屏，不足一屏就显示全部。往下翻到当前这批的中段，下一批就开始加载，不用滚到底。标签、作者和目录里的文献预览也按预览区的高度加载。

展开预览可查看元数据、匹配片段和 PDF。PDF 按需加载：标签页预览显示正在读的页，大纲预览显示所选标题对应的页。

#### Web of Science 检索式

点输入框右侧的「查看检索式与编辑条件」可展开完整检索式。普通关键词只显示在输入框中。

按默认设置，`Earthquakes and Friction Laws` 可复制为 `TS=(Earthquakes and Friction Laws)`，`canopy :(2025)` 可复制为 `(TS=(canopy) AND PY=(2025))`。需要在 WoS 中匹配完整题名时，可给题名加双引号。导出会略去 Zotero 标签、目录、标签页和大纲等本地条件，并保留其余条件的布尔分组。只有年份或表达式无法安全转换时，面板会说明原因，不覆盖剪贴板。WoS 的收录范围和匹配规则与本机文库不同，结果不一定相同。

### 高级搜索与保存搜索

按 `Alt+F`，或点击检索式旁的高级按钮，把当前查询转到 Zotero 原生条件编辑器。可调整字段、运算符和条件组，再保存为动态搜索。收起编辑器再展开，已编辑的条件仍在；超过五行条件时，可在条件区内滚动。跨文库检索需要先选定一个文库才能保存。

原生条件随文献和目录成员变化而更新。作者别名和带通配符的目录名、标签名在保存时展开，若后来新增匹配的名称，须重新检索并保存。打开的标签页、PDF 大纲和 `has:!pdf` 由插件在运行时计算。可在启动器中保存这些动态条件，无法转入原生高级编辑器。停用插件或扩展规则尚未同步时，这类保存搜索返回空结果。

#### 将保存搜索放进目录并排序

在 Zotero 左侧文库树中，拖动**保存搜索本身**。放在同一文库的目录或保存搜索行中央，会把它移入该行下；放在上、下边缘，看到横线后松手，就会排在目标前、后。拖到文库名称上可移回顶层。右键保存搜索，选「恢复默认搜索位置」可撤销自定义位置。

调整保存搜索的位置不会修改搜索条件，也不会移动文献。要把当前结果加入目录，直接从检索面板拖动单条或多选条目，或打开保存搜索后从 Zotero 的条目列表拖动。以后新命中的文献不会自动加入那个目录。

<a id="sync-zh"></a>

### 设置与同步

设置分为「通用」「检索」「引用复制」「切换」「命令」五页。外观、面板尺寸和 WebDAV 同步集中在「通用」，导出、导入和重置配置也只在这一页底部显示。检索、候选列表和切换器共用面板宽度，默认占当前窗口的 62%，预览在面板内展开。窄窗口会尽量保留 360 像素的可用宽度。默认不会恢复上次查询。

在 Zotero 11 的「切换 → 标签页」中可以修改工作空间快捷键。录入时按 `Backspace` 或 `Delete` 停用。此快捷键只保存在本机。

「界面语言」可选「跟随 Zotero」、English 或简体中文。切换语言时，「工具 → 插件」中的 Quick Switcher 描述也会立即更新。停用插件后，描述按 Zotero 的语言显示，重新启用后恢复你的选择。

不配置 WebDAV 也能检索。需要跨设备同步时，在每台设备上分别填写地址、用户名和凭据。凭据存入本机安全存储，可单独关闭插件设置同步。

| 数据 | 去向 |
| --- | --- |
| 文献元数据、原生查询条件、文献的目录归属 | 由 Zotero 同步。 |
| 保存搜索布局、扩展查询规则、可移植设置（含回车动作、引用字体和字号、CSL 规则） | 通过插件的 WebDAV 同步。 |
| 工作空间及其快捷键、WebDAV 用户名和凭据、设备标识、全局快捷键、查询历史、最近阅读 | 留在本机，不写入配置导出文件。 |

布局改动立即在本机生效。离线时保留待同步的改动；启用自动同步后，默认每 60 秒检查一次，合并冲突，失败时显示错误。服务器地址不参与自动同步，但手动导出的配置包含该地址，分享文件前请检查。

<a id="dev-zh"></a>

### 开发

需要 Node.js 22.12 或更新版本，以及 Python 3（Windows 用 `python`，macOS/Linux 用 `python3`，也可用 `PYTHON` 指定解释器）。在仓库根目录运行：

```sh
npm ci
npm run build
```

安装包在 `dist/`，`updates.json` 记录下载地址和 SHA-256。`src/` 是插件逻辑，`addon/` 包含安装清单和界面资源，`scripts/` 负责检查和打包。`npm run check` 检查语法和清单，`npm test` 运行 `tests/` 中的开发回归测试；`npm run verify` 依次检查、测试、构建。测试文件不进入 `.xpi`。

### 使用限制与反馈

PDF 预览、大纲和文件复制都需要本机可读的附件；全文检索受 Zotero 索引范围限制。按拼音查作者时可能遇到同名或同音，请结合题名和出版信息判断。命令面板只能列出 Zotero 和插件公开的命令。

全局快捷键仅支持 Windows 和 macOS，可能与其他应用冲突。macOS 全局唤起以及向 Word／PowerPoint 粘贴的实际效果尚未在相应环境中验证。遇到问题请在 [Issues][issues] 附上 Zotero 和插件版本、操作系统、复现步骤及相关快捷键。通常不需要上传文库或含私人信息的截图。

### 许可

项目采用 [AGPL-3.0-or-later][license]。安装包内附完整许可证，以及 [Zotero 的署名和商标声明、拼音库 `pinyin-pro` 的 MIT 许可][third-party]。

<a id="readme-en"></a>

## English

Zotero Quick Switcher is a keyboard launcher for Zotero. Use one panel to find a paper, switch to a PDF you have open, jump to a collection or run a command. Search results show the matching text and the collections each paper belongs to.

[Installation and updates](#install-en) · [Quick start](#start-en) · [Search syntax](#syntax-en) · [Windows and workspaces](#windows-en) · [Settings and sync](#sync-en) · [Development](#dev-en)

**Collection shortcuts in 1.0.1** — In Zotero 11, press `Alt+/` and select a collection. Press `Shift+Enter` to open it in a new window or `Ctrl/Cmd+Enter` to open it in a new tab in the current window. Your original tab keeps its search and results.

![A search for canopy in 2025 returns three papers. The first two are selected. The third belongs to both Canopy mapping and Journal club.](docs/demo/search-en.png)

The screenshot shows `canopy year:2025` in Zotero 11. The results show papers by [Velasquez-Camacho et al.](https://doi.org/10.1016/j.ufug.2025.129117), [Fu et al.](https://doi.org/10.1016/j.scs.2025.106857) and [Olson et al.](https://doi.org/10.1016/j.compag.2025.110200). The metadata comes from Crossref. The collections were created for this demo.

### Features

| Feature | What it does |
| --- | --- |
| Library search | Search the current library or all libraries, including RSS items. Combine filters for author, year, tag, publication, item type and collection. |
| Match highlighting | See what matched in the results, Zotero’s item list and the item details pane. Read snippets from abstracts, notes, annotations or attachment text. |
| Collection paths | See every collection an item belongs to. Shared parent paths appear once; direct memberships stand out. |
| Reading and previews | Preview a PDF, switch tabs or jump to a heading in the current view or a split pane. The outline follows your reading position and keeps parent headings visible when you search. |
| Workspaces (Zotero 11) | Save tabs, searches and reading positions across windows. Restore them in new windows while keeping your current work open. |
| Collections and commands | Open a collection, saved search or RSS feed. Run commands available from Zotero and its plugins in the current context. |
| Clipboard and batch actions | Open, locate or file several papers at once. Copy their PDFs, or copy citations and bibliography entries in your chosen CSL style. |
| Saved searches | Save a query, nest it under a collection or another saved search in the same library, or drag it to reorder it. WebDAV can sync this layout. |

<a id="install-en"></a>

### Installation and updates

**Quick Switcher 1.0.1** supports **Zotero 10.0.7 and later 10.x releases, and Zotero 11.x**. Native field syntax, cross-window controls and workspaces require Zotero 11. In Zotero 10, use [prefixes](#syntax-en) such as `@`, `#` and `:`. [See the compatibility tests](docs/zotero-11-validation.md).

1. Download [zotero-quickswitcher-1.0.1.xpi][xpi]. If your browser offers to install the extension, right-click the link and choose **Save Link As**.
2. In Zotero, open **Tools → Plugins**, click the gear, choose **Install Plugin From File**, and select the `.xpi`.
3. Press `Alt+O` to open search. To change the shortcuts, search scope or appearance, open **Zotero Quick Switcher** in Zotero’s settings.

**Upgrading from an earlier version?** In **Tools → Plugins**, choose **Check for Updates** from the gear menu. Zotero reads the [update feed][updates]. You can also install the new XPI over your existing version.

<a id="start-en"></a>

### Quick start

Press `Alt+O`. Leave the search box empty to see recent reading. To find papers on canopy published in 2025, type `canopy year:2025` in Zotero 11 or `canopy :(2025)` in Zotero 10. Press `↓` to move into the results, or use `Alt+↑` and `Alt+↓` to select a paper. `Enter` opens its preferred PDF or EPUB, switches to the attachment’s tab if it’s already open, or selects the item in the library if it has no reader attachment. `Esc` closes the panel.

With the cursor in the search box and the first result selected, press `↑` to recall the previous query. Use `↑` and `↓` to browse; going past the newest query brings back your draft. The last 30 item searches stay on this device, including field filters and any selected scope.

If you copied plain text in the last three seconds, regular search shows it in gray. Press Space to keep the text, `Enter` to accept and act on it, or start typing to discard it. Under **Search → Use recently copied text**, you can turn suggestions off or set the time limit to between 1 and 60 seconds. Advanced search and the dedicated switchers don’t read the clipboard. Unaccepted suggestions stay out of your query history.

In Zotero 11, try [`by:Olson year:2025`](#fields-en) to search by author and year, or [`color:blue`](#hits-en) to see blue annotations. Press [`Alt+Shift+;`](#windows-en) to save your windows and reading positions as a workspace.

#### Default shortcuts

| Shortcut | Mode | What it does |
| --- | --- | --- |
| `Alt+Shift+O` | Global search | Open a separate search window from another app while Zotero is running. |
| `Alt+O` | Item search | Find papers, read matching passages and preview PDFs. |
| `Alt+F` | Advanced search | Edit the current query in Zotero’s native condition editor. |
| `Alt+;` | Tab switcher | Filter open tabs, grouped by window in Zotero 11. |
| `Alt+Shift+;` | Workspaces | Open the workspace manager in Zotero 11 to preview, save or restore workspaces. |
| `Alt+'` | PDF outline | Find a heading and jump to it in the current view or a split pane. |
| `Alt+/` | Collection switcher | Find a library, collection, saved search or RSS feed and preview its items. |
| `Alt+P` | Command palette | Type a command name, or use `@` to pick Zotero or a plugin as the source. Press `Enter` to run the command. |

To change a shortcut, click it in settings and press the new combination. `Esc` cancels. On macOS, use `Option` for `Alt`. The global shortcut has its own setting; press `Backspace` or `Delete` while recording to disable it. On Windows the separate window opens on the screen containing the pointer. Drag its border to resize it or press `Esc` to hide it. Calling it up again reuses the same window.

The tab, outline and collection switchers use plain text, not the query syntax. The collection switcher starts at the selected collection or one containing the PDF you’re reading.

<a id="windows-en"></a>

#### Windows and workspaces (Zotero 11)

- **Switch tabs.** Press `Alt+;` to find a library, collection, saved search, reader or note tab. A single window has no window number. Select the pinned library or collection heading and press `Enter` to return to the library. With multiple windows you can sort by recent use, limit results to this window or move an unpinned tab to another window. The `;(*)` item filter searches open documents only.
- **Send results to a library tab.** Click **Show all results in Zotero** to use the current library view. `Ctrl/Cmd`-click opens a new library tab and `Shift`-click opens a new window. Use the adjacent `▾` to pick an existing library tab or create one in a specific window. Navigate with the arrow keys, confirm with `Enter` or dismiss with `Esc`. Sending results to an existing tab replaces its query.
- **Save a workspace.** Press `Alt+;`, click the bookmark button, enter a name and press `Enter`. This saves all main windows and keeps the tab filter and selection in place.
- **Manage and restore.** Press `Alt+Shift+;` to open Workspaces. Use `↑/↓` to preview tabs, searches and PDF pages in each window. Press `Enter` to restore. You can also rename, update or delete a workspace here. In `Alt+P`, search for “workspace” or a saved name for direct access.
- **What gets saved.** Restoring opens new windows with the saved tab order, pins, active tabs, collections, filters and reading positions. Existing windows stay open. Missing items and collections are skipped. Only manual saves update `quickswitcher-workspaces.json` in the local Zotero profile. This file stays outside WebDAV sync.

![The Canopy journal club workspace previews two windows and six tabs, including searches, a pinned PDF and reading positions.](docs/demo/workspaces-en.png)

The windows, tab names and page numbers are examples. Blue dots mark the active window and the selected tab in each window at the time of saving.

#### Following the PDF outline

Press `Alt+'` to open the outline at the section you’re reading. In split view, it uses the active pane. Subheadings are indented and page numbers line up on the right. Searching highlights matches in heading text and keeps the parent headings, so you can tell two sections with the same name apart.

Both the switcher and Zotero’s outline sidebar leave the active heading alone while it’s in the top half of the viewport. When it moves outside that area, it scrolls to the top. Once the sidebar reaches the bottom, automatic scrolling stops there; you can still navigate with `↑` and `↓`.

#### What Enter does

| Mode | `Enter` | `Shift+Enter` | `Ctrl/Cmd+Enter` | `Alt+Enter` |
| --- | --- | --- | --- | --- |
| Item search | Open the reader attachment | Open the PDF in a new window | Select the item in the first collection it belongs to | Open the DOI, or the URL if there’s no DOI |
| Tab switcher | Switch to the tab | Open the PDF in a new window | Unassigned | Open the DOI, or the URL if there’s no DOI |
| PDF outline | Jump to the heading | Open the heading in a split pane | Unassigned | Unassigned |
| Collection switcher (Zotero 11) | Open the collection | Open in New Window | Open in New Tab | Unassigned |
| Collection switcher (Zotero 10) | Open the collection | Open its parent | Unassigned | Unassigned |

In Zotero 11, select several collections or saved searches in the collection switcher (`Alt+/`). `Shift+Enter` opens them together in one new window. `Ctrl/Cmd+Enter` keeps them in the current window. Both shortcuts open one tab per selection and show the first tab.

Upgrading preserves custom collection shortcuts. To keep using `Shift+Enter` for the parent, choose **Parent collection** under **Switchers → Collection → Enter actions**.

In Zotero 11, `Shift+Enter` can open a second copy of an open PDF in a new window while preserving your place in the original. Library, collection, saved-search and note tabs offer only the switch action.

Under **Search** and **Switchers**, you can reassign a combination, leave it blank or give the same action more than one shortcut. In item search and the tab switcher, you can also assign a shortcut to copy a PDF, citation or bibliography. The outline splits the reader side by side or top to bottom according to the window’s proportions. Click the `×` at the top right of the split to return to one pane.

#### Selecting and filing several items

These shortcuts work in item search and in the tab, outline and collection switchers:

- Use an arrow key to move to the results, then press `Space` to toggle the current row. Arrow keys retain the checked rows as you move. `Ctrl/Cmd+Space` and `Ctrl/Cmd+click` also toggle a row; `Shift+↑/↓` and `Shift+click` select a range.
- After checking an item or moving to the results with an arrow key, press `Ctrl/Cmd+A` to select every match, including results that haven’t loaded yet. Click the query box or use `←/→` to move the text cursor to resume editing. `Space` then types a space and `Ctrl/Cmd+A` selects the query text.
- If an action fails for some items, they stay selected for another try. Changing the query or selection stops the rest of the batch. When locating several papers, the plugin opens a collection containing the first paper, selects the papers visible there and leaves the others pending.

To file several papers together, select them and click the folder with a plus sign at the bottom right. Type a collection name or part of its parent path. If you enter several words, all must match. Press `Enter` to add the papers to the highlighted collection. To create a top-level collection, type its name and press `Ctrl/Cmd+Enter`. The picker accepts regular collections in the same library only. Filing keeps the papers’ existing memberships and doesn’t add duplicates. Finishing or cancelling with `Esc` returns you to your search and selection.

<details>
<summary>File the two selected papers in Journal club</summary>

![Filtering by the parent collection Canopy studies with Journal club highlighted. The preview shows one paper already there and the footer shows two selected for filing.](docs/demo/file-en.png)

</details>

#### Copying PDFs, citations and bibliographies

| Shortcut | What it copies in item search or the tab switcher |
| --- | --- |
| `Ctrl/Cmd+C` | The selected papers’ local PDF files. If you highlighted query text and didn’t check any results, it copies the text instead. |
| `Ctrl/Cmd+Shift+A` | An in-text citation in the current CSL style. |
| `Ctrl/Cmd+Shift+C` | A bibliography in the current CSL style. |

PDFs go on the clipboard as files, so the receiving app must support pasting files. Citations and bibliographies are available as both HTML and plain text. Batch copying removes duplicates; when a local PDF is missing, that item stays selected for another try.

Use the CSL menu at the bottom of the panel to switch styles for the current task. The **Citations** settings tab lets you set the default CSL, language and app rules. On Windows, for example, assign a short style to `powerpnt.exe` and GB/T 7714 to `winword.exe`. On macOS, use `Microsoft PowerPoint` and `Microsoft Word`. Install the styles in Zotero first. Rules use the app you were in before opening the launcher; they don’t read document titles. A manual choice takes precedence. If the plugin can’t identify the app, it uses the default style.

Set the citation font and point size independently. For 20 pt, enter `20` and choose **Keep Source Formatting** when pasting into Word or PowerPoint. If both fields are blank, the plugin copies the CSL rich text as generated without specifying a font or size.

PPT CSL Recommend：

- [Zotero丨专门用于PPT引用文献的格式 - Achuan-2](https://www.achuan-2.top/post/zotero-gun-format-for-ppt-reference-literature-1usphn.html)
- [适合制作PowerPoint报告时候使用的Zotero引文样式 | BIO-SPRING](https://bio-spring.top/post/2016/10/25/2016-10-25-zotero-author-journal-year-style/)

<a id="syntax-en"></a>

### Search syntax

By default, search covers titles, creators, years, DOIs, citation keys, tags and full abstracts. Under **Text sources**, you can also include notes, annotations and attachment full text. The author filter includes editors, contributors and other creators. It accepts Chinese and English names, full pinyin and Xiaohe double pinyin. Both `duan` and `dr` can find `段`. Typing `段` searches written names only, so it won’t pick up `Andrew` or the homophone `端`.

| Default prefix | Filter | Example |
| --- | --- | --- |
| `@` | Author or other creator | `@(Olson)` |
| `#` | Zotero item tag | `#("to read")` |
| `/` | Collection, library, saved search or RSS feed | `/("Canopy mapping")` |
| `:` | Year | `:(2024 OR 2025)` |
| `!` | Journal, publication or publisher | `!("Sustainable Cities and Society")` |
| `%` | Item type | `%(journalArticle)` |
| `'` | PDF outline heading | `'(Methods)` |
| `;` | Papers in open tabs | `;(*)` |
| `>` | Current collection, when typed first | `>canopy` |
| Space | All fields and text sources for this search | Press Space once before typing the keywords |

#### Completing and leaving a filter

A tinted background marks each filter. After you type `by:` or `@`, the completion bar shows up to three top matches and the full list stays available below.

| Goal | Keys |
| --- | --- |
| Accept a suggestion | Choose with `Alt+←/→` and press `Tab`. In the full list, use `↑/↓` and `Enter`. |
| Keep a partial value and move on | Press Space at the end of a regular filter. With no suggestion, `Tab` ends the filter or cancels an empty one. |
| Type spaces inside a filter | Type `by:(` or `@(`. The closing parenthesis appears automatically. Type `Derek El` between the parentheses. |
| Leave a group or edit it again | Just before the closing parenthesis, press `→` or `)` to move past it. Press `←` to return. In the middle of a word, `Tab` leaves the field unchanged. |
| Remove an empty pair | Press Backspace between the parentheses. Pairing and deletion also work for ordinary groups. |

For example, `by:(Derek El) :(2024) fault` combines a partial author name, a year and a keyword. Try `tag:(to read)` or `folder:(field notes)` for tags and collections. You can change prefixes in settings. The collection, outline and tab prefixes follow the main key of their respective switcher shortcuts.

The plugin’s `by:(Derek El)` matches partial names. Use `by:("Derek Elsworth")` or `@("Derek Elsworth")` for a full name. In Zotero 11’s native `by:"Derek El"` syntax, the quotes keep the words together and the creator field still uses “contains”.

Type `#` to browse tags in the selected library or libraries. Press `Enter` on a tag to find items with that exact tag, or type `#review` to match tag names containing “review”. Combine `#("to read")` with `:(2025)` to narrow your reading list by year.

All keywords must match by default. Use uppercase `AND`, `OR`, `NOT` and parentheses to combine conditions. In free text, lowercase or mixed-case words stay literal, as in `Earthquakes and Friction Laws`. Double quotes preserve a phrase or field value and make uppercase operators literal too. Unquoted conditions accept `*` and `?`. To search for a prefix or parenthesis literally, escape it with a backslash, as in `\@Draft` or `\(`.

```text
canopy "urban heat"
canopy @(Olson) :(2024 OR 2025)
/("Canopy mapping") AND /("Journal club")
(canopy OR photogrammetry) NOT !("Sustainable Cities and Society")
```

<a id="fields-en"></a>

#### Native fields and combined filters

In Zotero 11, press `Alt+O` and try `by:Ellsworth year:2015-2024` or `/(Seismicity) by:Ellsworth year:2015-2024 #(review)`. Native field names work alongside custom prefixes. Zotero parses fully native queries. Mixed queries also accept lowercase `and` and `or` between conditions. Typing `by:` opens the same author list as `@`. Try `year:`, `journal:`, `publisher:`, `tag:`, `type:` or `folder:` for other pickers. In the horizontal completion bar, use `Alt+←/→` to choose and `Tab` to complete. In Zotero 10, use `@(Ellsworth) :(2015-2024)`.

| Filter | Matches |
| --- | --- |
| `:(2015-2024)`, `:(>=2020)` | Publication years, including both ends of a range. Comparisons also accept `>`, `<`, `>=` and `<=`. |
| `added:2026-12` | Items added in that month. |
| `has:pdf`, `has:!pdf` | Items with or without a PDF. Trashed PDFs and other file formats do not count. |
| `has:annotation`, `color:blue` | Items with annotations, or with a blue annotation. |
| `notes:>=2` | Items with at least two notes. |
| `empty:DOI` | Items with an empty DOI field. |

<a id="hits-en"></a>

#### Results and previews

Matching notes and annotations appear under their parent item. Explicit note, annotation and color searches expand matches automatically. Click the count to collapse or reopen the list. Press `Alt+Shift+→` in the search box to focus the first match. Annotations include a color, page and excerpt. An annotation counts once even if its text and comment both match. Use `↑/↓` to choose a match, click or press `Enter` to open it, and press `Esc` to return to the input. `Alt+↑/↓` still selects papers.

Results show the title, creators, year, publication and collection tree. Click an author, year, publication or any collection in a path to add it to the query. `Ctrl/Cmd+click` a highlighted collection to open it, select the paper and show its other memberships. The same gesture on an ordinary parent path opens that collection. Attachments, child notes and annotations use the top-level item’s collection paths.

Results fill the pane unless there are too few matches to fill one screen. The next batch starts loading about halfway through the current one. Item lists in tag, author and collection previews use the height of the preview pane instead.

Expand the preview to see metadata, matching passages and the PDF. PDF pages load on demand: a tab preview shows the page you’re reading, and an outline preview shows the page for the selected heading.

#### Web of Science queries

Click **Show expression and edit filters** at the right of the search box to inspect the full expression. Ordinary keywords stay in the input.

With the default settings, `Earthquakes and Friction Laws` copies as `TS=(Earthquakes and Friction Laws)`, and `canopy :(2025)` copies as `(TS=(canopy) AND PY=(2025))`. Put a title in double quotes to search for it as an exact phrase in WoS. The copy omits Zotero tags, collections, tabs and outline filters, and keeps the Boolean grouping of the remaining conditions. If only a year remains or the expression can’t be converted safely, the panel explains why and leaves the clipboard untouched. WoS coverage and matching rules differ from your local library’s, so results can differ.

### Advanced search and saved searches

Press `Alt+F` or click the advanced search button beside the query to open Zotero’s native condition editor. Edit fields, operators or groups, then save the query as a dynamic search. Collapsing and reopening the editor keeps your edits. If there are more than five rows of conditions, scroll within the editor. For a cross-library query, choose one library before saving.

Native conditions update as items and memberships change. Author aliases and wildcard collection or tag names expand when you save. Run the query and save it again to include new matching names. The launcher can save open-tab, PDF outline and `has:!pdf` filters as dynamic searches. These filters require the plugin at runtime and cannot be edited in Zotero’s native advanced editor. They return no results when the plugin is disabled or its rules haven’t synced yet.

#### Moving and sorting saved searches

Drag the **saved search itself** in Zotero’s left-hand library tree. Drop it on the center of a collection or saved-search row in the same library to nest it there. To reorder, drag to the upper or lower edge and release when the insertion line appears. Drop it on the library name to return it to the top level. To undo a custom placement, right-click the search and choose **Reset search location**.

Moving a saved search leaves its conditions and the papers it finds unchanged. To file the current results, drag one or more items from the launcher or from Zotero’s item list into a collection. Future matches won’t be added to the collection automatically.

<a id="sync-en"></a>

### Settings and sync

The five tabs are **General**, **Search**, **Citations**, **Switchers** and **Commands**. **General** contains appearance, panel size and WebDAV sync. Export, import and reset appear only at the bottom of that tab. Search, pickers and switchers share the same width, 62% of the current window by default. Previews open inside the panel. Narrow windows keep at least 360 pixels for the panel when space permits. Restoring the last query is off by default.

In Zotero 11, change the workspace shortcut under **Switchers → Tabs**. Press `Backspace` or `Delete` while recording to disable it. This shortcut stays on the current device.

Set **Interface language** to **Follow Zotero**, **English** or **简体中文**. The Quick Switcher description under **Tools → Plugins** updates immediately. While the plugin is disabled, Zotero chooses the language. Re-enabling the plugin restores your choice.

Search works without WebDAV. To sync across devices, enter the server URL, username and credentials on each device. The plugin keeps credentials in local secure storage. You can turn off settings sync separately.

| Data | Where it goes |
| --- | --- |
| Item metadata, native search conditions and collection memberships | Zotero syncs these. |
| Saved-search layout, extended query rules and portable settings, including Enter actions, citation font and size, and CSL rules | The plugin syncs these over WebDAV. |
| Workspaces and their shortcut, WebDAV username and credentials, device ID, global shortcut, query history and recent reading | Stay on the device and are left out of configuration exports. |

Layout changes take effect locally right away, including when you’re offline. With automatic sync enabled, the plugin checks every 60 seconds by default, merges conflicting changes and reports any errors. The server URL doesn’t sync, but it does appear in manually exported settings. Check that file before sharing it.

<a id="dev-en"></a>

### Development

Use Node.js 22.12 or newer and Python 3 (`python` on Windows, `python3` on macOS/Linux, or set `PYTHON` to your interpreter). From the repository root:

```sh
npm ci
npm run build
```

The installable file is in `dist/`. Its download URL and SHA-256 are in `updates.json`. `src/` holds the plugin logic, `addon/` the install manifest and interface resources, and `scripts/` the checks and packaging tools. Run `npm run check` for syntax and manifest checks or `npm test` for the regression suite in `tests/`. `npm run verify` runs the checks, tests and build in order. The `.xpi` includes no test files.

### Limitations and feedback

PDF previews, outlines and file copying need a locally readable attachment. Full-text search is limited to what Zotero has indexed. Pinyin searches can match different people with the same name or pronunciation; check the title and publication to tell them apart. The command palette can list only commands that Zotero or a plugin exposes.

The global shortcut is available only on Windows and macOS and may conflict with other apps. The global shortcut on a Mac and pasting into Word or PowerPoint haven’t been verified in those environments. To [report an issue][issues], include your Zotero and plugin versions, operating system, steps to reproduce and any relevant shortcuts. You usually don’t need to share your library or a screenshot containing personal information.

### License

Licensed under [AGPL-3.0-or-later][license]. The XPI includes the full license, along with [Zotero’s copyright and trademark notices and the MIT license for `pinyin-pro`][third-party].

[xpi]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v1.0.1/zotero-quickswitcher-1.0.1.xpi
[releases]: https://github.com/pasiooooo/zotero-quickSwitcher/releases/latest
[updates]: https://raw.githubusercontent.com/pasiooooo/zotero-quickSwitcher/main/updates.json
[issues]: https://github.com/pasiooooo/zotero-quickSwitcher/issues
[license]: LICENSE
[third-party]: addon/content/THIRD-PARTY-LICENSES.txt
[ppt-ref]: https://www.achuan-2.top/post/zotero-gun-format-for-ppt-reference-literature-1usphn.html
[author-journal-year]: https://bio-spring.top/post/2016/10/25/2016-10-25-zotero-author-journal-year-style/
