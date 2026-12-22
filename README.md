<div align="center">
  <img src="docs/media/Lux_ElementalistCircle.webp" alt="Elementalist Lux DSH v0.1.0 — 大元素使拉克丝" width="128" height="128">
  <h1>Elementalist Lux DSH · v0.1.0</h1>
  <p><strong>大元素使拉克丝 · 本地 Windows 桌面伴侣</strong><br>Production R35 · Application 1.2.2 · Windows x64</p>
  <p>
    <img alt="Release v0.1.0" src="https://img.shields.io/badge/release-v0.1.0-e6c267?style=flat-square">
    <img alt="Production R35" src="https://img.shields.io/badge/production-R35-829ae2?style=flat-square">
    <img alt="Windows x64" src="https://img.shields.io/badge/platform-Windows%2011%20x64-76b7e5?style=flat-square">
    <img alt="Native D3D12 DXR" src="https://img.shields.io/badge/renderer-D3D12%20%2B%20DXR-b39ce8?style=flat-square">
    <img alt="Private fan build" src="https://img.shields.io/badge/license-private%20fan%20build-a36c72?style=flat-square">
  </p>
  <p><strong>原始网格 / 骨骼 / 动画保持不变 · 十个形态 · 本地语音 · PBR 材质 · 可核验的本地隐私边界</strong></p>
</div>

> [!IMPORTANT]
> **这是非官方、非商业的爱好者构建，不是开源授权发布。** 角色的模型、原声、提取的游戏数据和第三方模型权重不因本页而获得再分发许可；请在权利持有人许可的范围内使用和分享二进制资产。源码快照只包含可审计的原创代码、文档、测试和小型验证证据，不包含模型权重、游戏素材或可执行运行时；完整运行时由本仓库的 v0.1.0 Release 提供。

## ⚡ 一键安装（DSH 下载器，推荐）

1. 打开 DSH Desktop 的 **插件 → 添加插件**。
2. 在「包名或地址」中粘贴 v0.1.0 安装器地址：

   ```text
   https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-1.2.2.tgz
   ```

   如果通过 URL 安装时 pnpm 拉取超时，可先在浏览器下载该 `.tgz`，再填写它的绝对路径。
3. 安装并启用。首次启用后，下载器会在后台从本 Release 下载三个分卷、校验 SHA-256、合并并解压完整运行时；完成后自动加载拉克丝。
4. 下载过程中在对话输入 `/lux-install` 查看进度；中断后输入 `/lux-install retry` 继续。完整运行时就绪后使用原有的 `/lux`、`/lux desktop`、`/lux status` 等命令。

- **安装器文件**：[dsh-elementalist-lux-1.2.2.tgz](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-1.2.2.tgz) · 31,312 bytes · SHA-256 `35c8f514dc2fb6cc64c3d3bdd05a717a30056dd115fab6255cee251c8e1ef7b7`
- **大小与磁盘**：下载 3,839,496,130 bytes（约 3.84 GB）；解压后 14,275 个文件 / 6,457,285,252 bytes（约 6.46 GB）。安装过程磁盘峰值约 10.3 GB，建议预留至少 15 GB 空闲空间；成功后自动删除分卷与 ZIP。
- **存放位置**：`%USERPROFILE%\.dsh\elementalist-lux`（设置 `DSH_HOME` 时为 `%DSH_HOME%\elementalist-lux`）。进度在 `installer-status.json`，日志在 `installer.log`。
- **网络与平台**：Windows 11 x64；首次安装需能访问 GitHub Releases。大分卷由 Windows 自带的 `curl.exe` 下载，会自动使用当前用户的系统代理（也可用 `HTTPS_PROXY` / `HTTP_PROXY`；`LUX_INSTALL_DIRECT=1` 可强制直连）。下载中断后，重新启用插件或执行 `/lux-install retry` 会从断点续传并重新校验分卷。
- **与旧安装的关系**：安装器使用插件名 `dsh-elementalist-lux`。如果当前 DSH 已通过本地目录链接安装同名 1.2.2，请不要把两种方式同时装进同一个 profile；先移除旧条目，再安装 Release 的 `.tgz`。
- 安装器 `.tgz` 只含下载器代码，不含权重、模型或原生程序。如不希望自动下载，可按下面的手动方式使用已校验的三卷与 `reassemble-full.ps1`。安装器源码位于仓库的 `installer/` 目录。

