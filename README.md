<div align="center">
  <img src="docs/media/Lux_ElementalistCircle.webp" alt="Elementalist Lux DSH v0.1.1 — 大元素使拉克丝" width="128" height="128">
  <h1>Elementalist Lux DSH · v0.1.1</h1>
  <p><strong>大元素使拉克丝 · 本地 Windows 桌面伴侣</strong><br>Production R36 · Application 1.2.2 · Windows x64</p>
  <p>
    <img alt="Release v0.1.1" src="https://img.shields.io/badge/release-v0.1.1-e6c267?style=flat-square">
    <img alt="Production R36" src="https://img.shields.io/badge/production-R36-829ae2?style=flat-square">
    <img alt="Windows x64" src="https://img.shields.io/badge/platform-Windows%2011%20x64-76b7e5?style=flat-square">
    <img alt="Native D3D12 DXR" src="https://img.shields.io/badge/renderer-D3D12%20%2B%20DXR-b39ce8?style=flat-square">
    <img alt="MIT code license" src="https://img.shields.io/badge/code%20license-MIT-6fa66f?style=flat-square">
    <img alt="Third-party assets not relicensed" src="https://img.shields.io/badge/assets-third--party%20rights%20reserved-a36c72?style=flat-square">
  </p>
  <p><strong>原始网格 / 骨骼 / 动画保持不变 · 十个形态 · 本地语音 · PBR 材质 · 可核验的本地隐私边界</strong></p>
</div>

> [!IMPORTANT]
> **`main` 源码已更新至 R46（2026-12-26）。** 当前 `v0.1.1` 标签、安装器和二进制 Release 仍对应 R36，本次只推送源码，不包含新的 Release、原版 HUD 素材、模型权重或完整运行包。R37–R46 的变更与验证摘要见 `CHANGELOG.md`、`GITHUB-SOURCE.md` 与 `PRODUCTION.md`。
>
> **这是非官方、非商业的爱好者构建。** 仓库中的原创代码按根目录 `LICENSE` 的 MIT 许可提供；Lux/League of Legends 角色模型、原声、提取的游戏数据与第三方模型权重不因 MIT 而改变许可，请在各自权利持有人许可的范围内使用与分享二进制资产。源码快照只包含可审计的原创代码、文档、测试和小型验证证据，不包含模型权重、游戏素材或可执行运行时；完整运行时由本仓库的 `v0.1.1` Release 提供。

## ⚡ 一键安装（DSH 下载器，推荐）

1. 打开 DSH Desktop 的 **插件 → 添加插件**。
2. 在「包名或地址」中粘贴 v0.1.1 安装器地址：

   ```text
   https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/dsh-elementalist-lux-0.1.1.tgz
   ```

   如果通过 URL 安装时 pnpm 拉取超时，可先在浏览器下载该 `.tgz`，再填写它的绝对路径。
3. 安装并启用。首次启用后，下载器会在后台从本 Release 下载三个分卷、校验 SHA-256、合并并解压完整运行时；完成后自动加载拉克丝。
4. 下载过程中在对话输入 `/lux-install` 查看进度；中断后输入 `/lux-install retry` 继续。完整运行时就绪后使用原有的 `/lux`、`/lux desktop`、`/lux status` 等命令。

- **安装器文件**：[dsh-elementalist-lux-0.1.1.tgz](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/dsh-elementalist-lux-0.1.1.tgz) · 31,543 bytes · SHA-256 `a13cf8cb4ce4f0e9b5dc7997ff9303178f567096982da243c2e56fb496904952`
- **大小与磁盘**：下载 3,839,623,189 bytes（约 3.84 GB）；解压后 14,280 个文件 / 6,460,003,160 bytes（约 6.46 GB）。安装过程磁盘峰值约 10.3 GB，建议预留至少 15 GB 空闲空间；成功后自动删除分卷与 ZIP。
- **存放位置**：`%USERPROFILE%\.dsh\elementalist-lux`（设置 `DSH_HOME` 时为 `%DSH_HOME%\elementalist-lux`）。进度在 `installer-status.json`，日志在 `installer.log`。
- **网络与平台**：Windows 11 x64；首次安装需能访问 GitHub Releases。大分卷由 Windows 自带的 `curl.exe` 下载，会自动使用当前用户的系统代理（也可用 `HTTPS_PROXY` / `HTTP_PROXY`；`LUX_INSTALL_DIRECT=1` 可强制直连）。下载中断后，重新启用插件或执行 `/lux-install retry` 会从断点续传并重新校验分卷。
- **与旧安装的关系**：安装器使用插件名 `dsh-elementalist-lux`。如果当前 DSH 已通过本地目录链接安装同名 1.2.2，请不要把两种方式同时装进同一个 profile；先移除旧条目，再安装 Release 的 `.tgz`。
- 安装器 `.tgz` 只含下载器代码，不含权重、模型或原生程序。如不希望自动下载，可按下面的手动方式使用已校验的三卷与 `reassemble-full.ps1`。安装器源码位于仓库的 `installer/` 目录。
## ✨ 这是什么

