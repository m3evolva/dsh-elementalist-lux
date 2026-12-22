> **1.2.2 native DX12 — installed production companion** · [Production handoff](PRODUCTION.md) · [Build and verification](native/REBUILD.md) · [Reading controls](native/READING.md) · [Build manifest and hashes](native/evidence/runtime/build-info.json) · [Native Reading gallery](native/evidence/reading/index.html) · [Frame and motion gallery](native/evidence/rebuild/index.html)
>
> **Installed companion · production repaired:** DSH `desktop` profile links to this `1.2.2` package and auto-starts the native D3D12 window **plus the new transparent interaction UI**: left-click poke, hold-left drag (native window follows), right-click panel with Forms/Actions/Voice/Desk. The clean action catalog drives real native clips, W/R/Angry R, the supplied Elementalist Ward book, and S1-mini speech; retired bread/cake/mana/crystal/magnifier/journal custom actions are excluded. The runtime is the independently verified Codex optics build `fa1ad945…`; Idle4 Play with light uses the original free-flight hand orb and additive glow. All automatic camera panning is removed: the enlarged 1360×1360px stage uses a fixed 35% optical fit, so she no longer moves up/down during throws or jumps; only explicit walking may move her. Angry R uses a pure fixed-centre raised-sine zoom over the actual leap: relative 1×→1.5× at mid-flight/about0.76s→1× before landing at1.50s, with no moving-pivot jitter. See [PRODUCTION.md](PRODUCTION.md), [orb verification](native/evidence/production/orb-verified/report.json) and [production evidence](native/evidence/production/). `/lux desktop`, `/lux read`, `/lux play`, `/lux speak 你好`, `/lux ask …`, `/lux status` also work. Local speech is **OpenAudio S1-mini**, not VoxCPM. Round2 shared-timbre LoRA plus per-form residual adapters are trained and evaluated; a conservative per-form NLL+ASR gate deployed round2 on Fire/Nature/Mystic/Dark and retained round1 on the other six. Standalone [`Start Elementalist Lux 1.2.2.cmd`](../Start%20Elementalist%20Lux%201.2.2.cmd) opens only the visual stage without the UI helper/voice bridge. The frozen debug archive and full copy remain in [`../backup/`](../backup/); production changes were applied after that baseline was sealed.
>
> Both game clients were not modified. The new UI reuses 1.2.0 icons/portrait expression assets and interaction vocabulary, not its WebGL character stage, VoxCPM path, old props or retired custom actions. Everything below the production banner is inherited release history unless it is under `native/` or linked from PRODUCTION.md.
> **Latest r35 (2026-12-23):** **R35 supersedes R34.** Original ten model packs (mesh/UV/skin/joints/animation) are byte-identical to R34. Added 1024² enhanced BaseColor plus packed tangent detail-normal/roughness/metallic maps, cotangent normal shading and GGX/visibility-aware PBR in native. R34 window vision, R33 natural whole-sentence speech and R32 task reading lifecycle retained. All15 native selftests pass; ten-form A/B changes real pixels with identical geometry stats.

# Elementalist Lux · 大元素使 拉克丝

A native DeepSeek Harness plugin with a transparent desktop companion and a Harness overlay. All ten forms render from separate 3D models. This is a private fan companion built from the supplied models and local Skin 7 data. It runs independently of dsh-pet.

> **Local updates in this copy:** synthetic narration defaults to **VoxCPM2 local game-voice cloning on the GPU**, using the original Lux recordings as reference. Microsoft Edge neural voices remain optional online alternatives, and ZipVoice is the lightweight local fallback. See [LOCAL-PATCHES.md](LOCAL-PATCHES.md) for the voice engines and the desktop file-recognition / content-peek / click-to-open behavior.

