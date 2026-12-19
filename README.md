# GitHub Desktop 中英双语界面补丁

把 GitHub Desktop **3.5.12（Windows）** 的英文界面生成**英文 / 中文**对照显示：静态菜单、按钮和标签变成 `English / 中文`，并手动补充了 `Fetch`、`Pull`、`Push` 等关键动态标签。

这是一个本地汉化补丁工具，**不是 DSH 插件，也不是 GitHub Desktop 官方功能**。它会修改 GitHub Desktop 安装目录里的 `main.js` 和 `renderer.js`；升级应用后补丁通常会失效。

> 状态：v0.1 原型，已在 Windows 11 + GitHub Desktop 3.5.12 上验证，可正常启动和显示中英对照。部分动态长句和 3.5.12 独有文案仍可能只有中文或只有英文。

**English summary:** A local Windows patch that turns GitHub Desktop 3.5.12's English UI strings into bilingual English / Chinese labels. It applies community translation rules to the installed `main.js` and `renderer.js`, backs up the originals, and can restore them. It is not an official localization, a DSH skill, or a complete translation.

## 效果

- `Publish repository` → `Publish repository / 发布仓库`
- `Current repository` → `Current repository / 当前仓库`
- `Changes` → `Changes / 更改`
- `Fetch ...` / `Pull ...` / `Push ...` 等动态标签也做了部分双语处理
- 保留英文原词，方便对照理解，不是只显示中文

## 环境与版本

- Windows（实际验证环境为 Windows 11）
- GitHub Desktop **3.5.12**（其他版本未测试；补丁不能保证安全或有效）
- Node.js 18 或更高版本（用于生成补丁文件）
- PowerShell 5.1 或更高版本（用于应用/还原）

## 使用方法

### 1. 生成双语文件

```powershell
node scripts/build-bilingual.js --app "C:\Users\<你>\AppData\Local\GitHubDesktop\app-3.5.12\resources\app" --out build
```

- 如果你的 GitHub Desktop 安装位置不是标准路径，请用 `--app` 指定 `resources\app` 目录。
- 不指定 `--app` 时，脚本会尝试常见的 LocalAppData / ProgramData 路径，并按照桌面快捷方式优先的位置寻找。
- 构建只会写出 `build/main.js`、`build/renderer.js` 和 `build/report.json`，**不会修改应用**。
- 不读取/运行任何第三方程序；只读取仓库内的 `data/localization.json` 并做正则替换。

Windows 额外说明：如果你在 DSH 这类 Electron 环境里启动 Electron 应用，请确保当前 shell 没有设置 `ELECTRON_RUN_AS_NODE=1`；本仓库的 .ps1 启动逻辑会自动清除这个变量。

### 2. 备份并应用

```powershell
powershell -ExecutionPolicy Bypass -File scripts/apply.ps1 -BuildDir build
```

脚本会：

1. 关闭 GitHub Desktop；
2. 把原始文件备份到 `app-bilingual-backup-3.5.12`；
3. 用 `build` 中的双语文件替换 `main.js` / `renderer.js`；
4. 重新启动 GitHub Desktop。

如果应用没有启动，脚本会自动恢复备份。也可以用 `-NoRestart` 只改文件、不启动应用。

### 3. 恢复英文

```powershell
powershell -ExecutionPolicy Bypass -File scripts/restore.ps1
```

备份目录中的原始文件会覆盖回应用目录，然后重新启动。

## 工作原理

1. 读取 GitHub Desktop 安装目录的原始 `main.js` / `renderer.js`。
2. 读取 [cngege/GitHubDesktop2Chinese](https://github.com/cngege/GitHubDesktop2Chinese) 的 Apache-2.0 翻译映射（保存在 `data/localization.json`）。
3. 对能转换为中英对照的规则，把原始英文和中文合并成 `英文 / 中文`；其余复杂规则保留中文翻译。
4. 额外处理 11 个关键动态标签（Fetch / Pull / Push / Pulling / Fetching 等）。
5. 用 Node `vm.Script` 做语法检查，输出到 `build`。

**本次参考构建（3.5.12）统计：**

| 文件 | 应用规则数 | 转成双语的规则数 | 手动动态标签 | 语法 |
|---|---:|---:|---:|---|
| `main.js` | 106 | 101 | 0 | 通过 |
| `renderer.js` | 882 | 595 | 11 | 通过 |

也就是说，约有 696 条静态规则会生成中英对照；其余规则仍以中文或英文显示。具体覆盖会随应用版本和词条变化。

## 已知缺点

- **覆盖不完整**：翻译词条是针对较新的 GitHub Desktop 收集的，3.5.12 有一些独有文案没有匹配；动态拼接的句子更难完全双语化。
- **只针对 3.5.12**：升级 GitHub Desktop 后补丁会失效；新版本的 JS 结构也可能不兼容。
- **直接修改应用文件**：没有官方 i18n 支持，不能像语言包那样由 GitHub Desktop 自动管理；卸载/修复安装会还原。
- **界面长度变化**：`英文 / 中文` 会增加按钮和标签长度，某些窄区域可能换行、截断或布局不美观。
- **中文质量不统一**：词条来自社区翻译；个别翻译带表情、语序或术语不一致，未经逐条人工审校。
- **没有 GUI 自动化测试**：目前靠构建时语法检查、应用启动检查和人工观察；没有逐屏截图回归。
- **自动定位依赖安装路径**：同时存在 LocalAppData/ProgramData、多个版本或多个副本时，可能选到非预期副本；此时请明确指定 `-AppPath`。
- **会关闭/重启 GitHub Desktop**：应用脚本会强制结束进程，可能中断正在进行的操作。
- **仅 Windows**：macOS/Linux 未提供测试和支持。

## 改进方向

- **P0 覆盖与安全**：补齐 3.5.12 的剩余文案和动态模板；给动态标签再加可配置词表；建立每个界面的截图检查清单；在应用更新后检查并提示重新构建。
- **P1 体验**：提供“英文 / 中文 / 双语”三种显示模式；对长标签改用中文 tooltip 或紧凑格式；清理词条里的表情和不一致术语；避免重复 `&` 访问键造成快捷键歧义。
- **P1 安装与还原**：让构建和安装更自动化（一键脚本/小 GUI）；增加版本号与文件哈希校验；备份前检测是否有未保存操作；改进多副本安装路径识别。
- **P2 工程化**：增加基于 HTML/React 渲染的回归测试、GitHub Actions 构建校验、词条覆盖率报告、可选的联网更新词条。
- **P3 生态**：在 GitHub Desktop 官方 i18n 可用后迁移到官方语言机制；支持更多版本；按 DSH skill 或可独立分发的工具打包。

更详细的路线图见 [ROADMAP.md](ROADMAP.md)。

## 许可与来源

- 本项目代码和文档使用 **Apache License 2.0**。
- 翻译映射来自 [cngege/GitHubDesktop2Chinese](https://github.com/cngege/GitHubDesktop2Chinese)（Apache-2.0），保存在 `data/localization.json`；本工具不运行该项目的可执行文件，只复用其公开映射数据。
- 本项目与 GitHub, Inc. 无关联，也不代表 GitHub 官方认可。
- 未分发 GitHub Desktop 应用本体；应用内的 `main.js` / `renderer.js` 只在用户本机被用户自己的构建替换。

Copyright (c) 2026 desk147
