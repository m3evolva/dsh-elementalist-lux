<div align="center">
  <img src="docs/media/Lux_ElementalistCircle.webp" alt="Elementalist Lux DSH v0.2.1 — 大元素使拉克丝" width="128" height="128">
  <h1>Elementalist Lux DSH · v0.2.1</h1>
  <p><strong>大元素使拉克丝 · 本地 Windows 桌面伴侣</strong><br>Production R47 · Application 1.2.2 · Windows x64</p>
  <p>
    <img alt="Release v0.2.1 — DSH downloader" src="https://img.shields.io/badge/release-v0.2.1-e6c267?style=flat-square">
    <img alt="Production R47" src="https://img.shields.io/badge/production-R46-829ae2?style=flat-square">
    <img alt="Windows x64" src="https://img.shields.io/badge/platform-Windows%2011%20x64-76b7e5?style=flat-square">
    <img alt="Native D3D12 DXR" src="https://img.shields.io/badge/renderer-D3D12%20%2B%20DXR-b39ce8?style=flat-square">
    <img alt="DSH downloader + full runtime" src="https://img.shields.io/badge/installer-Windows%20x64-6fa66f?style=flat-square">
  </p>
  <p><strong>十形态原生动作 · 完整事件实例状态机 · 原版图音效 · 原版元素徽记与头像 · 本地语音</strong></p>
</div>

> [!IMPORTANT]
> **v0.2.1 对应 Production R47（2026-12-26），提供可在 DeepSeek Harness 中安装的下载器与经校验的完整 Windows x64 运行时。** Git 仓库树只保存原创源码、测试、文档与脱敏的小型证据；下载器 `.tgz`、完整运行时分卷、原版模型/贴图/头像/徽记、音频、模型权重和原生可执行文件只作为 **v0.2.1 GitHub Release 资产**发布。请不要把“源码树不含二进制依赖”误认为“没有可用安装器”。

> **这是非官方、非商业的爱好者构建。** Lux / League of Legends 角色模型、原声、提取的游戏数据、原版 UI 纹理与第三方模型权重属于各自权利持有人，不因本项目源码公开而改变许可。这里不授予第三方素材的再分发权；请在权利持有人许可的范围内使用与分享。详见 [NOTICE.md](NOTICE.md) 与 [GITHUB-SOURCE.md](GITHUB-SOURCE.md)。

## ⚡ 安装当前版本 v0.2.1（DSH 下载器）

