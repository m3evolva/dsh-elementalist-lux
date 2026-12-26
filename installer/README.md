# Elementalist Lux DSH · 下载器安装包 v0.2.1

这是 `m3evolva/dsh-elementalist-lux` 的 **v0.2.1 / 应用 1.2.2 / Production R47** DSH 小型下载器安装包（约 30 KB）。它只包含下载器代码和入口，不包含模型、语音权重、角色资源、Electron、llama.cpp 或其他二进制第三方内容。

首次启用后，下载器会从同一个 GitHub Release 取得经校验的 Windows x64 完整 R47 运行时（含原版图表音效、原版 HUD 头像/徽记、模型和全部依赖资源），随后自动加载真正的 Elementalist Lux 插件。

## 安装

1. 在 DSH Desktop 打开 **插件 → 添加插件**。
2. 在“包名或地址”中填写 v0.2.1 Release 中的小型下载器地址：

   `https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.2.1/dsh-elementalist-lux-0.2.0.tgz`

   如果 DSH 的 pnpm 拉取 URL 时网络超时，可先用浏览器打开 [v0.2.1 Release](https://github.com/m3evolva/dsh-elementalist-lux/releases/tag/v0.2.1)，下载 `dsh-elementalist-lux-0.2.0.tgz`，再把它的本地绝对路径填进 DSH。
3. 安装并启用。下载器会在后台把完整运行时下载到 `~/.dsh/elementalist-lux`；设置了 `DSH_HOME` 时使用 `$DSH_HOME/elementalist-lux`。请勿与旧的 v0.1.1 安装器同时启用同一个 profile。
4. 在对话中输入 `/lux-install` 查看进度；中断后可再次输入 `/lux-install retry`。校验、解压完成后会自动加载拉克丝，之后即可使用 `/lux desktop`、`/lux status` 等命令。

## 首次安装会做什么

- 从 v0.2.1 Release 下载 **3 个分卷**，合计 **3,368,729,698 字节（约 3.37 GB）**。
- 逐卷核对 SHA-256，合并为完整 ZIP 后核对整体 SHA-256，再解压 **2,198 个文件 / 3,935,994,375 字节（约 3.94 GB）** 的干净 R47 运行时并核对数量、大小。
- 下载支持断点续传；`.part` 文件按块追加，已完整但哈希错误的分卷会丢弃后重下。
- 合并时磁盘上同时存在分卷与完整 ZIP（约 6.74 GB），验证后删除分卷；解压时同时存在 ZIP 与解压内容（约 7.31 GB）。建议预留 **至少 12 GB** 空闲空间；成功后自动删除分卷与 ZIP，只保留约 3.94 GB 运行时。
- 运行时已经存在且完成标记匹配 `v0.2.1` 的 ZIP 哈希时，后续启动直接复用，不再下载。

`/lux-install` 的进度保存在 `~/.dsh/elementalist-lux/installer-status.json`，详细事件写入同目录的 `installer.log`。下载器使用 Windows 自带的 `curl.exe` 获取分卷：它遵循 `HTTPS_PROXY` / `HTTP_PROXY` 环境变量；未设置时读取当前用户的 Windows 系统代理（与浏览器一致），也可设置 `LUX_INSTALL_DIRECT=1` 强制直连。若仍无法下载分卷，可手动下载三卷和 `reassemble-full.ps1`，运行脚本重组并核对完整 ZIP。

## v0.2.1 / R47 运行时内容

- R47 粒子/可见性事件实例状态机、原版 Skin7 图音效、十形态原版元素徽记与圆形形态头像（左上角仅头像、不叠徽记）。
- 十形态模型、原版动作/VFX、PBR 材质、本地人格模型、S1-mini 本地语音、Electron 运行时及所有运行依赖。
- 安装包是清理后的运行版本：只带 `native/build/lux-native-runtime.exe` 和 `native/evidence/runtime/` 运行记录，不包含开发捕获、旧构建候选、编译中间体或本地测试 profile。

## 校验与权利声明

- v0.2.1 完整 ZIP SHA-256：`f699a6eeeaa0eed9b0becafab165e2d21347c6aa2ef43bc1193e83fc035f5420`。
- 三卷大小与 SHA-256 列在 Release 的 `SHA256SUMS-full.txt`；安装器内置相同常量，下载与解压后都会核对。
- 这是非官方、非商业的私人爱好者构建，不是开源授权发布。角色、原声、提取的游戏数据、原版 HUD 纹理与第三方模型权重受其权利持有人约束；本安装器不授予任何额外再分发许可。完整运行时只从同一仓库的 Release 获取，请遵守 [NOTICE.md](NOTICE.md) 及仓库根目录的 [NOTICE.md](https://github.com/m3evolva/dsh-elementalist-lux/blob/v0.2.1/NOTICE.md)、`RAW-SOURCES.md`。
- 仅支持 Windows 11 x64；需要能访问 GitHub Releases 的网络与足够磁盘空间。D3D12/DXR 需要兼容的 GPU 与驱动。若仓库被设为私有，公开的 Release 下载链接将需要认证。