## ✨ 这是什么

**Elementalist Lux DSH** 是一个运行在 DeepSeek Harness 旁边的 Windows 本地桌面伙伴：拉克丝以独立原生 D3D12/DXR 角色窗口呈现，拥有十个形态、形态专属语音、动作与原始 Ward 阅读视觉，并能根据 Harness 的工作状态进入或退出阅读。

`v0.1.0` 是首个 GitHub 发布标签，对应已经封存并验证的 **Production R35**。应用内部版本保持 `1.2.2`，生产修订保持 `R35`，没有为改标签而重写模型或运行时。

## 🌟 发布亮点

| | 能力 | 最终状态 |
| --- | --- | --- |
| 🎨 | **原生角色与 PBR 材质** | 十个形态的网格、索引、UV、蒙皮、骨骼、动画二进制与 R34 完全一致；新增 1024² 增强 BaseColor、切线细节法线、粗糙度、金属度，使用 GGX/Schlick 与 DXR 可见度着色 |
| 🗣️ | **自然整句本地语音** | OpenAudio S1-mini 本地逐形态语音；R31 的拖慢候选已回退，恢复 R30 较快自然基线；整句一次合成、一次连续播放，开口即展示完整气泡文字 |
| 🔗 | **Harness 工作生命周期** | `thinking → Reading`；`complete / interrupted / problem / host-exit → 停止任务阅读并回 Idle1`；按 `session.id` 跟踪并发任务，保留旧消息兼容 |
| 👁️ | **按需注视活动窗口** | Desk →「注视当前窗口」：本地窗口缩略图 → Windows OCR → 本地 Qwen 一句话理解 → 整句语音 → 原版转身层面向窗口并注视约 15 秒；截图不保存、不上传 |

![Elementalist Lux 大元素使拉克丝头像](docs/media/Lux_ElementalistCircle.webp)

## 🚀 v0.1.0 / R35 更新内容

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
<td><img src="docs/media/Light-r34-zoom.png" alt="R34 original material"></td>
<td><img src="docs/media/Light-r35-zoom.png" alt="R35 PBR material"></td>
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
| [dsh-elementalist-lux-v0.1.0-Windows-x64.zip.part-001](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-v0.1.0-Windows-x64.zip.part-001) | 1,610,612,736 bytes | `f10c84c465fdf6369ee119e0b2339f6ee1bc6be0f5b527e5c4674c08a910d5ce` |
| [...zip.part-002](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-v0.1.0-Windows-x64.zip.part-002) | 1,610,612,736 bytes | `b97aab20b88eaf7f06d921a00f9b06177863b4c0ad1e90bf2d91f10f60c7ba78` |
| [...zip.part-003](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-v0.1.0-Windows-x64.zip.part-003) | 618,270,658 bytes | `7dcad6ae08bee791359cb6ded6476d2f2ec5310ec4fff25b034cdf2bf3511bd3` |
| [reassemble-full.ps1](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/reassemble-full.ps1) | 2,467 bytes | `dd753ca29a55eb2e302c6f3e12aabee13aaca551330178930c945e4cabfc4aec` |
| [SHA256SUMS-full.txt](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/SHA256SUMS-full.txt) | 分卷及还原包校验和 | — |

**还原后的完整 ZIP：** 3,839,496,130 bytes  
**完整 ZIP SHA-256：** `cab1d5e1d1aa7d4e49219b735093ff437566c43aff2ca68063c76635de245323`  
**发布目录：** 14,275 个文件，解压后 6,457,285,252 bytes

