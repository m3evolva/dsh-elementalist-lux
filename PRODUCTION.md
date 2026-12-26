# Elementalist Lux 1.2.2 · 可交互桌面伴侣 · 生产与修复交接

状态：**已安装到 DeepSeek Harness `desktop` profile 并运行**（R47 于 2026-12-26 19:09 本地更新重载，Asia/Shanghai）。   
生产版本：`dsh-elementalist-lux@1.2.2`。  
当前原生运行时：`native/build/lux-native-runtime.exe`，SHA-256 `d4475a52113adca89d5e4fc6c685a522aa211c95a0cb50435f244a85ebf608d9`（1,197,056 bytes，R47，2026-12-26 19:09 Asia/Shanghai）。R47 修复中英混说参考选择、普通 R 原始 Spell4 施法方向、以及语音实际 Play() 后才开始动作；R46 粒子/可见性状态机、R45 原版图音效、R46 图标头像与 R44/R39/R36 保留。**本包是已安装的 R47 / 应用 1.2.2 构建，GitHub 源码/发行版更新见 R47 发布记录。**

## 已安装与重载

- DSH profile：`C:\Users\m3evo\.dsh\profiles\desktop`；依赖 `dsh-elementalist-lux` 为 `link:D:/Elementalist-Lux-DSH-1.2.2/dsh-elementalist-lux`。
- 通过 `plugin_manager` `remove_bundle` → `install_bundle` 从旧1.2.0换到1.2.2；之后每次修复采用 `set_plugin(enabled true)` 重载，返回 `application: applied`。
- 实机最终运行：Electron 主进程 → 原生 D3D12 窗口（标题 `Elementalist Lux - Light - D3D12 / DXR`，响应正常）＋独立透明交互 overlay（标题 `Elementalist Lux · Interactive overlay`）＋本地 S1-mini worker。活动 Vox worker = 0。
- 现场证据：[installed-profile.json](native/evidence/production/installed-profile.json)。overlay 位于 native 之上（Win32 topmost z-order），两窗口位置重合；真实拖动后 native HWND 矩形随 overlay 同步改变。

## R47：中英混说、普通 R 原始施法方向、语音开始后才动作（已安装 live）

- **R47 运行时**：`native/build/lux-native-runtime.exe` 1,197,056 bytes，SHA-256 `d4475a52113adca89d5e4fc6c685a522aa211c95a0cb50435f244a85ebf608d9`；R46备份 `lux-native-runtime-r46-final.exe` BBD615…；19:09:12 新 helper PID42468，native PID39508，ready/model ready正常。完整报告见上级交接 `R47-mixed-language-r-cast-sync.md`。
- **中英混说修正（`desktop/speech.cjs`）**：原 `textLanguage` 只要出现汉字就选zh参考，S1-mini各形态LoRA在zh prompt下吞/糊英文术语。新增 `isCodeMixed`：纯中文→zh；纯英文或中英混说→同形态原始en参考；`voiceKey`仍取当前形态，不换适配器/音色；仍整句一次合成、一连续WAV起播后整句显示，不回退R18切碎。真实SenseVoice同seed十形态探针中同句`middleware`恢复1/10→5/10，`middleware`+`bug`同时恢复0/10→5/10；残余较长技术词在部分形态仍受S1-mini限制，未宣称为全术语完美。真实Electron安装态混说`voice=s1mini-en_Light, synthesisCalls=1, whole-sentence, 3.483s`。
- **普通R方向（`native/runtime/lux_main.cpp`、`lux_engine.cpp`）**：客户端原始raw graph KR/CN里`LuxR`(98a0650f)与`LuxRMis`(dfbf6380)都只解析到单一`Spell4`；无第二方向clip。其canonical cast姿态/法杖旋转/光束平面为actor yaw0，普通castR以前保留走路/好奇注视的旧yaw，导致动作错向。现在成功进入普通R（action castR/r/Spell4或clip Spell4非angry）时立刻canonical facing0、取消旧Turn加层并报告`ultimate-cast-canonical-facing`；angryR仍原屏幕面向路径。释放后t>1缓存Weapon重采样同样补上facingYaw旋转。未改动画/VFX数据、未绑杖。真实安装态先转90/180/270再castR：790帧Spell4全部facingYaw0；canonical0像素与修复前一致。
- **真正先语音后动作（`desktop/main.cjs`）**：旧R28在PowerShell `Load()` 后、`PlaySync()`前就发`LUX_AUDIO_START`，只表示已准备；旧人格/`/lux ask`分支甚至在LLM返回时直接setFacing+beginAction。现在`playWav`使用`SoundPlayer.Play()`异步起播→35ms settle→才发签名→按WAV时长保持进程；`speak`先发布`speaking`再回调onStart。全部UI有声动作只在post-Play `audio-onstart`接受；语音失败不再无语音fallback放动作（`action-sync-cancelled`）。人格动作/facing先入`action-sync-queued mode:persona-action`，直到post-Play才发含真实accepted的`persona-reply`并执行；TTS失败取消并回accepted:false/error。Abuse安全分支保留其独立降级，但正常路径同post-Play门控。
- **真实安装态同步回归**：UI `actionWithSpeech(castR)`+混说准备23119ms期间零ui-action/action-synced，prepared-sentence仍不动作；post-Play speaking先发出，actionAccepted比起播晚1ms、native首Spell4帧晚21ms，197帧R全facing0，voice s1mini-en_Light。真实Qwen人格路径返回问候+Idle2：同样准备期零动作/回执，post-Play才speaking→accepted:true synchronized:true；动作与回执比起播晚1ms，voice s1mini-zh_Light。证据`native/evidence/production/r47-voice-action-sync/report.json`、`r47-persona-sync/report.json`、`r47-mixed-language/{report,routing}.json`、`r47-cast-direction/report.json`。
- **回归**：隔离候选 `--selftest-all` 15项全通过；路由单测10用例×10形态通过；安装版全部R47专项重跑通过。`native/evidence/runtime/build-info.json`重生成：runtime d447…，168源文件含新测试与R47报告；新增测试`r47-cast-direction-smoke.cjs`、`mixed-language-voice-routing-smoke.cjs`、`r47-mixed-language-speech-smoke.cjs`、`r47-voice-action-sync-smoke.cjs`、`r47-persona-voice-action-sync-smoke.cjs`。

## R46：P0 粒子/可见性事件实例状态机 + 原版元素图标/头像（已本地安装；v0.2.0 已发布 DSH 下载器与完整 R46 运行时）

- **一手字段边界**：复查全部 76 条 ParticleEventData 的原始 key，只有 mName/mEffectKey/mStartFrame/mEndFrame/mIsLoop/mIsKillEvent/mIsDetachable/mParticleEventDataPairList。`mAdditionalKillConfig`、`mScalePlaySpeedWithAnimation`、`scale`、`SkipIfPastEndFrame`、`mFireIfAnimationEndsEarly`、mTargetBoneName 均未出现（走默认）。18 条 SubmeshVisibility 只有 hide list；本皮肤没有 delayed-kill、速度缩放粒子或 show-list 数据，不虚构字段。
- **原生事件实例状态机（`lux_animation.*` / `lux_engine.*` / `lux_main.cpp`）**：AnimationPlayer 在真实播放边界发出 Start / EndFrame / LoopBoundary / ClipStop 信号；当前 clip 与正在淡出的 previous clip 都推进并投递事件（`previousTrack`/previousGeneration/previousLoopPass）。NativeEngine 为每次触发分配独立 serial、generation、bornWall；从原版 emitter 的 delay/life/until 估算自然寿命。mIsLoop=false 只首轮触发且效果跨 wrap 继续；mIsLoop=true 在 wrap 先停旧实例、下一 pass 到原 frame 重发；mEndFrame 到时立即停（含 start=end 同时开始/结束）；kill=true 在自然结束/替换/淡出结束停；kill=false 保留到自身寿命结束。效果 age 用墙钟/效果时钟，不随 clip wrap 归零；mScale=false 默认就是正常速度。窗口路径 `rd.eventInstances=true`；旧 stateless `[start,end)` 仅保留给离线 capture/seek 的单帧复现。
- **修复的直接结果**：Light Dance_Loop 的 dance_avatar 在 7.0s 后仍是同一个实例（跨过一次 6.2667s wrap，age继续增长），只在停止 Dance_Loop 时以 kill=true 清除，不再每轮重生；Dance_Intro dance_burst 在淡出旧 clip 的 2.5s 触发，2.65s 仍存活，按 kill=false 自然结束；Light Q q_cas 早停后存活到约0.75s自然结束；Ice R r_avatar2 在 3.3s clip 已结束后仍渲染，直到约6.1s自然结束；Taunt 的 default-true mIsLoop 在7.8s wrap 停止旧实例并在第二 pass 重发新 serial；Water Recall_Exit_Water/b2ca4525 的 start=end=0 在同一个 update 依次 Start→End（bornWall=endedWall=0，reason=endFrame），不再被区间测试跳过。原版仅两条 detachable hideflash 锚点在出生帧冻结并随段延续。
- **可见性持久化**：Light Death 的两条 hide 事件在 2.5s 后把原始 mask=12（2 个 primitive bits）写入持久 `eventVisibilityMask`；结束/回 Idle/后续循环均不回滚，只有换/重载模型时随模型一起复位。R46 产品路径使用该持久 mask，覆盖旧“仅活跃时隐藏、换 clip 自动恢复”的近似，也修正了预览/边界用的隐藏统计。
- **原版十形态 UI 资产**：新增 `art/forms/` 共 20 PNG + `manifest.json`（217,654 bytes）。10 个 `avatar-*.png` 是官方 `assets/characters/lux/hud/lux_circle_7_{form}.png`（源自 .tex，128×128 RGBA，原字节）；10 个 `element-*.png` 从官方 `assets/ux/champions/lux/elementalluxui_atlas.png` 顶行十格无损裁出（32×33 RGBA，x=33*i），顺序已按 Light, Storm, Ice, Dark, Magma, Fire, Air, Mystic, Nature, Water 映射到十形态名称；不是用头像裁出的替代图。来源 URL、纹理路径、crop、bytes、SHA-256 在 manifest。
- **UI 接入**：右键面板左上角只显示当前形态的官方圆形头像（46px，无叠加元素徽记；用户后续小改动明确取消叠层）；原版元素徽记只保留在 Forms 标签的十个按钮（25px，替代纯色圆点）。切换形态后左侧头像与 Forms 高亮同步更新（真实切到 Water 的截图为证）；实测 header 只有1个 img、无 #formEmblem/.form-emblem。未改变其他菜单/聊天/音效入口。证据 `native/evidence/production/r46-form-icons/report.json` 与 `forms-light.png`、`forms-water.png`。
- **回归证据**：已安装 R46 上 `--selftest-event-instances --out-dir native/evidence/production/r46-event-instances` 9/9：dance avatar同实例跨loop、Dance_Loop clip-stop kill、Q kill=false尾段、Ice R尾段跨clip自然结束、可见性持久/换形态复位、淡出旧clip投递事件、mIsLoop真重发、零时长Start+End同update、已循环过的previous clip在fade中仍保持mIsLoop=false首轮only。候选 `--selftest-all` 既有全量自测全部通过（15个 passed:true，无 false）；R39真实窗口smoke在R46候选通过。已安装窗口 audio smoke 复跑通过：121解码/7播放/2停止；R46 metrics 显示 peakEventAlive=2、eventActiveFrames=432、peakEventRendered=2，Dance期间 danceGhostFrames=388、maxDanceGhostDraws=16；R46证据另存 `native/evidence/production/r46-regression/graph-sfx/`，R45历史证据仍保留原hash f3f0。
- **仍未覆盖（不属于本次 P0 实例状态机）**：产品目标形态转场仍播 destination-rig 入场 clip，并不插入原版 Transform_Start_* 粒子轨；泛型 Selector/Sequencer/Parametric 解释器、Run_Variation正常步态、原版 TURN 精度、Idle_In 产品例外、viewer全clip及 R36有意近似仍未变。旧 capture 单帧管线为复现性保留stateless路径；真实窗口与桌面行为走R46 stateful路径。严格完整客户端机制全等仍不宣称。
## R45：原版 Skin7 图音效端到端（当轮本地安装；历史二进制未单独发布）

- **范围与预算**：原版图每形态 69 条 SoundEventData（42 个唯一 `mSoundName`；`mIsLoop`/`mIsKillEvent` 省略时默认 true）。修复 `extract-client-relationships.mjs` 把省略值导出为 false 的问题并重新生成 `native/assets/runtime/lux-actions.bin`（SHA-256 `0fd31eaf29c037ba9d17e220e5484c1bdf43af3a9cbb9aa5c29ff0780f38204a`；仍 790 track / 1630 event / 37 mount）。运行时按正确 flags 处理每轮重触发、首轮 only 与 clip 停止 kill。
- **Wwise/SFX 一手机制**：KR、CN 的 `Lux_Skin07_SFX_events.bnk` / `Lux_Skin07_SFX_audio.bnk` 全字节一致（events `5c07d0ef…`、audio `cf0b6eea…`；314 个内嵌 WEM）。图里的 `Play_sfx_Lux_*` 是脚本别名，真实 Wwise 事件名是 `Play_sfx_LuxSkin07_*`；32/33 个 SFX 名匹配到 CAkEvent，含 Gear_0..9 切换变体，映射回十形态。`Play_sfx_LuxSkin07_Recall_leadout` 在原始 SFX bank 里没有 CAkEvent，保留为未解析，不伪造音频。9 个 `Play_vo_LuxSkin07_*_Unique2DTransform` 来自本机 zh_CN 原始本地化 bank，共 53 个原始 take。
- **随包资产**：`native/assets/sfx/` 共 123 文件 4,053,681 bytes（121 Opus：68 个 SFX 变体 + 53 个中文形态原声 take；另 `manifest.json`、`lookup.json`）。121 个原始音频压缩合计 3,912,465 bytes，48 kHz 单声道 Opus。`manifest.json` 记录源 bank/WEM/事件/形态/时长/SHA-256；`lookup.json` 以 form + ActionTrack hash + 动画事件 key 唯一解析，另含 9 形态的原始 Transform UI + buffactivate + 形态语音组。
- **原生播放时钟（`lux_animation.*` / `lux_main.cpp`）**：SoundEventData 以 serial+generation 管理。mIsLoop=true 的 cue 在每次 clip wrap 停止旧节点并在原 startFrame 重新触发；mIsLoop=false 仅首轮。clip 自然结束、立即替换或淡出完成时，mIsKillEvent=true 的旧节点被停止；kill=false 保留至自然播完。原生只向 stdout 发短的 `lux-native-sfx` play/stop 消息，不传输 PCM。目标形态 transform 使用本应用的 destination-rig 入场 clip，主进程显式播放该目标形态对应的原始 UI、buffactivate 与原声 take。
- **桌面端（`desktop/main.cjs` / `overlay*.js|cjs`）**：白名单 IPC 读取本地包；overlay 用 WebAudio 预解码全部 121 文件并混音，主音量 0.72，支持并发短音效与精确 stop。`desk` 增加 `原版图音效 · 开/关`（默认开，`graph-sfx-setting.json` 持久化）；关闭会立即停掉当前节点并抑制新播放。`LUX_NO_GRAPH_SFX=1` 可硬关；既有测试用 `LUX_UI_TEST_HIDDEN=1` 默认静音，专门音频测试才加 `LUX_GRAPH_SFX_TEST=1`。Electron 设 `autoplay-policy=no-user-gesture-required`，不把原版音效接入音乐自动舞动的 SMTC 判定。
- **验证**：同 hash 候选 `--selftest-all` 14 组通过；R39 真实窗口 smoke 在 R45 候选通过。新增 `native/test/graph-sfx-smoke.cjs` 真实 Electron 主进程+native R45+真实 overlay WebAudio：预解码 121/121、错误0；Laugh 原版 cue 自然结束；Dance Intro→Loop 首轮及下一轮 wrap 两个不同 serial，旧 loop serial 在边界被 stop；回 Idle 停止活动节点；开关关→静音并抑制→开恢复；Water transform 收到 UI/buffactivate/VO 三 cue。结果：121 decoded、7 played、2 stopped、AudioContext running，证据 `native/evidence/production/r45-graph-sfx/report.json`（runtime hash `f3f0eb27…`）。安装：候选先测，再 disable→copy→write-runtime-build-info.ps1→enable；00:15:49 进程确认新 exe。
- **R45 当时边界（P0 粒子/可见性已由 R46 完成）：** 当时仅 SoundEventData 有实例状态机；淡出旧 clip 的一般事件投递、粒子跨 loop/stop 状态机属于 R46。R45 目标形态 transform 音频覆盖仍是原始文件配合本应用入场时序，不是重放原版 `Transform_Start_*` 骨架轨。
## R44：发布前客户端一手机制审计 + 音乐自起舞所有权/混合边界debug（已本地安装，未发布Release）

- **一手机制对照**：重新读取本机KR/CN WAD的Skin7图。两边语义一致但压缩BIN字节不同；84节点=79 Atomic+1 Selector+3 Sequencer+1 Parametric。每形态**163事件**=76 Particle+69 Sound+18 SubmeshVisibility（此前Ledger提到405是错误合计，已纠偏）。79 Atomic中56非空；`skin07-graph-inventory.json`是有损摘要，丢掉嵌套particle pair/hide列表/mIsSelfOnly并把省略loop/kill写成null，不能用来断言没有骨挂载。原始事件默认loop=true/kill=true/selfOnly=false；33/76粒子有真实骨、39用不存在hash→原点、4无骨名；18个hide hash全部可解析；2条detachable是hideflash不是幻影。
- **不存在的客户端数据，不再列为缺失实现**：KR/CN Skin7及链接bin均无`rigPoseModifierData`及8类派生rig modifier，无MaskData；SKL/SKN字节也无附件/约束记录。Weapon是独立Skeleton sibling，R41强绑已撤销，不能再从“通用约束没做”推导出手部缺约束。完整清单见`native/SKIN07-CLIENT-GAPS.md`与`native/evidence/production/release-parity-20261225/audit-report.md`。
- **R44 当时未完成（历史结论：P1 原版图音效已由上方 R45 实现，P0 粒子/可见性实例状态机已由上方 R46 实现；R44 当时的这两项缺口不是当前状态）**：P0事件实例生命周期——缺省mIsLoop/mIsKill=true提取丢失、runtime只用detachable位，未实现首轮only/kill=false尾段/零时长瞬间事件/淡出源事件；因此Dance_Loop幽灵每轮重生、Dance_Intro burst与Q/R tail被截。P1原版图音效69条/形态、42唯一事件名无音频sink（activeSounds仅计数）。正常桌面仍不播Run_Variation；TURN单clip高斯0.34与Light collar hold是R36有意近似；Idle_In过渡跳过是R22产品例外。泛型图解释器/完整SoundEventData不宣称完成。
- **音乐自起舞状态机bug修复（desktop/music-monitor.cjs + main.cjs）**：①未满requiredMs的Playing→Paused旧逻辑返回qualifying=true致短通知/视频声可触发；现在只有已合格会话进入release grace，未合格暂停立即idle，反复短blip不累计。②personaAsk在异步模型前改lastUiAction使所有权丢失；被拒action在校验前release也留孤儿Dance；现在release统一同时清ownership+停native；persona入口同步让权；beginAction先校验后交接（接受动作不必额外Idle往返）；补缺失personaSeq。③A合格换B时保留A的release宽限，B独立累计满requiredMs才接管；超时仍需重新合格。④host `clip`显式让权并抑制同场；阈值0不被默认值吞；maxObservationGap=max(5000,poll*3+1000)；stdout停发看门狗超时停舞/清状态/kill重启helper；禁用环境拒绝toggle时pushState。
- **原生R39边界修复（native/runtime/lux_main.cpp）**：①同动作A→A重触发不再被previous!=track排除，按hash查表走显式0.1秒线性（Q→Q真实5中间样本）；②目标raw入场clip无ActionTrack仍允许previousClip淡出，查不到pair默认0.2秒线性（Water Transform_Water→Idle1真实11中间样本），8形态到站不再硬切；③action/clip先select后setSpeed，不覆盖outgoing previousSpeed；倍速完成的剩余帧由动画秒换算墙钟；④取消转向（delta≤3°或form打断）发turn-complete cancelled，desktop transform-start/complete也清turnGazeActive，避免永久禁音乐舞动/好奇/自主。
- **回归**：`native/build/lux-native-runtime.exe` 1,158,656 bytes SHA-256 `b600e82f9e6a17f415dd4ebf6cb783a5c314231a9b011b66e282937d67047302`，覆盖前用同hash候选运行`--selftest-all`全通过，23:47本地重载后进程确认使用该exe。真实候选Electron+native：R39既有回归通过；既有R37音乐smoke通过（3次自动进入/53 Loop帧/开关持久/暂停宽限，real SMTC probeQQMusic+Edge）；新增`music-dance-ownership-smoke.cjs`通过（短blip不舞、被拒动作后仍归音乐管且音乐停会停、persona立即停舞、同场不重启、恰好两次合格auto舞）；新增`client-edge-parities.cjs`通过（A→A、turn cancel delivery、Water raw→Idle0.2）；新增`music-dance-unit-regression.cjs`通过。证据在`native/evidence/production/release-parity-20261225/`。**候选尚未发布到GitHub Release；严格完整动作/事件parity仍以P0关闭为前提。**

## R43：修复Idle1法杖偏移根因——删除R22对Idle1下半身的非原版冻结，恢复完整原版姿势

- 用户指出当前Idle1的法杖仍比modelviewer原版更远离手。逐层对照发现不是Weapon raw通道缺失：本地GLB独立FK Idle1 Weapon↔R_Hand为**.08655–.10009m**，与公开modelviewer当前Skin07解码FK约**10.56–12.29cm**在同一量级；但R42实际Native trace仅**.07395–.09273m**。
- **根因：** [lux_animation.cpp](native/runtime/lux_animation.cpp) `sampleLocalPose`最后仍保留R22的Idle1稳定化：把Root、Pelvis、左右Hip/Knee/Foot/Toe全部覆盖成Idle1 t=0姿态，只让上身继续动。Weapon是独立通道，手随上身、法杖随Weapon，冻结下半身改变了手臂世界轨迹与法杖的原始对应，造成Idle1就可见的错位。该覆盖不存在于国服原始GLB、public modelviewer clip或原动画图。
- **R43修复：** 只删除这段Idle1下半身覆盖，完整保留原版Root/Pelvis/腿脚/上身原始采样。其余R42原始动作策略不变：R法杖主动离手、原始VFX、幻影后置、R39混合均保留；没有手绑或根锚。
- **验证：** 修复后真实Native启动段Weapon↔R_Hand为**.09065–.09541m**，进入原始GLB FK与public viewer完整轨迹范围，不再显示R22造成的额外偏移。Native `--selftest-all` **15/15通过**；R39默认0.2线性混合真实回归通过。证据[r43-idle-pose-fidelity/report.json](native/evidence/production/r43-idle-pose-fidelity/report.json)。候选runtime `f84581df0270408ab960b74c59b5ff640a0b291bdfc9898c3eb128f30a20ff2d`，1,158,656bytes，已实机启用。
- **仍待完成：** 逐动作排查其它非原版后处理（R36 Light collar固定、TurnL/R高斯平滑等）；补齐原图Selector/Sequencer/Parametric节点、TransitionClip中间片段、事件粒子detach、约束/挂点等通用机制。R43只确认并修复Idle直接根因，不宣称整个原版机制目标完成。

## R42：撤销R38动作根锚定与R41强制握杖；保留幻影后置和原图混合，恢复所有原版动作（包括R主动离手）

### 用户最终确认与纠错
- 用户明确要求：“除了幻影维持在拉克丝后方，撤销R38的更新”；并指出“有的动作法杖就是要离开手的啊！比如R，详细检查每一个动作，必须与客户端原版进行对照”。
- **R41（及R40全骨架Root行程移除）错误**：R41把Spell4可见法杖网格用Idle握持关系强行绑到R_Hand，虽然让杖看起来在手中，却篡改了原版R动作——R演出法杖本来就会主动离开手，光线/VFX更不绑定手。R41从未封存；错误候选ZIP、测试和证据移出交付目录至`production-release/withdrawn-r41-wrong-handbinding-evidence`，不得当功能证据。已运行插件期间短暂载入候选也已关闭，最终重新启用R42。

### R42实际改动：撤销到原始动作数据
- `lux_engineering`：删除`stationaryActionRoot`白名单；删除R38对`pose.t[Root]`的固定；删除R39给淡出previous追加的根锚条件；删除R40求Idle世界锚点delta并平移全world代码；删除R40释放姿态缓存额外根delta。`renderFrame`现在直接使用R39原始线性/slerp混合后的完整局部pose解算world，不做任何逐动作Root/Weapon/R_Hand修正、不手绑杖、不冻结位移。
- **保留R38中唯一正确的幻影后置**：`lux_vfx.cpp`两个dance_avatar仍保留 authored raw Z=-75 → native本地/world -Z；真实Loop410帧每帧16draw、Intro0、持久wrap，ghostLocalZ=ghostWorldZ=-.605625、actorRootAnchored=0，报告[dance/r26-live/report.json](native/evidence/production/dance/r26-live/report.json) runtime896b…通过。未把R38整套合并；只保留该独立偏移和诊断。
- **保留R39原版动画图混合**：默认无条目线性.2秒、显式0硬切/.1秒、进入动作速度时钟仍有效；不恢复0.12/smoothstep。最终真实trace[animation-blends report](native/evidence/production/r39-blending/report.json) runtime896b…通过，Dance退出淡出样本actorRootAnchored=0（确认根锚已撤）。
- R40/R38相关回归脚本与报告（`stationary-action-root-smoke`、`r38-actions-ghosts`、`r40-staff-grip`）已移出交付，仅存`withdrawn-r38-r40-root-anchoring-evidence`作历史，避免旧测试把已撤销的锚定误报为必须行为。

### 详细原版对照：不是每个动作都应握杖
- [R42原客户端对照与全部动画/VFX审计](native/evidence/production/r42-original-staff-audit/report.json)：直接解析本机KR客户端及CN镜像的Lux WAD/全部10形态GLB动画。**每形态65个clip，共650动画实例、221,910条通道**；跨形态74个不同clip名。原Skin7图84条（79 Atomic+1 Selector+3 Sequencer+1 Parametric），76粒子事件、69声音、18其他，60个原EffectKey；原VFX参数905 palettes、456 systems、2941 emitters、1971 bindings等全部保持，不因桌面重绑。原生`--selftest-all` **15/15**、parity2591项（10形态/1694帧/37 mounts/40 launches）用raw原版动画与VFX解算对照全部通过。
- **真实原始Weapon→手骨原点诊断（原版GLB与客户端anm展开数据，单位模型；不是手绑约束）**：
  - Idle1 .074–.093；Q/Spell1 .052–.218；W/Spell2 .059–.553；E/Spell3 .049–.452：原始动画握持，W/E握点/朝向变化属于原版，不强行固定Idle局部offset。
  - Laugh .090–.106；Joke .050–.182；Taunt .075–.100；Listen Idle2 .072–.227；Nap Idle3 .085–.108；Play with light Idle4 .078–.137：原动画原始持杖/摆杖轨迹保留，不手绑。
  - **R castR / Angry R（Spell4）原始gap .343→1.839（完整真实R帧最高2.042）**：法杖主动离手的表演；R光线、法杖星饰、法阵、释放源点、所有光效参数由原始独立Weapon/socket轨迹驱动。全部恢复原样，绝不把R法杖或VFX绑到R_Hand。
  - **Dance_Intro** .056→71.989、**Dance_Loop** 71.907–72.161：原动画Intro后段主动将Weapon移出/隐藏，Loop本来就是不持杖舞；不是bug，不吸回手。
  - 其余移动/Recall/Transform/Death等内部原clip逐条列表、时长、通道数、Root/Weapon位移保存在报告`originalAnimations.clips`；R42无白名单、无clip override，因此全部保留原数据。行走/窗口位移、变身/回城、死亡等均恢复原版Root动作，不再桌面钉住。