1. 打开 DeepSeek Harness Desktop 的 **插件 → 添加插件**。
2. 在“包名或地址”填入 v0.2.1 小型下载器地址（约 32 KB）：

   `https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.2.1/dsh-elementalist-lux-0.2.1.tgz`

   如果 DSH 的 pnpm 直接拉取 URL 时网络超时，可在 [v0.2.1 Release](https://github.com/m3evolva/dsh-elementalist-lux/releases/tag/v0.2.1) 手动下载该 `.tgz`，再填入它的本地绝对路径。
3. 安装并启用。首次激活会在后台把完整运行时下载到 `~/.dsh/elementalist-lux`（设置了 `DSH_HOME` 时使用 `$DSH_HOME/elementalist-lux`）。
4. 在对话中输入 `/lux-install` 查看进度；中断后可再次输入 `/lux-install retry`。下载、逐卷校验、合并、解压和计数通过后会自动加载拉克丝，之后用 `/lux desktop`、`/lux status` 等原有命令。

**不要同时启用 v0.1.1 和 v0.2.1 下载器到同一个 DSH profile。** v0.1.1 只安装历史 R36 运行时，不包含 R43–R47 的修复或原版图音效/图标。

### v0.2.1 下载与校验

| 项目 | 数值 |
| --- | --- |
| 小型下载器 | `dsh-elementalist-lux-0.2.1.tgz` · 32,715 bytes · SHA-256 `aeb16dad12d8531c148a81e6a018cd98d67bbcc3ebe586e63ca207c5ffa23553` |
| 运行时 ZIP 分卷 | 3 个：`dsh-elementalist-lux-v0.2.1-Windows-x64.zip.part-001` / `part-002` / `part-003` |
| 分卷字节 | 1,610,612,736 + 1,610,612,736 + 147,504,226 = **3,368,729,698 bytes（约 3.37 GB）** |
| 重组后的完整 ZIP SHA-256 | `f699a6eeeaa0eed9b0becafab165e2d21347c6aa2ef43bc1193e83fc035f5420` |
| 解压后的干净运行时 | **2,198 个文件 / 3,935,994,375 bytes（约 3.94 GB）** |
| 下载安装临时空间 | 分卷+整包约 6.74 GB；解压时 ZIP+内容约 7.31 GB；建议预留 **至少 12 GB**；成功后只保留运行时 |
| 恢复/核查文件 | Release 内 `SHA256SUMS-full.txt`、`reassemble-full.ps1`、`FINAL-QA-v0.2.1.json` |

- 下载器逐卷核对 SHA-256，合并后核对整体 SHA-256，再用 Windows 自带 `tar.exe` 解压并核对文件数与总字节；支持断点续传，哈希错误的缓存会被舍弃。
- 运行时校验标记匹配 `v0.2.1` 的 ZIP 哈希时，后续激活直接复用，不重复下载。
- 手动路线：下载三卷和 `reassemble-full.ps1` 到同一目录，运行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\reassemble-full.ps1`；脚本核对三卷与完整 ZIP 哈希。完整下载器说明见 [installer/README.md](installer/README.md)。
- 完整运行时是**干净运行包**：包含全部模型/本地语音/LLM/Electron/原版 HUD 图标/原版图音效及运行记录，不包含开发截图语料、旧构建基线、编译中间体或多个候选 exe。

## v0.2.1 / R47 更新内容

- **中英混说**：纯中文仍用中文参考；中英混说整句改用同形态原始英文参考（不换适配器，不拆分整句、不插空档），避免英文术语被吞读。`s1mini-en_Light`、`whole-sentence×1` 实机通过；同seed十形态 ASR 探针两术语同时恢复由0/10升至5/10（残余难点见 [R47 交接报告](docs/evidence/r47-verification.json)）。
- **普通 R 施法方向**：客户端原始 Skin7 raw graph 的 `LuxR`/`LuxRMis` 只解析为单一 `Spell4`；它按 canonical yaw0 定义姿态/法杖旋转/光束。普通 castR 进入时立即归零朝向、取消旧转头加层，释放缓存补 same yaw，angryR 原分支保留；真实窗口转90/180/270后 castR 共790帧全facing0。
- **语音先真正起播再动作**：SoundPlayer.Load 完成不代表播放；改为 `Play()` 异步起播+35ms settle后才发 `LUX_AUDIO_START`，先发布 speaking 再释放动作。UI与人格/`/lux ask`的action/facing都排队到post-Play；TTS失败不再无语音放普通动作。实测UI castR动作比Play签名晚1ms、native首帧晚21ms；真实Qwen+Idle2同样通过。

## v0.2.1 / R47 更新内容

`v0.2.1` 对应 **Production R47 / 应用内部版本 1.2.2**，把发布内容从 R36 推进到 R46：

- **R46 — 粒子 / 可见性事件实例状态机**：原生窗口路径按真实播放边界维护实例；`mIsLoop=false` 首轮触发后跨 loop 存续，`mIsLoop=true` 每轮回绕停止旧实例并在原始 start frame 重发；`mEndFrame`、`kill=true`、`kill=false` 自然尾段、淡出旧 clip 投递事件、零时长 start=end 事件均按原版语义处理。可见性 mask 在形态模型存续期间保持，重载模型才复位。
- **R46 — 原版元素图标与头像**：Forms 标签使用从原版 `elementalluxui_atlas` 顶行无损裁出的十形态元素徽记；右键面板左上角显示当前形态的官方圆形头像，**只显示头像，不叠加元素徽记**。原版 HUD 文件位于 v0.2.1 完整运行时中，公开 Git 树只含代码、清单与测试。
- **R45 — 原版图音效**：解析 Skin7 图 SoundEventData → Wwise SFX bank；原生按动画时钟发出 play/stop 序列，桌面 overlay 用 WebAudio 播放本地原版 Opus；Desk 提供「原版图音效」开关。121 个原版 Opus 文件位于 v0.2.1 完整运行时中。
- **R37–R44 — 音乐自动舞动与动作/动画回归**：Windows SMTC 音乐会话驱动的舞蹈及所有权修复、原版线性混合表与同动作重触发、动作根锚定/握杖近似撤销、Idle1 法杖与裙摆漂移修复、R39 的 62 项混合分类等。

逐项证据与限制见 [PRODUCTION.md](PRODUCTION.md)、[native/SKIN07-CLIENT-GAPS.md](native/SKIN07-CLIENT-GAPS.md) 与 [CHANGELOG.md](CHANGELOG.md)。

## R46 亮点

| 领域 | 实现 |
| --- | --- |
| **Dance 幽灵** | Light `Dance_Loop` 的 `dance_avatar`（`mIsLoop=false`）跨 6.2667s 回绕仍是同一实例，age 以墙钟继续，不再每轮重生；停止 `Dance_Loop` 时按 `kill=true` 清除 |
| **粒子尾段** | Q `q_cas` 提前取消动作后存活至自然结束；Ice R `r_avatar2` 在 3.3s clip 结束后继续渲染至约 6.1s 自然回收；淡出中的旧 clip 仍投递事件 |
| **循环与结束帧** | `mIsLoop=true` 回绕停旧、下一 pass 原帧重发；`mEndFrame`/零时长事件在正确 update 触发；旧 clip 已循环过再淡出不会重放首轮-only 事件 |
| **可见性** | SubmeshVisibility 的原始 hideMask 持久；结束、循环、回切 Idle 都不回滚，只在换/重载形态模型时复位 |
| **原版图音效** | Wwise 事件时序 + 默认 true 的 loop/kill 语义；121 个本地 Opus（68 SFX 变体 + 53 个中文形态原声 take）；WebAudio 并发混音、精确 stop、持久开关 |
| **原版界面素材** | Forms 十形态原版徽记；面板左上角当前形态圆形头像，最终版仅头像不叠加徽记；素材来源、裁剪和 SHA-256 在完整运行时 `art/forms/manifest.json` |

## 源码树、授权完整包与历史版本

公开 Git 树按原有快照规则只保存可审计的原创代码与文档，[`.gitignore`](.gitignore) 排除模型/原始媒体/生成运行时/权重/完整证据语料。因此 clone 源码树本身不能直接运行；**正常安装请使用上面的 v0.2.1 DSH 下载器**，它从同一仓库的 Release 取得已授权的完整运行包。R46 的脱敏 JSON 证据位于 [`docs/evidence/`](docs/evidence/)（`r46-event-instances.json`、`r46-form-icons.json`、`r46-graph-sfx-regression.json`、`r46-window-metrics.json`）。

历史 **v0.1.1 / R36** 安装器与校验分卷原样保留供已有用户使用：[v0.1.1 Release](https://github.com/m3evolva/dsh-elementalist-lux/releases/tag/v0.1.1)。它不含 R46 的原版图音效、事件状态机或元素图标界面；新安装请使用 v0.2.1。

## 验证摘要

| 验证 | 结果 |
| --- | --- |
| R46 `--selftest-event-instances` | **9/9**：Dance avatar 跨 loop 同实例、clip-stop kill；Q q_cas 尾段；Ice R r_avatar2 跨界自然结束；可见性持久/重载复位；淡出 source 事件；default-true loop 重发；零时长 Start→End；previous clip 保持首轮 only |
| R46 既有全量原生自测 | 全部通过，无失败项 |
| R39 真实窗口混合回归 | 在 R46 候选通过 |
| 原版图音效 smoke | 121 解码 / 7 播放 / 2 停止；事件实例 peak alive=2、rendered=2；Dance ghost 持续有绘制 |
| 原版图标 UI | 十 Forms 徽记与头像均加载；真实切到 Water 后头像/高亮同步；header 仅 1 张头像图、无徽记叠层 |
| **v0.2.1 下载器真实安装流程** | npm-packed `.tgz` 内实际下载器代码：curl 下载三卷 → 逐卷 SHA-256 → 合并并校验完整 ZIP → Windows `tar.exe` 解压 → **2,193 文件 / 3,935,954,089 bytes** → 写入完成标记 → 二次激活直接复用；回环镜像整链 **PASS** |
| **安装器解压产物复测** | 解压出的运行时上 `--selftest-event-instances` **9/9**；真实 Electron overlay 图标/头像回归通过；native exe SHA-256 与发布一致 |
| 本次安装的 native 运行时 | 1,196,544 bytes，SHA-256 `bbd615ceb3b5fed36b731974c3fedcd2b8caa724ac45e2212eca43fabf950207` |

完整安装器 QA 见 Release 的 [FINAL-QA-v0.2.1.json](https://github.com/m3evolva/dsh-elementalist-lux/releases/download/v0.2.1/FINAL-QA-v0.2.1.json)。

## 运行要求与使用

- Windows 11 x64；原生角色窗口使用 D3D12，DXR 需兼容 GPU/驱动。
- v0.2.1 下载器运行在 DeepSeek Harness 中；它首次下载完整运行时，需要能访问 GitHub Releases 的网络、Windows 自带 `curl.exe`/`tar.exe` 和足够磁盘空间。若仓库设为私有，公开免认证下载将不可用。
- 右键透明交互面板：**Forms（形态）** 切换十形态并使用原版元素徽记；**Actions** 触发原生动作与皮肤法术；**Voice** 管理本地语音；**Desk** 管理注视、音乐自动舞动、原版图音效、自主移动与窗口。面板左上角只显示当前形态圆形头像，不叠元素徽记。
- 图音效默认开，可随时在 Desk 关闭并持久化。

## 隐私、来源与限制

- 屏幕理解按需在本机处理，不上传截图；本地语音/人格模型可离线；不包含 API Key 或个人 profile。
- 原版图音效与 HUD 头像/徽记来自授权客户端素材；本地提取/转换工具及来源见 [NOTICE.md](NOTICE.md)。公开 Git 源码树不托管这些原版媒体，v0.2.1 Release 的完整运行时按既有非官方爱好者构建的权利边界分发。
- 仍不宣称严格完整客户端机制全等：泛型 Selector/Sequencer/Parametric 图解释器、正常步态 Run_Variation、原版 TURN 精度、Idle_In 产品例外、viewer 全 clip 补齐与 R36 有意近似仍列在 [native/SKIN07-CLIENT-GAPS.md](native/SKIN07-CLIENT-GAPS.md)。产品目标形态转场仍用 destination-rig 入场 clip。
- 离线单帧 capture 为稳定截图仍使用 stateless 取样；实际桌面窗口走 R46 实例状态机。

<div align="center">
  <h3>✨ Elementalist Lux DSH v0.2.1 · Production R47 ✨</h3>
  <p><sub>Unofficial private fan build. Application 1.2.2 · Production R47 · v0.2.1 DSH installer + full runtime release · No endorsement or public redistribution rights for third-party assets claimed.</sub></p>
</div>
