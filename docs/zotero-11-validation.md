# Quick Switcher 与 Zotero 10、11 兼容性复测

## 1.0.1

2026-12-27，在 Windows 上，用隔离配置、合成文献和离线 PDF 检查 [1.0.1 安装包](https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v1.0.1/zotero-quickswitcher-1.0.1.xpi)。SHA-256 为 `782210cff0cd772d7758c6c9207805205a88349f12e28bc79d0a6c59c126bea9`。`npm run verify` 通过语法和清单检查、644 项 Node 测试及构建。

| 客户端 | 构建 | 全新安装 | 从 1.0.0 免重启升级 | 中、英文插件描述专项 |
| --- | --- | --- | --- | --- |
| Zotero 11.0 | 20261221185920 | 565 项 | 568 项 | 各 18 项 |
| Zotero 10.0.11 | 20261216210303 | 259 项 | 262 项 | 各 18 项 |

- Zotero 11 通过 Gecko 键盘事件检查目录切换器的 `Enter`、`Shift+Enter` 和 `Ctrl+Enter`。单选和多选均核对窗口数、标签页数、激活顺序、目录和条目 ID。原标签页保留 `Delta` 搜索词和筛选结果。另测了保存搜索、RSS、只有阅读器的窗口，以及多选中有目录已删除的情况。
- Zotero 10 保留 `Shift+Enter` 进入上级目录的默认行为，`Ctrl+Enter` 默认留空。两版均核对中英文设置和升级后其他模式的自定义键位。
- 使用下方的 1.0.0 正式包原地升级。离线交叉检查两个版本的设置解析器，覆盖 625 种新版和 81 种旧版目录键位组合。未连接实际 WebDAV 服务，macOS 的 `Cmd+Enter` 只做了模拟按键测试。

另用 Gecko 发送 `Alt+/` 和回车组合键，验证中文界面下的默认动作，以及从 1.0.0 升级后保留自定义的「上级目录」和「进入目录」动作。

表中八轮测试均正常退出，无插件错误。插件描述专项中的 `getTabForBrowser` 异常在无插件对照中也能复现。另做了目录变动对照，在原版 Zotero 11、1.0.0 和 1.0.1 中创建临时目录都会清空当前快速搜索。因此先准备好已删除目录的测试数据，再设置原标签页的筛选条件。

## 1.0.0

2026-12-26，在 Windows 以独立配置、合成文献和离线 PDF 复测。`npm run verify` 通过语法与清单检查、641 项 Node 测试和构建。下表 8 轮客户端测试和另 7 轮输入与界面专项均安装同一份 [1.0.0 安装包](https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v1.0.0/zotero-quickswitcher-1.0.0.xpi)，SHA-256 为 `153169e61c4ab4387209e7c2016ad063f84f0d1e534f1daf36f18b3d6b7cc4ad`。

升级使用已发布的 [0.3.3 安装包](https://github.com/pasiooooo/zotero-quickSwitcher/releases/download/v0.3.3/zotero-quickswitcher-0.3.3.xpi)，SHA-256 为 `6bd7aec23cba90ff8e9ab1f60c1483b02a64a6860d468648c0147ecb804c1c36`。测试在运行中的客户端加载新版 XPI，未通过在线更新服务安装。

| 客户端 | 构建 | 全新安装 | 从 0.3.3 免重启升级 | 中、英文插件描述专项 |
| --- | --- | --- | --- | --- |
| Zotero 11.0 | 20261221185920 | 520 项 | 522 项 | 各 18 项 |
| Zotero 10.0.11 | 20261216210303 | 248 项 | 250 项 | 各 18 项 |

全新安装和升级各轮均正常退出，`errors`、`runtimeErrors` 为空。每轮用 Gecko 鼠标事件切换目录四次，同时比对选中的目录、正在显示的目录和条目 ID。描述专项在四组无插件对照中均复现同一客户端的 `getTabForBrowser` 异常，原始记录保留在 `viewerErrors`。描述随插件设置更新，停用后恢复宿主语言。

## 每次发布应复测的交互

- **检索和输入法**　在 Zotero 11 对照原生检索结果。检查中英文输入、括号补全、组词、引号、空格以及左右键移入移出条件。Tab 应只补全或退出当前条件，不能误开附件。
- **目录和设置**　在空目录、已删除目录、多选、保存搜索、RSS 和独立阅读器窗口中测试。设置自定义快捷键并从旧版本升级，核对两个宿主版本的默认键位与用户设置。
- **布局和预览**　切换宽窄窗口、延迟加载和不同面板。检查键盘焦点、滚动、候选宽度、长批注换行、笔记定位及 PDF 页码。另见[搜索与 PDF 预览回归指南](perf-invariants.md)。
- **窗口与工作空间**　在 Zotero 11 里打开同一附件的多个副本，按标签身份切换，跨窗口移动和恢复工作空间。核对原文库、检索词、筛选结果和阅读位置。保存、改名、更新和删除后检查其他窗口是否刷新。

## 复跑安装、升级和语言检查

在待测版本根目录执行。将上一个正式版的安装包放入 `dist`，按实际版本调整包名。先将 `$zotero10` 和 `$zotero11` 分别设为两个客户端的可执行文件路径。测试用隔离配置、合成条目和离线 PDF，本地报告保存在已忽略的 `.work/zotero` 下。

```powershell
npm ci
npm run verify
$candidate = 'dist/zotero-quickswitcher-1.0.1.xpi'
$previous = 'dist/zotero-quickswitcher-1.0.0.xpi'
Get-FileHash -Algorithm SHA256 -LiteralPath $candidate
foreach ($client in @($zotero10, $zotero11)) {
    python -X utf8 scripts/test-zotero.py $candidate --exe $client
    python -X utf8 scripts/test-zotero.py $candidate --exe $client --upgrade-from $previous
    python -X utf8 scripts/test-zotero.py $candidate --exe $client --description-locale zh-CN
    python -X utf8 scripts/test-zotero.py $candidate --exe $client --description-locale en-US
}
```

以上命令覆盖安装、升级和语言检查。专项输入与布局需要单独复测。现有结论仅覆盖上表的 Windows 构建，未覆盖 macOS、Linux、实际 WebDAV 服务或在线更新。