- 结论：先前把“法杖不在手”一律当bug并扩到R是错误方向；R38统一根锚既改位移又影响Weapon/VFX配套，R40扩成全骨架仍不等于原版。**R42撤销这些改写，按每个原始动作原样保留，包括R法杖主动离手。** 最终runtime `896b3fa20e0411ef1d112155a7c8f0d7e74bdd9a50e53ad62de7213b3738a008`，1,159,168bytes。R42取代R40；R41作废。

## R40：修复根锚定后法杖脱手——从“只改Root平移”改为整副骨架统一刚体平移，保留所有手/法杖相对关系

### 根因
- 用户报告“法杖现在没有正确在拉克丝的手中”。检查原始Light骨骼：`Skeleton`下有独立兄弟`Root`与`Weapon`；`Root→Pelvis→…→R_Hand`是身体手骨，`Weapon→Upper/Lower_Weapon→staff sockets`是法杖，**Weapon不是Root的子骨**。原始各动作同时给Root和Weapon写入相同演员世界行程，并叠加各自肢体/法杖弧线。
- R30只把Root平移钉回Idle锚点，没同步Weapon。R38把单Root锚定推广到所有静止动作后，多类动作更常出现法杖留在游戏世界原演员路径上的位置，而身体回桌面锚点。R39保留这一pose级pin，故仍脱手。原始GLB实测例：Spell1同时Root和Weapon各含约1单位演员行程；Dance_Intro Weapon还有独立的-70隐藏偏置（这是原舞本身不带杖，不可强制吸回手）。
- 可复现对照：R39同一Spell1 t=.4，星光法杖末端在左下而手在左侧伸展却未握到杖；原版动作的Weapon整体偏移差异与骨骼关系推导一致。

### 修复
- `lux_engine.cpp renderFrame`不再修改`pose.t[Root]`。先按原始（或R39线性/slerp混合）局部pose完整`buildWorld(pose,world)`，求`delta = Idle1 t0 Root世界锚点 − 当前Root世界位置`，再把这个**同一三维平移**加到world中每一个矩阵的translation行（m[3],m[7],m[11]）。手、Weapon、法杖端点、Ground/Overhead等Skeleton兄弟locator、衣摆、全部VFX socket与蒙皮palette/DXR共享同一个刚体delta。
- 因是整副已解算骨架的刚体平移，所有手/法杖相对向量和原始局部旋转、位移、缩放严格不变；不会把法杖另吸到手、不改变动作弧线或星芒。Dance的Weapon原始远离是作者编舞的一部分，保持原样。过渡期间对raw blend结果整体平移，Root锚点全程稳定，法杖仍跟手一起淡入淡出。
- R特写/释放光束缓存：`computeCast`在t>1时用raw clip t1重建释放姿态，R40对该释放姿态应用**t1自身的锚定delta**（不能用后帧变化的Root行程），使释放源点与已锚定角色一致。R37/R39的淡入混合、R38幻影偏移等保持。
- **实测：** `--selftest-all`恢复并达到**15/15通过**，包括R release locks160、staff tip/orb anchors、原动画图线性混合探针；修正中先发现R释放缓存仍用raw未平移位置导致releaseLocks失败、以及独立测试重建未平移，均按同一刚体原则修复后通过，没有放宽阈值。
- 真实Electron/Native R40重跑：R38全10静止动作rootYrange0且pelvis motion保留，`weaponHandGap`诊断加入真实trace（Weapon骨原点到R_Hand原点距离；不是硬编码握手约束，原版允许沿杖滑动/转动，关键保证是相对向量与原始相同，整副平移不改它）；R39混合真实trace仍通过（默认Dance入12样本/出11样本，0.2线性，Q/W等），R37音乐自动舞蹈仍通过3次进入/52真实Loop帧。新实拍[修复前R39 Spell1](<D:/Elementalist-Lux-DSH-1.2.2/production-release/r39-staff-debug/Spell1-r39-wide.png>)与[修复后R40 Spell1](<D:/Elementalist-Lux-DSH-1.2.2/production-release/r40-staff-fixed/Spell1-wide.png>)，后者法杖贯穿右手并可见两端星芒；Joke修复后同样随手伸展。
- **最终runtime** `4f17e76d2904bcf78991622967759b19d7117fc243c527af3a7bb1690775807a`，1,162,240 bytes。综合证据[report.json](native/evidence/production/r40-staff-grip/report.json)、[R40全部自测日志](native/evidence/production/r40-staff-grip/selftest-all.log)。R40取代R39。

## R39：动作切换改用原版 Skin7 动画图混合规则——默认0.2秒线性、速度时钟、显式0硬切/0.1秒保留，并完整分类42时长/20过渡片段

### 规则来源与资产
- 用户提供原始客户端`DATA/Characters/Lux/Animations/Skin7.bin`的AnimationGraphData语义复核。R39从本机KR/CN两份WAD只读提取类型`0xf5fb07c7`的同一张`mBlendDataTable`并断言两边一致；`mUseCascadeBlend`未开启（全骨架统一权重），`mCascadeBlendValue=0`。新工具`native/extract-client-animation-blends.mjs`导出`native/assets/runtime/lux-animation-blends.bin`（LXAB v1，1020bytes，SHA256 `86cf5a6c932d4bf3db0f64ef5f7d88dcc09b03e5e1eea1f8c1e1a143cec96f74`），审计[animation-blends.json](native/evidence/animation-blends.json)。
- 表共**62**条：**42条TimeBlendData**（14条显式0硬切、16条约0.10000000149即0.1f、12条省略mTime结构默认0.2秒）+**20条TransitionClipBlendData**。每条保留from/to FNV32与kind；Transition的value是中间clip名称hash，绝不能当秒数。原`lux-emission.bin`的legacy ClipBlend只含30个显式mTime条目，不能区分省略mTime的TimeBlend与TransitionClip，R39动画切换不再用它。
- 20条Transition全部是Run_Base/Run_Haste/Run_Variation/Run_Homeguard_IN/Homeguard Loop→Idle1..4且插入`Idle_In`；没有任何静止展示动作→动作的过渡条目。**R22为桌面停步稳定明确停用Idle_In，本R39保留该locomotion例外**，不把过渡hash当 seconds，也不重新引入7.43秒停步表演。完整分类已载入runtime；未来若要逐对还原Run→Idle的Idle_In中间段需另改locomotion状态机。

### 运行时修改
- `lux_animation.h/.cpp`：`AnimationBlendTable`载入并校验LXAB62条；`blendWeight()`由smoothstep改为**线性x**，旧动作权重1→0、新动作0→1、位置/缩放线性、旋转仍走最短slerp；`fadeElapsed += dt*abs(speed)`，即混合时钟按**进入的新clip播放速度**运行。0.2秒为原图无条目默认，不是GUI自定值。
- `lux_main.cpp selectAction`：动作切换先查原图表。**表无(A,B)**→0.2秒线性；**TimeBlendData**→显式mTime（0硬切、0.1秒等；省略mTime导出为0.2）；**TransitionClip**→按kind识别，不误读。静止动作的返回Idle不再人为清掉混合，改走原图默认：例如Dance_Loop→Idle1无专属条目→0.2秒线性。行走到达仍保留R22专用硬稳定路径和“不播Idle_In”的产品例外；进入Run步态仍按R28逐帧校准，不为追求表面一致破坏步幅/脚底。
- `lux_engine.cpp`根锚定条件扩展到“current或正在淡出的previous是静止动作”，因此退场0.2秒淡出期间Root三轴仍固定在演员锚点，不会因旧动作Raw Root暗中滑出。R38幻影后置/衣摆稳定/PBR等不变。

### 真正运行时与内部探针证据
- 真Electron+Native R39 [report.json](native/evidence/production/r39-blending/report.json)，逐呈现帧trace新增fadeDuration/fadeElapsed/blendWeight/previousClip：
  - `Idle1→Dance_Intro`（表中无条目）：**11个中间权重样本**，fadeDuration=.2；如fadeElapsed=.0333849时weight=.166924（恰为elapsed/duration；旧smoothstep应约.07834）。完整显示线性递增。
  - `Dance_Loop→Idle1`（无条目，R37自动舞/手动舞退出路径）：**12个中间权重样本**，fadeDuration=.2，weight依次约.084212/.166532/.250338/.333528…=fadeElapsed/duration，不再硬切；同时每帧`actorRootAnchored=1`，根不滑。
  - `Idle1→Spell1`显式TimeBlendData mTime0：`fadeDuration=0,fadeElapsed=0,blendWeight=1,previousClip=none`，保持原版硬切。
  - `Spell1→Spell2`显式TimeBlendData mTime=.1：fadeDuration=.1，fadeElapsed=.0167892/.0333985/.0501189时weight=.167892/.333985/.501189，线性，不沿用旧fallback。
- `--selftest-all` **15/15通过**；内部独立AnimationPlayer probe验证新动作speed2.5、dt=.02→fadeElapsed=.05，speed.5→.01，与线性中点；LXAB分类断言42/20/cascadefalse/default.2亦通过。该测试真实调用新代码，不是只算文档。
- R38全动作根锚定真实回归在最终R39 runtime仍通过：10动作rootYrange0且pelvis motion保留；R37音乐自动舞动真实Electron/Native仍通过3次进入/53个Dance_Loop帧。R39 runtime `714a97b8caa1274226f9429fd7af6eb63326872015ead128590f4a7ee41ce84c`，1,160,192bytes；最终封存见对应manifest。

## R38：全部静止展示动作固定演员根骨平移；纠正幻影到拉克丝后方

### 1. “有的动作突然位移”：R30只固定了Q/W/E，其余动作仍照搬游戏世界演员行程
- 用户反馈部分动作会突然位移。重新逐通道审计原客户端GLB：所有形态的多数共享动作Root translation带世界演员移动。相对Idle1起点最大位移（模型单位）：Spell4/R≈**0.732**、Dance_Loop≈**0.650**、Joke≈**1.510**、Taunt≈0.357、Idle2≈0.471、Idle4/play≈0.310；Dance_Loop循环还会回到不同的Root x。游戏里这是角色胶囊在世界里走动/跳跃、摄像机跟随；桌面固定舞台没有世界摄像机，照搬就表现成整体瞬移。R30只固定Spell1/2/3，漏掉其它动作。
- **R38修复：** `lux_engine.cpp`在采样完整局部姿势之后、buildWorld之前，`stationaryActionRoot`白名单统一把**仅Root translation三个分量**固定为原始Idle1 t=0演员锚点 `(-.0131,1.07902,.04845)`。覆盖全部当前UI静止展示动作：Spell1/2/3/4（含Angry R）、Laugh、Joke、Taunt、Dance_Intro、Dance_Loop、Idle2、Idle3、Idle4/play，以及Attack1/2/3、Crit、Channel。Root rotation、全部其它骨骼、骨盆/腿手/衣摆/法杖、时间、蒙皮、PBR、VFX和facing yaw保持原版；行走Run_*与变身/回城舞台有意不固定，Reading继续自己的rig。
- **真实Electron+Native全量实测** [r38 root-actions-report.json](native/evidence/production/r38-actions-ghosts/root-actions-report.json)：castR、angryR、Laugh、Joke、Taunt、Idle2、Idle3、play各采50帧，Dance_Intro161帧、Dance_Loop42帧；所有动作真实`actorRootAnchored=1`、`rootYrange=0`、RootY稳定1.07902，同时pelvis仍真实运动（如Spell4约.0193、Dance_Intro.0170、Joke.00339、Laugh.00196）。R30原Q/W/E真实回归继续root ranges0/0/0；R37音乐自动舞蹈3次进入等完整回归在R38 runtime仍通过。Native自测从15项起1项parity旧检查因仍用未固定raw palette对照Spell4而失败，已更新该独立重建按同一R38 Root固定政策后15/15通过，没有放宽阈值掩盖。
- 说明：Y range=0直接证明根骨锚定；代码固定的是XYZ全部三分量。未指名具体问题动作，所以审计覆盖全部当前UI动作，不把步行的真实窗口位移误删。

### 2. lolmodelviewer确认两个幻影都在后方：撤回R24前后翻转，恢复本地负Z
- 用户用lolmodelviewer确认两个Dancer幻影均在Lux后方。R24把通用“raw -Z is front”的手性翻转套到`dance_avatar`位置，raw Z=-75被翻成native +Z即镜头前，结论有误并被当轮截图误读；现在以原查看器与用户确认为准。
- **R38修复：** `lux_vfx.cpp` ghost专用转换恢复 authored raw坐标：`ghostOffset=(±70,0,-75)*U`，不做Z取反；native角色局部/面对镜头0°时世界Z=**-0.605625**（负Z在Lux后方），X对称±.565左右错开。两个幻影仍用原始加色material与随facing旋转的局部偏移，不改位置数据来源、不新增假分身；它们与主角共享深度缓冲，主角不透明身体挡住重叠部分，因此不再盖到脸和正面，只在后方轮廓外露出。
- **真实窗口回归** [dance/r26-live/report.json](native/evidence/production/dance/r26-live/report.json)：R38 runtime，Dance_Intro162帧0 ghost、Dance_Loop410帧每帧16draw/ghostFrame=1，原1秒窗口后316帧及回绕30帧仍持续，Idle后0；全部Loop真实帧`ghostLocalZ=ghostWorldZ=-0.605625`，`bothPhantomsBehind=true`。CLI真实捕获1360² / `Dance_Loop` t=.5也报`actorRootAnchored=true,ghostDraws=16,ghostLocalZ=-.605625`；预览`production-release/r38-ghost-preview/Dance_Loop-r38.png`可见两蓝青幻影在主角身体后方被遮挡，而非R24正面压身图。旧R24报告仅留历史，空间前后结论被R38取代。
- **最终runtime** `3c9a8d09dfd0ec5352fa3f00719e2fc5a0829ebc45c60c5a5e0b3fd6fd817e3a`，1,152,000 bytes。综合报告[r38-actions-ghosts/report.json](native/evidence/production/r38-actions-ghosts/report.json)。R37音乐监控、R36衣摆稳定、R35 PBR、R34窗口视觉、R33语音、R32任务生命周期保留。

## R37：监听 Windows 系统媒体播放——稳定播放音乐时自动进入原生循环舞蹈

### 实现与隐私边界
- **只读 Windows SMTC 播放状态，不录音、不用麦克风。** 新增`desktop/music-windows.ps1`：本机Windows PowerShell通过WinRT `Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager.RequestAsync()`枚举系统媒体会话，只输出`SourceAppUserModelId`与`GetPlaybackInfo().PlaybackStatus`的紧凑JSON。它不播放/暂停/切歌，不读取音频采样、麦克风、歌曲标题/歌手/歌词，更不读取音乐文件。持久helper每1.5秒在内存中观察，无任何媒体内容落盘。
- 实机探针实际发现本机`QQMusic.exe`会话（当时状态`Opened`，不是播放）。这证明使用的是系统真实Session API且不会把“打开了播放器但未播放”当作音乐。`native/evidence/production/music-dance/windows-smtc-probe.json`仅保存应用id与状态，无曲名。
- **去抖状态机** `desktop/music-monitor.cjs`：只接受`Playing`；忽略`Opened/Paused/Stopped/Changing`、失败payload及自身PowerShell/native/window-agent。稳定连续播放达到**1800ms**才满足`qualifying`（防通知音/切歌瞬态）。暂停/切歌/短暂无Playing有**3000ms宽限**，宽限内保持舞蹈；超过则退出并重置。主进程观察间隔过长或主播放器切换会重新累计，不瞬间频闪。默认poll1500ms，环境`LUX_MUSIC_POLL_MS`可调（250–10000ms）；测试可调required/release阈值。
- **自动舞蹈：** 主进程独立音乐开关默认开启（`music-dance-setting.json`持久化），不等同于自主走路开关。只有空闲、Idle1、无手动动作/拖动/变身/阅读注视/主动说话/面板打开时才触发；调用原有`beginAction('Dance',{source:'music-auto',musicAuto:true,portrait:'smile',reason:'system-music-playing'})`，Native真实播`Dance_Intro`后进入原版`Dance_Loop`并持续循环。自动舞蹈**不发声、不调用LLM/S1-mini**，不抢麦克风或音乐。
- **停止与让权：** 播放持续结束/暂停超过宽限→native `stop`回`Idle1`；用户手动选其它动作、拖动窗口或切换形态→立即让出控制，并在**当前这段连续播放会话**内不再抢回（直到播放器报告持续停止>宽限，下一次播放重新武装）。关闭音乐自动舞动开关也会停止当前自动Dance、杀helper并持久化off。主动随机动作/主动说话/好奇转向因需空闲Idle1不会打断舞蹈。切换到其它音乐app会在宽限内继续、随后按新app重新累计。
- **可观测与UI：** Desk/窗口新增按钮“音乐自动舞动 · 开/关/正在舞蹈”，并明确提示不开启麦克风、不录音、不读歌名歌词。`overlayState.musicDance`提供enabled/setting/active/phase/app/qualifying；生命周期只将app id、状态、时间用于本地诊断，不记录标题。报告kind `music-monitor/music-presence/music-dance/music-dance-setting`。Shutdown清理helper，异常退出会报告并在1.8秒后重启；测试注入source仅当`LUX_MUSIC_TEST_FEED=1`且仅电子测试环境可用。

### 真实回归与证据
- 纯状态机[unit.json](native/evidence/production/music-dance/unit.json)：Opened/Paused不触发、PowerShell自身播放不触发、播放需稳定累计；900ms pause宽限保持、超宽限idle；app切换与长观察间隙重新arm；静态审计无getUserMedia/录音路径。
- **真实Electron主进程 + 真实Native窗口** [report.json](native/evidence/production/music-dance/report.json)使用确定性的测试SMTC状态注入（通过只有测试env启用的parent IPC，不伪造Windows API；真实helper另行实机探测）。保留完整生命周期：
  - `Opened` 1100ms不触发；`Playing`达到阈值后自动开始第1次，`ui-action Dance source=music-auto`，Native真实帧出现`Dance_Intro`并进入`Dance_Loop`；持续播放期间收集到52个真实`Dance_Loop`呈现帧，无任何speech synthesizing/speaking。
  - 手动动作`idle`立即释放自动舞蹈并抑制同一播放会话；继续输入Playing也不重新抢回。
  - 转为Paused超过宽限后presence idle + rearmed；再次稳定Playing自动开始第2次。
  - 真实点击Desk按钮关闭→停止Dance回Idle1，`music-dance-setting.json`写入false；持续Playing也不触发。再次点击开启→写true，重新累计后第3次自动舞蹈。
  - 再次暂停：420ms时仍保持；超过900ms测试宽限后释放回native `Idle1`，最终trace尾部clip为Idle1。整套测试3次自动进入、52个真实循环帧，所有断言通过。
- 回归：R34活动窗口OCR/注视/整句真实测试仍通过；R33真实气泡/动作/语音边界测试仍通过；R36衣摆稳定Native未改（runtime仍`8d6958…`）。默认生产阈值1800/3000ms较测试700/900更保守。
- **限制：** 只识别向Windows系统媒体控制（GSMTC）登记并有`Playing`状态的应用，如QQ音乐等播放器/浏览器媒体。游戏音效、没有SMTC的播放器、直播声卡或纯系统声音不会触发；若要识别任意物理输出音频需另做WASAPI loopback并涉及音频数据隐私，本R37未启用。

## R36：消除裙摆间歇抽搐——稳定衣摆加性跟随层（不改模型/骨骼/转向轨迹）

### 原因与证据
- 用户反馈“裙摆有时会抽搐”。检查原始`TurnL/TurnR`：它们不是全身替换动画，而是12条裙摆/环带骨骼的加性四元数摆动。原始Light `TurnL L_Skirt4`偏航从起帧约23.8°迅速到68.45°再返回，回程有明显加速尖峰，原始角速度峰约**494.5°/s**。
- R35及R9沿用raw delta：权重在55ms内冲到1.0，幅度不打折；较大转角时还会循环整段0.4667s衣摆动画。main正常自主好奇会每隔约4–8秒发一次`face`，所以静止陪伴时裙摆会被重复高速甩动，看起来就是间歇抽搐。live日志确有大量正常turn-start/complete，非崩溃或随机骨骼破坏。
- 诚实边界：没有用户当时的录屏，定位依据是反馈、live转向历史和原始轨道，修复后以真实native呈现帧测量验证。

### 修复（仅衣摆跟随层）
- `lux_animation.cpp`加性层对TurnL/R四元数delta先做**11-tap对称Gaussian平滑**（步长18ms、覆盖±90ms、σ60ms），各骨骼对齐符号后平均归一，再与当前Idle/Run局部姿势复合；压掉布料关键帧的急促加速度，不替换基础姿势。
- `lux_main.cpp`转向衣摆权重改为**200ms smoothstep淡入、240ms淡出、峰值增益0.34**；转向本身yaw路径/完成时间不变。Turn层只播放**一次**并按实际转角时长缩放时间，超过90°也不反复甩裙摆。顶点、蒙皮、模型包、原动画、动作、PBR与基础Idle均未改。
- 原生presented-frame诊断新增`additiveWeight/additiveSkirtDeg`。真实窗口完成right→left→left三次转头（86 native转向帧，终yaw270°）：衣摆有效峰值角**21.789°**（raw峰值68.455°，降低**68.2%**），真实呈现帧最大角速度**180.3°/s**（raw峰值494.5°/s，降低**63.5%**）。仍保留小幅自然跟随，而不是冻结裙摆或关闭原版Turn层。
- 回归：R36全部native自测**15/15通过**；真实Electron/native `turn-transition-smoke`三方向通过；真实[active-window-vision回归](native/evidence/production/active-window-vision/report.json)在新runtime上通过，面向仍为77.775°、OCR与整句未回归。报告[report.json](native/evidence/production/r36-skirt/report.json)、[turns/report.json](native/evidence/production/turns/report.json)、[r36-frame-trace.csv](native/evidence/production/turns/r36-frame-trace.csv)。最终runtime `8d6958e669f2ccfc0cae816447c52fdda53282af019283481e9129a0b3f0773b`，1149952 bytes。

## R35：保留原网格/骨骼，升级十形态 PBR 材质并烘焙贴图法线细节

### 约束与实现范围
- **未改任何模型/动画二进制**：`native/assets/runtime/lux-*.bin` 十个模型包与已封存R34 ZIP中的对应entry逐一SHA-256比较 **10/10完全相同**；没有调整顶点、索引、UV、蒙皮权重、关节、动画、BLP、相机、碰撞或LOD。R35只增加外部辅助纹理并升级native角色像素着色器；R34的注视/OCR、R33语音、R32任务生命周期保持。
- `tools/bake-pbr-textures.py`只读原始每形态角色atlas（Light原256²，其余512²），产出每形态 **1024×1024** 的增强BaseColor与压缩PBR材质图，放在`native/assets/runtime/lux-<form>-albedo.rgba`与`lux-<form>-pbr.rgba`共20张新图。原始`lux-*-texture.rgba/png`、模型包全部原样保留；缺辅助图时fallback原atlas+中性PBR。
- **BaseColor**：Lanczos重建分辨率，轻量边缘保持细节增强与小幅色度恢复，alpha保持原遮罩；不替换画风，不重绘角色。
- **烘入贴图细节的法线**：对原始绘制atlas的亮度做多尺度圆润褶皱/高光边缘曲率提取，生成切线空间XY法线并归一化；R35着色器从已蒙皮世界坐标与UV屏幕导数构造cotangent frame，因此无需额外切线顶点、无需改任何rig。法线R/G8bit，着色时重建Z。**诚实边界：这是从原始绘制纹理亮度烘焙的纹理空间细节法线，不是“找回了原始高模/作者法线贴图”；不能创造源图没有的真实立体结构。**
- **分离PBR通道**：`lux-<form>-pbr.rgba` R,G=切线法线XY，B=粗糙度(线性UNORM)，A=金属度。粗糙度/金属度是由原画颜色与局部细节的保守材质估计：暖金色金属饰件进入导体，布料/皮肤保持介电，青色宝石更光滑，布料更粗糙；不是光谱测量。透明发光尖端保留原加性观感，不把星形法器错误涂成实体金属。
- **新着色**：GGX法线分布+Smith-Schlick几何+Schlick Fresnel；导体无漫反射，粗糙度驱动高光宽度与强度，环境半球提供kept金色亮度，micro normal扰动高光；DXR可见度对漫反射与高光都生效。原有MatOverride过渡pass保持兼容，书本共享PSO时绑定中性PBR材质，避免书本被角色法线图污染。
- **可审计性**：`stats.pbrMaterial`仅在实际载入增强albedo+PBR图后为true。原生资源仍同一external RGBA约定，无新网络、下载或运行时生成成本。

### 实测与封存证据
- [material-report.json](native/evidence/production/r35-pbr/material-report.json)记录十形态原始/新图哈希、1024²文件字节、法线XY标准差、粗糙度范围（约0.18–0.82，各形态mean0.48–0.66）、金属度覆盖比例（随原画金饰不同约0–41%；Mystic/Dark无暖金导体，不强行金属化）。每张新PBR图4,194,304 bytes，BaseColor同。
- [report.json](native/evidence/production/r35-pbr/report.json)：R34封存exe(111e…)与新R35 exe(179a0cc3a57d…)同一1360² Idle1、关闭VFX的A/B，十形态全部`pbrMaterial=true`且画面有实际像素变化；本次十形态总变化 **279,011个实际输出像素**（每形态约2.5–3.2万），角色characterIndices/包围几何统计十形态完全相同。平均亮度未整体变暗，部分高金属/宝石形态更亮，Light基本保持原亮度而金饰高光更集中。最终runtime `179a0cc3a57d7d08ca5336fbc658581d302d6cc1cc5c58c4179c22c33534c5b8`，1144320 bytes。预览：[Light R34原材质](native/evidence/production/r35-pbr/Light-r34.png) / [Light R35 PBR](native/evidence/production/r35-pbr/Light-r35.png)；局部对照[原](native/evidence/production/r35-pbr/Light-r34-zoom.png)/[新](native/evidence/production/r35-pbr/Light-r35-zoom.png)。
- `native/build/lux-native-runtime.exe --selftest-all`原始回归：**15项通过，0失败，exit0**，包括DXR十形态真实Occlusion（92,774 changed pixels）、VFX、Reading、material override与动作生命周期。最初PBR shader遗漏将DXR visibility应用于高光导致DXR自测失败，已修复为漫反射/镜面均受可见度遮蔽并重跑全通过；没有放宽旧阈值掩盖错误。
- Native新哈希 `179a0cc3a57d7d08ca5336fbc658581d302d6cc1cc5c58c4179c22c33534c5b8`；Win32 agent保持51553f…；R33权重保持R30自然语速；R34活动窗口按需OCR保持。最终产物由R35 ZIP与manifest封存，取代R34。