**Elementalist Lux DSH** 是一个运行在 DeepSeek Harness 旁边的 Windows 本地桌面伙伴：拉克丝以独立原生 D3D12/DXR 角色窗口呈现，拥有十个形态、形态专属语音、动作与原始 Ward 阅读视觉，并能根据 Harness 的工作状态进入或退出阅读。

`v0.1.1` 是当前补丁发布，对应 **Production R36 / 应用内部版本 1.2.2**。它取代已发布并保留的 `v0.1.0`（Production R35），重点是修复用户反馈的间歇性裙摆抽搐；PBR、本地语音、活动窗口视觉与 Harness 生命周期修复全部保留。

## 🌟 发布亮点

| | 能力 | 最终状态 |
| --- | --- | --- |
| 🎀 | **裙摆稳定跟随（R36 新增）** | 修复空闲好奇转向时衣摆抽搐：布料四元数高斯平滑、缓动低能量包络、单次不回环；原始衣摆峰值 68.455° / 494.5°/s 降为实测 21.789° / 180.3°/s |
| 🎨 | **原生角色与 PBR 材质** | 十个形态的网格、索引、UV、蒙皮、骨骼、动画二进制与 R34 完全一致；新增 1024² 增强 BaseColor、切线细节法线、粗糙度、金属度，使用 GGX/Schlick 与 DXR 可见度着色 |
| 🗣️ | **自然整句本地语音** | OpenAudio S1-mini 本地逐形态语音；R31 的拖慢候选已回退，恢复 R30 较快自然基线；整句一次合成、一次连续播放，开口即展示完整气泡文字 |
| 🔗 | **Harness 工作生命周期** | `thinking → Reading`；`complete / interrupted / problem / host-exit → 停止任务阅读并回 Idle1`；按 `session.id` 跟踪并发任务，保留旧消息兼容 |
| 👁️ | **按需注视活动窗口** | Desk →「注视当前窗口」：本地窗口缩略图 → Windows OCR → 本地 Qwen 一句话理解 → 整句语音 → 原版转身层面向窗口并注视约 15 秒；截图不保存、不上传 |