将三个 `part-*`、还原脚本和 `SHA256SUMS-full.txt` 放入同一目录，在 PowerShell 中执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\reassemble-full.ps1
# 脚本逐个核对大小与 SHA-256，串接为 dsh-elementalist-lux-v0.1.0-Windows-x64.zip，
# 再次核对完整 ZIP 哈希，然后提示解压。
Expand-Archive -LiteralPath .\dsh-elementalist-lux-v0.1.0-Windows-x64.zip -DestinationPath D:\
# ZIP 内根目录是 dsh-elementalist-lux；可重命名为 dsh-elementalist-lux-v0.1.0。
```

完整包包含 Electron 45.5.0、S1-mini ONNX、llama.cpp、本地 Qwen3.5-4B GGUF、十形态原生资产、权重和全部运行所需文件。**最终用户不需要另装 Python、Node 或模型。**

### 源码与审计材料

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| [dsh-elementalist-lux-v0.1.0-source.zip](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-v0.1.0-source.zip) | 15,418,958 bytes | `121ce19a260dae6dd7def0058dbe75b7b5d40319445f3aa8bb55411d50c91036` |
| [dsh-elementalist-lux-v0.1.0-source.tar.gz](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-v0.1.0-source.tar.gz) | 15,216,591 bytes | `b800a8d780388bc772cdaba7074cfcd7bc6695fcb2400a4fb641ff301a32c838` |
| [dsh-elementalist-lux-v0.1.0-source.bundle](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/dsh-elementalist-lux-v0.1.0-source.bundle) | 11,042,751 bytes | `50d5e07b62d50079fe0aa7321b69b407cc8b7993c77d5fdca6ac73424157384b` |
| [FINAL-QA-v0.1.0.json](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/FINAL-QA-v0.1.0.json) | 2,961 bytes | `44a28e8d4c9098f26d3a5de8181ac5e912adca4d78ab7b08dfcc13af789c2658` |
| [release-banner.png](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.1.0/release-banner.png) | 240,906 bytes | `a073146bffc890968f806606d3c47756ec95f94bd9832350f203c88419727484` |

源码标签 `v0.1.0` 的提交是 `3dcdda0c5d71d1116fd38ce8933d0afadd602e6d`，共 **277** 个文件、27,509,693 bytes。GitHub 在标签发布后自动生成的 **Source code (zip / tar.gz)** 与上方 Git archive 来源相同。

```powershell
git clone --branch v0.1.0 --depth 1 https://github.com/m3evolva/dsh-elementalist-lux.git dsh-elementalist-lux-v0.1.0-source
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
| R35 Native 自测 | **15 passed / 0 failed**；包括十形态真实 DXR 可见度（92,774 changed pixels）、VFX、Reading、材质过渡、槽位和生命周期 |
| PBR 十形态 A/B | 十形态全部 `pbrMaterial=true`；共 **279,011** 个输出像素变化；几何包围与索引统计全同 |
| 原始模型/骨骼保留 | 十个 `lux-*.bin` 与 R34 ZIP 中对应 entry **逐一 SHA-256 相同** |
| 自然语速恢复 | R30发声比 **0.9421**；被回退的 R31为 **1.0391**；实际发声约慢 **10.3%** |
| 整句显示 | 真实 Electron 气泡首帧直接显示完整“我提醒过你。现在，看着我。”，非逐字 |
| Harness 生命周期 | 真实 Electron IPC：`complete`、`interrupted`、`problem` 都结束 Reading 并到 `Idle1`；原版书真实渲染 81 帧；手动阅读不被游离终态误关 |
| 活动窗口视觉 | 真实 WinForms 外部窗口 OCR 38 字、4 行；本地 Qwen 摘要 2.529 秒；raw yaw 77.775°，native facingYaw 77.775°；保持 15,000 ms |
| 隐私清理 | 截图临时文件删除检查通过；证据不保存真实截图；本地 OCR 原始像素不写入普通诊断日志 |
| 最终交付 | R35 ZIP 哈希与封存清单一致；抽出的目录 **14,275/14,275 文件逐个字节匹配**；解压后的新目录独立渲染通过；活体 Electron、llama-server、native 正常，无 problem、无 stderr |

**最终 Native runtime**

```text
lux-native-runtime.exe
bytes:  1144320
sha256: 179a0cc3a57d7d08ca5336fbc658581d302d6cc1cc5c58c4179c22c33534c5b8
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
  <h3>✨ Elementalist Lux DSH v0.1.0 · 愿每一次注视都有回应 ✨</h3>
  <p><sub>Unofficial private fan build. Application 1.2.2 · Production R35 · Source commit 3dcdda0 · No endorsement or public redistribution rights claimed.</sub></p>
</div>