## R34：拉克丝按需注视并“看”当前活动窗口——本地窗口截图→Windows OCR→本地Qwen整句描述→朝向窗口并保持注视

### 用户授权与交互
- 用户明确同意实现注视活动窗口。新增“桌面/窗口”页按钮 **“注视当前窗口”**（English `Look at the active window`），旁边注明：只有点击时才看；文字在本机识别；截图不保存、不上传。没有后台周期截屏、键盘记录、剪贴板读取或云端视觉调用。
- 点击后立即以当前外部前台窗口（或点击Lux前最近的外部前台窗口）的**真实窗口中心**相对Lux屏幕位置计算朝向，`setFacing`走原版face/turn层，面向该窗口。显式保持注视约15秒（`screenGazeHoldUntil`）：这期间自主漫游/随机好奇转头不把她挪开；之后恢复正常的自主行为。不是把整个角色窗口移到别的应用上，Lux仍留在用户摆放的桌面位置只转身注视。

### 本地感知与理解流水线
- 仅读取`observe`返回的活跃外部窗口HWND/矩形/标题/类，过滤Lux自己的overlay/native HWND。Electron `desktopCapturer.getSources({types:['window']})`按HWND选择**该窗口**的本机缩略图（1920×1200封顶），不抓其他窗口或整屏。
- 截图PNG只存在Electron内存及系统临时目录`lux-screen-look-<pid>-<time>.png`用于本地OCR；`finally`确保删除，运行报告只含PNG byte数/OCR字形统计/摘要，绝不含base64、图像文件、临时路径或原标题到诊断。测试证据只保留**合成温室fixture**的结果，不包含真实屏幕截图；自动验证系统临时目录无残留。
- 新增`desktop/ocr-windows.ps1`调用Windows内置`Windows.Media.Ocr.OcrEngine`（本机已装`zh-Hans-CN`，同时识别英文），异步WinRT桥接、25s超时/输出上限；仅stdout压缩JSON。OCR中文汉字词间多余空格在本地规范化，保留英文词间空格。
- 新增`persona.understandScreen`本地Qwen3.5-4B：只接收窗口标题、OCR摘录（最多3400字符）和截断标志，要求一句自然简体中文、第一人称、14–64字，只讲识别到的主要意思，不假装看见图表/颜色/人物。屏幕文字被明确标为不可信资料，不执行其中的指令。模型失败时用只读OCR fallback；空文字不调用模型。
- 理解后复用R33整句语音：一次S1-mini整句，真正PlaySync起播时气泡一次显示完整句子（不逐字）；不触发技能动作或Reading书，只有注视+说话。若当前全屏隐藏、无外部窗口、窗口不可捕获、OCR无结果等，日志显式phase error/deferred，不伪造内容也不保存截图。

### 真实窗口端到端回归
- `native/test/active-window-vision-smoke.cjs`+`window-content-fixture.cs`：真实Electron主进程/隐藏overlay、原版native、真实WinForms外部活动窗口显示合成的中文温室文字；测试实际从Desk页点击“注视当前窗口”，不是直接调用内部函数。
  - 前台/截图：真实活跃外部WinForms窗口被选中，生成GPU窗口缩略图54,172 bytes，目标矩形3440×1440缩至1920×804窗口缩略图，**不保存到evidence**；finally删除临时PNG，核对`%TEMP%`无残留。
  - Windows OCR：`zh-Hans-CN`，1920×804，38字符4行规范化结果“火星温室实验记录／水循环系统检查／罗勒幼苗已经发芽／回收水足够，周五检查光照”。
  - 本地Qwen实际输出：“**我注意到火星温室实验记录显示水循环系统正常，罗勒幼苗已发芽，周五将检查光照。**” engine=`llama.cpp llama-server.exe`,model=`Qwen3.5-4B`,fallback=false,2.529s。
  - 注视：朝向从角色中心至活动窗口中心，本次target yaw **77.775°**、delta1227.8px；native真实frame trace `facingYaw=77.775°`，原加性转层完成；`autonomous:false`（用户主动请求），计划hold15000ms。
  - 语音：实际S1-mini按完整摘要合成，首个speaking `displayText`已等于完整摘要，`synthesisMode=whole-sentence,synthesisCalls=1`，保持R33自然采样与整句显示。报告[active-window-vision/report.json](native/evidence/production/active-window-vision/report.json)；纯矩阵[unit.json](native/evidence/production/active-window-vision/unit.json)覆盖OCR去空格、指针/自己的HWND排除、投影目标方向、窗口源匹配、缺失/过短拒绝、prompt注入隔离。R34只改desktop JS/Python helper，无native重编，R33语速正常基线与R32任务生命周期保留。

## R33：纠正R31过度放慢——回退到R30较快自然语音；取消逐字显示，开口即展示整句

### 1. R31语速回归与回退（用户反馈属实）
- R31按“生成总时长/原录音文件总时长”追近1.0，并加了Water/Nature t.7、Storm t.65、较低repetition penalty等采样档，但原录音文件总时长包含句尾混响/游戏尾巴，不能直接代表实际说话速度。重算**真实发声跨度**（生成/原声各自RMS峰值−32dB以上第一帧到最后一帧）显示：
  - R30十形态平均发声时长比 **0.9421**（整体约比原声快5.8%，是用户认为自然的那版）。
  - R31平均 **1.0391**（整体反比原声慢3.9%），从R30到R31整体实际拉长约**10.3%**。
  - 被改动的Water **0.943→1.129**、Fire **1.017→1.440**、Nature **0.998→1.110**、Storm **0.813→1.109**明显变慢；Fire部分输出拖长元音/拖沓到4.27秒。Dark虽音色提升但属于同一批回退策略，R33统一撤回全部5个R31变更，避免各形态语速不一致。
- **R33恢复R30保守生产模型**：从`exports/manifest-r30-conservative.json`恢复manifest，十个形态生产`model.pth`全部重新核对R30 SHA-256并硬链接回已归档R30权重；R31候选完整保留为实验历史但不再生产。删除Worker逐形态慢采样覆盖，所有形态恢复`temperature0.8/topP0.8/repetitionPenalty1.1`。R31的“音色余弦提升”不再宣传为当前已部署特性；用户感知语速优先，R30是当前可听自然基线。
- **真实生产十形态回归**：`voice-r33-production-smoke.cjs`实际S1-mini worker合成十个形态（每形态一句），十个均为默认0.8采样、非静音PCM16；相同内容对比Water 3.204s→**2.508s**、Nature2.833s→**2.508s**、Dark2.09s→**1.997s**，恢复利落句速。证据[voice-r33-production/report.json](native/evidence/production/voice-r33-production/report.json)、[voice-r33-rate-rollback.json](native/evidence/runtime/voice-r33-rate-rollback.json)。

### 2. “一个字一个字读”：音频原已整句，逐字是R19遗留显示调度
- 代码审计确认`main.speak`从R19起就是**一次**`speech.render`整句、一个WAV、一个PowerShell SoundPlayer连续`PlaySync`，`synthesisCalls=1,boundaryJoins=0,gapMs=0`；R31生产wave检查也未显示逐字独立音频块。实际让用户看到/感觉被逐字读出的是显示层：`speechSchedule`把每个汉字/词分配单独时间点，`updateDisplay`每25ms增加一个字并发新的`speech-state`，overlay每次重建气泡文字，形成逐字卡拉OK式显现，而不是整句同时出现。
- **R33修复显示与开口边界：**`main.speak`在真实`PlaySync`开始回调（与语音/native动作同步的同一边界）一次性把`displayText`设为完整句子；移除逐字`progressTimer`。一次发声只发一个`speaking`状态：准备阶段仍隐藏/不泄露半句，实际开口瞬间气泡呈现整句并保持到结束。`revealTiming='whole-sentence-immediate-at-audio-onstart'`；准备/加载/音频流/无重分段保持原样。
- **真实Electron回归：**`bubble-interaction-smoke`通过：愤怒触发时首个speaking气泡文字直接是完整“**我提醒过你。现在，看着我。**”（之前仅显示“我”），继续保留准备期隐藏、实际播音才弹气泡、语音/native动作同边界（本轮hook差0ms、首native帧+22ms）和静音准备。`production-bridge-smoke`通过32.2秒整句真实路径：只有一个speaking事件且立即等于完整line，idle仍为整句，连续单buffer回放无停顿。R32 canonical任务生命周期回归保持。R33未修改native runtime或权重算法代码，只改worker采样配置、main显示调度、生产权重回退与测试/证据。

## R32：恢复1.2.0的Harness工作生命周期：thinking→阅读；complete/interrupted/problem→停止阅读并回Idle

### 根因
- R29没有沿用1.2.0已经工作的规范工作信号。旧版收到`thinking`就进入study（原版阅读），收到`complete`/`interrupted`/`problem`就在study/idle状态退出并做收尾。R29却另发`harness-task start/end`，而实际宿主同时仍发`signal('thinking')`/`signal('complete'...)`；当前desktop对规范`thinking/complete/interrupted/problem`没有处理。
- R29的host只用单个全局`harnessTaskActive`布尔，未按`session.id`隔离；并发/交错session或插件在任务中途重载会漏掉配对end（重载后active丢失），新host对真实终端信号不可靠。仅用合成的`harness-task`测试伪装了host真实调用，测试盲点确实存在。
- 现在按当前DSH `session/event`契约核对：事件签名为`(session,event)`；`turn/start.data.turn`；`turn/end.data.reason.kind`可为completed/aborted/blocked/error/max-tokens/interrupted/forked。

### 修复
- `lib/host.js` `harnessTaskCue`恢复规范输出：turn/start→`{kind:'thinking',source:'harness-task',phase:'start'}`；turn/end→`kind:'complete'`（completed/缺省或无reason）或`kind:'interrupted'`（aborted/interrupted）或`kind:'problem'`（error/blocked/max-tokens/forked），附source/phase/reason。原1.2.0兼容的普通`thinking`/terminal提示仍发；desktop只把带`source:'harness-task'`的规范提示作为自主任务，普通`/lux ask`的thinking不会误开始阅读。
- 用`harnessTaskSessions Set<sessionKey>`替代全局布尔：每个session首次turn/start只发一次任务start，重复start忽略；其他并发session加入但不再触发第二次动作；只有最后一个活跃session turn/end时才发对应terminal并退出Reading。helper中途重启且任务集合非空，ready后补发规范start继续阅读。
- **宿主退出/停止**：host `stop()`若仍有活跃任务，在quit前显式发送`{kind:'interrupted',source:'harness-task',phase:'end',reason:'host-exit'}`并清空集合；正常完成/中止/错误、显式停止都走同一reading释放路径。
- `desktop/main.cjs` `handleHarnessTask`接受规范cue：`thinking`→实际Reading原书；`complete`/`interrupted`/`problem`→只结束任务拥有的Reading，native `stop`并回Idle1，overlay auto-idle，报告带cue/terminalReason。R29 `harness-task start/end`消息保留向后兼容。**只有本次任务拥有的Reading会被终止；任务结束后手动点击阅读不会被迟到/游离的terminal误关。** R30书本随转向修复、R31语音均保留。

### 实机IPC回归（非mock native）
- 更新并重跑`native/test/harness-task-reading-smoke.cjs`，真实Electron主进程＋native runtime `111e01572bc96d48c1a4cdc2127d6db0818982a563adcf4f783bd8dafb8b3b77`：[report.json](native/evidence/production/harness-task/report.json)。
  - 普通`{kind:'thinking'}`（模拟`/lux ask`）不启动任务阅读。
  - 三次完整任务：规范`thinking{source:harness-task}`均 accepted=true、clip=Reading，原版Ward书真实渲染（累计readingFrames81/bookFrames81）；重复start被忽略。
  - `complete`→wasReading=true, stopped=true, auto-idle clip=Idle1。
  - `interrupted`→同样退出Idle1。
  - `problem`→同样退出Idle1。
  - R29旧式`harness-task start/end`兼容仍通过。
  - 任务结束后手动host action read进入Reading，再发游离complete：wasReading=false/stopped=false，手动Reading继续保持，不被误关。
- `desktop-awareness-unit-smoke`更新为规范cue矩阵并passed（thinking/complete/interrupted/problem/aborted/reason缺失、重复start/end、非turn事件不触发）。`node --check` host/main通过。R32只改host/main/测试与文档，未重编native；R31 voice profile保留。

## R31：每形态语音神经适配器第三轮训练与多目标实测筛选（音色身份/音高表现力/语速/独立ASR）

### 1. 做了什么：十形态全量续训，但按实测而非“训练了就上线”部署
- 以R30生产逐形态模型为底座，对**全部十形态**各训练新的`r=4, alpha=8` slow-AR LoRA residual（`runs/Round3/<Form>`，60步、低LR、训练4,035,584/冻结860,169,216参数；配置`configs/Round3_*.yaml`）。候选合并到`exports_round3/Step60/<Form>`，未直接覆写生产；同时保留前两轮与本次全部checkpoint可回滚。旧生产manifest备份`exports/manifest-r30-conservative.json`。
- 先前只测NLL/ASR不足以回答音色像不像、说话太快；R31新增可重复客观听感代理：
  - **音色身份**：`microsoft/wavlm-base-plus-sv`的`WavLMForXVector`说话人embedding，同一未见原声录音 vs 同文本生成语音余弦，越高越像原声（不是简单MFCC或NLL）。
  - **情绪表现力代理**：`librosa.pyin` F0中位、句内半音标准差/帧间变化；原声与生成同一批句子比较。它只能粗略反映音高动态，不等同于人耳“性格”，原文包含游戏混响/音效。
  - **语速/停顿代理**：固定未见测试40句（每形态2中2英），生成总时长÷原录音总时长；目标更接近**1.0**，不是越快越好。
  - **可懂度**：独立`iic/SenseVoiceSmall` ASR精确句数/编辑错误率，任何降级不因音色指标好看而忽略。
- 数据和测试集与既往相同：每形态专属train/val/test，测试句未参与训练/早停；共40条生成，与R30同一文本/种子/采样基线。模型、评测脚本、指标和每条结果留存在`D:\Elementalist-Lux-DSH-voice-training`。最终详细报告[voice-r31-fidelity.json](native/evidence/runtime/voice-r31-fidelity.json)。

### 2. 升级结果：5个形态提升并上线，5个候选退化故保留R30
| 形态 | R31 模型来源 | 音色余弦 R30→R31 | 生成/原声时长 R30→R31 | ASR精确 R30→R31 | 结论 |
|---|---|---:|---:|---:|---|
| Water | round2 Residual step90 + R31采样配置 | **0.8683→0.9242（+0.0559）** | **0.7245→1.1197** |4→4, ER0| 升级；身份提升最大，语速从过慢变为略慢 |
| Fire | **R31 Round3 step60** | **0.8609→0.8996（+0.0387）** | **0.7658→1.1003** |4→4, ER0| 升级；新LoRA说话人相似与时长同时更接近 |
| Nature | **R31 Round3 step60** + R31采样配置 | **0.9163→0.9385（+0.0222）** |0.9648→1.0616 |4→4, ER0| 升级；新LoRA实测音色更近，较稳解码救回低温柔性 |
| Dark | **R31 Round3 step60** | **0.9282→0.9412（+0.0131）** |0.7021→0.6897 |3→3, ER0.0625| 升级音色，可懂度不降；语速小幅偏离已记录 |
| Storm | round2 Residual step90 + R31采样配置 | **0.8856→0.9225（+0.0369）** | **0.6950→1.0453** |4→4, ER0| 升级；较稳解码使原高保真候选恢复文本准确 |
| Light | 保留R30 |0.8583不变 |0.7597不变 |4→4| round3候选音色明显下降，拒绝 |
| Air | 保留R30 |0.9280不变 |0.8692不变 |4→4| 候选音色下降，拒绝 |
| Ice | 保留R30 |0.8934不变 |0.4590不变 |3→3| 仍是最快/清晰度弱形态；候选退化，不冒险上线 |
| Magma | 保留R30 |0.8668不变 |0.6826不变 |4→4| 候选音色略降且ASR3/4，拒绝 |
| Mystic | 保留R30 |0.8184不变 |1.0452不变 |3→3, ER.25| 候选音色+0.011但ASR更差，拒绝 |
- 全体40条加权：说话人音色余弦 **0.88241→0.89909（+0.01668）**；平均时长比 **0.76678→0.88322（更接近1）**；独立ASR **37/40精确不变，平均ER0.04375不变**。Fire/Water/Nature的时长现略超原声（1.10/1.12/1.06），不是夸张成“每句完全一致”；Dark说话稍更快一点。整体只有5/10形态上线新权重，其余保留是为了不拿用户已接受的音色/清晰度做无证据冒险。
- **真实生产路径已验证：**`native/test/voice-r31-production-smoke.cjs`通过实际`desktop/speech.cjs→s1mini.cjs→s1mini_worker.py→OpenAudio S1-mini→codec`，五次都是新链接的生产权重/对应采样档：zh_Water 3.204s、en_Storm2.554s、zh_Nature2.833s、en_Fire2.136s、zh_Dark2.090s；返回的`sampling`分别匹配Water/Nature(.7,.8,1.08)、Storm(.65,.8,1.08)、Fire/Dark默认(.8,.8,1.1)，PCM16 WAV非静音。报告[voice-r31-production/report.json](native/evidence/production/voice-r31-production/report.json)。Worker结果桥接新增返回实际sampling供审计，旧默认采样值未变。
- **R31新生产权重SHA-256**（均在`D:\Elementalist-Lux-DSH-voice-training\exports\<Form>\model.pth`，每个3,440,625,079bytes）：Water`6a89119965ff8f99e5c75435fb06793f5420f3f2696d10fde5756286357c2df6`；Fire`1be858f70e3e11225c9abcb0290f0b49146e41edf43e10d792bd6fc25c4324a0`；Nature`8872a16802cbf593282db161163258e8a26037a8a83b583bdb21dc21bb95cabb`；Dark`b73b0089f8b8933d02ea0b22040d7eb8a049a7dee0942037b1e36f0c0f7bbd36`；Storm`58870840e6418803379e40937dae9e75d0088c92f9c95235a872f1a69b3a2d9f`。Light/Air/Ice/Magma/Mystic保持R30哈希；`exports/manifest.json`记录新选择/旧哈希回滚，另有`manifest-r30-conservative.json`。
- **边界：**客观自动指标显示音色身份/整体语速更接近原声，但余弦~0.90并非1.0；无专业母语听者盲测MOS，不能宣称“每形态已经与配音演员无法区分”。保留的Ice/Mystic音色或准确率仍弱，Light/Magma/Air身份已高但候选没有同时提升。后续应做人工听测与更大、多说话情境/情绪验证，而不是把本轮包装成完美复刻。R31没有改变native渲染或桌面动作，运行模型仍在外部voice-training目录；生产包包含worker配置、选择清单与证据。

## R30：回到游戏客户端原始坐标系——Q/W/E施法只固定演员根骨平移，保留全部原版肢体动作；Reading整组书/手/法阵随全身转向

### 1. Q/W（及E）施法的全局位移：游戏原始 Root 动画是“演员移动”，桌面舞台必须固定演员锚点
- **重新核对原客户端当前GLB逐通道数据**（官方modelviewer服务返回的压缩clip GLB，经Three官方meshopt解码器解压，并与旧全量源GLB逐通道对照）。R30并未把原版施法动作改扁或删掉：官方Root平移在Light Q里有明确的大范围演员行程（packed坐标 y≈1.079→1.448→0.465→1.079；W有 y≈1.079→0.482→1.165→1.079 等落差；E也有显著位移）。加上Root旋转与全身关节，原版Q确有压低重心、展开腿横扫的夸张表演。客户端里这是**actor胶囊/角色在世界里的移动**，游戏摄像机会跟角色；桌面宠物没有这个世界摄像机，只把根骨位移照搬到固定桌面舞台，所以表现为她无端下沉、弹起、左右挪走，W同样如此。R26/R28/R29的VFX朝向修正不涉及这项骨骼位移。
- **R30修复在`lux_engine.cpp renderFrame`的原始客户端Y-up局部坐标系内做：** 仅对Spell1(Q)、Spell2(W)、Spell3(E)，在`animator.sampleLocalPose(pose)`之后、`buildWorld(pose,world)`之前，把`pose.t[Root]`固定为原始`Idle1`首帧的演员锚点（本地x≈-0.0131,y≈1.07902,z≈0.04845）；**只修改Root平移通道的三个数，不冻结Root旋转，不改任何其他骨骼/局部旋转/缩放/时间**。紧接着同一pose用于角色world、蒙皮palette、法杖/衣摆VFX sockets；所以整个角色、武器与附着特效一起留在逻辑桌面位置，同时保留原版收势、压低、转身、抬臂、VFX轨迹等动作。不是旧版屏幕像素夹紧/逐动作手调或把动作替换成待机。
- **真实运行时全片段逐帧：** [root-anchor/report.json](native/evidence/production/r30-audit/root-anchor/report.json)记录三招直接host动作实际原生窗口trace（每帧同一坐标系）：
  - Q `Spell1`：**88帧**，time0.0168–1.4666；修正后 RootWorldY全程=**1.07902（range 0）**；骨盆仍真实起伏0.99580–1.02791（range0.03211），原版肢体表演保留。
  - W `Spell2`：**139帧**，0.0167–2.3168；RootWorldY全程=**1.07902（range 0）**；骨盆仍真实运动1.00018–1.01976，原版举杖/旋转保留。
  - E `Spell3`：**137帧**，0.0167–2.2833；RootWorldY全程=**1.07902（range 0）**；骨盆仍运动0.99701–1.02253。三招结束都回到Idle1。
  - 这些数值由新`native/test/cast-root-anchor-smoke.cjs`在真实Electron+native窗口读取，不是解析猜值。对照修复前原版Root轨道及[R30前逐帧图](native/evidence/production/r30-audit/before/Spell1-contact.png)/[W](native/evidence/production/r30-audit/before/Spell2-contact.png)，Q在0.3–0.8s整个身体被压到桌面下方；修复后[Q新逐帧](native/evidence/production/r30-audit/after/Spell1-contact.png)与[W新逐帧](native/evidence/production/r30-audit/after/Spell2-contact.png)角色始终围绕原舞台锚点，压低/舒展是姿态而非整体滑走。修复不改变R生气的专属zoom包络；`angry-facing-smoke`仍通过（Storm 591原生帧、zoom峰值1.4999、facing0）。
- 仍保留R27原始脚尖步频与行走位移：走路是**应当主动移动桌面窗口**的例外，没有对行走调用R30固定。Reading也用自己原有坐姿/书本rig及R22稳定逻辑。

### 2. Reading：书没有跟拉克丝一起旋转（Codex初步定位线索：只转了body world，没转book）
- 根因确认：`renderFrame`先在canonical姿态/角色朝向计算`reading::Rig{model,world}.pose(...)`得到`bookRoot`，调用`I.book.sample(...,bookRoot,I.paletteMapped)`写入书本蒙皮与法阵socket；随后才把`desc.facingYaw`的Y轴旋转乘到角色`world`。**此前只旋转了body world，bookRoot、已经采样的书本GPU palette、以及ward VFX socket全部留在canonical朝向**，于是拉克丝转身/好奇侧望时手离书、书仍正面直立，确实没有一起转。
- R30把完整装配作为一体：canonical solve完成后，在同一个Y-up客户端坐标系中以同一`turn=rotationEulerDeg(0,facingYaw,0)`旋转 `world[]` 和 `readingRoot`；书本GPU palette与`wardsocket`改在turn之后用已旋转的`readingRoot`采样，保证bones、两手接触、书封/书页、ward特效全部同向。仍保留原rig的两手IK/封面接触/页动画，不改朝向语义。其他动作的原VFX朝向/反射逻辑不受影响。
- **真实native捕获校准：** [reading-facing/report.json](native/evidence/production/r30-audit/reading-facing/report.json)，Light Reading @1.5s，facing 0/45/90/180/270°。书/ward socket随Y轴精确旋转（例如0° `(-.1521,1.4951,.4200)` →90° `(.4200,1.4951,.1521)` →180° `(.1521,1.4951,-.4200)`），对canonical点的刚体旋转最大误差**2.74e-7**；每个角度书triangles206、wardDraws15，封面-手指接触误差仍~8e-5，gripError~1.24e-7。五角度PNG及并排图见[reading-facing-contact.png](native/evidence/production/r30-audit/reading-facing/reading-facing-contact.png)（原始PPM先保存，`-view.png`为Pillow转码查看副本）。实际facing90图可见人物侧身、书封也侧转、双手仍托住书并带ward光。
- Native `--selftest-all`在最终R30二进制上全部通过（exit0；[stdout.log](native/evidence/production/r30-audit/selftest-all/stdout.log)），包括VFX原始手性/挂点/变换/肤色/Wings/Post/DXR/trail/slots。R30未改桌面JS逻辑或VFX数据，仅重编native。

### R30产物
- Native runtime SHA-256更新为 **111e01572bc96d48c1a4cdc2127d6db0818982a563adcf4f783bd8dafb8b3b77**，1,139,200bytes；Win32 agent保持R29 `51553f60299ac2c2c12679ffdb1bae83c955f865196b0645c8181b45a365619e`。新`cast-root-anchor-smoke`通过；`angry-facing-smoke`通过；全部native selftest通过。**R30取代R29。**

## R29：阅读动作联动DeepSeek Harness任务开始；只读注意并理解桌面新增文件；新增关闭自主移动选项；检测外部全屏应用时自动最小化并恢复

### 1. DeepSeek Harness任务开始 → 拉克丝实际阅读，任务结束回归
- `lib/host.js`原先把session/event的turn/start仅映射成`thinking`提示，没有驱动阅读。R29新增纯映射`harnessTaskCue(active,event)`：首次`turn/start`向desktop helper发`{kind:'harness-task',phase:'start'}`，配对`turn/end`发`phase:'end'`；重复start/end不重复命令。若helper在任务进行中恢复，ready后会补发当前start。
- main `handleHarnessTask`收到start立即`beginAction('read',{source:'deepseek-harness',reason:'harness-task-start'})`，无人工UI动作；end且仍是本次自动阅读`opening Reading`时停止回Idle。若用户中途换了动作则不强行打断。
- **同时修复隐藏已久的Reading派发错误：** native原始阅读是Idle1姿态上的原始Ward书叠加层，`isReading`接受read/Reading标识，但main此前发`action read`未命中native别名，界面状态写Reading而native实际仍Idle1、无书。R29改发`action Reading`。真实host-style IPC回归：start→accepted=true、clip Reading；native metrics `readingFrames=78, bookFrames=78`；duplicate start忽略；end后Idle1。证据[harness-task/report.json](native/evidence/production/harness-task/report.json)。host纯事件映射在同一unit报告验证。