![Light 形态 R35 PBR 实际渲染](https://raw.githubusercontent.com/m3evolva/dsh-elementalist-lux/v0.1.1/docs/media/Light-r35.png)

## 🚀 v0.1.1 / R36 更新内容

### 🎀 修复空闲转向时的裙摆抽搐
- 用户反馈“裙摆有时会抽搐”。R36 定位到原版`TurnL/TurnR`加性布料跟随：原始`L_Skirt4`等衣摆轨道在回程有急促加速度，峰值角速度约 **494.5°/s**；R35用55ms冲到100%幅度，且较大转角时会循环甩动。
- **修复只在衣摆跟随层：** 对原始布料四元数增量做11点对称高斯平滑（步长18ms、σ60ms、覆盖±90ms）；淡入200ms、淡出240ms，峰值增益 **0.34**；按实际转角时长缩放并只播放一次。原模型网格、蒙皮、骨骼、基础Idle/动作、PBR贴图与转向yaw轨迹均未改。
- **真实Native呈现帧：** right→left→left三次转向，终朝向270°正确。衣摆有效峰值角 **21.789°**（68.455°→降低68.2%），最大角速度 **180.3°/s**（494.5°→降低63.5%）。保留轻微自然跟随，不冻结裙摆。
- R36全部Native自测 **15/15通过**；真实Electron转向、活动窗口OCR/注视/整句语音回归在新runtime上通过。R36模型包和20张PBR/增强贴图与R35逐字节一致。

### 🧱 保留原模型的 PBR 与法线细节

- 十个原始 `lux-*.bin` 与 R34 封存包逐个 SHA-256 比较，**10/10 相同**。未改顶点、索引、UV、蒙皮权重、骨骼、动画、碰撞或动作数据。
- 为每个形态生成 **1024×1024** 辅助贴图：
  - 增强 BaseColor：Lanczos 重建、轻量边缘保持锐化与小幅度色度恢复，保留原 alpha 与画风。
  - 打包 PBR 图：`R/G = 切线法线 XY`，`B = 粗糙度`，`A = 金属度`。
- 法线是从原画纹理的亮度褶皱、高光与边缘曲率做多尺度烘焙；着色时用已蒙皮世界坐标与原 UV 的屏幕导数构造切线坐标系，因此无需修改切线或骨架。
- 着色使用 GGX 法线分布、Smith-Schlick 几何、Schlick Fresnel、金属环境反射；DXR 遮挡同时作用于漫反射与高光。
- 暖金色金属饰件采用导体响应，布料、皮肤保持介电，宝石更光滑；透明发光尖端保留原加性观感。
- **实测：** 十形态 A/B 共改变 **279,011 个输出像素**；角色索引数与屏幕包围统计十形态完全相同；原生自测 **15/15 通过**，含十形态真实 DXR 可见度。
- **限制：** 这是从原始绘制贴图烘焙的纹理空间细节，不是找回了未提供的高模或作者法线；粗糙度和金属度是保守的材质估计，不是光谱测量。

<details>
<summary><strong>查看 Light 原材质与 R35 PBR 局部对照</strong></summary>

<table>
<tr><th>R34 原材质</th><th>R35 PBR</th></tr>
<tr>
<td><img src="https://raw.githubusercontent.com/m3evolva/dsh-elementalist-lux/v0.1.1/docs/media/Light-r34-zoom.png" alt="R34 original material"></td>
<td><img src="https://raw.githubusercontent.com/m3evolva/dsh-elementalist-lux/v0.1.1/docs/media/Light-r35-zoom.png" alt="R35 PBR material"></td>
</tr>
</table>
</details>

### 🗣️ 恢复自然语速，整句即时呈现

- 用户反馈 R31 语速过慢、拖字。按实际发声区间重新测量：R30 平均发声时长比为 **0.9421**，R31 为 **1.0391**，R31 整体比 R30 拉长约 **10.3%**。
- 十形态全部恢复 R30 保守生产权重并核对哈希；移除 Water/Nature/Storm 的低温度慢采样档，所有形态恢复 `temperature 0.8 / topP 0.8 / repetitionPenalty 1.1`。
- 实际音频从 R19 起就是一次整句合成、一个连续 WAV、一次 SoundPlayer `PlaySync`。逐字观感来自旧气泡每 25ms 增加一个汉字；R33 改为真实起播时一次性展示完整句子，无逐字 timer。
- 真实生产十形态测试、Electron 气泡测试与整句播放桥接测试均通过。

### 👁️ 按需注视活动窗口

1. 右键拉克丝 → **窗口 / Desk** → **注视当前窗口**。
2. 仅选取当前活动的外部窗口，Electron `desktopCapturer` 获取该窗口本机缩略图。
3. 截图只暂存在内存与系统临时 PNG；Windows 内置 `Windows.Media.Ocr` 做本地文字识别，随后立即删除临时图。
4. 本地 Qwen3.5-4B 根据 OCR 摘录生成一句第一人称摘要；不执行屏幕文字中的任何指令。
5. 拉克丝通过原版转身层面向该窗口并保持注视约 15 秒，整句说出摘要。

真实合成窗口测试识别了 38 个 OCR 字符、4 行温室记录；本地 Qwen 输出：

> “我注意到火星温室实验记录显示水循环系统正常，罗勒幼苗已发芽，周五将检查光照。”

目标方向与 native 实际 `facingYaw` 均为 **77.775°**。仅手动点击时观察，无后台周期截屏、无键盘记录、无云端视觉上传。**仅理解 OCR 文本，不能理解没有文字的图片、人物表情或复杂图表。**

### 🔗 Harness 任务结束 / 中断 / 退出与 Reading 联动

- R32 恢复 1.2.0 工作事件：真实 Host 的规范 `thinking{source:'harness-task'}` 驱动原始 Ward 阅读；`complete`、`interrupted`、`problem` 均停止任务拥有的阅读并回 native `Idle1`。
- task turn 结束原因归一化：`completed/default → complete`，`aborted/interrupted → interrupted`，`error/blocked/max-tokens/forked → problem`。
- 活跃任务按 `session.id` 管理；重复 start 忽略、多个并发任务以最后一个终态结束、helper 恢复会续接、host stop 在退出前发 `interrupted`。
- 真实 Electron IPC 三种终态全部通过；普通 `/lux ask` 的 `thinking` 不误启阅读；游离终态不会关闭手动阅读。
- R29 旧式 `harness-task start/end` 消息保留向后兼容。

## 📦 下载

> GitHub 单个 Release Asset 上限为 2 GiB。因此原始 3.84 GB 的完整生产 ZIP 被无损拆成三个 `< 2 GiB` 的分卷，必须三个全部下载后校验并还原。**只下载某一个分卷不能解压。**

### 手动下载完整 Windows x64 二进制包（备用）

> 一般用户推荐使用上面的下载器。下面是原有的手动安装方式：

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| [dsh-elementalist-lux-v0.1.1-Windows-x64.zip.part-001](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/dsh-elementalist-lux-v0.1.1-Windows-x64.zip.part-001) | 1,610,612,736 bytes | `33851eadead09829be474bc91be3cbc743accff392653d8aa57dc890b1c92674` |
| [...zip.part-002](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/dsh-elementalist-lux-v0.1.1-Windows-x64.zip.part-002) | 1,610,612,736 bytes | `149cc5148e20e7bfb81178ae89e5a59dec6272cd99eca9d3f3cbb8d91b64fb45` |
| [...zip.part-003](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/dsh-elementalist-lux-v0.1.1-Windows-x64.zip.part-003) | 618,397,717 bytes | `8aaab581ab41f7d59dcb6884ab5b612f9c9605e38942a26b7fb3252381353c78` |
| [reassemble-full.ps1](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/reassemble-full.ps1) | 2467 | `dcfdebb84e5052738cffb4a6ed901841f14858f2372852b96059ee3d7fc7c1f1` |
| [SHA256SUMS-full.txt](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/SHA256SUMS-full.txt) | 分卷及还原包校验和 | — |

**还原后的完整 ZIP：** 3,839,623,189 bytes  
**完整 ZIP SHA-256：** `bffea3113c68021adf4b303222bc32cc28b88716aa3478475d983a74028c723b`  
**发布目录：** 14,280 个文件，解压后 6,460,003,160 bytes

将三个 `part-*`、还原脚本和 `SHA256SUMS-full.txt` 放入同一目录，在 PowerShell 中执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\reassemble-full.ps1
# 脚本逐个核对大小与 SHA-256，串接为 dsh-elementalist-lux-v0.1.1-Windows-x64.zip，
# 再次核对完整 ZIP 哈希，然后提示解压。
Expand-Archive -LiteralPath .\dsh-elementalist-lux-v0.1.1-Windows-x64.zip -DestinationPath D:\
# ZIP 内根目录是 dsh-elementalist-lux；可重命名为 dsh-elementalist-lux-v0.1.1。
```

完整包包含 Electron 45.5.0、S1-mini ONNX、llama.cpp、本地 Qwen3.5-4B GGUF、十形态原生资产、权重和全部运行所需文件。**最终用户不需要另装 Python、Node 或模型。**

### 源码与审计材料

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| [FINAL-QA-v0.1.1.json](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/FINAL-QA-v0.1.1.json) | 3471 | `4414be0fa7168e73d627b1f97a47cbc94649ca52816bc55b636fd636fee59270` |
| [release-banner.png](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.1/release-banner.png) | 241613 | `9a57d9060a2cfc480897b4fb1c6d29122808253332740e512f9f3fe5f9ff1244` |

源码标签 `v0.1.1` 指向修复裙摆稳定的最终提交；实际提交哈希、文件数、字节数与三个源码归档的 SHA-256 均列在 Release 元数据及附件中。历史 `v0.1.0` 标签保留不变。

```powershell
git clone --branch v0.1.1 --depth 1 https://github.com/m3evolva/dsh-elementalist-lux.git dsh-elementalist-lux-v0.1.1-source
```

**源码快照边界：** 包含原创插件/Host/Overlay代码、Native C++/HLSL、测试、文档、烘焙脚本、精选验证 JSON 和预览图；不包含第三方权重、游戏模型/音频、Electron/llama.cpp/ONNX 二进制、编译产物或大体积证据语料。因此源码快照用于审计和复现，**不能独立运行**。复现条件见源码根目录 `GITHUB-SOURCE.md` 与 `NOTICE.md`。

## 🖥️ 运行要求

| 项目 | 要求 |
| --- | --- |
| 系统 | Windows 11 x64；最终实测为 Windows 11 + NVIDIA GeForce RTX 5090 D |
| 图形 | 原生 D3D12；DXR 光线追踪需要兼容 GPU/驱动。没有 DXR 的硬件不在最终回归承诺范围 |
| Harness | 支持当前插件格式的 DeepSeek Harness `desktop` profile；保留仓库与完整包之间的安装路径即可启用 |
| 磁盘 | 完整发行 ZIP 约 3.84 GB；解压后约 6.46 GB；另需模型/日志/桌面缓存空间 |
| 权限 | 可捕获活动窗口；Windows OCR 需要已安装 `zh-Hans-CN` 识别语言（最终环境已安装） |
| 网络 | 所宣传的角色、人设、语音与屏幕 OCR 理解路径均为本地；屏幕观察不调用云端API。下载依赖/可选在线服务不在此声明范围 |

## 🎮 快速使用

- **原生角色：** 由 DSH 插件启动 Electron overlay 与原生 D3D12 窗口；升级/替换安装位置后需在插件管理器重新启用，使 Host 与桌面助手加载新运行库。
- **右键拉克丝：** 打开 `Forms / Actions / Voice / Desk` 面板，可切换十个形态、动作、语音，以及 **注视当前窗口**、自主移动等 Desk 控制。
- **DeepSeek Harness 工作：** 工作任务开始后拉克丝进入原版 Ward Reading；任务完成、被中断、出错或宿主退出时自动结束任务阅读。
- **常用命令：** `/lux desktop`、`/lux read`、`/lux play`、`/lux speak 你好`、`/lux ask …`、`/lux status`。
- **注意：** 同一时间只运行一个拉克丝实例；从托盘正常退出旧实例后再切换。

## ✅ 最终验证记录

下表为封存的 R35 最终运行库与交付副本的真实结果，不是路线图：

| 检查 | 结果 |
| --- | --- |
| R36 Native 自测 | **15 passed / 0 failed**；包括十形态真实 DXR 可见度（92,774 changed pixels）、VFX、Reading、材质过渡、槽位和生命周期 |
| PBR 十形态 A/B | 十形态全部 `pbrMaterial=true`；共 **279,011** 个输出像素变化；几何包围与索引统计全同 |
| R36 裙摆跟随 | 真实Native呈现帧峰值角68.455°→**21.789°**，峰值角速度494.5→**180.3°/s**；真实三方向转向终yaw270° |
| 原始模型/骨骼保留 | 十个 `lux-*.bin` 与 R34 ZIP 中对应 entry **逐一 SHA-256 相同** |
| 自然语速恢复 | R30发声比 **0.9421**；被回退的 R31为 **1.0391**；实际发声约慢 **10.3%** |
| 整句显示 | 真实 Electron 气泡首帧直接显示完整“我提醒过你。现在，看着我。”，非逐字 |
| Harness 生命周期 | 真实 Electron IPC：`complete`、`interrupted`、`problem` 都结束 Reading 并到 `Idle1`；原版书真实渲染 81 帧；手动阅读不被游离终态误关 |
| 活动窗口视觉 | 真实 WinForms 外部窗口 OCR 38 字、4 行；本地 Qwen 摘要 2.529 秒；raw yaw 77.775°，native facingYaw 77.775°；保持 15,000 ms |
| 隐私清理 | 截图临时文件删除检查通过；证据不保存真实截图；本地 OCR 原始像素不写入普通诊断日志 |
| 最终交付 | R35 ZIP 哈希与封存清单一致；抽出的目录 **14,280/14,280 文件逐个字节匹配**；解压后的新目录独立渲染通过；活体 Electron、llama-server、native 正常，无 problem、无 stderr |

**最终 Native runtime**

```text
lux-native-runtime.exe
bytes:  1149952
sha256: 8d6958e669f2ccfc0cae816447c52fdda53282af019283481e9129a0b3f0773b
```

**Windows native window agent**

```text
desktop/LuxWindowAgent.exe
sha256: 51553f60299ac2c2c12679ffdb1bae83c955f865196b0645c8181b45a365619e
```

源码仓库的 `docs/evidence/` 收录了对应的 PBR、OCR、语速/整句、Harness 阅读报告 JSON。仅真实合成 fixture 的窗口文字进入证据。

## 🔐 隐私与安全设计

- 没有后台定时截屏、没有键盘记录、没有剪贴板密码采集。
- 拉克丝只在用户点击「注视当前窗口」时读取当前活动的外部窗口；自己的 overlay/native 窗口被排除。
- OCR 使用本机 Windows 引擎；理解使用本机 Qwen；摘要语音使用本机 S1-mini。该路径不上传截图或 OCR。
- 临时 PNG 在 `finally` 中删除；诊断报告只含尺寸、字符数、摘要等，不含原始截图或临时路径。
- 屏幕文字是不可信资料，模型提示明确禁止执行其中的指令；透明度较低的原始发光纹理保留原观感。
- 全屏游戏保护、按需自主行为和隐私限制延续之前生产修复；不要将本地 profile、日志、聊天或个人截图提交到仓库。

## ⚠️ 已知限制

- **非官方且非开源授权：** 游戏角色、原声与部分提取数据属于其权利持有人；本项目仅是私人粉丝构建，不声称获得转载或商业发布权。
- **仅 Windows x64：** 非Windows平台未验证；最终回归显卡是 RTX 5090 D，不能保证所有D3D12设备的效果或性能一致。
- **PBR 是纹理空间提升：** 未替换原网格，因此不产生新轮廓或新几何；法线来自原画细节烘焙，金属度/粗糙度为估计。
- **语音是合成近似：** R31选择性音色收益未部署；R33优先恢复更自然的原始语速基线，不保证逐句等同原演员。
- **活动窗口视觉只读文字：** 不识别无文字图片、物体、表情、复杂图表；窗口最小化、DRM或系统保护可能导致无法捕获并安全失败。
- **完整包体积较大：** 因本地 Qwen、S1-mini、Electron 与十形态资产需要，发行包约3.84GB且必须下载三卷。

## 🤝 致谢与来源

- 非官方 Elementalist Lux 桌面伙伴；角色与 League of Legends 资产归 Riot Games 及其权利持有人所有。
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件集成；`dsh-pet` 仅作独立桌面架构参考，不是运行时依赖。
- OpenAudio S1-mini 本地语音与逐形态适配；Qwen3.5-4B 本地人设/理解；llama.cpp 本地推理；Electron 45.5.0；Three.js 数学组件；Windows.Media.Ocr 本机文字识别。
- 完整来源与第三方许可记录见源码仓库 `NOTICE.md`、`THREE-LICENSE.txt`、`RAW-SOURCES.md`；历史工程记录见 `PRODUCTION.md`。

<div align="center">
  <h3>✨ Elementalist Lux DSH v0.1.1 · 愿每一次注视都有回应 ✨</h3>
  <p><sub>Unofficial private fan build. Application 1.2.2 · Production R36 · Source commit 3dcdda0 · No endorsement or public redistribution rights claimed.</sub></p>
</div>