> **Visual corrections in this copy:** Light’s W composites the game’s native `Z_Glow_Outer` halo rings and `W_Shield_gradient` bubble from high-quality resampled source layers — no blur filter, synthetic outline, stripes or moving joint — at exactly the authored alpha curves (Bubble1 peaks at 0.60, not the previous boosted full opacity), anchored at a fixed whole-character centre with constant radius; Play with light uses Lux’s native `Idle4` staff-twirl animation and its brighter native staff-tip orbs, with no handmade particles; the dance plays `Dance_Intro` first and only then summons exactly two form-coloured dancers using each form’s native gradient textures, rising from the ground with the client’s form-specific native ground-burst effects where supplied; two-handed activities fully stow the staff while one-handed thoughts keep it in her right hand; transformation no longer zooms; Light’s radiant collar stays rigid; desktop locomotion uses the game’s `Run_Slow` / `Run_Base` / `Run_Haste` / `Run_Homeguard_IN`→loop tiers with measured stride locking to actual screen movement; and every action change cross-dissolves smoothly, with phased intro→loop→`Idle_In` exit sequences and persistent travel facing plus untouched authored rotations. See the final sections of [LOCAL-PATCHES.md](LOCAL-PATCHES.md) for the source assets, measurements and debug evidence.

## Version 1.2.0

On this Windows PC, open **Start Lux.cmd** in the release folder for a standalone session. Use the plugin manager in DeepSeek Harness for work cues and model chat. Run one instance at a time and use the tray menu to quit before switching. Open **Compare Light.html** to inspect Light and Magma side by side. Select **Angry R**, pause, and drag the timeline. The release also has a short video, a sheet of all ten forms, 30 transparent emoji and two synthesized voice samples.

All ten models and their retained motion clips are unchanged. The Light collar and staff tips use the two UV layers referenced by the local client. The collar also carries two masked edge passes. Lux’s shoulder and staff particles follow the skeleton. Skin 7 emitter data from the supplied League client drives all spell visuals. The companion skips unsupported layers. Original gestures use the model and staff without added spell art.

**Desk → Reduce light effects** suppresses animated material layers, emitter lighting and spell flashes. Turn it off to inspect the full effect. The control for portrait animation is separate.

The transparent window projects selected game textures and meshes using their curves and socket assignments. Timing, blending, beam widths and particle counts are adapted. The renderer omits full world simulation, distortion shaders, some sub-effects, and the recall and defeat sequences. The verification folder includes a resource index and test results.

### Staff and daily activities