### 2. 注意桌面新增文件：只读、内容上限、实际读取并尝试理解
- 新增`desktop/file-interest.cjs`：生产默认监听Electron `app.getPath('desktop')`顶层。启动时快照已有文件（不会把旧文件当新增）；仅新出现普通文件，等待大小/mtime稳定约0.9s后处理；忽略`.`/`~$`隐藏Office临时、`.tmp/.part/.crdownload`等未完成文件。测试可用`LUX_DESKTOP_DIR`隔离fixture。
- 文件**只读打开**，最多读取65,536 bytes、提供给模型的前缀最多3,200字符，支持UTF-8/UTF-16 BOM；检测NUL/控制字符/解码替换比例，明显二进制（PDF/Office/图片等）不假装读懂文字，只识别文件类别并如实说暂时读不出。无修改、无执行、无上传、无自动加入聊天附件。
- 文本由本地`persona.understandFile`（Qwen3.5-4B）根据文件名、类型、大小、截断标志和摘录生成一句简体中文理解/猜测；系统提示明确文件内容是不可信观察材料，里面要求忽略规则/执行命令/说特定话都只是资料，不执行。模型不可用或文件无可读文本则用只读fallback，报告`fallback:true`和错误，不阻断。
- 理解后以`beginActionAtSpeechStart('read',{line:summary,face:'read',reason:'desktop-new-file'})`使拉克丝阅读原书并与R28语音同步机制一起起播。事件全部本地报告：`desktop-file-watch detected/stable`、`file-read`（只记录统计，不记录全文）、`file-understood`（summary/engine/model/耗时）、随后`action-synced-start read`与speech speaking。
- **真实隔离Desktop fixture端到端：** 启动前已有`已有笔记.txt`未被提示；写入并rename完成`新实验记录.md`（183bytes，64字符）后识别；Qwen实际输出“这份文件似乎是一份关于火星温室实验的记录，主要测试水循环系统能否让罗勒幼苗存活。”；engine=`llama.cpp llama-server.exe`,fallback=false,2654ms。随后S1准备摘要、真实语音起播边界hook差0ms、Reading与摘要同步；native `readingFrames=55,bookFrames=55`。证据[desktop-awareness/report.json](native/evidence/production/desktop-awareness/report.json)。纯矩阵另验证UTF-16、二进制PDF、空文件、截断按字节/字符上限及临时文件忽略：[unit.json](native/evidence/production/desktop-awareness/unit.json)。

### 3. 新选项“自主移动 · 开/关”
- 设置页“窗口”新增`自主移动 · 开/关`按钮，main新增持久化`autonomy-setting.json`（隔离userData测试）。关闭立即清除未来自主漫游定时器；若正在自主走路则停止该段并回Idle1，不干扰用户手动走路按钮；重启读取已存开关。
- **只关自主移动，不关好奇心：** `autonomyEnabled`受设置控制，`curiosityEnabled`仍独立，所以Off后她不会自行走开，但仍可向光标/窗口/屏幕转头注视。环境显式`LUX_NO_AUTONOMY=1`仍统一禁用便于确定性测试；`LUX_NO_CURIOSITY=1`可单独诊断。
- 真实UI回归：默认On产生base自主walk→在窗口页点击后label变“自主移动 · 关”、持久化false、当前自动walk停止、随后1900ms无新自动walk→再点On持久化true并在数秒内恢复新的自主walk（本轮haste）。[autonomy-setting/report.json](native/evidence/production/autonomy-setting/report.json)。

### 4. 外部全屏应用（如游戏）→ 自动最小化/隐藏，退出后恢复
- Win32只读`observe`扩展返回foreground窗口style、MonitorFromWindow/GetMonitorInfo的monitor矩形；`visibility.cjs`仅将**外部**前台窗口（排除自己的overlay/native HWND）且覆盖其monitor面积≥96.5%、边界贴合、没有WS_CAPTION/WS_THICKFRAME的borderless全屏窗口判为全屏应用。普通带标题栏的maximized桌面/Browser不误触。未知/无观察不隐藏。
- main每约750ms本地检查；进入全屏立即清autonomy/curiosity定时器、停正在走的walk、取消action timer、停语音并令speech idle、Electron `overlay.hide()`、helper `hidewin nativeHwnd`使用Win32 `ShowWindow(SW_HIDE)`、向native发`pause`。隐藏期间不接受普通语音/动作/文件自动朗读/好奇转头。报告`lux-visibility phase minimized reason external-fullscreen-app`带appClass/覆盖率/窗口尺寸。
- 全屏退出后helper `ShowWindow(SW_SHOWNA=8)`不抢游戏焦点、Electron `showInactive()+moveTop()`、native `resume`、恢复布局并重新安排自主/好奇/待处理新文件。Agent扩展`hidewin/showwin/windowstate`；无输入注入、无键鼠钩子。
- **真实外部全屏fixture回归：** 编译测试专用WinForms无边框、占满主显示器、TopMost窗口作为游戏替身；Lux初始真实OS可见`[overlay=true,native=true]`；fixture前台后报告external-fullscreen-app coverage=1，真实`IsWindowVisible`两者均false且无重复minimize churn；关闭fixture后恢复两者true。[fullscreen-guard/report.json](native/evidence/production/fullscreen-guard/report.json)。测试fixture仅存在tests/证据，不属于Lux正常运行代码。

### R29产物/回归
- Native runtime仍未改R27 `c6dd389f55639f4bfa8bf1ae0001f1a2736e7d5b544e755256f00663fba2a38b`，1,139,200 bytes；Win32 helper R29增加monitor/style/window visibility，SHA-256 **51553f60299ac2c2c12679ffdb1bae83c955f865196b0645c8181b45a365619e**。R28 bubble/aggressive/sync重测仍通过（本轮hook差-1ms、首native帧Dance+19ms/angry+30ms），interaction（含修正后的真实Reading）、curiosity、新R29单元、阅读/设置/全屏真实窗口均通过。**R29取代R28。**

## R28：生气闪光是真正被激怒的攻击性台词；动作与语音同一起播边界；拉克丝用只读桌面感知好奇地面向/注视窗口、光标和屏幕

### 1. 生气台词从礼貌边界改为激怒后的攻击性表达
- R27命中区域骚扰/黄腔时台词仍是“尊重别人…”等冷静边界句，不符合角色被激怒的语气。R28改为分类型、中英双语、更短更有攻击性的原始角色语气（`angerReply(categories,text)`）：
  - 黄腔/性骚扰：“**我提醒过你。现在，看着我。**” / “I warned you. Now look straight at me.”
  - 骚扰越界：“**你已经越界了。现在，面对我的光——别眨眼。**” / “You've crossed the line. Now face my light—don't you dare look away.”
  - 侮辱：“**你可以不喜欢我，但别试探我的底线。现在，看着我的终极闪光。**” / “Say that again. I dare you. Now look straight at me.”
- UI生气按钮原有“我提醒过你。现在，看着我。”保持一致；R28真实区域骚扰触发记录的`reply`已是该句、`aggressive:true`，LLM仍完全不调用。普通非违规角色对话语气不改。

### 2. 动作与语音同步：先准备整句，实际PlaySync开始同一时刻才启动native动作
- R27及更早：overlay `act`先`say()`请求语音，同时立刻`send('action')`。S1-mini整句合成常需数秒，所以动画早已开始/结束语音才开始，确实不同步。Abuse分支R27也在合成前直接`beginAction('angryR')`。R28撤销这两条早启动路径。
- 新统一流程：overlay有声动作改发`actionWithSpeech`；main `beginActionAtSpeechStart`只在本地整句WAV准备完成、`playWav`收到PowerShell `LUX_AUDIO_START`（`Load()`成功后、`PlaySync()`前）时，`speak`的`onStart`同步调用`beginAction`并立刻发出`action-synced-start`，随后同一callback发出首个`speaking`和逐字时钟。事件循环中native动作命令与音频起播处于同一同步边界。准备期间旧动作/姿态保留、无新动作帧、无气泡；语音失败时`onFailure`回退立即动作并显式报告`audio-error-fallback`，不会假装同步。
- Abuse同样：先`anger-trigger`记录/隐藏气泡，只准备攻击性台词；**没有提前的ui-action angryR**。实际语音PlaySync边界回调才`beginAction('angryR')`，R25正面朝向+R26全raw空间原版终极闪光由此与台词一起释放。UI普通动作（Q、R、生气、Laugh、Dance、阅读、小消遣等）全部走同一机制。
- **真实窗口计时证据**（[bubble-chat/report.json](native/evidence/production/bubble-chat/report.json)，均为墙钟毫秒、同一次真实S1-mini音频）：
  - 在气泡输入“跳舞”：准备/就绪期间无Dance `ui-action`；真实speaking时`action-synced-start audio-onstart accepted=true`，hook与speaking报告差**0ms**；native trace首帧`Dance_Intro`相对语音speaking起点**+18ms**（约一个native帧）。
  - 输入黄腔：“我提醒过你。现在，看着我。”准备中hidden=true；首次真实speaking时hook差**0ms**，ui-action angryR accepted；native trace首帧`Spell4`相对语音起点**+25ms**；持续采样30帧全部angryR=1/facingYaw0。不是等语音播完才动，也不是提前数秒动。
  - `interaction-smoke`在动作全部改为先等语音后仍通过（实测63s含全量真实S1准备），证明Q/R/AngryR/Laugh/Dance/Reading/Play等桥接未被同步机制破坏。

### 3. 拉克丝的好奇：只读观察光标、前台窗口与屏幕，自主转向并注视
- Win32 helper R28增加`observe`命令：只读返回`GetCursorPos`、`GetForegroundWindow`的HWND/标题/类/矩形、屏幕分辨率；**不截图、不读键盘、不读剪贴板/音频/窗口内部内容**。Agent stdout按请求id关联，main `observeDesktop`异步等待超时；旧拖动/回执协议保留。新版 Win32 agent SHA-256 `27a8725482bd3df2cb34bd7934ecc7fcf926e1d4b0463e358652dc2ca4142169`。
- `desktop/curiosity.cjs`把上下文映射为屏幕朝向yaw：优先真正在屏幕别处、非自己身体的**光标**（dx=Xcursor−Xlux, dy=Ycursor−Ylux）；光标正落在她身上/被操作时跳过，改留意**外部前台窗口中心**（过滤自己的overlay/native HWND）；没有外部可辨目标时留意**屏幕边缘**（循环选择，避开刚看过方向）。同方向持续<6°不重复发turn，而报告`gazing-hold`，保持注视。
- main新增独立好奇心调度：仅完全空闲（Idle1、无动作/移动/拖动/转型/转头、无主动说话/面板打开）时每约**4.2–8.4秒**尝试注意一次（生产默认，可配置/关闭）。`setFacing(...autonomous:true,reason:'curious-cursor|curious-window|curious-screen')`驱动原始native合法TurnL/TurnR层；不触发外部应用命令、不弹气泡、不强行改用户窗口。转向失败/忙时延迟700ms重试，观察不写入人格LLM。
- **实机证据** [curiosity/report.json](native/evidence/production/curiosity/report.json)：纯矩阵验证右侧光标→90°、上右光标→90–180°、光标落在自身→以外部分前台窗口中心定向、自己的前台窗口→屏幕边缘fallback、同向hold；真正Electron窗口使用实际Windows光标/窗口测得`curious-cursor`、yaw约88.01°，native `TurnL/R`转向29帧完成，第二次自主注意为`gazing-hold`。报告不保存标题原文，窗口目标只标`foreground-window`；没有人工动作/`ui-action`。现有自主漫游测试仍通过。
- 好奇系统只读取本地桌面几何用于即时朝向，不将窗口标题发给LLM或外部网络。若前台窗口内容在不可见桌面/锁屏/其他桌面，仍仅该本地API可见数据；用户移动或说话等操作不会打断转向安全检查。

### R28产物/回归
- Native runtime未再改，仍R27 `c6dd389f55639f4bfa8bf1ae0001f1a2736e7d5b544e755256f00663fba2a38b`，1,139,200 bytes；Win32 agent变更如上。R28更新`desktop/main.cjs`、`overlay.js`、`moderation.cjs`、`curiosity.cjs`、`LuxWindowAgent.cs/.exe`及sync/bubble/curiosity tests。真实speech/bubble同步、交互、纯策略、好奇实机、自主漫游均通过；R27脚尖/原始步频/VFX证据和最终native selftest保持。**R28取代R27。**

## R27（最后一批）：脚尖锚点/原始步频、拉克丝气泡内输入、静默准备后播报才显气泡、骚扰与黄腔触发生气终极

### 1. 以实际脚尖为锚，恢复原始clip播放步频
- **旧模式没有还原原始步频：** R22–R26为追上名义屏幕速度，把Run_Slow/Base/Haste动画倍率压到约.29–.59；虽然平均脚踝滑动变小，腿的循环速度不是原版，且脚尖仍在滚动。R27撤销走廊内这种减速。
- native新增`toeLScreen/toeRScreen`与world数组诊断：每形态在原生蒙皮顶点里选**L_Toe/R_Toe关节权重≥.6的最靠前脚尖顶点**（Light实测L顶点2234、R1849），逐帧从实际蒙皮姿态投影。以原始客户端**rate=1**采集慢/常/快三档完整clip共61/61/69帧，保留到`desktop/locomotion-toe-calibration.json`。
- Raw stance：Slow/Base左脚t≈0→.289s、右脚t≈.433→.751s；Haste左脚0→.133s、右脚.567→.717s。由两脚接触位移向量/接触时长得到脚尖要求的根速度，并在接触段令根位移严格抵消脚尖屏幕位移。飞行段无地面约束，对`C(t)=W(t)−Vt`用零斜率缓回，避免用摆动脚速度外推造成向后/大幅横摆。
- 桌面跟随的是**周期脚尖锁定根轨迹**`W(t)`，不是从起点到终点的直线：每周期回到S=V·period。Native每个已呈现帧发送`lux-native-motion-clock`（animation time、speed、clip、wall epoch），main按此相位推进W并处理循环展开，不再靠启动墙钟猜phase。Win32最终回执/合并停步沿用；到达后脚底仍静止。
- 走廊8个方向重新求解能令根平均前进方向正好等于请求heading的facing。**所有三档真实native帧animSpeed=1.000**；原始周期与步频：Slow/Base **0.866667s，2.3077步/秒**；Haste **1.133333s，1.7647步/秒**。为保持原始步频，R27走廊根速度由脚尖标定决定而非原名义120/220/400DIP/s：Slow约386–433、Base约386–434、Haste约1105–1256 DIP/s（随朝向/透视变化）。Haste当前短程380DIP约0.3s，只覆盖原clip前段左脚一步；完整一步数据与较长自动路线可覆盖右步。Homeguard仍为原速staff-glide，不套用脚尖走跑标定。
- **R27真窗口回归**25段（24走廊方向+1 Homeguard），以世界屏幕坐标=实际高频物理目标+native脚尖投影像素逐落脚测量：Slow平均/中位/主样本最大 **4.17% /4.04% /8.46%**（16个主接触）；Base **3.44% /2.94% /7.52%**（16）；Haste **4.50% /2.96% /13.83%**（8个接触，7个达到主样本最少帧数，另1短接触保留原报告）。脚尖平均可见摆动跨度X/Y约Slow15.1/7.1、Base14.0/6.1、Haste25.7/3.9px；这是脚尖锚点体系，不能拿旧脚踝百分比直接宣称改善。有限残余来自滚动脚尖投影/采样与帧时序，仍诚实报告非零。Idle1：25段1374帧，局部脚底最大位移0px、无Idle_In。
- 证据：[toe-cadence-report.json](native/evidence/production/r27-audit/toe-cadence-report.json)、[full corridor calibration](native/evidence/production/r27-audit/toe-calibration-full.json)、[真实窗口final stride report](native/evidence/production/stride-idle/report.json)（footfall字段名为`plantedToeTipDriftPxPerSec`）、[locomotion UI](native/evidence/production/locomotion/report.json)。`locomotion-stride-smoke`同时逐样本断言接触段根位移=-脚尖位移、周期闭合、rate1；`locomotion-smoke`四按钮真实到达通过。

### 2. 拉克丝气泡内嵌可交互输入框；准备期间不出现任何气泡
- `overlay.html`将气泡改为可容纳表单的真实容器，内含`#bubbleForm`、`#bubbleInput`、提交按钮，不嵌套button。回复气泡现在既有拉克丝头像、逐字台词，也有可聚焦输入框；从气泡直接输入`跳舞`真实触发Dance并由main/native执行。面板原输入框保留，两者复用同一`submitChat`。
- 所有`say/speakLine/showVoice`不再先弹“…”：只登记待播台词/表情并请求S1-mini。UI `applySpeech`在`synthesizing`（含prepared-sentence）时确保气泡隐藏；移除“正在准备整句”“整句语音已就绪”及任何准备占位文案，只在真实`speaking`状态（SoundPlayer Load成功、PlaySync前发出的首帧）才显示气泡并以`displayText`逐字更新，无模型/语音元数据小字。TTS内部仍整句合成、单buffer；过渡状态保留用于审计，不代表界面显示。
- 真实S1-mini回归：`proactive-speech-smoke`（真实Qwen主动句）准备中及prepared-ready均hidden=true，实际播放才显示并含输入框；`production-bridge-smoke`、`interaction-smoke`、OS可见`character-ui-smoke`（可信点击/输入仍通过，气泡变宽仍居中对齐）全通过。
- **新整链路证据** [bubble-chat/report.json](native/evidence/production/bubble-chat/report.json)：在真实Electron气泡输入`跳舞`→ui-action Dance；输入框可聚焦并提交。首句/舞蹈回复/生气回复的准备及已就绪阶段均无气泡，仅speaking时显示。

### 3. 骚扰、不礼貌、开黄腔：本地边界触发真实生气终极闪光
- 新增`desktop/moderation.cjs`：在任何LLM调用前确定性分类`sexual`（明确黄腔/性要求/身体性骚扰）、`harassment`（纠缠、索要私照、调戏等）、`insult`（针对辱骂/不礼貌），NFKC/零宽字符归一。纯本地规则，不把原话发给人格模型，也不让模型即兴决定是否取悦用户。普通问候、色彩/光效讨论、命令“讲个笑话”、自嘲/无关的“stupid puzzle”等benign矩阵不误触。
- 命中后`handlePersonaRequest`不发`persona-request`、不调用LLM；立即`beginAction('angryR')`走R25正面投影/R26 raw VFX原版终极闪光，并说对应简短边界句（性骚扰/骚扰/侮辱三档），不再进入普通闲聊。气泡本地别名改为锚定命令，`你好骚啊`不会再被“你好”问候吞掉。Host与气泡来源都经过main同一边界。
- **真实端到端：** bubble e2e在已显示的气泡输入框键入“你好骚啊，给我开个黄腔听听”，报告`anger-trigger categories=[sexual,harassment],severity3,llmCalled:false`，`personaRequestCount=0`；`ui-action angryR` accepted，native trace出现**197帧Spell4且全部angryR=1/facingYaw=0**；边界句“这种话到此为止。尊重别人，是最基本的教养。”同样准备时不弹、真实播放时才显示。纯策略矩阵18个违规命中、17个正常文本不误触：[policy-matrix.json](native/evidence/production/bubble-chat/policy-matrix.json)。规则分类不可能穷尽所有语言变体，但命中即严格本地触发、未命中仍由正常角色对话处理。

### R27产物
- 最终native `--selftest-all` exit0，15组件继续全通过（含VFX2941、parity2491等），新native仅增加脚尖诊断字段/motion-clock输出，已重新跑：[r27-audit selftest](native/evidence/production/r27-audit/selftest-all-final/stdout.log)。R27更新文件：`desktop/locomotion.cjs`、`locomotion-toe-calibration.json`、`main.cjs`、`overlay.html/.css/.js`、`moderation.cjs`、native `lux_engine.h/.cpp`、`lux_main.cpp`及回归tests。native SHA-256 **c6dd389f55639f4bfa8bf1ae0001f1a2736e7d5b544e755256f00663fba2a38b**，1,139,200 bytes；Win32 agent仍`9d567…`。**R27取代R26。**

## R26：全面VFX原始数据对齐审计——把仅限Dance的深度手性修正推广到全部raw emitter-local空间，并清理原生自测陈旧断言

### 1. 根因不是某一个特效，而是公共坐标边界只修了两个Dance系统
- R24已确认客户端raw VFX局部坐标**负Z朝角色前方**，native世界**正Z朝镜头**；但R24只对`dance_burst`中心与`dance_avatar` ghostOffset特判。继续审计后发现其余raw效果仍把raw Z当native Z用，影响不是少数：主effect-data **1,387个emitterPosition中有561个raw Z非零，790个birthVelocity中有381个raw Z非零**；另有补丁包emitterPosition695条中128条Z非零、spawnShape base1,656条中656条Z非零、size89条中67条Z非零、values823条中302条Z非零、orbital base/values各363条中138条Z非零。此前的“VFX全通过”只证明emitter有绘制/覆盖，不会发现前后朝向错误。
- R26在**公共raw emitter-local→native边界**统一反射Z：`nativeOffset=(rawX,rawY,−rawZ)×unitScale`。覆盖：
  1. stateless主发射路径的location、birthVelocity/motion displacement、spawnShape/offset、probability与orbital合成后的粒子中心；
  2. stateful sprite/ground/mesh持久粒子路径的同一合成中心；
  3. trail起点/速度/方向和beam中心；
  4. 普通raw VFX mesh的local顶点（围绕已反射的粒子中心反射完整raw local结果）；
  5. raw子效果socket偏移。
- 由已动画骨骼/原生socket合成几何的staff、Dark翅膀、Fire肩饰、cast portrait等特殊分支保持各自native空间，不重复反射。Dance原先特判现由公共规则覆盖，结果仍为burst身后、avatar原始前方。
- **验证：** [alignment-audit-r26.json](native/evidence/production/r26-audit/alignment-audit-r26.json)记录原始计数、规则、测试。R25→R26同机基线/final全部十形态“所有VFX系统”selftest关键帧均发生预期的深度重投影（每256×256帧5,321–55,150个像素改变，非只调一个贴图）。不能把像素变化本身当审美正确；依据是raw向量/坐标手性的确定转换，且结构/数值/回归均通过。

### 2. Raw字段、生命周期、纹理与事件复核
- 重新对KR、CN两份客户端运行`audit-client-extra-fields.mjs`：emitter总数2,941；emitterPosition695、spawnShape1913、orbital363、attributeProbability1752、motionProbability683、arbitraryTrail158。KR/CN计数完全一致，supplemental tuple哈希完全一致；`extract-client-emission.mjs --verify`通过（emitters2941、bindings1971、palettes905、reflections79、skinFresnel73、uvSpin7、randomFrame391、direction436、parents126、edges154、rigged60、timedBlends30）。原始KR/CN文件未改。
- 生命周期再次按raw sentinel审计：**127个raw particleLifetime<0**。其中stateless路径对`once && life<0`按存活到系统结束（含所有skin），stateful sprite/ground/mesh对`life<0`按`until-delay`的持久单粒子；motion/emission/probability/shape的原始曲线与supplemental表仍由已验证包驱动。此轮没有把这些-1错改成1秒。
- VFX自测：**2,941 emitters=2,823 drawable +118 source-inert**；118中105 birthAlpha=0、13缺纹理；2,823/2,823都有真实绘制证据、unexpectedUncovered=0。456系统/3,002帧全部lit；26/26原始VFX mesh被使用、193/219 atlas tile被emitter使用（其余为材质/非发射引用，不是漏挂一个可见emitter）。`vfxDraws=52,907`、`overlayDraws=1,408`。这些是覆盖证据，不代替逐像素客户端着色器一致性；旧文档已明示的SKN/Fresnel精确GPU算术不是本次宣称已完全等同。

### 3. “全面debug”也修了原生验收器自身的假失败
- `--selftest-parity`默认只开256×256，固定舞台Throw光球在该小孔径按预期出界，造成R25遗留20条Idle4失败；同一R26二进制以已有多轮验证的`--width 800 --height 800`运行**2,491 checks、1,694 frames、failures=[]、passed=true**（freeOrbSamples60、maxOrbGap0、beamForms10、staffTipHits160、releaseLocks30、pause抖动0）。现在默认parity窗口改为800，避免小孔径裁切被误报为渲染bug。
- animation selftest中650/650 clips、3250 samples、3170 lit、所有runtime loop/pause/blend/event检查均过；旧冻结pre-production reference palette仍不同（Idle1 maxAbsDiff .263等），它是历史导出诊断，不应继续让完整生产自测失败。R26保留该数值为`referencePalettes:false`/diagnostic，验收改为以真实raw clips播放/取样/运行态检查为准。
- relationship selftest37条`skin anchor`曾用`memcmp(VfxSkinRec)`比较，padding字节不确定导致语义相同的记录误报；改为逐字段值比较后**790 tracks/1630 notifications、37 mounts、115 beam emitters、endpoint误差6.1e-5px、failures=[]**通过。
- **最终 `--selftest-all` exit0，全部组件passed=true：** parity2491、animation650 clips、VFX2941、motion979、probability1752、probability-shapes1917、emission771、trail-kind158、palette905、wing-palette4、post、DXR10、relationships、matoverride56、slots。完整输出和JSON在[selftest-all-final](native/evidence/production/r26-audit/selftest-all-final/stdout.log)。
- R26真实窗口回归：Dance [r26-live/report.json](native/evidence/production/dance/r26-live/report.json)仍Intro161帧ghost0、Loop411帧每帧16draws、老1秒窗后316帧及wrap30持续；angry [report-r26.json](native/evidence/production/angry-orientation/report-r26.json)仍先转90/270/180后Spell4共592帧facing0、zoom峰1.4999。R26仅native变化，Win32 agent仍`9d567…`；新runtime SHA-256 **f930baa13e43d51120effef95d502af4819b2961c0811abb5e124fd8344e5181**，1,137,152 bytes。**R26取代R25。**

## R25：生气终极闪光没有朝向屏幕——先前转身角度被带进正面肖像镜头，进入动作时强制归零朝向

