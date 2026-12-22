# Elementalist Lux DSH · 下载器安装包

这是 `m3evolva/dsh-elementalist-lux` 的 **v0.1.1 / 应用 1.2.2 / Production R36** 小型安装包。它只包含下载器代码和入口，不包含模型、语音权重、角色资源、Electron、llama.cpp 或其他二进制第三方内容。此版本修复了 R35 的间歇性裙摆抽搐，并将下载目标更新为 R36。

## 安装

1. 在 DSH Desktop 打开 **插件 → 添加插件**。
2. 填入 v0.1.1 Release 资产的地址；如果 DSH 的 pnpm 通过 URL 拉取 `.tgz` 时网络超时，可先在浏览器打开 Release 页面下载 `.tgz`，再填入它的绝对路径：

   `https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/dsh-elementalist-lux-0.1.1.tgz`

3. 安装并启用。首次启用后下载器会在后台把完整运行时下载到 `~/.dsh/elementalist-lux`（设置了 `DSH_HOME` 时使用 `$DSH_HOME/elementalist-lux`）。
4. 在对话中输入 `/lux-install` 查看进度；中断后可再次输入 `/lux-install retry`。下载完成后会自动校验、解压并加载拉克丝，之后用 `/lux desktop`、`/lux status` 等原有命令。

## 首次安装会做什么

- 从同一 Release 下载三个分卷，合计 **3,839,623,189 字节（约 3.84 GB）**。
- 逐卷核对 SHA-256，合并为完整 ZIP 后核对整体 SHA-256，再解压约 14,280 个文件 / 6.46 GB 的运行时并核对数量、大小。
- 支持断点续传；`.part` 文件按块追加，已完整但哈希错误的分卷会被丢弃后重下。
- 合并时磁盘上会同时存在分卷与完整 ZIP（约 7.7 GB），随后删除分卷；解压时同时存在 ZIP 与解压内容（约 10.3 GB）。建议预留 **至少 15 GB** 空闲空间；成功后自动删除下载分卷与 ZIP，只保留约 6.46 GB 的运行时。
- 运行时已经存在且校验标记完整时，后续启动不再下载。

`/lux-install` 的进度同时保存在 `~/.dsh/elementalist-lux/installer-status.json`，详细事件写入同目录的 `installer.log`。下载器使用 Windows 自带的 `curl.exe` 获取三个分卷：它遵循 `HTTPS_PROXY` / `HTTP_PROXY` 环境变量；没有设置时会读取当前用户的 Windows 系统代理（与浏览器一致），也可以设置 `LUX_INSTALL_DIRECT=1` 强制直连。如果把 URL 填进 DSH 插件管理时 pnpm 自身无法下载这 约 31 KB 的 `.tgz`，用浏览器先下载再填本地绝对路径即可。若仍无法下载分卷，也可以手动下载三卷与 `reassemble-full.ps1`。

## 限制与权利声明

这是非官方、非商业的私人爱好者构建，不是开源授权发布。角色、原声、提取的游戏数据与第三方模型权重受其权利持有人约束；本包不授予任何再分发许可。完整运行时只从同一仓库的 Release 获取，请遵守 [NOTICE.md](NOTICE.md) 及仓库根目录的 `NOTICE.md`、`RAW-SOURCES.md`。

仅支持 Windows 11 x64。需要能访问 GitHub Releases 的网络连接和足够的磁盘空间；D3D12/DXR 需要兼容的 GPU 与驱动。若本项目被设为私有仓库，Release 下载链接将需要认证，公开的一键安装方式不再可用。