Final Spark tracks the center of the rotating staff. Its inner ring follows the shrinking weapon into a bright point before release. The outer runes stay around the charge. See [Riot’s cast sequence](https://www.riotgames.com/darkroom/original/69629c4e166973825ec406d58bf1d587:7c2abfe43fd94c86b70b75abe9dc6f20/elemlux-gameplayvideo.mp4#t=12). Open **Compare Light.html** in the release folder and scrub **R** and **Angry R** to see both projections.

**Play with light** plays Lux’s original **Idle4** staff-twirl animation with its native staff-tip emitters made more visible (stable 1.2.0’s play-only 1.38× size / 1.75× alpha modulation; no handmade orb). All ten forms share the Idle4 route and use their own original persistent emitters. **Reduce light effects** hides additive effects, including those original staff-tip emitters. Wave now runs its complete companion-authored GPU torso/head-attention/left-arm IK/hand-wave/camera gesture on its original Idle1 base (not a recovered original game-client Wave clip). Ponder and share use the same kind of companion-authored GPU thought gesture; rest, nap and wake run the authored side-lying pose, two-hand IK, staff stow and rolled action camera entirely in WebGL2. Fire and Dark’s persistent shoulder `Temp_Trail` arbitrary trails now render as source-driven GPU ribbons from the audited KR/CN client records. All 14 stable 1.2.0 companion-authored actions (including wave) now run as real GPU pose/IK/camera/prop ports; none is claimed as a recovered original game-client pastime clip.

For a snack, Lux now holds the authored small loaf, berry cupcake or vial of mana in the WebGL2 scene after finishing her line. Reading and study use the two-cover journal with its turning page; search and investigate use the lens and crystal; bites visibly shorten the bread/cake, and the vial tips while drinking. The props share the character depth buffer and the authored two-hand IK, with eye/mouth/smile expressions applied as GPU vertex bases. A nap ends on its own. Sleep continues until you tap Lux or ask her to wake. The side-lying rest/nap/wake geometry, hand IK and staff stow are real GPU poses.

Character lighting is driven by active original VFX glow records as dynamic point lights; current-frame native VFX lights are compiled before lighting with no one-frame delay. Ambient light and VFX light gain/radius are still manual, provisional art-direction values, and prop response to those lights needs final calibration.

**Desk → Activities when idle** lets Lux choose activities between walks. It starts off when the system requests reduced motion. You can start any activity manually with this switch off. Investigating from the menu uses props only and never opens a file or enables a watcher.

### Talking with Lux

**Desk → Share thoughts when idle** controls spontaneous remarks. The initial choice follows **Activities when idle**. The two switches can then be changed separately. Lux waits for a quiet moment. She may wave, pause with her hand at her chin or put a hand to her heart. First she speaks about her current form. Later she may mention a recent activity or the time of day. She waits at least two minutes between spontaneous remarks.

Try **Actions → Share a thought** or **Invite me**. Click the invitation bubble, or answer “yes” or “later” promptly. An invitation can start a light trick, a dance, a look at a crystal or a few pages of reading. An unanswered invitation simply expires. These choices do not open any files.

These lines are written in English and Chinese. They use the existing voice settings and do not call a chat model. **Voice → Read replies and discoveries aloud** switches narration on or off. With narration disabled, expressions and captions still work. Her mouth follows the volume of synthesized speech when the audio format supports decoding. No microphone is used.

### Walking and speech

- **Desk → Walk when idle** is initially on unless the system requests reduced motion. Leave Lux idle for about 15–23 seconds after opening the window. She chooses a short route on the current display and turns as she walks. Dragging her, opening a menu or starting another action interrupts the walk. **Actions → Take a walk** starts one immediately. Type `walk left`, `walk right` or `stop` for direct control. Stop also silences current speech.
- In **Voice**, the default is **Lux game voice · Local VoxCPM2**: a 2B local model on the GPU clones the original in-game timbre using the per-form reference clips and transcripts already bundled in `desktop/speech/references`. First load takes a moment; afterward synthesis stays on this computer (48 kHz WAV, no network for voice generation). The Python runtime and model are installed separately in `D:\LuxVoice` (CUDA PyTorch 2.11 + voxcpm 2.0.3; about 10 GB). Other choices are online Edge voices (**晓伊/晓晓** Chinese, **Aria/Ava** English; spoken text goes to Microsoft TTS and needs network) and **Lightweight offline voice · ZipVoice** (original CPU model). If VoxCPM2 fails, Lux falls back to lightweight local ZipVoice and labels it **Offline voice**; it does not silently send a local-mode line online. **Test synthesized speech** previews the choice.
- **Voice → Read replies and discoveries aloud** controls automatic reading of the opening greeting, replies, file discoveries and the remark at a file; manual surprises such as a poke are voiced too. A direct speech command still works while automatic reading is off. Mute silences both. For remote overlays, native VoxCPM2 uses the host computer's GPU; Edge or ZipVoice can be selected there as well. VoxCPM2 is warmed at launch and released after a long idle period; the ZipVoice fallback exits after five idle minutes.
- Spells use recorded lines. The Chinese bank contains 746 original takes. **Air E plays “劲风！” once on cast** using take 2040302072. Its detonation has no second voice. The [catalog](voice-catalog.csv) preserves the bank’s raw event labels alongside the corrected playback route. The 143 English recordings retain the English mapping. Captions can differ from the original recordings.

## Light portraits

Right-click Lux and open **GIFs**. Each of the five tabs has six portraits. Hover a tile to see the loop, then select it to play the matching reaction. The portraits always use Light's head, tiara, hair and radiant collar. Lux keeps her selected full-body form, spell effects and voice bank.

| Tab | Portraits |
| --- | --- |
| Daily | Greeting, at ease, listening, speaking, resting, awake |
| Work | Thinking, watching, new file, reading, complete, concerned |
| Joy | Happy, laughing, amazed, surprised, grateful, proud |
| Tension | Puzzled, sad, doubtful, warning, angry, at peace |
| Magic | Transform, binding, barrier, singularity, Final Spark, stargazing |

- Type `/lux gifs` to open the gallery or `/lux gif wonder` to play a portrait. In the local box you can use a title such as “Laughing” or “困惑”. The file stem also works. All 30 names are in Portraits.csv.
- The gallery previews the matching pose and line. Selecting Watching or New file never enables a watcher. Resting puts Lux to sleep until she receives a tap or another action. The manual Final Spark has a focused expression. Angry uses the provocation setting in Desk. At peace resets the warning count.
- The work cues distinguish a finished turn from a cancellation or an error. Rapid events can replace one another in the web overlay. Use **Desk → React to Harness turns** to control them. The overlay will leave Lux alone while she sleeps or you use the menu.
- **Desk → Animate portraits** switches between loops and stills. The initial setting follows reduced-motion preferences. Only the active reaction or a hovered or focused thumbnail needs an animated file.
- The transparent 256 × 192 cartoon GIFs loop every 2.4 seconds, with 40 frames each. The projected head, jewel and five Light collar tips from the supplied 3D model guide the illustrated poses. Each expression has its own timing, animated eyes and mouth, and a small visual cue. The white contour stays legible on light and dark backgrounds. GIF uses binary transparency. The stills use WebP alpha. The separate Light-GIFs-384.zip contains all 30 at 384 × 288.

**Updating an older installation** — Close the old companion and remove its plugin entry in Harness. Keep the old extracted directory for rollback. Install the 1.2.0 folder in its own location. Both builds use the same plugin identifier and preference key. To return to your previous version, remove the new entry and add the earlier folder again.

## Install in DeepSeek Harness

1. Extract the whole archive to a permanent location. Open the folder called **dsh-elementalist-lux**. It contains package.json and cordis.patch.yml.
2. Open **Plugins → Add plugin → Install a third-party plugin** in Harness. Enter the absolute path of that folder and finish the local installation. Restart Harness if requested. Keep the folder in place.
3. Type `/lux` in Harness for the command list. Right-click Lux for the five menus. To remove an old pet from view, turn off its plugin in Harness. This package leaves your other plugin settings alone.

For a web profile, use `dsh plugin --profile web add "file:D:/Pets/dsh-elementalist-lux"` after adjusting the path. The Desktop profile uses the app’s plugin manager.

## Spend a minute with Lux

- Drag her by the torso to move her. A single tap prompts a short reaction. She follows the pointer with her eyes and head.
- **Forms** switches the complete mesh, staff, outfit, animation set, elemental light, and recordings. Try Dark, Ice, and Mystic in succession.
- **Actions** includes Q, W, E, R, reading with a book, investigating, snacks, playing with light, sharing thoughts, napping, tracing a constellation, levitating the staff, bowing and listening.
- **Voice** selects 中文语音, English, or Mute. The volume, staff tap, and display language are separate settings. The default follows the system locale. Mute silences both lines and taps. The low metal impact is synthesized locally.
- **Desk** adjusts size, work reactions, reduced effects, and the anger response. The desktop window also offers folder discovery and a return to the Harness overlay.
- **GIFs** opens the 30 Light-form reactions. The display language also changes all portrait names and captions.
- Six taps inside 4.5 seconds provoke Final Spark after a warning. The angry cast aims straight out of the screen. Both casts use the active form’s R. Only Magma has the client’s scorched-ground cracks. The window remains transparent around the effect. A 24-second cooldown follows. Type “sorry” to make peace. You can turn this reaction off in Desk.
- The local text box understands short prompts such as “time”, “read”, “trace”, “spin”, “sleep”, “angry”, “sorry”, “thanks”, “你好”, “时间”, “读书”, and “对不起”. It uses authored replies. For open conversation use `/lux ask` in Harness.

## Harness commands

| Command | Effect |
| --- | --- |
| `/lux Fire` or `/lux Mystic` | Change to the named form. Chinese element names also work. |
| `/lux Q` · `/lux W` · `/lux E` · `/lux R` | Play the spell with the active form’s effects. |
| `/lux search` · `/lux find` · `/lux inspect` | Search, examine a crystal or run the whole investigation. |
| `/lux read` · `/lux play` | Read a book or play with a light orb. |
| `/lux bread` · `/lux cake` · `/lux drink` | Eat bread or a cupcake, or take a sip of mana. `/lux eat` also gives her bread. |
| `/lux thoughts` · `/lux invite` | Hear a thought or ask her to suggest an activity. |
| `/lux yes` · `/lux later` | Answer a recent invitation. |
| `/lux nap` · `/lux sleep` · `/lux wake` | Nap briefly, sleep until woken or wake up. |
| `/lux trace` · `/lux spin` | Trace a constellation or twirl the staff. |
| `/lux walk` · `/lux walk left` · `/lux stop` | Walk, specify a direction or stop. |
| `/lux speak Good morning!` | Synthesize a new line with the selected voice. |
| `/lux ask How would you study a rainbow?` | Ask the current Harness model for a brief in-character reply. |
| `/lux desktop` | Open the native companion on a local graphical host. |
| `/lux web` | Close the helper and use the in-app overlay. |
| `/lux watch desktop` | Enable Desktop discovery in the native companion. |
| `/lux watch here` | Watch the current session’s working directory at the time you issue the command. Repeat after switching projects. |
| `/lux watch off` | Stop both watchers. |

## Files, privacy, and connectivity

File curiosity starts off. Turn on **Desk → Desktop**, **Desk → Folder…**, or a watch command. Only newly appearing files in those directories trigger a reaction. Lux checks directory entries about every 2.2 seconds. She skips existing entries, subfolders, hidden names, symlinks, shortcuts and common temporary downloads. A rename to a new name counts as an arrival. An item that arrives and disappears between checks may be missed. The desktop bubble shows the newest name and a count for a group of arrivals. Folder choices expire when the companion closes.

For a newly arrived file, this local build reads a bounded local sample (up to 256 KiB of text; OOXML documents up to 40 MiB; images and PDFs only enough for format/dimension/page metadata) to identify the real format and prepare a short remark. The sample is not uploaded to the LLM or to the file classifier. It also shows a small preview in the bubble and adds **Click to open**: a click on that bubble asks Windows to open the original with its default associated application. Executables, unknown binaries and empty files are never opened by the bubble. For **Desktop**, Lux resolves the icon position from Explorer's local ListView and runs beside it. Folder-only and browser-overlay observations have no desktop coordinates, so they only report the finding and show its preview. Investigation reuses this event and makes no additional read. File names and excerpts in the discovery remark always use local speech. If an Edge voice is selected, the companion routes the file remark to ZipVoice.

Automatic work cues use turn start and turn end. The explicit `/lux ask` command sends the typed question and Lux’s persona to the model configured in Harness. Its answer is shown in Harness and may appear on the overlay. The model provider’s usual billing and privacy settings apply. No API key goes in this plugin. When you choose an online neural voice, Microsoft Edge TTS receives ordinary spoken lines. File remarks use local synthesis.

Animation, recorded voices and GIFs are local. The first setup may need the network for package dependencies and Electron 45.5.0. The Windows release includes Electron in the plugin's runtime folder. The helper checks LUX_ELECTRON_PATH first, then the embedded copy, then the Harness home. An independent runtime, when downloaded, goes under the Harness home’s elementalist-lux directory. Set LUX_WEB_ONLY=1 before launching Harness to start in overlay mode. If native startup fails, the web overlay stays available. For remote setups use the web overlay. The native window belongs to the host computer.

## Source and maintenance

The package includes ready-to-load builds and the editable source. The browser and desktop use the same rig player, CPU rasterizer, and interaction engine. The supplied GLBs were repacked by keeping the necessary animation accessors. The original mesh and texture data are preserved. The manifest in src/models.json records original SHA-256 hashes and retained clips. Rebuild the two renderers from this directory using Node 24, three 0.181.2 and esbuild 0.25.12 with `npm run build`. Normal use needs no build.

The portrait renderer lives in tools/portraits. Recreating the images is optional. Use Node 24, FFmpeg with palettegen and paletteuse, and the package's development dependencies. Run `npm run portraits` from a writable copy of this plugin. By default it rebuilds art from models/Light.glb. Set LUX_GLB to use the original uncompressed Light GLB. Set LUX_MASTER to an existing directory for simultaneous 384 × 288 exports. A single portrait can be rebuilt with `npm run portraits -- discovery`. The offline renderer is independent of the live window and is never run by the plugin at startup.

The index in voice-catalog.csv identifies the source event, form and local recording. The Chinese rows trace back to the client bank. See NOTICE.md for sources and coverage. Keep desktop/speech/engine/node_modules and desktop/speech/edge-engine/node_modules with the speech data when copying the folder.

To remove Lux, use the plugin manager to disable or remove **dsh-elementalist-lux**. For an installation in the web CLI profile, use `dsh plugin --profile web remove dsh-elementalist-lux`. Removing the plugin leaves user preferences and any cached Electron runtime in place.

## 中文快速使用

1.2.0 版使用本机客户端的元素使特效数据。光冠和法杖两端的彩光跟随模型。桌面版按窗口大小调整了粒子、材质、时间和光束，部分游戏渲染效果未实现。请在「桌面」中关闭「减少光效」查看完整桌宠效果。本机副本默认使用本地 VoxCPM2，轻量离线 ZipVoice 用于回退。若希望使用在线语音，可手动选择微软 Edge。详见 [LOCAL-PATCHES.md](LOCAL-PATCHES.md)。

双击发布目录的 Start Lux.cmd 可独立启动。需要工作状态或模型对话时，请先在托盘退出独立桌宠，再使用 Harness 插件。打开 Compare Light.html 可离线对比光与熔岩形态，选择 Angry R 后可拖动时间轴。

「桌面 → 空闲时散步」默认开启，系统要求减少动态效果时默认关闭。启动后保持空闲约 15 至 23 秒，她会自己在当前屏幕内走动。选择「动作 → 散步」或输入「散步」「向左」「向右」可立即出发。「停下」会停止当前移动和语音。

「桌面 → 空闲时自主活动」控制自发动作，与散步单独设置。输入「寻找」「发现」「调查」「读书」「玩光球」「吃面包」「吃蛋糕」「喝蓝药」「打个盹」「睡觉」或「醒来」即可手动触发。调查时，她举起放大镜、端详晶石，随后双手捧书翻页。手动调查不会打开文件或启用观察。十种形态玩耍时都使用光形态的游戏光球特效，施法仍使用各自的元素特效。她会侧躺下来，双手托着脸休息。打盹后自己醒来，选择睡觉则需要点她或叫醒她。

在「桌面 → 空闲时主动表达」中可以单独开关她的主动问候、感想和邀请。输入「说说心里话」或「邀请我」可立即体验。点一下邀请气泡或回复「好呀」接受邀请，回复「下次」可婉拒。她会根据自己的形态、时间和刚做过的动作选择中英文台词，配合挥手、托腮或抚胸等动作。合成语音的音量会带动嘴部动作，不使用麦克风。关闭「自动朗读回复与发现」后，文字和动作仍会保留。

在「声音」中默认选中「拉克丝原声克隆 · 本地 VoxCPM2」：用本机 RTX 显卡上的 2B 零样本克隆模型，以随插件附带的每个形态游戏原声片段和对应转写为参考，在本机生成 48 kHz 的新台词，不会把文字发给在线语音服务。引擎和模型独立安装在 `D:\LuxVoice`（CUDA PyTorch 2.11、voxcpm 2.0.3、约 10 GB），请保留该目录；首次加载模型需要一点时间，启动后会预热，长时间空闲后自动释放显存。也可以选在线「晓伊」「晓晓」/「Aria」「Ava」（需要网络，朗读文本会发给微软 Edge TTS，文件点评除外），或轻量的「轻量离线原音 · ZipVoice」。「自动朗读回复与发现」控制开场白、对话回复、新文件提醒和到达后的点评是否自动朗读；主动戳一戳仍会出声，静音则两者都静音。VoxCPM2 失败时会回退到轻量本地原音并显示「离线语音」，不会静默改为在线发送。文件点评始终在本机合成。使用 `/lux speak 早上好` 可在 Harness 中直接朗读。施法仍播放游戏原声。中文语音依据国服客户端中的事件与形态开关匹配，共 746 段。气形态施放 E 时播放一次国服原声“劲风！”（2040302072），引爆时不重复播放。

本版包含 30 个透明背景的光形态卡通 GIF 表情，每个 40 帧，循环 2.4 秒。右键选择「表情」，在日常、工作、喜悦、心绪、魔法五组中悬停预览，点击播放。表情选用光形态的头部、发饰和光冠，独立于当前角色形态和语音。卡通表情根据原始模型的头部、额冠宝石和五道光冠尖端定位，配合眨眼、视线、眉毛、嘴型及各自的小图案。可在「桌面 → 动态表情」切换动图与静态图。

输入 `/lux gifs` 打开表情页，输入 `/lux 表情 新发现` 或 `/lux gif discovery` 播放单个表情。预览「观察」或「新发现」不会开启文件监控。手动施放和生气时的终极闪光都使用当前形态的技能特效。蓄力内环跟随旋转法杖的中心收缩成光球，外圈符文环绕光球。生气时光束朝向屏幕外的你。只有熔岩形态会出现游戏中的地面裂纹。特效仅在桌宠窗口内显示，可在「桌面 → 减少光效」中关闭。输入「对不起」可和好。

从旧版更新时，请先退出旧桌宠，在插件管理器内移除旧条目，保留原目录备份，再安装解压到新目录的 1.2.0 版。若要回退，可移除新版本并重新添加旧目录。

把压缩包解压到固定目录。在 DeepSeek Harness 的「插件 → 添加插件 → 安装第三方插件」中，选择包含 package.json 的 **dsh-elementalist-lux** 文件夹。此电脑上的发布目录已附带 Electron。如仍显示旧桌宠，可在插件列表中单独停用旧插件。

右键拉克丝可切换形态、动作、语音、桌面设置和动态表情。拖动身体移动，轻点互动。快速连续点击六次会在警告后触发朝向你的终极闪光，可在「桌面」中关闭。文字框支持「读书」「星图」「法杖」「时间」「生气」「对不起」等短指令。使用 `/lux ask 你想问的问题` 可通过 Harness 已选模型对话。

文件观察默认关闭。使用 `/lux watch desktop` 观察桌面，或在项目会话中使用 `/lux watch here` 观察当前工作目录。也可以在桌宠的「桌面」页选择文件夹。发现新文件后，她会先预告，再在桌面模式下跑到图标旁，按内容识别真实格式并读取一小段本地预览，在气泡里说出“是什么文件、里面有什么”，例如“是一份 Markdown 笔记，开头写着……”。气泡中的「点气泡打开原件」会调用 Windows 默认程序打开该文件；可执行文件、未知的二进制文件和空文件不会提供打开入口。文件内容只在本机读取，不递归、不写入、不发送给模型；不更改原文件。即使选择了在线语音，文件名和预览点评也会改用本地 ZipVoice 朗读。使用 `/lux watch off` 停止观察。