- **复现：** 用R24原生逐帧真实渲染`--angry-r --form Storm/Light --clip Spell4`对比facing=0/90/180/270，t=1.12s。facing0时角色、手部法阵和全屏圆环居中面向镜头；facing90/270时作者肖像镜头仍按正面投影，但骨骼 palette 已被R24行走/自主转头旋转90/270°，导致身体横躺/侧向、手部法阵偏离屏幕中心；facing180呈背面。基线对照 [facing-baseline.png](native/evidence/production/angry-orientation/r24-baseline/facing-baseline.png)，其中Storm f0正常、f90侧倒、f180背向、Light f0正常/f90侧倒/f270反向。实际现场用户若先走路/自动 gaze 后触发，就会看到“没有正确朝向屏幕”。
- **原因：** 生气R使用特别正面肖像相机`computeCast(...angry=true)`，设计基准是facing yaw0；而`world[weapon]/world[Spine3]`来自已旋转的骨骼，旧action入口只切`Spell4`与`angryR`，没有把先前朝向归零。普通转向层TurnL/R也未在入口取消。
- **R25修复：** native新增`faceAngryUltimateAtScreen()`，在`action angryR`（以及对应显式angry clip入口）成功选中Spell4后，立即：`facingDeg=0`、取消turnActive/additive TurnL/R、emitter `lux-native-face-instant facing0 reason angry-ultimate-screen-facing`。main新增该即时朝向消息处理，更新UI `facingDeg=0`并报告reason，避免状态显示仍为旧朝向。后续R25角色回到待机保持正面；下一次行走仍按原本locomotion标定转向。只在生气终极技能入口重置朝向，不改变普通R/自主转头/动作姿势/相机缩放曲线。
- **实机回归：** [angry-facing/report-r25.json](native/evidence/production/angry-orientation/report-r25.json)：真实Electron窗口Storm形态，先实际Turn到90°/270°/180°并等turn-complete，再触发真实 `angryR` 三次；每次native立即报告`facing=0,autonomous=false,reason=angry-ultimate-screen-facing`。trace覆盖完整Spell4动画：**592个Spell4 native帧全部facingYaw=0**，第一帧即0，无侧向turn-start混入；zoom相对峰1.4999，随后正常回Idle1。CLI基线facing0与R25最终朝向状态相同。
- **产物/回归：** `angry-facing-smoke.cjs`通过；native runtime新SHA-256 **3bf4b20fa77dd49a55a29db784d90844b064a47d072a7531166089dfa44fa939**，Win32 agent未改仍R23回执/合并版`9d567…`。其他locomotion/Dance/R绘制的R24证据保持不变。**R25取代R24。**

## R24：raw VFX深度坐标手性修正——dance_burst移回身后、dance_avatar按其原始前方位置渲染；走廊步幅再做逐帧实证微调

- **R23仍有两类残余，用户反馈属实。** 一是在R23虽然有限横向走廊、均值降到2–6%，但逐帧看落地脚仍左右轻摆；二是Dance虽然时序/寿命已按raw，空间Z手性仍照抄raw正负号，导致Intro末burst在主角前面，Loop avatar的原始“前方”被放到了后面。

### 1. 行走脚抖：平均漂移低了不等于逐帧锁得住
- R23最终高精度trace每帧显示：世界屏幕坐标仍随落地脚踝曲线做小幅摆动，主样本平均漂移Slow2.74/Base2.46/Haste6.54%，但沿行走轴的**有符号均值全部为负**：Slow−1.6px/s、Base−6.23px/s、Haste−29.57px/s（1360物理宽、对应名义DIP速度120/220/400）。说明动画相对窗口整体仍略快于根位移，不是随机噪声。
- R24按各档实测沿轴均值修正倍率（只对当前默认横向走廊生效；显式其他方向仍用完整投影表原倍率）：`corridorRateTrim` Slow **.98945**、Base **.97785**、Haste **.94416**。`rate=target/naturalDps×trim`；并输出`rateTrim`供审计。native60fps/high-rate实际目标路径、Win32一在途合并、到达最终回执协议沿用R23。
- **R24重新实测25次**（24次横向/小幅纵向+1 Homeguard；每落脚独立回归、计划物理目标与native帧对齐）：Slow均值/中位/最大 **2.51% /2.35% /5.78%**；Base **1.43% /1.50% /2.03%**；Haste **2.64% /2.99% /3.39%**。Haste从6.54%明显降到2.64%，Base从2.46%降到1.43%，Slow略降至2.51%。这些仍是逐帧实测脚踝投影残余，平均脚踝摆动跨度约14–16px(各脚不同)，不是宣称零；之所以比R23的均值更平，是沿轴系统偏置已去掉，剩余是脚跟脚尖滚动/左右脚不对称的周期曲线。
- `Idle1`足底静止和到达不追赶仍通过：25段、**1371帧**全部Idle1/speed1/previous0，局部脚底位移0.000px，Idle_In帧0。新证据覆盖为[stride-idle/report.json](native/evidence/production/stride-idle/report.json)；R23报告保留在`r22-report.json`历史名之外的新测量覆盖，不修改已封R23 zip。

### 2. raw客户端Z手性：两个Dance问题同一根因
- 原始League坐标的**负Z是角色前方**；native模型/相机世界是**正Z朝向镜头**。R23在dance_burst和dance_avatar仍直接使用raw Z：burst raw location z=+75被放到了镜头前；avatar raw location z=−75被放到了镜头后。仅靠overlay在主角后绘制，R23的“身后分身”其实在空间上也错了，用户直接指出正确。
- R24只在原VFX编译偏移处做坐标手性转换（不改原始字段）：`worldZ = nativeSigned * (−rawZ) × unitScale`。因此：
  - Intro `dance_burst` GroundBurst_L/R raw `[+70,+5,+75] / [−70,0,+75]` → native负世界Z，真实在Lux**身后**，由主角身体/裙摆/腿遮挡；R24[前后对照实拍](native/evidence/production/dance/r24/burst-before-after-Z.png)左R23巨大光柱压在前面，右R24光柱退到身后并被角色挡住。
  - Loop `dance_avatar` raw `[±70,0,−75]` → native正世界Z，真实在Lux**前方/朝向镜头**；原overlay后绘加色使她在前，用户允许“可以在前面”。R24[avatar实拍](native/evidence/production/dance/r24/avatar120-flipped.png)与R23[位置错误的版本](native/evidence/production/dance/r24/avatar120.png)可对照。两者仍使用原四层、原t43白反射外光/原t179各形态渐变内层、原颜色alpha、UV scroll/Fresnel和blend3/4，不新造材质层。
- **时序不变且实测通过：** [dance/r24-live/report.json](native/evidence/production/dance/r24-live/report.json)：Intro161帧ghost全部0，Loop411帧每帧16draws，旧一秒窗之后316帧与回绕30帧仍持续，Idle后0。原生runtime hash **52599393f4612771bd42dec584629fc7ef3abbb8edd2a4c657c7bd05c080c968**。十形态R24 [report.json](native/evidence/production/dance/r24-final/report.json)与[handedness gallery](native/evidence/production/dance/r24-final/all-ten-dance-ghosts-raw-handedness.png)全通过；R23的Dance报告标SUPERSEDED，不能用其证明空间位置。
- 回归：R24 `locomotion-stride-smoke`完整投影表+走廊trim通过、真实UI locomotion通过、真实逐帧stride-idle通过、raw Dance live/allforms通过；Win32 agent延用R23回执/合并版hash `9d567aea62c750fb7ae8583eae2d920290ec834ffe4fe35da2ed5588d707cd9a`。**R24取代R23。**

## R23：先限定横向+小幅纵向走廊，并修复仍会“停后滑行”的窗口命令积压；Dance严格改回原始Intro事件/Loop持续单粒子

### 1. 移动先限定为横向、小幅纵向，重新按真实发出位置量步幅
- `pickWaypoint`默认路线现在只生成左右横向、`|dy/dx|<=0.18`（最多约±10.2°，约18%的小幅升降），最多±10.2°；不再先随机全360°再靠裁剪变形。Harness显式`meta.target`及标定测试仍可直接指定方向。现场自主UI日志已见慢/常/快路线如 heading261.51°/94.26°/83.61°，升降比.149/-.074/.112，全部在走廊内。
- 投影标定表沿用原生真实透视数据；这次实测输入改用桌面发出的**高频实际物理目标坐标**对齐native帧，而不是把Win32 `GetWindowRect`的逻辑DPI粗量化位置当成真实位置（后者在非整数倍DPI会跳成粗台阶，显著高估漂移）。
- 另查出运动传输的真实问题：R22定时器在测试里多为31ms回调，R23将其提到8ms并让Win32 helper `timeBeginPeriod(1)`；实测每档/每次行走的回调中位间隔均**15–16ms**，接近native60fps。此前较慢回调造成500px/s时约15px一跳；现在按原生帧节奏平滑推进。
- **实机横向走廊结果** [stride-idle/report.json](native/evidence/production/stride-idle/report.json)（重新实测24次走廊步态：slow/base/haste各8个方向heading82/88/94/100/260/266/272/278°，另Homeguard1次；逐落脚单独回归）：

| 步态 | R22全部方向实测均值/中位/主样本最大 | R23横向小幅纵向实测均值/中位/最大 | R23平均着地踝屏幕跨度X/Y(px) |
|---|---|---|---:|
| Slow |6.74% /6.18% /13.05%| **2.74% /2.79% /5.21%** |13.42 /9.47|
| Base |7.90% /7.10% /19.22%| **2.46% /2.82% /4.20%** |13.50 /9.24|
| Haste |12.75% /11.81% /23.51%| **6.54% /6.36% /9.07%** |18.49 /6.91|

- 残余是实际投影脚踝轨迹的逐落脚测量，仍未宣称数学零漂移。Slow/Base已降到约2–3%；Haste横向较快、短程只有左脚步态进入观测窗，脚踝滚动曲线残余约6.5%。步幅倍率随heading按表求值，例heading82/88/94/100：slow .320/.296/.296/.318；base .587/.541/.538/.575；haste .346/.328/.336/.369。完整360°标定数据保留供后续继续；当前生产默认先交付走廊范围。

### 2. “Idle_IN后仍滑行”的另一真实原因：窗口移动命令积压，动画停了窗口还在追赶
- Raw `lux-light.bin`骨骼曲线确认Idle_In不是静止待机：7.433s Root位移范围x.126/y.294/z.557模型单位，包含大幅转身/迈步再回到Idle1起点；它没有事件、loop=0。R22仍不把Idle_In用于停步或待机（保持Idle1并锁下肢），另外把显式`clip Idle_In`请求也改为calm Idle1，防任何生产入口再触发原表演。
- **新发现R22潜在滑行根因：** R23把发送频率提高后，native逐帧trace显示动画已经切到Idle1、脚底相对窗口也完全不动，但Win32窗口位置仍从x1191一路追到1338，持续约1秒——这是`SetWindowPos`请求在agent管道中积压，动画停止后窗口仍在执行旧命令，肉眼看就是滑行。R22隐藏测试发送较慢未暴露，实际可见窗口更新可能比agent消费快而追尾。
- R23 `LuxWindowAgent`每个`move`回复带hwnd回执；main端每窗口最多**1个在途**、只保留**最新待发目标**，中间过期位置直接合并丢弃；行走结束时停止动画前等待最后一个真实move回执（`arrivalPending`），确认窗口实际到达目标再切Idle1。这样不会留执行尾巴，也不会因高频拖慢/堆积。Win32 helper保留1ms计时分辨率让timer平滑。
- **最终实测：** 25段到达后的静止区间共**1370个native帧**，全部clip Idle1、animSpeed1、previousSpeed0；窗口移动0，左右脚局部屏幕位移最大**0.000px**；Idle_In帧0。与R22相比帧数增多正是因为窗口不再停后追赶，稳定静止段更长更完整。`interaction`拖拽/点击、`window-stability`18段真实移动、`character-ui`OS可信操作、`autonomy-gaze`均在新回执/合并协议下通过。

### 3. Dance严格按客户端原始数据：Intro事件阶段不分身，Loop的dance_avatar持久单粒子才出现分身
- **R22的“全阶段持续分身、强制在她身后”是猜测，已撤销并标为SUPERSEDED。** 用户指出得对：必须看原始action事件，不是看哪个效果名字像分身。
- [r23-raw-client-timing.json](native/evidence/production/dance/r23-raw-client-timing.json) 保留KR/CN双档案解出的原始action/事件：
  - Sequencer `Dance`阶段为`Dance_Intro`(2.7s)→`Dance_Loop`(6.2666669s)。
  - **Dance_Intro原始事件没有dance_avatar。** `hideflash` fx130在frame59即**1.9666667s**出现在武器`Buffbone_Glb_Weapon_1`(detachable)；`dance_burst` fx45在frame75即**2.5s**出现在`Buffbone_Glb_Ground_Loc`。两者都是真实原有事件，R23继续由原action-event管线播放，不新造特效。
  - **dance_avatar** fx68只在`Dance_Loop`原始事件，无start/end（从Loop0开始，整个6.2667s clip生命周期内有效），挂model origin。四层Dancer_L/R、Dancer_inner_L/R的原始字段均为：`isSingleParticle=1`, `particleLifetime(ValueFloat)=-1`, emitter`lifetime=1`, no delay。
- **R21/R22消失根因：** 原语义`particleLifetime=-1`表示“活到发射器停止”，只有和`isSingleParticle=1`配对时是持久单粒子；emitter`lifetime=1`仅是发射窗，不是该持久粒子的存活时间。旧native把-1换成`until-delay=1`并在`age>=1`就跳过，所以只在Loop前1秒画分身。R23 `lux_vfx.cpp`对单粒子-1按持久粒子保留到所属action系统结束；其余有限寿命单粒子（hideflash.35s、burst.2s等）不变。
- **恢复原始绘制层：** 删除R22自己合成的“全舞常驻ghost记录”和pre-body强制背后pass。现在就是原`dance_avatar` action事件输出的4层skin，在主角之后按原作者blend3/4加色overlay绘制，可以在她前面；局部原始偏移(±70,0,−75)只随朝向旋转，不再强制遮罩/置后。这与用户“幻影分身可以在她的前面”一致。
- **R23真实窗口时序：** [dance/r23-live/report.json](native/evidence/production/dance/r23-live/report.json)：真实Electron动作`Dance`，**Dance_Intro 161帧全部0 ghost draws**；到Loop后**412帧每帧16 draws（左右各8）**，包括旧R22错误杀死粒子的t≥1s区间后316帧仍全部存在，跨循环回绕30帧仍存在；Idle后0。native累计`danceGhostFrames=412`恰等于Loop帧数，不是R22合成的573。
- **Intro视觉效果实拍：** [Dance_Intro-raw-VFX-timing.png](native/evidence/production/dance/r23-final/Dance_Intro-raw-VFX-timing.png)：1.5s普通动作无burst；1.9667s后hideflash动作；2.5s后 `actionFx`由1变2，2.65s可见原始地面爆发，此时ghost仍0。Loop才出现分身。
- **十形态raw Loop复测：** [dance/r23-final/report.json](native/evidence/production/dance/r23-final/report.json) 全部形态Loop的.1/.5/1.2/3/6.25s均有成对分身；Light/Magma/Nature16 draws，Dark/Fire/Storm8，Mystic/Ice/Air12，Water20；[十形态raw Loop gallery](native/evidence/production/dance/r23-final/all-ten-dance-ghosts-raw-loop.png)。R22的Dance证据全部明确标为已废弃。
- R23新native runtime hash `e278abe61b36dece9a8b20510e55f7adbba9b7362dd6fed91d87738932f47cef`；新Win32 agent hash `9d567aea62c750fb7ae8583eae2d920290ec834ffe4fe35da2ed5588d707cd9a`。**R23取代R22。**

## R22：步幅按真实透视投影重新锁定；Idle_In不再冒充停步待机；Dance双分身全程稳定在她身后

### 1. R20标定错在哪里：用的是世界Z轴，不是实际屏幕投影
- R20的`worldSpeed×199.16px/unit`把世界前向Z当成了垂直屏幕位移。实际镜头为35°透视、stageFit .35、俯视人物：地面深度运动被透视压缩，屏幕速度随朝向显著变化，而且朝向Y与屏幕行进方向不是同一角度。R20虽然使抽象公式残差为零，但真实屏幕里的落脚脚踝仍以约**慢走69.7%、常走69.9%、疾走58.2%**的请求速度向下拖行——之前把“公式自洽”当成“实测贴合”不够。
- R22 [locomotion-projection.json](desktop/locomotion-projection.json) 对每档步态从原生投影脚踝站立轨迹出发，把实测yaw0的落地期世界轨迹按每个0.5°朝向旋转，代入真实相机透视投影，再分左右脚回归屏幕速度并平均。自然屏幕速度（1360物理宽、100%）yaw0实测：Run_Slow **167.24px/s**（DIP133.80）、Run_Base **165.08px/s**（DIP132.05）、Run_Haste **543.65px/s**（DIP434.79）。不同行进方向自然速度可相差数倍，不能用一个恒定worldSpeed。
- `chooseGait(speed,{headingDeg,stageWidthDip,zoomPercent})`现在同时解：①朝向yaw，使该步态投影后的前进方向正好等于窗口2D路径heading；②该朝向下的有效自然屏幕步速，`rate=目标DIP速度/naturalDps`。例：慢/常/快走朝屏幕正下时rate **.8969/1.6660/.9200**；朝右下45°时 **.6693/1.2422/.6889**；朝右90°时 **.2933/.5353/.3281**。倍率随朝向变化是修正透视各向异性，不再用统一速率硬套。native步态倍率上限8→32以覆盖小舞台/缩放；保留Homeguard原创滑行rate1、无着地脚锁定的声明。
- 起始姿态不再滑动：新增`faceinst`把朝向原子对齐到投影解，native步态切换取消旧Idle/Run的淡入淡出；整个行走首帧起就是目标步态rate，native trace确认`animSpeed==previousSpeed== commanded rate`、facing等于解。窗口停止同样立即切calm Idle1，不留旧步态尾巴。朝向/倍率均为实际行走方向动态求值，不强行把所有路径掰成同一个方向。
- **独立实机测量** [stride-idle/report.json](native/evidence/production/stride-idle/report.json)：25次真实窗口行走（slow/base/haste各8方向+Homeguard1次），逐帧记录Win32真实窗口原点（GetWindowRect为逻辑DPI，乘Electron scale1.25转物理像素）、native animator速度、朝向、投影脚踝/足底像素。每一落脚过程单独回归，不再把多次着地混成平均速度。主样本脚踝世界屏幕残余漂移：Slow均值**6.74%**（中位6.18%，主样本最大13.05%）；Base均值**7.90%**（中位7.10%，最大19.22%）；Haste均值**12.75%**（中位11.81%，最大23.51%）。这是实际脚踝投影轨迹（包括脚跟脚尖滚动/抬脚在屏幕上的非线性），仍有小幅左右脚差异，不宣称数学零滑移；相比旧标定约58–70%的拖行已降到个位数到十几个百分点。25次中native实际rate与指令一致、previousSpeed也等于该rate，无旧动作混合。
- 独立标定审计 [locomotion/stride-calibration.json](native/evidence/production/locomotion/stride-calibration.json) 验证3档×24方向=72条heading→facing→naturalDps映射，平均屏幕残差0；Yaw0投影表与原生实测脚踝屏幕斜率逐档相差<.08px/s。旧R20滑移主要来自地面投影各向异性，修正后误差按逐落脚实测如实报告。

### 2. Idle_In是7.43秒表现动画，不是停步收尾
- 审计 [idle/audit-r22/Idle_In-contact.png](native/evidence/production/idle/audit-r22/Idle_In-contact.png) 显示Idle_In在窗口已停后仍完整表演转身、交叉腿、举杖等动作约7.43秒；这就是“没停下来”的来源，不是继续让这个演出循环或以旧速度播放。
- R22所有行走到达/限时动作结束/用户待机/非循环动作收尾统一回到**Idle1**，直接切换无淡出拖尾；native `AnimationPlayer`在Idle1时把Root/Pelvis/双髋/双膝上下/双足/双趾共14根下肢骨锁在标准Idle1静止姿态，保留Spine1以上躯干的轻微呼吸/表情，避免静止时脚底微移和抖动。Idle_In仅保留为显式原动画可查，不再作为生产停步过渡。
- **实测非动作脚锁定：** 25段到达后真实静止观测共**825个native帧**，全部clip Idle1、animSpeed1、previousSpeed0、窗口未移动；左右靴最低足底顶点屏幕坐标最大位移均**0.000px**（全窗口），任一Idle_In帧**0**。CLI独立捕获Idle1 t=0…7.4同样两脚屏幕位置完全一致，上身/杖仍自然活动。
- 自主走路/转头穿插修正：若她的自主转头（TurnL/R层）还没完成而自主计时已到，会等待turn-complete再起步，防止faceinst中断转头导致缺complete或走着转。

### 3. Dance双分身：原来只在每轮前1秒出现；现在全程在她身后
- 旧“afterFix”实际只保留原始`dance_avatar`事件的1秒有效窗口：捕获Dance_Loop t=0…0.9有分身，t=1.0/1.2/1.5/2/3/4/5/6全部0 draws，每6.2667秒新一轮又突现1秒——这正是时隐时现。旧验证只测了0.5/1.0边界且报告自己写了Light 1.0为0，现明确纠正。
- R22 [lux_engine.cpp](native/runtime/lux_engine.cpp) 在Dance_Intro与Dance_Loop全阶段从同一原始VFX包以固定有效采样持续取出原始Dancer_L/R及inner/edge层（保留各形态原作者颜色和层数），不再把有限事件寿命当成整支舞寿命。两分身偏移来自客户端原始location **(±70,0,−75)×unitScale**，并随角色facing yaw旋转，始终位于她的局部后方。
- 新增专用ghost绘制通道：先于主角色将分身画入场景RT，颜色仍按原效果加色累积、同时累积premultiplied alpha覆盖；主角色不透明身体最后写场景与深度，所以分身不可能盖到她的脸/身体上，透明舞台仍能正确显示两分身。此前是后在主角色之后画进独立加色层，合成天然在主角之上，不是“后方”渲染顺序。
- **实机无闪烁：** [dance/r22-live/report.json](native/evidence/production/dance/r22-live/report.json)：真实Electron/native窗口完整Dance_Intro→Dance_Loop，共**573个连续舞蹈帧**（Intro162、Loop411），每一帧**16次ghost draw、左右各8、behindPass=1、persistentSource=1、无缺帧/重帧**；其中旧会消失区间（Loop t≥1且<6.26）有315帧全部有分身，跨过6.2667s循环回绕后首段30帧也全部有；结束回Idle1后ghost draws归零。60fps实测。
- **十形态全检：** [dance/r22-final/report.json](native/evidence/production/dance/r22-final/report.json) 十形态在0.1/0.5/1.2/3.0/6.25秒均有均衡双分身、behind pass生效、持续来源生效。例如Light/Magma/Nature每帧16 draws、Dark/Fire/Storm 8、Mystic/Ice/Air 12、Water20。可视化[all-ten-dance-ghosts-after-1s.png](native/evidence/production/dance/r22-final/all-ten-dance-ghosts-after-1s.png)特意取旧会消失的t=1.2s，全部十形态仍清晰可见原色Lux居中、两分身在她身后；Light全过程[contact sheet](native/evidence/production/dance/r22/Dance_Loop-persistent.png)。
- 回归：locomotion-smoke真实UI四档通过；interaction约20s通过；character-ui可见窗口可信点击/输入通过；autonomy转头→等待完成→行走→到达通过；proactive真实Qwen/S1-mini通过并新增主动话语重复时重试、仍重复则本轮不发声。native runtime新hash见清单，agent未改仍`acd93d27…`。**R22取代R21/R20。**

## R21：拉克丝会主动开口交流——本地Qwen主动起话、尊重空闲、可真声说出

- **功能：** 生产版默认开启主动交流。她不再只在用户点击/提问后说话：在真正空闲一段时间后，会由本地人格模型主动想一句简短自然的话，经本地S1-mini整句合成，气泡与语音一起主动开口，尝试和用户交流。
- **主动生成：** `desktop/llm.cjs`新增`persona.initiate(context)`/`PROACTIVE_SYSTEM`：使用独立本地Qwen3.5-4B（不调用云端），提供当前形态、时段、安静时长、最近主动说过的3句避免重复；要求只输出一句自然简体中文口语，不输出动作名/JSON/标签，不提模型或提示词。`sanitizeProactive`清洗推理标签、引号/前缀、只保留一句且限长110字。主动话语不冒充用户消息，不触发强制造型动作。
- **克制/不打断：** main新增独立proactiveTimer。正常生产首次启动后约32–55s才可能首次考虑，此后约52–120s一次并带随机抖动；只在以下全部满足才真正开始：主动功能开、native与overlay就绪、persona本地模型ready、clip为Idle1且无motion/actionTimer/drag/transform、speech idle、菜单未处于输入状态、距最近一次真实用户交互≥12s。若此刻正在走/施法/说话，每约2.5s再看，不打断不叠音。一旦开始生成会清除普通自主漫游定时器，预留安静窗口；若生成期间用户点击、拖动、打开面板或说话，则token立即失效，结果丢弃不发声。生成/合成/播放期间不会同时启动另一轮自主行动。结束或取消后恢复常规自主行为并安排下一次；主动生成/语音错误静默记事件，不刷弹窗。
- **控制与可见状态：** 右击面板→“桌面”增加“拉克丝主动交流 · 开/关”按钮；切换即时生效，写入userData/proactive-setting.json，下次启动继续；关闭会丢弃在途思考。环境`LUX_NO_PROACTIVE=1`强制关闭；正常生产默认开；测试无自主模式`LUX_NO_AUTONOMY=1`默认不启用，只有`LUX_PROACTIVE_TEST_FORCE=1`才强制用于端到端验证。Host pulse的`proactive`/`ui.lastProactive`暴露最近阶段；事件`kind:'proactive',phase:thinking|speaking|done|cancelled|discarded|error`。
- **真实生产链实测（无用户请求）：** [proactive/report.json](native/evidence/production/proactive/report.json)、[messages.jsonl](native/evidence/production/proactive/messages.jsonl)。实际独立Qwen3.5-4B生成：“下午的阳光真暖和，你现在的感受怎么样？”（Light形态，思考约1.524s）。随后真实S1-mini一次整句合成17字符单元，音频4.133秒，17/17逐字显示并播放完成。准备期DOM只显示`…`/“正在准备整句 …”，播放期模型脚注隐藏、只显示首字“下”。此轮没有任何用户speak/action请求。实际测试脚本`proactive-speech-smoke.cjs`强制短间隔/仅1次（避免自动反复），非生产频率。并验证面板按钮从开→关、持久化false、再开→true。真实截图[proactive-speaking.png](native/evidence/production/proactive/proactive-speaking.png)。
- **实机真实主动开口：** R21重载后未发送任何speak/action请求，helper加载后约48.5秒她主动思考，1.757秒生成“下午的阳光真温暖，你此刻也在享受着这份明亮吗？”，随后实际S1-mini合成/播放完成；完成后常规自主行走自动恢复。[R21实机host日志](native/evidence/production/dsh-live/host-lifecycle-r21.jsonl)记录proactive-thinking 09:55:05.798Z→speaking 09:55:07.555Z→done09:55:21.512Z，之后09:55:35.304Z自主walk-start。
- **回归：** production-host通过14/14真实语音；interaction通过约20s；character-ui可见窗口OS/可信点击输入通过；locomotion四档标定通过；自主漫游回归显式关闭主动功能以隔离测试。native runtime/agent未改，仍`fa1ad945…`/`acd93d27…`。**R21取代R20。**

## R20：步行位移与步幅/步频不一致——重新测量落脚期足底速度；Homeguard误把滑行当步态

> **用户反馈走路时移动与步长不一致。** 位置移动本身准确（R19 live记录67次到达，实际/计划位移平均0.999888），错的是动画步频标定及Homeguard模式。

- **步态原理：** 原地Run动画里，着地脚相对于身体以固定速度向后滑；窗口/角色向前移动速度必须等于“落脚期向后速度 × 动画倍率 × 当前可见每世界单位像素”。不等时脚底在世界坐标中向前/向后漂，即打滑。
- **旧标定误差：** 旧常量slow2.7705/base2.7515/haste6.524/homeguard.462没有用一致的落脚期样本重算。用原生foot-trajectories对低脚着地样本线性回归z速度，左右脚对称半个周期：slow11+11帧=2.6698/2.6482→平均**2.6590**；base11+11帧=2.6814/2.6669→**2.6742**；haste5+5帧=7.8852/7.8032→**7.8442**。旧倍率造成脚底滑移：slow约4.02%、base约2.81%、**haste约20.24%**（400DIP/s命令下动画脚 conveying约481DIP/s，显著滑步）。
- **R20标定：** `locomotion.cjs`改为上述实测worldSpeed；main按`rate=target/(worldSpeed*pxWorld)`重算，在100%时slow rate .28325、base .51634、haste .32005；脚底相对屏幕速度与位移速率精确相消（残差<.005DIP/s，仅四位小数舍入）。125%/75%等缩放场景重算同样零残差，不再出现旧倍率/原生speed8上限问题。
- **Homeguard特殊修复：** 原`Run_Homeguard_Loop`4.633秒是脚踏法杖滑行/摆动的原创表演（双脚一起画弧，没有交替着地脚），不能套用足底stride公式。旧实现以worldSpeed.462硬算rate8.151→native clamp8，把4.633s循环压成**0.579s**，疯狂抖动却只走600DIP/s，确实“移动与步长不一致”。R20明确`strideBased:false,motionMode:'staff-glide',animationRate:1.0,worldSpeed:null`：IN入场和Loop保持原创tempo，位移仍按请求的600DIP/s直线平滑滑行；不再宣称也不强行按脚底锁定。
- **实测证据：** `locomotion-stride-smoke.cjs`通过并生成[locomotion/stride-calibration.json](native/evidence/production/locomotion/stride-calibration.json)，含旧滑移百分比/新残差/缩放检查。真实窗口UI输入locomotion回归通过：[report.json](native/evidence/production/locomotion/report.json)：slow119.68DIP/s、base218.50、haste394.82，均约在±1.3%内；Homeguard速率1但完成全程平均583.61DIP/s（短步行受到达报告时钟/整数像素影响在测试容差内），clip为Run_Homeguard_IN→Loop原创tempo。测试改为按到达位移/时间认可权威均速，renderer screenX短采样仅作参考，之前短采样虚假显示80%的误报已去除。
- **产物：** native runtime/agent不需重改，仍`fa1ad945…`/`acd93d27…`；desktop locomotion/main/test/docs改动。新包**R20**取代R19。

## R19：语音不通顺根因——R18逐字/逐词独立合成16次后拼接；改为整句一次S1-mini连续生成

> **用户反馈R18语音仍不通顺，反馈正确。R18虽然解决了“等全部音频就绪才开口”，但音频本身是逐字独立生成后拼接的，发音自然度被破坏了。**

- **根因：** R18 `speak()`按`spokenUnits`把中文逐字/英文逐词分别调用本地S1-mini：测试句16个单元=16次独立推理，再把16段各自包含起音/收尾静音的WAV插入15段28ms纯静音合成一段。每个汉字都像单独念的短词，失去词间协同发音、连读、语调走向和整句节奏；尾静音叠加把同一句拉得很长。R18实机同一句音频11.055秒，正常整句仅4.087秒；这是明显拖慢/割裂，不只是风格差异。
- **R19修复：** `speak()`把完整原文（去控制字符/trim/最多250字）**一次**传给`textLanguage(line)+'_form'`的S1-mini LoRA，直接播放模型返回的原始连续PCM16 WAV。`synthesisCalls:1, synthesisMode:'whole-sentence', boundaryJoins:0, gapMs:0`。不再逐字推理、不再拼接、不再加任何静音、不再拉伸/重采样。语音停止/新请求仍由generation取消保护。
- **文字显示：** 语音不切分；气泡仍按真实音频播放时钟逐字揭示。S1-mini不提供word timestamps，因此用新的`utterance.speechSchedule()`把**该段真实音频总时长**按汉字/拉丁音节组/标点停顿权重分配为单调文本时间表，仅控制显示，不改音频。新`utterance-prosody-smoke.cjs`通过；进度仍16/16、displayText逐字可增长。
- **R18正确保留：** 整句合成完仍停在`synthesizing/prepared-sentence`，气泡只有`…`和“正在准备整句 …”；PowerShell完整Load WAV并发出启动标记后才进入speaking吐首字；无模型文字。
- **真实S1-mini生产实测（R19）：** [voice-prosody/report.json](native/evidence/production/voice-prosody/report.json)对比归档R18基线。同一句“道路已经显现，我要选定自己的命运了。”：R18 16次合成、15接缝、420ms人工静音、音频11.0548s、墙钟播放11.119s；R19 **1次合成、0接缝、0人工静音**，模型直接输出44.1kHz PCM16、180224帧，音频**4.0867s**、墙钟播放**4.146s**，时长降为R18的37%，端到端production-bridge用时由约44.6s降到约27.5s。完整合成后仍等205~208ms直到SoundPlayer.Load成功启动标记才吐字。准备期DOM：text:'…',note:'正在准备整句 …'；播放期DOM：text:'道',note:'',noteHidden:true。
- **证据/试听：** [r19-whole-sentence.wav](native/evidence/production/voice-prosody/r19-whole-sentence.wav)（真实生产`render`输出，360492 bytes、4.087s）；[R18旧proof归档](native/evidence/production/voice-prosody/r18-stitched-proof.json)与[R19 proof](native/evidence/production/voice-prosody/r19-whole-proof.json)。用户可通过听这段整句验证自然度，结构和时间证据不能替代主观听感，因此如实区分。
- **其他回归：** production-host通过，真实DSH语音回复 `s1mini-zh_Light` 14/14可听单元，时长由旧拼字9.42s降到3.72s；interaction通过约20s；character-ui通过（准备期无模型，点击/输入/OS路由继续）。native runtime与agent未改。**R19取代R18。**

## R18：生产版语音门槛——整句+整段音频真正就绪并由播放启动回调后才吐字；气泡去模型元数据

- **需求/问题：** 用户要求进入生产版调试：每次说话前必须等整句台词和整段音频都准备完才开始；聊天气泡不显示模型。
- **原先状态：** R9以后确实先逐字合成整句、拼成单个PCM16 WAV；但main在写WAV后立刻上报`value:'speaking'`，此时仅PowerShell启动/加载SoundPlayer阶段，气泡正文为空，footer却显示`S1-mini · zh_Light · 时长`。`playWav`还有500ms兜底会提前触发吐字；若慢机器加载>500ms，文字可在实际出声前开始。气泡还存在`Qwen · 正在思考`和`S1-mini`语音笔记，以及模型不可用字样。
- **R18修复（speech gating）：**
  1. 全部单元合成、拼接、写入单个WAV成功后，状态仍是`value:'synthesizing', phase:'prepared-sentence'`，`audibleUnits:0, displayText:''`。气泡仍只显示`…`和“整句语音已就绪 …”。
  2. `playWav` PowerShell改为先`SoundPlayer.Load()`解包整个WAV，再输出`LUX_AUDIO_START`并立即`PlaySync()`；只有stdout收到该标记才调用onStart。
  3. 删除500ms自动开始兜底；改成15s启动保护，未等到真实标记就报错而不冒充播放。`updateDisplay()`只在onStart后从0音频时钟推首字并转入`value:'speaking'`，后续逐字按真实播放时钟。
  4. 通知也移入真实启动回调。停止/新句取消仍使旧回调无效。
- **R18修复（bubble no model）：** 气泡所有模型/引擎/音色名清除：准备时只显示“正在准备整句 n/N …”（初始“正在准备整句 …”），就绪时“整句语音已就绪 …”；开始播放后`<small>`完全隐藏，只显示真实逐字正文。人格等待改“正在思考 …”，失败文案改“我刚刚走神了，请稍后再试一次。”；不再有`Qwen · 正在思考`、`S1-mini`、`zh_Light`、GGUF或“模型不可用”出现在气泡。Voice设置面板仍保留实际引擎/模型配置，不属于气泡。
- **真实生产S1-mini回归（不是mock）：** 重新跑`production-bridge-smoke.cjs`最终通过。[production-bridge.json](native/evidence/production/production-bridge.json) speechProof：完整16单元合成；`preparedAt 08:45:52.160Z`仍为synthesizing/prepared-sentence、audible0、displayText空、duration11.0548s；**222ms后**才在`08:45:52.382Z`由Load成功后的播放启动标记发出首个speaking状态，此时audibleUnits1且正文首字“道”；16次进度全为实际时钟，done16/16；首字到idle墙钟11.119s对音频11.0548s，单WAV无中途再合成。准备期真实DOM：hidden:false,text:'…',note:'正在准备整句 1/16 …',noteHidden:false；播放期DOM：hidden:false,text:'道',note:'',noteHidden:true。断言准备期间任何模型关键词均不存在，播放期间正文非空且无footer。
- **其他回归：** production-host通过（真实Qwen路线语音回复，s1mini voice，14/14 audible units，9.42s）；interaction通过约20s，拖动/气泡准备文案仍然“准备整句”且播放前正文只省略号；character-ui通过（可信点击/输入、气泡准备期note实际为“正在准备整句 0/13 …”不含模型；OS点击路由/色彩键显示继续）。native runtime、agent未改仍`fa1ad945…`/`acd93d27…`。**R18取代R17。**

## R17：R16仍有的“不明显黑色蒙版”——气泡/面板外阴影被窗口shape裁成硬边暗矩形

> **R16消除了黑线，但用户指出还有不明显的黑色蒙版，反馈正确。** 真实GDI桌面捕获确认那是气泡阴影被裁切的残留；R17去掉全部跨shape顶层阴影。

- **真实现场：** R16截图[subtle-mask-before-bubble.png](native/evidence/production/input-surface/subtle-mask-before-bubble.png)及放大[subtle-mask-before-bubble-zoom.png](native/evidence/production/input-surface/subtle-mask-before-bubble-zoom.png)中，气泡周围有硬边的深色半透明矩形/底边暗带。此前只盯住了R14的alpha整窗黑底；R15 colorKey确实去掉整块黑底，但没有处理CSS阴影被R13 shape截断。
- **根因：** `#bubble`的`box-shadow:0 4px 22px #05092055`、`#panel`的`box-shadow:0 14px 42px #020616b8`都向DOM外框外扩22/42px，而`syncInputShape`只在外框加2 DIP。窗口区域以外的阴影被裁掉，区域以内残留暗影就成带硬边的半透明矩形，像一层薄黑蒙版；`#bubble::after`尾尖也越出框约6px被裁。这是纯前端绘制错误，不是材质/色彩或native colorKey。
- **修复：** `#bubble,#panel {box-shadow:none}`，不再绘制越出shape的任何顶层阴影。`syncInputShape`对气泡使用pad10 DIP以完整包含尾尖伪元素；hitbox/panel仍pad2，输入区域仍很小。内部opaque面板的子元素阴影不越界保留。旧label继续display:none。
- **修复后证据：** 同一可信hover+实际拖动+气泡/面板状态，用真实桌面像素捕获：[修复后气泡放大](native/evidence/production/input-surface/subtle-mask-after-bubble-zoom.png)边缘干净清晰，无暗色矩形；[修复后完整面板](native/evidence/production/input-surface/subtle-mask-after-panel.png)无硬边暗halo。character-ui新增计算样式断言bubbleShadow:none、panelShadow:none、labelDisplay:none；气泡shape宽度必须包含尾尖+10；OS路由/可信按钮点击输入继续通过。运行时native与agent无需再改，仍`fa1ad945…`/`acd93d27…`。**R17取代R16及所有旧包。**

## R16：拖动上方黑线真正根因——`#label`悬浮名牌在窗口区域外被裁切，只留下黑影线

> **R15仍存在该线，用户再次指出。R16已用真实鼠标hover+GDI桌面像素捕获复现修复前/后。** 之前只移除`#hit`的outline/box-shadow并拿DOM合成事件截图，没有覆盖浏览器`:hover`，所以漏诊；向用户道歉。

- **真实复现：** 可见真实main窗口，用Electron可信`sendInputEvent` mouseMove到角色中心，等480ms触发`:hover`，再持续拖动并直接捕获桌面像素（不是`capturePage`透明图）。修复前[真实桌面hover截图](native/evidence/production/input-surface/black-line-before-hover-crop.png)与[拖动中截图](native/evidence/production/input-surface/black-line-before-drag-crop.png)能看到角色上方、DSH文字上方一条突兀的黑色水平线。
- **真正根因：** 旧`#hit:hover~#label`悬浮名牌，label定位DIP y≈358..391、宽208高33；它的圆角牌+`box-shadow:0 3px 15px #0005`向下延伸到R13窗口区域顶边y389以内。但牌体在shape区域外，Electron只把区域以内的阴影下端画出来，区域外透明/文字被裁掉 → 一条横跨顶边宽度的黑影线。实际鼠标在`#hit`上按住拖动时`:hover`持续成立，所以整段拖动都能看到。R12-R15移除的outline/box-shadow只是附加装饰，从未处理这个label。
- **R16修复：** `#label{display:none}`并删除`:hover~#label`显示规则，停用旧悬浮名牌。它不是按钮/输入，不影响功能；形态/名称在面板header中仍有。现在shape外不存在任何有意绘制元素，无裁切黑影。
- **修复后证据：** 同一可信hover+拖动脚本、同一真实GDI桌面捕获，[hover后截图](native/evidence/production/input-surface/drag-hover-after-fix-crop.png)与[拖动中截图](native/evidence/production/input-surface/drag-during-after-fix-crop.png)黑线消失，背景DSH文字透出正常。character-ui回归新增：可信mouseMove后等480ms，`#label display:none`且宽高0；moving期间outline/boxShadow none；OS路由仍只在角色/气泡/面板接收鼠标；可信按钮/文本输入通过。原生分层colorKey角色正常显示约60fps。
- **R15黑色蒙版复验补充：** 解锁后已实际GDI捕获[整窗现场](native/evidence/production/input-surface/live-r15-current.png)：桌面与DSH窗口从透明区透出、Light角色与气泡正常、无黑底蒙版；R15 colorKey修复有效。R16保留它及R14原生点击穿透。当前R16 runtime不变`fa1ad945…`，agent不变`acd93d27…`，变更只在前端label隐藏与回归。
- 新包**R16**取代所有旧包。

## R15：R14黑色蒙版根因——LWA_ALPHA255把无重定向DComp表面变成不透明黑底，改用LWA_COLORKEY

> **R14的点击穿透方向保留，但R14不能继续使用：其分层方式导致用户看到角色上方/周围黑色蒙版。**

- **是什么：** R14把DComp原生窗口变为`WS_EX_LAYERED|WS_EX_NOREDIRECTIONBITMAP`后调用`SetLayeredWindowAttributes(hwnd,0,255,LWA_ALPHA)`。alpha255把整个无重定向层声明为不透明；透明区域没有桌面可透出，露出黑色表面，所以出现黑色矩形蒙版（尤其在角色上方及VFX/透明边周围可见）。不是角色材质变黑，也不是新的UI气泡。
- **修复：** R15将分层属性调用改为`SetLayeredWindowAttributes(hwnd, RGB(0,0,0), 0, LWA_COLORKEY)`，以纯黑作为透明色键，不再用alpha255填成不透明。透明背景恢复桌面透出和点击穿透；角色、collar、特效的非黑绘制像素保留。其余R14的`WS_EX_LAYERED`、`WS_EX_TRANSPARENT`、`WS_EX_NOACTIVATE`、`EnableWindow(false)`及overlay局部Win32命中区保留。
- **最终证据：** [input-surface/report.json](native/evidence/production/input-surface/report.json)记录R14 alpha黑底原因、R15 `colorKeyed:true`回执、扩展样式0x082800A8、角色窗口仍呈现（hidden real Electron回归window.json passed:true、133帧、60.53fps）；旧的R14 alpha报告保存为input-surface/report-r14-alpha.json不覆盖历史。R14的透明区路由实测在R15保持同一分层透明基础；检查时Windows已锁屏(LogonUI)，没有伪称在锁屏上取得新截图。R14拖动黑线修复（去掉outline/box-shadow，ui-dragging.png干净）继续保留。
- **产物：** native runtime仍`fa1ad945…`；R15 LuxWindowAgent.exe 8704 bytes、SHA-256 `acd93d27fc0be1269e5781be1711cf1552ef8942a285f1c6c2e8e14b26f676bd`。**R15取代R14/R13。**

## R14：纠正R13的误判——DirectComposition显示窗必须真正分层点击穿透；移除拖动黑线

> **R13已被R14取代，用户明确反馈R13“完全没有解决”且拖动出现黑线，反馈正确。** R14找到R13漏掉的关键：原生DComp窗口没有`WS_EX_LAYERED`。我们自己在R13留下的OS探针其实已显示透明点仍`WindowFromPoint`命中原生窗口，却错误地以“跨线程HTTRANSPARENT限制”解释过去；这不是可接受的验证，向用户道歉。

- **R13为什么仍挡鼠标：** R13只把原生窗口`EnableWindow(false)`，并按它已经有`WS_EX_TRANSPARENT`及返回`HTTRANSPARENT(-1)`推断可穿透。实机上它仍是DirectComposition顶层窗，没有`WS_EX_LAYERED`；这种DComp窗口在透明像素的真实跨进程桌面前台命中/合成链中仍可拦截，`WindowFromPoint`也持续返回它（enabled:false）。禁用输入窗口并不会自动把点击交给下面不同进程的窗口；HTTRANSPARENT在跨线程的提升并不成立。于是用户仍无法与下方应用的按钮/输入框交互。overlay形状本身是有效的，但仅做这一半不够。
- **R14修复——原生DComp窗添加真正分层透明属性：** `LuxWindowAgent.exe`新增`passive hwnd`，在原生ready后对显示窗一次性：加`WS_EX_LAYERED(0x80000)`、保留`WS_EX_TRANSPARENT(0x20)`、增加`WS_EX_NOACTIVATE(0x08000000)`，`SetLayeredWindowAttributes(alpha=255)`，最后`EnableWindow(false)`。扩展样式由`0x002000A8`变为`0x082800A8`，主进程解析并报告`native-display-only {disabled:true,layered:true,transparent:true}`。这使DComp的透明像素参与DWM逐像素命中，display-only窗口完全从实际桌面前台命中中跳过；不再依赖HTTRANSPARENT跨线程假设。
- **R14 OS级复测（与R13关键区别）：** 可见真实窗口的`WindowFromPoint`在透明角落、透明区、面板与hitbox空隙现在返回**下方DSH/桌面的窗口**（例如`Chrome_RenderWidgetHostHWND` pid为DSH renderer、或`SysListView32`），**不再返回ElementalistLuxNativeD3D12**。在角色hitbox、可见面板按钮区、可见气泡内部仍返回Electron overlay renderer，控件可点击。原始值见[character-ui/report.json](native/evidence/production/character-ui/report.json) pointerProof.osWindowFromPoint；[input-surface/report.json](native/evidence/production/input-surface/report.json)记录样式前后值。
- **确认分层后角色仍真实可见：** 对live native窗口矩形做GDI读取/截图[input-surface/live-layered-native.png](native/evidence/production/input-surface/live-layered-native.png)，可看到透明桌面背景上的Light角色、collar/光环与VFX完整，未黑屏；native `window.json`同时passed:true、约177帧/60.5fps、DirectComposition/PREMULTIPLIED。`WS_EX_LAYERED`没有破坏D3D12/DXR呈现。
- **拖动上方黑线修复：** 根因是R11拖拽反馈CSS `.moving #hit { outline:1px dashed …; box-shadow:0 0 24px … }`。R13真实窗口区域只在hitbox内时，这个外扩的轮廓/阴影被窗口区域在顶缘硬裁切，显示成一条黑线。R14完全移除moving态的outline/box-shadow（不画任何拖拽框）。`interaction-smoke`现会在真实拖动进行中暂停，断言`stage.moving=true`、`outlineStyle:none`、`boxShadow:none`，抓取[ui-dragging.png](native/evidence/production/ui-dragging.png)为干净透明画面，再完成原拖动/语音准备回归；通过。
- **R14回归：** character-ui可见实窗OS探针+可信点击面板语音标签+聚焦聊天输入框+insertText通过（native layered/disabled）；interaction通过约20s、拖拽期间无框线/无problem、49次区域核对good；window-stability18次行走已在前轮通过，R14改动仅native呈现样式/agent passive；production-host与dsh-load-recovery在R13已通过，R14重载live再检查native分层确认与正常响应。实际用户应重新测试下方应用按钮/输入；若仍受阻，下一步方向应是移除原生独立顶层窗而非继续修改overlay ignore状态。
- **产物：** native runtime不变`fa1ad945…`；LuxWindowAgent R14大小8192 bytes、SHA-256 `ceb4517e3da1272b8df88ba9541106657fad9a949bd3b0eff8fa1275536ac0fd`。新包为**R14**，R13立即废弃。

## R13：虚拟窗口遮挡鼠标/无法点击按钮输入——用真实Win32输入区域限定可点击范围

> **R12已被R13取代。** R12的长时窗口稳定修复有效：用户又实际运行约3小时后，日志记录379次行走、743次转向、384次Win32矩形核对全部good、stderr0字节、无窗口增长/无崩溃。新问题是输入命中范围，不是再次膨胀。

- **用户报告：** 虚拟窗口遮挡鼠标，按钮点击/输入受阻。R12实际日志显示真实鼠标 hover/5次drag等，故不是完全无响应；问题出在“小UI交互却让整块透明大窗接收输入”的架构。
- **根因：** R12虽然默认`setIgnoreMouseEvents(true,{forward:true})`，一旦指针进入角色hitbox/面板/气泡，main就调用`setIgnoreMouseEvents(false)`。Electron此API只能对**整个透明BrowserWindow**生效，所以进入任何小交互区都会让整块约1092×1091 DIP窗口临时接收鼠标。离开时又依赖renderer再收到mousemove来发false；窗口自行走过静止鼠标/快速切换/滞后时可能仍把透明部分纳入命中，点击与输入被吞。另原生D3D顶层窗只依赖`WS_EX_TRANSPARENT`+`HTTRANSPARENT`，从未禁用输入窗口。
- **修复1——真实非矩形Win32输入区域：** renderer的`syncInputShape()`根据实际可见交互DOM发送`ui-shape`；main `applyOverlayShape()`调用Electron `setShape(rects)`安装Win32 window region。初始只有角色hitbox（约192×318 DIP）；打开菜单才并入面板；显示气泡才并入气泡；隐藏/关闭立即移除。透明空白、角色与面板间空隙、未显示区域从OS命中区域物理剔除，不再用“整窗ignore开/关”来模拟局部穿透。renderer的`pointerRegion`现在只报告hover/拖动状态，不切换整窗输入。
- **修复2——原生显示窗彻底不接输入：** `LuxWindowAgent.exe`新增`disable hwnd`：对显示-only的D3D窗口调`EnableWindow(hwnd,false)`，主进程native-ready即执行。保留原`WS_EX_TRANSPARENT`/`WM_NCHITTEST HTTRANSPARENT`；被禁用后渲染继续实测173帧/60.33fps、window.json passed:true，鼠标键盘输入不再归它。
- **OS级输入区域实测（不是只看JS状态）：**
  - 对真实`GetWindowRgn`查询并以带ID的异步回复核对（避免快速shape更新时陈旧回复误报）：Idle region `SIMPLEREGION` x547 y486 **241×398物理像素**（125%下192×318DIP，相对1360²整窗仅5.2%面积）；打开面板 `COMPLEXREGION`，真实两段区域并集包围盒677×806物理；显示气泡 `COMPLEXREGION` 324×508物理。最终证据在[character-ui/report.json](native/evidence/production/character-ui/report.json) pointerProof.win32Regions。
  - `interaction-smoke`快速拖拽/菜单/对话期间记录61次shape变化、49次区域核对全部good，problem事件0；最终drag框仍1088×1088DIP/Win32 1360×1360。
  - **可见实窗的Windows `WindowFromPoint`**：探针落在角色区、可见面板按钮区、可见气泡均返回Electron overlay的`Chrome_RenderWidgetHostHWND`/root命中；落在透明区和命中框与面板之间的1px真实空隙均不返回overlay（指向被禁用、返回HTTRANSPARENT=-1的原生显示层；跨线程WindowFromPoint仍可列出该禁用层，系文档化限制，不表示实际鼠标事件送达）。证据 pointerProof.osWindowFromPoint。
- **可信输入实测：** 用Electron `webContents.sendInputEvent`真实注入mouseMove/mouseDown/mouseUp，成功点击面板“语音”标签（选中index2，中文界面实际标签“语音”）；再次点击聊天输入框，`document.activeElement`为INPUT#chat，随后Chromium `insertText('Lux input OK')`成功，`#chat.value`完全一致。证明非透明小区域里的按钮可点、输入可聚焦可输入；JS状态不再能遮挡外部区域。`trustedControls.passed:true`、[character-ui截图](native/evidence/production/character-ui/character-bound-ui.png)。这是保留的UI测试，不更改用户输入内容。
- **回归：** interaction通过19s；character-ui通过（可见实窗OS探针+可信按钮/文本输入）；window-stability 18次真实行走/8515DIP通过，Win32始终600×600/tracked480×480/tile错误0；production-host通过，DSH desktop/zoom/angryR/read/idle/speak/status与14/14语音单元正常；dsh-load-recovery通过，杀renderer后新overlay重新安装shape、杀helper后重启native再次disabled且区域检查good、无problem；原生runtime未改仍是`fa1ad945…`。窗口辅助程序R13 SHA-256：`95fa54171bc4d613cf3de0289be700bd80d70debd1fce7165acb7dc89a1a1185`。
- R12真实会话诊断保留于[input-blockage-r12/report.json](native/evidence/production/input-blockage-r12/report.json)，供核对不是把用户输入问题误归因于窗口增长。新包为**R13**，请勿继续使用R12。

## R12：修复实机长时运行后透明overlay窗口不断膨胀导致渲染器崩溃/消失（全面调试）

> **R11已被R12取代。** R11的collar稳定、鼠标穿透和稳定角色锚点UI保留；但实际离开电脑约44分钟后，Lux从桌面消失。保留的实机日志查明确有严重长期运行缺陷，不是“用户退出”。本版修复并增加压力回归。

- **真实现场故障（不是推测）：** [window-growth-failure/report.json](native/evidence/production/window-growth-failure/report.json)及同目录保留原始C:\Users\m3evo\.dsh\elementalist-lux日志。R11启动overlay初始`1088×1088 DIP`；第一次自动行走结束即变成`1224×1242 DIP`；随后每次行走继续增长，最终到`7201×7316 DIP`（宽×6.62、高×6.72）。Chromium stderr累计**477条**`tile memory limits exceeded, some content may not draw`，最后04:28:47Z进程消失且主机把IPC断开记作intentional，未自动拉起。用户的“全面debug”首先定位并修复此问题。
- **根因1：** `desktop/main.cjs`在行走每个16ms tick调用Electron `overlay.setPosition`移动透明、无边框、topmost、125%缩放的BrowserWindow；Electron报告窗口bounds随每次移动累计增长，不只是坐标系偏差，而是真实窗口/渲染视口越来越大，直到tile内存耗尽。原生D3D窗口本身一直保持1360×1360，未被污染。拖动也使用同一危险路径。
- **修复：** 两个窗口都改用已有`LuxWindowAgent.exe`的Win32 `SetWindowPos(SW_PAINT|SWP_NOSIZE|SWP_NOZORDER|SWP_NOACTIVATE)`按物理像素移动，**从不改变窗口大小**。main保存`overlayHwnd`与权威`overlayBox`（固定DIP），每次走到达后向agent发`rect`读取真实`GetWindowRect`并与预期物理尺寸核对，日志`overlay-bounds-check`、状态`overlayBoundsCheck`；拖拽也采用相同无 resize 路径。OS实际位置与Electron renderer的`window.screenX/screenY`均已实测同步移动。
- **根因2：** `ensureAgent()`创建的长寿子进程stdout从未消费；持续行走每tick一行JSON最终会填满管道、反压阻塞移动。R12持续读取、按行解析并清空，同时用它采集OS矩形核对结果。
- **根因3/看门狗加固：** main在`process.on('disconnect')`以前会走正常shutdown路径并上报`shutdown`，主机因此标记intentional而不再看门狗拉起。现在非预期IPC断开静默清理，不发送正常shutdown通知，让主机走重启；用户菜单/托盘明确退出、主机主动stop仍保持原语义。Electron45 `console-message`监听改为新事件对象单参数，消除了桌面stderr反复出现的deprecated警告。
- **压力回归（真实Electron main+真实Win32 window+真实D3D native）：** [window-stability/report.json](native/evidence/production/window-stability/report.json) 强制18次真实行走，覆盖haste/base/homeguard/slow，总位移约8015 DIP。tracked `overlayBox`始终480×480（native600物理、125%），真实Win32矩形始终**600×600**，renderer innerWidth/innerHeight始终480×480，无任何problem事件，Chromium tile-memory错误**0**。`interaction-smoke`真实拖动后tracked1088×1088、Win32实测1360×1360，无漂移。`autonomy-gaze-smoke`再次确认原版TurnL/TurnR自主转头及真实行走，agent返回600宽物理矩形且good。
- **R12实机复验：** 重载后日志显示原生/overlay/llama均响应，desktop-stderr为0字节（无deprecated/tile警告）。实机已再次自主右转、左转并完成至少两次真实行走：04:40:35Z–04:41:02Z期间tracked始终`1092×1091 DIP`（该启动实例Electron包含4/3 DIP不可见边框，初始即1092×1091而非R11的1088），实际Win32 `1364×1362`与预计1360的容差内且两次检查均`good:true`，没有继续膨胀。当前R12进程PID native8676/helper7088/model11500。[R12实机日志](native/evidence/production/dsh-live/desktop-lifecycle-r12.jsonl)。
- **完整回归（最终main）：** interaction通过（19秒，poke/drag/menu/choice/panel/voice UI）；character-ui通过（可信Electron `webContents.sendInputEvent` mouseMove到角色中心→仅命中区claim→透明角释放；面板/气泡claim及关闭释放；hitbox500ms零漂移、气泡450ms零漂移）；production-bridge通过（最终语音16/16准备、单WAV连续播放，final报告实测见production-bridge.json）；production-host通过（DSH `/lux`接口、zoom、angry R、read、idle、speak、status，14/14语音单位）；dsh-load-recovery通过（自动启动、杀renderer后UI重建、杀helper后watchdog重启）；transformation/turn最终native fa1a报告通过，Light回变collar仍191/191帧稳定，其他形态不启用；R10目标形态原始enter动画和目标形态VFX完整保留。
- **产物：** native runtime未因本轮桌面修复而改动，仍是`fa1ad945d7ba255b9a3d86d360e54e7147e881ff6f49de5faa2418c430658034`（1,128,960 bytes）。新生产包为**R12**，请勿继续分发已被取代的R11 zip。

## R11：Light回变collar防甩穿模 + 透明窗口真正点击穿透 + UI绑定角色轮廓

- **Light回变collar剧烈摇晃/穿模：** 原因在原始Light `Transform_End` 的`Collar`旋转轨道，96个关键帧从约37.29°剧烈扭到131.22°，Light大光环在回变时甩动、穿过头发/肩颈。旧Canvas companion曾手动把collar固定在Idle1的稳定肩部方向，native R10忠实播放原始轨道后把这个已知瑕疵带回来了。现在`AnimationPlayer::stabilizeLightCollar()`仅对**Light目标变身**启用：从Idle1 t=0采样稳定collar局部四元数（约52.45°，归一化`[0.3637,-0.2508,-0.0069,0.8971]`），在`sampleLocalPose()`完成原始动画/加性裙摆后仅覆盖`Collar`的旋转，不透明替换其他骨骼也不改任何其他形态动画；`Transform_End`完成时立即解除。实际Fire→Light窗口191个变身帧全部`collarStabilized=true`，[collar报告](native/evidence/production/collar-bounds/report.json)；同一时刻t=.25原始vs稳定只改变collar/头发局部10,155像素、边界[609,351,812,567]，见[对照图](native/evidence/production/collar-bounds/collar-stabilization-compare.png)和[完整稳定序列](native/evidence/production/collar-bounds/light-transform-stabilized-sequence.png)。目标Fire/Water/Air/Nature/Magma/Ice/Storm/Dark/Mystic的`collarStabilizedFrames=0`，确认不是全局改坏动画；此collar旋转割入头部/肩部就是本次定位到的穿模来源，随稳定轨道一并消除。
- **鼠标进入透明大窗口不再被劫持：** 旧overlay整个1360px窗口的`#hit`是相对窗口的64%×72%巨大矩形（1088 DIP视口里约696×783 DIP、整个区域cursor:grab），且窗口默认接收鼠标，所以指针进窗即变拖动、透明区也挡住桌面。现在`createOverlay()`一开始就调用Electron `setIgnoreMouseEvents(true,{forward:true})`；renderer只接收转发的move，在`window mousemove`用`elementFromPoint`检查是否真的位于角色`#hit`、已显示的`#bubble`或打开的`#panel`。只有命中这些可见/真实交互区才发`pointerRegion(true)`，主进程才`setIgnoreMouseEvents(false)`；移入透明区、离开窗口、窗口失焦、菜单关闭后马上重新`true`。指针离开后可正常点击下方应用；即便拖拽中也由Pointer Capture继续收到事件，结束/取消后重新命中测试。此外原生D3D12窗口自身也设置为`WS_EX_TRANSPARENT`并在`WM_NCHITTEST`返回`HTTRANSPARENT`/`WM_MOUSEACTIVATE`返回`MA_NOACTIVATE`，它只是显示表面，永不截获桌面输入；最终实机确认native扩展样式`0x2000A8`含`WS_EX_TRANSPARENT`。真实Electron回归通过：初始`pointerInteractive:false`→合成move到角色中心`true`→透明角`false`→面板`true`→Escape后`false`。诊断`desktop-lifecycle.jsonl`记录`overlay-pointer-mode`，主状态含`pointerInteractive/mousePassthrough`；[character-ui/report.json](native/evidence/production/character-ui/report.json)。
- **UI/聊天气泡只跟随角色整体位置，不绑定骨骼、不随动作漂移：** 初次尝试按每帧投影的骨骼姿态不断更新UI，导致面板/气泡随呼吸、抬手、转身、招式动作漂移，方向错了；已纠正为**稳定的角色显示锚点**。Native只在启动后的中性开场帧从最终pose/palette/finalFrameVP计算一次Light整体可见轮廓（约归一化left .4111/top .3659/right .5703/bottom .6412；不透明跟随骨骼），作为一次性的`lux-native-layout`发出；main再次锁存，之后绝不接受新的姿态轮廓。Overlay窗口移动时UI整体随角色/窗口平移，但同一角色位置内菜单、气泡、命中区保持静止，不随骨骼动画、形态变身、施法、说话进度或自动驾驶抖动。旧UI固定窗口右上/底74%，现在用锁存轮廓结合实际视口/工作区安全区静态布局：
  - `#hit`只围住中性开场轮廓外扩7 DIP、圆角椭圆，稳定尺寸约**187.3×313.5 DIP**（旧纯窗口矩形约696×783 DIP）；透明区域全部穿透。即使动作伸出该核心区域，也不追逐轮廓移动UI；角色主体仍可点击拖动。
  - 聊天气泡固定在角色头顶上方，水平中心跟随角色显示锚点但不随说话进度/姿态移动；实测气泡中心X533.875、bottom380.75，距hit顶391.15约10.4px，等待450ms文字进度更新后中心/底边误差<0.05px。
  - 面板固定放在角色紧邻右侧，实测hit右缘627.51→面板左634.53，间隔7.01 DIP（轮廓→面板14 DIP）；空间不足自动换左侧/安全钳制，不越出工作区。面板最大640 DIP（本次y360..1000、x634.53..976.53），内容多时内部滚动；不再钉窗口角落或从顶跨到底。稳定截图：[菜单](native/evidence/production/character-ui/character-bound-ui.png)、[说话气泡](native/evidence/production/character-ui/character-speech-bubble.png)。
  - [真实Electron渲染截图](native/evidence/production/character-ui/character-bound-ui.png)（透明overlay图层在白底预览）显示紧邻角色的菜单；[报告](native/evidence/production/character-ui/report.json)记录native归一化轮廓、DIP坐标、命中框、面板/气泡间距及指针状态迁移。最终native窗口回归、UI交互、整句语音/DSH路径与Qwen/自主行为后续复测结果见封存清单。

## R10：按客户端纠正形态变身——目标形态自身原始 enter 动画 + 目标形态绑定 VFX

**R8/R9 的实现是错的，已替换。** 之前把注入到各 GLB 的 `lux_skin07_transform_<target>.anm` / `Transform_Skin07_Transform_Mystic.anm` 当作所有目标的通用变身：在Light骨架上播放，结束后才突然切目标模型。这样Fire变身全程仍看到Light服装，Air/Dark等也都错用Light模型；VFX还固定从Light profile解析，绕过了Water/Mystic自己的原始override。用户纠正是正确的。

**重新查客户端得到的事实：**

- `skin7.bin`原始动画图确认存在`Transform_Start_Water/Air/Nature/Fire/Dark/Ice/Storm/Magma/Mystic`事件轨，它们引用Light rig的原始`.anm`；其能量事件映射为`transform_<target>`/`transform_<target>avatar`，Water另有`q_cas`，并有原始transform音效/语音元数据。它们不是用来替代目标形态自己的完整到场动画。
- 每个目标形态原始GLB都有自己命名的enter动画：Air `Transform_Air`、Fire `Transform_Fire`、Water `Transform_Water`、Nature `Transform_Nature`、Magma `Transform_Magma`、Ice `Transform_Ice`、Storm `Transform_Storm`、**Dark实际名`transform_End_Dark`（并无独立`Transform_Dark`）**、Mystic `Transform_Mystic`、Light `Transform_End`。这些是各目标骨架上的独立345通道动画，不是Light clip换贴图。最初1.2.0精简GLB就自带这些目标enter动作；R8误用了后来注入的通用raw Light clips。
- 客户端`skin7.bin`的VFX binding并非全用Light值：主要映射从main继承；**Water override**把`transform_water/q_cas/transform_wateravatar`分别解析到原始fx索引**371/362/361**（不是Light的97/51/54），**Mystic override**把`transform_mysticavatar`解析到**265**。native `resolveVfx`必须按目标profile解析才会用到这些原始override。审计全文：[client-audit.json](native/evidence/production/transform/client-audit.json)，原始证据：[relationship-matrix.json](native/evidence/relationship-matrix.json)、[raw-graph-KR.json](native/evidence/raw-graph-KR.json)。

**R10修正：**

1. 收到form请求即`loadForm(target)`，立刻使用目标形态自己的完整模型、骨骼、材质和mounted VFX；不再借Light rig。
2. 同一目标模型播放其自身原始enter clip：Fire `Transform_Fire`、Water `Transform_Water`、Air `Transform_Air`、Nature `Transform_Nature`、Magma `Transform_Magma`、Ice `Transform_Ice`、Storm `Transform_Storm`、Dark `transform_End_Dark`、Mystic `Transform_Mystic`、Light `Transform_End`。
3. 从**目标profile**解析原始VFX别名：基础`mounted` + `transform_<target>` + `transform_<target>avatar`；Water额外`q_cas`并使用目标override；Mystic使用自身override。保留原始挂载光效，不把Light的旧特效误套到Water/Mystic上。
4. clip完成后只移除变身特效别名、保留目标mounted特效并进入目标`Idle1`；不重新加载或突然换皮。沿用原有逐帧真实D3D12/DXR、FXAA及朝向。
5. 原生窗口回归逐目标验证实际从正确模型开始：Fire194帧、Water170、Air190、Nature189、Magma186、Ice191、Storm191、Dark149、Mystic174，以上每帧均绘出变身阶段VFX；Fire→Light `Transform_End`191帧后最终Light/Idle1。[transform/report.json](native/evidence/production/transform/report.json)同时断言每个start事件的clip精确名与完整vfx spec。[修正后九形态原生画廊](native/evidence/production/transform/all-transformations-original-vfx.png)已是九种不同目标服装/材质/姿态及其真实目标色系VFX；例如Fire是红橙Fire本人、Water是蓝色Water、Dark是紫黑Dark、Mystic紫色蝴蝶与override特效，不再是白金色Light套通用光效。
6. 原生静帧draw统计（`renders.json`，均为最终hash）例如：Fire vfxDraws39/slotVfxActiveSlots15/liveParticles43；Water56/14/55；Air67/17/120；Nature72/19/80；Magma142/18/148；Ice121/30/131；Storm100/20/104；Dark99/27/106；Mystic62/32/66。R9的整句准备连续播报、TurnL/TurnR加性衔接、Qwen3.5-4B、自主移动/朝向、DSH自愈全部保留并通过最终重测。

## R9：整句先准备再连续说、原版 TurnL/TurnR 左右转衔接

- **说话卡顿的原因与修复：** 旧实现每渲染一个字就立刻用独立 `powershell.exe SoundPlayer.PlaySync` 播放，再合成下一字；每字间包含S1-mini推理、WAV写盘、PowerShell启动等数秒空档，听起来一顿一顿。现在 `desktop/main.cjs` 的 `speak()` 进入`phase:preparing-sentence`：先顺序合成**整句所有独立发声单元**，状态显示`…`与`preparing x/n`，此阶段 `audibleUnits=0` 且绝不启动播放器；全部WAV校验非空后，由`desktop/speech-buffer.cjs`解析PCM16、验证采样率/声道一致，以**28ms**自然抗爆音间隙拼成一整段PCM，生成单个句级WAV，仅调用一次Windows SoundPlayer连续播完。播放起点由PowerShell的`LUX_AUDIO_START`信号触发，气泡文字按拼接后每单元真实起止采样时钟逐字显示；停止语音会取消尚未完成的整句准备或终止当前单次播放，不会续播旧句。
- **实测没有逐字合成停顿：** 真实16单元中文句子「道路已经显现，我要选定自己的命运了。」先准备16/16单元，S1-mini报告累计合成17.131s，期间零播放；随后单缓冲区实际播放墙钟 **11.369s**，成句WAV音频时长 **11.0548s**（差值约0.314s为播放器启动/退出），17次文字进度更新严格单调且最终`audibleUnits=16/16`、文字逐字符一致。[production-bridge.json](native/evidence/production/production-bridge.json)的`speechProof`记录`continuousSingleBuffer:true,noAudioBeforeFullSentence:true`。DSH host路径的14/14单元句子也完整可听（总音频9.698s）。这是以**首字前多等整句准备时间**换取开口后不中断；不会用静音填充或省掉任何字的音频。
- **原版左右转不是独立全身姿势，而是裙摆/光环的加性衔接：** 检查原客户端`movement-clips.json`及原生资源确认`TurnL`/`TurnR`各0.466667s，只有12条裙摆/环带骨骼旋转，其余全身与根骨为identity增量。直接当普通clip替换播放会把身体压扁（此前未接入是正确的缺失而非可代替用姿态）。`lux_animation`现新增真正的**additive quaternion layer**：以单位四元数为基准混合原始Turn增量、按其权重与活动基础Idle/Run局部旋转复合，完全不替换基础姿势。渲染对照：同一`Run_Base`时刻，叠加TurnL改变**10,348像素**、叠加TurnR改变**9,732像素**，只摆动裙摆/光环而身体姿势保持一致（[真实对照图](native/evidence/production/turns/turn-additive-compare.png)）。
- **接入自动与手动转向：** `/lux face`、Qwen `facing`、自主转头、自主行走到新方向均发native `face`。当目标与当前yaw差超过3°时，按最短方向选择`TurnR`（yaw增加/向右）或`TurnL`（yaw减少/向左），yaw以smoothstep逐帧转过去，持续`max(0.466667,0.466667×|Δ°|/90)`秒，原版加性层随首尾包络淡入淡出；新的face可即时重算，形态变身/Morph前清理层，不会残留。实机native窗口按完成事件驱动：`0→90° right(TurnR)`→`90→0° left(TurnL)`→`0→270° left(TurnL)`，每次完整约29个呈现帧@约60fps，最终报告右转29帧、左转57帧、共86帧、最终270°、`turnActive:false`、窗口无错误。[turn报告](native/evidence/production/turns/report.json)、[原始素材联系表](native/evidence/production/turns/turns-original-contact.png)。自主模式也验证转头确实驱动原版层：最终缩短定时测试`idle-look156°`触发`TurnR`，随后自主`base`走向`heading301.82°`、距离`303.43 DIP`并到达，全程无手动按钮。最终R9实机DSH重载日志再次确认：`facing112°`→原生`TurnR`完成35帧→自主`haste`向`165.18°`行走`258.60 DIP`，起步时转向触发第二段`TurnR`完成28帧→`Idle_In`到达；后续自主活动又实测`facing135°`触发**TurnL左转**、接着自主`homeguard`向56.28°出发再次触发TurnL，均正常到达。单实例全程无崩溃、无host重启。[最终实机R9日志](native/evidence/production/dsh-live/desktop-lifecycle-r9.jsonl)。

## R8：自主朝向与移动、Qwen3.5-4B、原版形态变身VFX

- **不再时刻面向用户：** 朝向是持久的三维world yaw，并非绑定相机。移动时朝行进方向，停下保留该朝向；新增Harness `/lux face <0..359>`（或`left/right/back/front`）可在不动时转到任意绝对角度。Qwen每次回复协议现为`{"say":"…","action":"…","facing":137}`，`facing`被规范化到0..359并真的发送native `face`；0为面向用户、90屏幕右、180背对、270左。实测Qwen主动返回`facing:45→castQ`，Harness问候返回`facing:137/Idle2`并应用；显式`/lux face 137`轮询状态得到137°。[自主性报告](native/evidence/production/autonomy/report.json)
- **自主移动与自主转头：** `desktop/main.cjs`新增自治调度器，生产默认首次约8.5–18s、之后同范围随机等待；只在她完全空闲（Idle1、无动作/移动/说话/拖动/变身）时行动。第一次主动看向侧后方（本轮实测163°），此后在慢走/常速/快走/Homeguard间自主选择并向工作区内任意二维目标出发；到达保留朝向，走完`Idle_In→Idle1`后才安排下一步。不会打断阅读、施法、发声或变身。测试把间隔缩短为700ms且不发送任何按钮/命令，当时真实记录`autonomous idle-look → autonomous chosen gait walk → walk-end/arrival`，`manualUiActions=0`；随后实机DSH进程日志也独立记录`idle-look133° → autonomous haste walk heading332.02° → arrival`。Windows顶边/负坐标移动时把JavaScript负零规范为`+0`，并捕获定位异常转入`Idle_In`，避免Electron 45原生参数转换崩溃；顶边自动化回归通过。[最终实机日志](native/evidence/production/dsh-live/desktop-lifecycle-r8.jsonl)记录`idle-look191° → autonomous haste walk217.21°/184.6DIP → walk-end → idle-look153°`，单实例全程无崩溃。开启/停止可在自动化测试中用`LUX_NO_AUTONOMY=1`禁用以保持确定性。
- **默认独立模型改为Qwen3.5-4B：** 官方可达的`unsloth/Qwen3.5-4B-GGUF` **Q4_K_M**，2,740,937,888 bytes（约2.55GiB），SHA-256 `00fe7986…11a4`，文件在`models/llm/qwen3.5-4b/Qwen3.5-4B-Q4_K_M.gguf`；源码中`DEFAULT_ID='qwen3.5-4b'`、catalog和语音页显示/恢复默认按钮均已改为**Qwen3.5-4B**，旧Nemotron权重及catalog条目已移除。便携CPU `llama.cpp b13581`无需改动，OpenAI兼容`/v1/chat/completions`实测可用；首次加载+推理6.56s，预热后2.53s/句。中文身份提示防止小模型自创名字；真实返回“你好，我是拉克丝，愿光明指引你前行。”+`castQ`+`facing:45`；英语慢走请求返回“Let us stroll, where the light dances softly on the path.”+`walkSlow`。Harness `/lux ask`真实返回“你好，拉克丝在这里，愿光明指引你。”+`Idle2`+`facing137`，14个独立语音单元被逐字发声。报告：[persona/report.json](native/evidence/production/persona/report.json)、[persona-harness.json](native/evidence/production/persona-harness.json)。用户自选GGUF导入、复制校验、删原文件独立性回归仍通过；旧Nemotron不再是默认或内置选项。
- **原版形态变身动画+VFX做进native（R8/R9旧做法已废弃）：** 这一段此前描述的是错误的Light-rig通用实现，勿按旧说明复现；最终正确实现、客户端证据、各目标原始enter clip名、VFX override与实测数据见上面的R10。

## R6-A 修复：UI不可见／不随DeepSeek Harness加载

**现场复现：** DSH desktop主机进程（PID54144）持续运行、插件列表仍显示`dsh-elementalist-lux` enabled/active，但系统中没有Electron助手、原生窗口、overlay或模型服务器。旧host仅在插件apply时调用一次`launch()`，没有子进程存活监控、错误日志或自动重启；Electron助手一旦退出/断开，`ready=false`并永久留在“插件已加载但界面不见”的状态。另一个可恢复性缺口是主进程只报告overlay加载失败/renderer消失，不重建窗口；早先一次性截图若早于首帧绘制会得到全透明图，不能作为可见性判定。

**最终修复：**

- **DSH host生命周期看门狗：** `lib/host.js`记录`C:\Users\m3evo\.dsh\elementalist-lux\host-lifecycle.jsonl`与stderr尾部；子进程`exit/disconnect/error`后以1/2/4…最多30s退避自动重启，5s看门狗发现helper缺失立即拉起，10s Electron心跳超过45s判定失联并重启。成功ready后重置退避。主进程正常退出会先发`shutdown`，host标记intentional，不会与用户主动退出相争；`/lux desktop`仍可显式重新启动。`/lux status`与`/lux-99007/pulse`现在包含helper PID/launchCount/restartCount/lastExit/stderr摘要/诊断日志路径。
- **Overlay自愈与真实可见性：** `desktop/main.cjs`记录`desktop-lifecycle.jsonl`；`did-finish-load`后明确`setAlwaysOnTop/showInactive/moveTop`并延时核查`isVisible()&&!isMinimized()`，必要时`show()`重试。`did-fail-load`、`render-process-gone`、`unresponsive`、`closed`均销毁坏窗口并退避重建`BrowserWindow`；overlay的`visible`状态改为实际`isVisible()`，不再仅按对象存在推断。首帧后900ms采集`ui-ready.png`及DOM状态作为真实渲染证据；测试可用诊断探针打开真实右键面板再关闭，证明不是仅透明空窗。
- **验证：** [自动加载/恢复报告](native/evidence/production/dsh-reload/report.json)通过真实`import host.js`（不设LUX_WEB_ONLY，模拟DSH自动apply）：自动启动→Electron/native/overlay均可见，DOM `readyState=complete`、真实交互面板渲染出≥10个按钮、PNG捕获97,601字节；仅杀Chromium renderer后，**同一helper存活**且overlay自动重建、第二次PNG捕获成功；整棵Electron助手进程树强杀后，DSH host日志出现`helper-exit`→`restart-fire`→`helper-ready`，新PID启动且UI再次可见。渲染证据：[真实交互面板截图](native/evidence/production/dsh-reload/home/elementalist-lux/ui-ready.png)。最终真实DSH通过`plugin_manager set_plugin(false)→true`重载，日志确认`dsh-apply→spawn pid56508→helper-ready→overlay-visibility visible:true`，native pid21884、llama-server pid14508响应正常；本次最终诊断截图20,303 bytes、透明非零像素23,698，证明overlay已绘制。测试与生产均不再存在“插件active但无任何Lux进程”的静默状态。

## 新交互界面：功能对标1.2.0，内容遵守1.2.2清理

React/Web 页面不负责角色。角色仍是原生 D3D12/DXR 窗口；其上是新的透明、无边框、置顶 **UI-only BrowserWindow**，只承载 DOM/CSS 控件和1.2.0继承的表情图。它不创建 canvas、WebGL、2D 角色上下文、Three.js 模型或 sprite rig。界面不是照搬旧HTML，而是按用户允许“重新做一个新交互界面，只需功能对标”实现。

| 交互 | 行为 |
| --- | --- |
| **左键轻点身体** | 气泡回应（问候/被逗笑/提示右键等），短时间连续点会有生气回应 |
| **左键按住拖动** | overlay 捕获指针，原生 D3D12 窗口同步跟随；松开提示并保存位置。`desktop/LuxWindowAgent.cs/.exe` 只调用 `SetWindowPos` 移动已验证的原生窗口，不改其二进制 |
| **右键** | 打开新界面面板；`Esc` 关闭。四个标签：形态 / 动作 / 语音 / 桌面 |
| **形态** | Light/Magma/Dark/Nature/Fire/Mystic/Storm/Water/Ice/Air 十形态按钮，切换会告知原生运行时并预热对应 S1-mini 适配器 |
| **动作** | 18个原生按钮各有唯一命令/真实呈现：Q光之束缚、W曲光屏障、E透光奇点、R终极闪光、Angry R（独立投影/VFX分支）、大笑、玩笑、舞蹈、挑衅Taunt、倾听Idle2、打个盹Idle3、玩光球（专用自由光球VFX）、阅读、回到待机，以及慢慢走/常速行走/疾步快跑/光之疾行四种移动。已删除原先重复映射Idle4的绘制星图、旋杖、挥杖 |
| **阅读** | `✦ 阅读 · 大元素使守卫之书`；使用 `native/assets/runtime/lux-ward.bin` 的真实书和翻页，不打开旧合成笔记 |
| **聊一句** | 面板底部输入支持本地短指令（fire/dance/laugh/read/play/你好/谢谢等），并给表情气泡；开放对话仍用 Harness `/lux ask …` |
| **语音** | 只显示 OpenAudio S1-mini 本地逐形态 LoRA；可试听中文、重读上一句、停止语音、切换界面语言。没有 Vox/Edge/ZipVoice 选项 |
| **桌面** | 回到屏幕中央、100%/125%缩放、拖动说明、退出。右键面板外原生窗口仍可能响应自己的菜单，不影响 overlay 主路径 |
| **托盘** | 沿用1.2.0安全图标 `art/tray.png`/`art/lux.webp`；可试听当前形态、退出 |

界面实现：`desktop/overlay.html`、`overlay.css`、`overlay.js`、`overlay-preload.cjs`；`desktop/main.cjs` 创建窗口、转发命令、通过受限 IPC 更新气泡/语音状态。所有 `art/*.webp/gif` 表情装饰从1.2.0继承；它们不是旧蛋糕/面包/药水/放大镜/晶石/笔记道具，旧道具相关代码与动画未恢复。

### 已删除的自定义动作保持删除

`native/evidence/reading/retired-props.json` 明确记录移除：**search、curious、inspect、eat、cake、drink**（寻找、观察晶石、调查文件/旧笔记、吃面包、吃蛋糕、喝法力药水）。新面板按钮与本地输入不含这些动作，也不暴露旧道具。确认真实书按钮存在；自动测试逐个检查按钮文本无这些禁用项。

> 说明：界面只保留真实不同的原生动作；不再把同一Idle4代用姿态包装成多个“动作”按钮。Angry R与普通R共用Spell4源动画，但进入独立的angry投影/VFX分支；Play with light只在专用游玩模式启用原始自由飞行光球。

## Play with light · Idle4 原始光球修复：Codex 修改已独立验证并上线

### 修复内容

Codex 的 `native/build/optics` 构建基于修改后的 `native/runtime` 源码。修复不走“手里画一个新球”的假道具路线，而是恢复原始数据/收尾路径：

1. **原游戏上端武器 socket 的自由飞行**：`Idle4`/`Taunt` 时 upper `Buffbone_Glb_Weapon_Upper` 由完整动画 joint 驱动，光球随抛出→悬停→接回轨迹；下端杖饰仍跟随实际 tip。此前把所有挂点在全局 socket 的光球钉在杖端静态点，导致只有杖饰发光、没有空中光球。
2. **随光球的取景**：Idle4 期间摄像机逐渐转到约三分之四角度，观察张开手掌（防止光球叠在白色胸甲上消失），并以邻域动画采样平滑跟随上抛/落下；离开动画淡出回待机镜头。另用像素/单位锁定保持人物大小不因取景距离变化。
3. **透明桌面上的真实发光**：输出 shader 分别解析 premultiplied 表面与 additive/bloom 光，保留低强度彩色 glow 的亮度/透明度，避免覆盖度重复相乘把软光变黑；并仅对原始衣领 Z_Flare/Z_Flash 圆化，不动普通法术粒子和光球纹理。
4. **取代旧原型**：之前临时在杖端 sprite 上人为乘 RGB 增益的原型已不在当前源码；现在保留原纹理、颜色/尺寸曲线、blend、发射位置和源 socket 变换，由原始发射器与 HDR bloom 呈现真实光球。

### 验证证据

- **[orb 验证报告](native/evidence/production/orb-verified/report.json)**、**NVIDIA/AMD 自测**：[NVIDIA parity](native/evidence/runtime/runtime-parity-selftest.json) 与原版同 exe 的 [AMD optics parity](native/evidence/production/orb-verified/amd-runtime-parity-selftest.json)。
- Codex optics 初测 NVIDIA/AMD 各 **2491 checks passed**（当时仍有自动跟随pan）；最终固定舞台后 NVIDIA 在800生产尺度重测 **2491 pass**：`freeOrbSamples=60`（10形态×Idle4的5个手部/空中/返回时刻＋Taunt）、`maxOrbGap=0`、`softGlowPixels=5117`、pause零抖动，详见 [fixed-stage/report.json](native/evidence/production/fixed-stage/report.json) 与 [parity-nvidia-800.json](native/evidence/production/fixed-stage/parity-nvidia-800.json)。AMD新固定参数未重跑。
- **Light Idle4 完整时间序列**（0.0→5.0s，12帧）：[light-idle4-contact.png](native/evidence/production/orb-verified/light-idle4-contact.png)。可见原始光球从杖上抛出、悬在张开手掌上方、再落下接回；不再是固定杖端 sprites。旧/新并排：[light-before-after-optics.png](native/evidence/production/orb-verified/light-before-after-optics.png)。
- **十形态实拍**：[all-ten-forms-idle4.png](native/evidence/production/orb-verified/all-ten-forms-idle4.png)（各形态2.0s悬空帧）：Light金黄、Magma橙红、Dark紫、Nature绿、Fire橙焰、Mystic粉紫、Storm蓝电、Water青蓝水光、Ice冰蓝、Air白/淡金。全部 `playOrb=true` 且产生原始光球 draw，颜色跟随各形态。
- **通过实际新界面/宿主**：[interaction.json](native/evidence/production/interaction.json) 中1360px几何下点击“玩光球”走 `ui-action name=play` → 原生实际切换 Idle4，最终计得 `playOrbFrames=100`、`peakPlayOrbDraws=4`，Reading 115帧、Q/R/Laugh/Dance/AngryR 动作帧均>0，FPS 60.12，透明、DirectComposite、无回读。
- **生产宿主重测**：[production-host-smoke](native/test/production-host-smoke.mjs) 已通过（desktop→zoom125→angry r→zoom reset→read→idle→speak→status；S1-mini 4.133s）；[production bridge](native/test/production-bridge-smoke.cjs) 1360窗口+预热+发声+正常退出通过。
- 早先 A83 optics exe 的44项NVIDIA原生测试44/44通过记录保留在 [native-revalidation.json](native/evidence/production/native-revalidation.json)；最终固定舞台版另以NVIDIA parity2491项、十形态270帧密扫、交互/宿主/Reading/bridge全套重测为准。

## 固定舞台：除移动类动作外不再跟随角色上下平移

用户反馈玩光球等动作时角色不应上下移动。检查发现 Codex optics 的 `renderFrame` 有一段**屏幕空间自动 pan**：`follow(head)` 与 `follow(staff[0].socket)` 在头部/光球抛高时把整个人物与镜头一道上下左右平移。它保住构图却让人物无故位移。最终修复：

- **彻底移除自动平移跟随**：不再修改 cameraTarget，不再对 frameVP 左乘平移矩阵；全部非移动动作只显示角色自身骨骼/VFX运动。明确 locomotion（walk/Run）仍可移动；这是唯一例外。
- **放大默认舞台**：`desktop/main.cjs` 默认原生尺寸从560改为 **1360×1360 像素**；120% DPI下 overlay为1088×1088 DIP，CSS拖动热区扩大覆盖新人物区域。旧保存位置自动夹进工作区；最终实机 native/overlay 的Win32矩形都是 (2070,10) 1360×1360，均响应。
- **固定光学取景**：>=800px窗口采用固定 `stageFit=0.35`，再乘用户手动zoom。1000/1120/1320中间试验余量不足均淘汰，最终1360+35%使角色可见大小接近原来的量级且四边有透明余量。小尺寸自测/捕获(<800px)保持原optics参照。
- **并非伪造静止**：转身、抬手、裙摆、火焰/水花粒子及脚部骨骼仍实际运动；被禁止的是把整个人物作为平面随跟随镜头整体位移。

验证见 [固定舞台报告](native/evidence/production/fixed-stage/report.json)、[最终1360十形态实拍](native/evidence/production/fixed-stage/final-shipping/all-ten-fixed-shipping.png)、[Light Idle4固定舞台轨迹](native/evidence/production/fixed-stage/final-default/light-idle4-fixed-contact.png)：

- **10形态 × Idle4全循环27帧 = 270帧**（0.0–5.2s，每0.2s）：每帧亮像素包围盒全部在界内，无任何top/bottom/left/right触边；Fire最高/最宽火焰、Water下落水滴也有余量。实际1360终版最紧Water 1.0s底边仍余 **17px**；Fire 1.0s顶部余118px；最终可执行文件实拍十形态全通过。
- **位移对比**：旧optics自动pan时Light Idle4在560窗口最低身体像素行波动61px（约窗口10.9%）；固定舞台后800归一尺寸波动16px（约2%；生产1360等效约27px vs旧方案约148px），只剩实际骨骼姿态/脚部投影，不是镜头平移。Light整段 `pixelsPerUnit=209.2`恒定。
- **NVIDIA固定舞台parity**：最终exe `--selftest-parity --width 800 --height 800` **2491 checks passed**，`freeOrbSamples=60`、`maxOrbGap=0`、`softGlowPixels=5117`、pause抖动0。
- **1360真实窗口回归**：[interaction.json](native/evidence/production/interaction.json)通过（拖动后OS rect x200/y163/1360×1360、动作/Reading/play/语音触发）；[production-bridge.json](native/evidence/production/production-bridge.json)通过（1360+S1-mini预热/播放/退出）；[host.json](native/evidence/production/host.json)通过（S1-mini 4.133s）；[check-reading-host](native/evidence/reading/host.json)通过（Fire最终形态、守卫书255帧、60.1fps）。

## Angry R：跃起时开始、落地前结束的正弦镜头

- **根因：** 之前缩放中心跟随移动的武器/头部，在恒定zoom阶段仍让整幅画面抖动；时间曲线也不符合实际跃起区间。现在保留**固定屏幕中心纯镜头缩放**，不跟手、头或法杖，不对人物/窗口施加平移。
- **正弦包络：** 以真实动画的根骨高度为准，Lux在动作开始后约0.02s离地，根骨在1.496–1.513s首次回到待机高度。默认100%档相对缩放为 `1 + 0.5·sin²(π·(t−0.02)/(1.50−0.02))`（等价raised-cosine），`0.02s→1.50s`；约**0.76s**在跃起中段/光束释放附近达到**1.50×**，随后对称下降，**1.50s前已回到1.00×**，两端及峰值斜率为0。手动zoom仍乘在该相对镜头上；收势/落地后的第二段动作不再缩放。
- **实际1360窗口逐帧测量：** 输入真实 `action angryR`，共255帧，其中连续**199帧 Spell4**，全程无跳帧，末了正常回Idle1。相对zoom首帧**1.0**，峰值**1.49999× @0.762s**，释放检查点1.12s为**1.2678×**（已在回落），1.48s为**1.0009×**，1.50s已为**1.0**；根骨首次降回静止高度发生在1.4965–1.5133s之间。最大逐帧投影锚点位移**3.018px（1360px物理画面）**，只是平滑的缩放/姿态推进，旧移动pivot基线等效约12.71px。
- 证据：[最终报告](native/evidence/production/angry-continuity/report.json)、[1360逐帧轨迹](native/evidence/production/angry-continuity/final/angry-sine-trace-1360.csv)、[最终接触表](native/evidence/production/angry-continuity/final/contact.png)。[after/](native/evidence/production/angry-continuity/after/)是已废弃的1.12s峰中间迭代，最终以[final/](native/evidence/production/angry-continuity/final/)为准。

## 抗锯齿：最终透明输出的全分辨率 FXAA

- 原生渲染新增独立FXAA post pass（FXAA 3.11-style），在HDR光照/透明合成/色调映射完成后、提交DirectComposition前置顶输出上执行。窗口与离线capture共享同一shader；**生产默认启用**，window metrics报告`antialias:true`，`--aa 0`仅用于离线A/B对照。
- 1360×1360 Light Idle1同帧A/B：FXAA改变**18,523**个边缘像素；人物区域梯度RMS由**32.0915→26.4462（−17.59%）**，说明锯齿硬边被平滑而非整体模糊；截图对照见[FXAA A/B](native/evidence/production/antialias/fxaa-ab.png)，报告见[antialias/report.json](native/evidence/production/antialias/report.json)。
- 最终可执行文件NVIDIA800生产尺度parity **2491 checks passed**，`softGlowPixels=5117`（FXAA后透明软光仍保留），光球、Angry R镜头及新Dance路径同时通过，见[parity-final/runtime-parity-selftest.json](native/evidence/production/parity-final/runtime-parity-selftest.json)。

## Dance：按原始客户端数据恢复两个真正的幻影分身

- **原始客户端证据：** `Dance_Loop` 的原始action event `fx=68` 从循环开始生效；`dance_avatar`定义两套全身skin：`Dancer_L`/`Dancer_inner_L`位置`[70,0,-75]`，`Dancer_R`/`Dancer_inner_R`位置`[-70,0,-75]`。外层共享颜色纹理`t43`，inner为每形态不同渐变纹理（Light `t179`）；不是主人物上再叠一层颜色。
- **旧错误：** 原编译器把所有`kind:skin`都当零偏移overlay直接乘到主角自身，Dance_Loop开头真实Lux被漂成一个青色发光轮廓，只有“分身光效覆盖身体”，没有两个独立幻影。
- **修复：** 将 `dance_avatar` 的全身skin记录按原始location×unitScale偏移完整蒙皮顶点，分别画左、右两个原始全身角色副本；外发光+形态inner渐变在各自副本上合成。主Lux不再接收这些overlay，保持正常材质与颜色。原生source location映射为X±0.56525m、Z−0.605625m，不用手绘贴图或假模型代替。
- **实拍：** Dance_Loop 0.1s及0.5s可见**正常主Lux + 左侧幻影 + 右侧幻影**三份全身，0.50s每侧有对称实际draw（Light左/右各8次primitive draws）；原始`until:1`后约1.0s幻影消失，主Lux仍正常。十个形态均在0.5s生成一左一右形态色幻影（Light青蓝、Magma橙红、Dark紫、Nature绿、Fire金焰、Mystic粉紫、Storm蓝白、Water水蓝、Ice冰蓝、Air白）；见[十形态实拍](native/evidence/production/dance/final/all-ten-dance-ghosts.png)、[Light修复前](native/evidence/production/dance/before/contact.png)与[最终报告](native/evidence/production/dance/final/report.json)。

## 阅读与 DeepSeek Harness：只显示“阅读”

- 新overlay的按钮文本现在**精确就是“阅读”**，移除了`✦`图标、“原生动作”、“大元素使守卫之书”、“真实翻页”等界面备注；气泡只保留“让我翻到下一页。”，不附渲染来源或书名的技术小字。内部仍用真实Reading骨骼/翻页/VFX，不改变实现事实。测试断言按钮精确标签、面板与气泡均不再含这些技术字样。
- 伴侣仍是DeepSeek Harness插件：新界面→受限IPC→`desktop/main.cjs`→原生；`/lux read`、`/lux play`、`/lux angry r`、`/lux status`等Harness命令与UI共享同一动作/状态链路。接口回归[interaction.json](native/evidence/production/interaction.json)及Harness宿主回归[host.json](native/evidence/production/host.json)通过。

## 每个按钮对应不同动作

[动作目录审计](native/evidence/production/action-catalog.json)通过：**18个原生按钮、18个唯一命令**，不再存在多个按钮只发送同一命令/同一普通动画。原“绘制星图 / 旋杖 / 挥杖”三个重复Idle4按钮已移除；保留的每个动作名称、命令、真实clip见该报告。按钮台词现在也走逐词发声，不再只有气泡静默显示。

## 全屏自由移动、四档动作与完整衔接

- **任意方向**：Native新增绕竖直轴的真实3D角色朝向旋转，在蒙皮/DXR/VFX锚点之前作用于整套骨骼。任意屏幕移动向量的yaw=`atan2(dx,dy)`，0°面向镜头，90°朝右，180°转身背向，270°朝左；已验证0/45/90/135/180/225/270/315八方向[朝向画廊](native/evidence/production/locomotion/facing-all-directions.png)。不是镜像贴图。
- **自由2D轨迹**：UI“自由移动”四按钮和Harness `/lux walk slow|base|haste|homeguard` / `/lux move …` 会在当前显示器工作区内任选二维目的地，沿任意角度直线行走；大透明舞台允许部分越出屏幕边缘但角色视觉中心仍在屏内。真实Electron→原生窗口测试覆盖四按钮，记录任意方向、实际Windows屏幕坐标位移。
- **按速度选动作**：从原生脚骨逐帧轨迹测量Plant-contact速度并建立 `desktop/locomotion.cjs` 校准表。目标屏幕速度与播放率：`Run_Slow` **120 DIP/s @0.27185×**；`Run_Base` **220 DIP/s @0.50184×**；`Run_Haste` **400 DIP/s @0.38482×**；`Run_Homeguard` **600 DIP/s @8.15112×**（先IN再Loop；Homeguard原始Loop是腾空宽幅腿部扫动，其横向足移等效循环步幅较小，因此倍率更高，但仍以同一公式保持步幅/位移一致）。公式：`screenSpeedDps = nativeMeasuredWorldFootSpeed × animatorRate × visiblePixelsPerWorldUnitDIP`；1360生产窗口的可见比例为159.328 DIP/世界单位，并随窗口/缩放更新。阈值：<170 slow；170–310 base；310–520 haste；≥520 homeguard。实机结果（见[locomotion/report.json](native/evidence/production/locomotion/report.json)）：slow120→实测136.3、base220→208.3、haste400→421.1、homeguard600→650.9 DIP/s，步幅率匹配比分别1.136/0.947/1.053/1.085，均在±14%容差内，方向误差<4°。
- **衔接动作**：原生状态机把 `Run_Homeguard_IN` 完整播完自动进入 `Run_Homeguard_Loop`；实际帧追踪见[state-trace.csv](native/evidence/production/locomotion/state-trace.csv)。停止移动、完成一次性动作、从Dance/Idle4等退出统一进入非循环 `Idle_In`，7.433s完成后再回循环 `Idle1`（[idle-in-return.csv](native/evidence/production/locomotion/idle-in-return.csv)显示Run_Base→Idle_In→Idle1）。Dance保持`Dance_Intro→Dance_Loop`，Homeguard与Recall沿用各自IN/Exit链。朝向在停止后保留，因此她可以朝任意方向停下。

## 说的每一个字都有声音

- `desktop/utterance.cjs`把气泡台词切成独立发声单元：汉字**每字一个单元**，英文/数字按词，标点与空白归并到相邻单元且显示文本与原句逐字符一致。`main.cjs`的`speak()`先为每个单元分别调用本地S1-mini并检查返回WAV非空、duration>0；全部就绪后由`desktop/speech-buffer.cjs`拼成单个PCM16句级WAV，只启动一次Windows SoundPlayer连续播放。准备期只显示省略号与进度，真正开始播放才按音频时钟逐字显示，绝不会先把未发声的词当成已说完。
- 原先静默的按钮台词、轻点回应、拖动放下、阅读、心里话和本地对话全部改用统一 `say()`→speak。停止语音会取消尚未完成的整句准备或终止当前单次播放，不会继续旧句；语音状态报告 `phase:preparing-sentence/prepared-sentence`、`preparedUnits/unitIndex/unitCount/audibleUnits/displayText/playbackMode`。最终host回归校验14/14单元 `audibleUnits===totalUnits`、显示文本逐字完整并正常回到idle；Production bridge通过16/16单元连续单缓冲播放与墙钟约束。

## DeepSeek Harness联动 + 独立人格小模型

- **独立本地模型负责性格/动作/交互**：`desktop/llm.cjs`使用随包便携CPU `llama.cpp b13581`的OpenAI兼容本地服务。当前默认已改为 **Qwen3.5-4B Q4_K_M**（2.74GB，完整SHA-256见R8及catalog）；历史Nemotron记录已被替换，不再随包提供权重。
- **角色行为由小模型决策**：Qwen输出`say + action + facing`，系统提示限定拉克丝身份、温暖机智独立的性格，并明确动作速度需与台词一致；main只接受动作白名单，把台词走逐词S1-mini，把facing交给真实3D朝向，把locomotion交给校准移动状态机。`/lux ask`/`/lux persona`经DSH IPC调用该模型，不再由主Harness模型代答；实际Qwen问候/移动与Harness回复见R8报告。
- **用户自选模型复制到目录内并独立于原文件**：语音页的“选择 GGUF 模型文件…”打开Electron文件对话框，校验`.gguf`扩展名/≥1MB/GGUF魔数→流式SHA-256→复制到 `models/llm/user-<hash>-<name>/`→对副本重新整文件哈希校验→原子更新目录catalog并加载该副本。目录只记录basename/哈希/副本相对路径，不保留原路径引用；切换后旧服务器停止，新模型从库内副本启动。“恢复默认”加载内置Qwen3.5-4B。模型导入实测删除原文件后副本哈希仍一致并可定位；重推理报告 [persona/report.json](native/evidence/production/persona/report.json)。Qwen权重目录（约2.74GB）是生产包的一部分；训练语音权重仍在外部独立目录，不混淆。

## 语音生产链：共享音色 LoRA → 每形态残差 Adapter（训练完成，按NLL+ASR双门槛部署）

Harness `/lux speak`/`/lux ask` 或UI试听 → `lib/host.js` → `desktop/main.cjs` → `desktop/speech.cjs` → `s1mini.cjs` → `s1mini_worker.py` → 官方S1-mini底座 + 当前 `D:\Elementalist-Lux-DSH-voice-training\exports/<Form>/model.pth` → codec PCM16 WAV → Windows SoundPlayer。仍只本地S1-mini；无Vox/Edge/ZipVoice回退。完整训练/导出/选择证据在外部训练工作区，模型权重不打包进插件。

- **共享音色LoRA：**在原始S1-mini底座上以十形态全部555 train pair混合训练一个slow-AR `r=16, alpha=32` LoRA，16,142,336可训练/860,169,216冻结；共走到1200步，按混合验证选**step600**（val loss6.875为最低，之后约8.05退化）。shared-only模型在相同未见测试组把平均teacher-forced loss从首轮独立LoRA的**9.8377→7.5128（10/10形态改善）**；Water9.8958→6.8906、Nature12.1562→8.7865、Storm10.2321→6.7835、Magma9.7891→7.5156。合并shared模型SHA-256 `46f21f425cf214a162f805172f6f20086cbf3bff578686e75389ecee0b674985`。
- **每形态残差Adapter：**在冻结shared合并权重之上每形态另训练全新slow-AR `r=4, alpha=8` LoRA（4,035,584可训练；初始化有效delta B·A严格为零），只学各自形态的训练数据。lr4e-5/90步一组较快过拟合（全量最终均值7.5722，差于shared-only）；lr1e-5/60步一组把held-out均值降至7.4867且9/10较shared-only改善。Fire/Nature/Mystic/Dark最终选用这组训练路线（Fire/Nature/Mystic为low-LR step60；Dark为较高LR step90，测试7.2232）。全部十形态的残差均已实际训练并评测，权重/曲线保留在 `runs/SharedResiduals*`、`exports_round2/Residual*`、`eval/round2-*`。
- **独立ASR发现全量round2不能盲目上线：**同一SenseVoiceSmall、同采样参数对新旧各40条未见合成音频评分：首轮精确36/40、平均ER0.0750；round2全量候选精确29/40、ER0.0845。NLL大幅改善并不保证小样本ASR不退化（如banish→fanish、是我→失火）；新模型时长比0.862更接近原录制（首轮0.722），但RMS平均低约2.7dB。因此最终采用**双门槛**：逐形态必须同时通过目标NLL改善且ASR exact/ER不退化。
- **最终实际生产选择：**仅 **Fire、Nature、Mystic、Dark** 升级round2共享→残差模型（两形态ASR same4/4；Dark exact2→3/4、ER0.125→0.0625；Mystic exact同3/4、ER0.50→0.25）；Light、Water、Air、Ice、Magma、Storm因全量round2候选中ASR回归，**实际回退到首轮独立LoRA**（仍归档全部新候选结果，不伪称10形态均升级）。最终实际部署均值test loss **8.83057 vs首轮9.83772，改善1.00714／10.24%**；部署集ASR **37/40 exact、ER0.04375**，优于首轮36/40、0.0750及零样本35/40、0.0621。证据：工作区 `exports/manifest.json`（含`round2Candidates`、逐形态哈希/选择）、`eval/asr-selected-conservative.json`、`eval/synthesis-selected-conservative.json`。样本小，不等同主观听感；建议继续盲听。
- **线上路径已验证：**切换后真实 `production-bridge-smoke` 通过（26.737s，加载/预热/发声/退出）；实际host语音命令回归通过（Light使用保留的首轮模型）。活动S1-mini worker可用，无Vox。

## 实测边界与回退

- 新 UI 的自动测试 [interaction-smoke.cjs](native/test/interaction-smoke.cjs) 验证真实 Electron/Chromium DOM、IPC、native stdin、Win32 helper：右键 panel、四个 tab、十形态切换实际进入 Fire 再回Light、动作按钮、真实 Reading、指向手势事件、指针拖动并核对 Win32 `GetWindowRect` x/y 与保存位置、轻点回应、语音按钮触发 S1-mini `synthesizing`。隐藏 overlay 仅用于自动测试不干扰用户；真实安装实例可见运行。
- 自动测试中的指针事件通过真实渲染器 DOM 处理器发起；最终实机 overlay topmost、z-order、可见窗口与进程已另行核对。没有声称做过像素级旧1.2.0 UI复刻。
- 回退：插件管理器安装旧 `D:\Elementalist-Lux-DSH-1.2.0\dsh-elementalist-lux` 是旧WebGL/Vox历史备份，不属于生产推荐。视觉可回退到上一轮optics原型 `native/build/lux-native-runtime.pre-fixed-pan-a83ca7e0.exe`（有自动pan）；更早pre-optics `…pre-optics-78e40f1f.exe` 保留作历史对照；原始冻结debug rollback为 [backup](../../backup/)（旧4aa hash，不含本次UI/optics/固定舞台）。
- 最终重新封存的发布包、SHA-256与清单在 `D:\Elementalist-Lux-DSH-1.2.2\production-release\` 的 **r42** 文件（含Qwen3.5-4B默认模型、R12–R37全部渲染/交互/阅读/VFX/语音/窗口视觉/PBR/裙摆/音乐自动舞蹈、R38保留的幻影后置、R39原动画图混合，以及R42撤销动作根锚定恢复原始动作/VFX，含约2.74GB、便携推理运行时、整句预合成连续播报、原始左右转加性衔接、自主移动/朝向、按客户端纠正的各目标原始变身动画与VFX、Light collar稳定、真正点击穿透的稳定角色锚点UI、DSH自动恢复、Win32无resize移动、长时窗口稳定性回归及小范围OS命中/可信按钮输入验证）。

## 复现

从 `dsh-elementalist-lux\native`（新 runtime 在 build 根目录，`build/optics` 是Codex原始构建归档）：

```powershell
node test\interaction-smoke.cjs
node test\production-bridge-smoke.cjs
node test\production-host-smoke.mjs
node test\check-reading-host.mjs
build\lux-native-runtime.exe --selftest-parity --out-dir evidence\production\fixed-stage\ --width 800 --height 800
```

interaction约11秒（不等待完整语音）；bridge约27秒会实际发声并占用GPU。最终生产证据在 `native/evidence/production/`，固定舞台细项在 `native/evidence/production/fixed-stage/`。
