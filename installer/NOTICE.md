# Credits and scope

This is an unofficial Elementalist Lux fan project for personal use. Lux and League of Legends character assets and voice performances belong to their respective rights holders. No endorsement or redistribution rights are claimed.

- The ten 3D inputs and the circular Lux portrait were supplied by the user. The Light model reference is [Khada model 99007](https://modelviewer.lol/model-viewer?id=99007).
- All spell textures, masks, meshes and emitter definitions come from the supplied League client’s Lux.wad.client for Skin 7, including resources it shares with other skins. The desktop renderer adapts projection, sampling, timing, particle density and blending. The viewer-facing R uses the current form's beam layers. Only Magma uses the game’s Cracks_Add and Cracks_Alpha emitters. Play uses the Light form’s Lux_Skin07_Taunt_01 effect, including its T_sphere mesh, swipe texture, flare, glow and mote. Its positions and timing follow an original hand animation. The 3D lens, crystal, journal, bread, cupcake and mana vial are original companion props. Arm placement and expressions are computed at runtime on the supplied models.
- The transparent cartoon portraits and stills use the supplied Light model's head, tiara and five Light_Collar tips as landmarks. The illustrated expressions, interface, gesture poses, personality text and staff tap are companion additions.
- Chinese voice recordings come from the supplied WeGame client’s Lux.zh_CN.wad.client. Their events and gear switches were resolved from its Wwise bank and the matching local Skin 7 data. [vgmstream](https://github.com/vgmstream/vgmstream) and [FFmpeg](https://ffmpeg.org/) converted the media to Opus for local playback. These conversion tools are separate from the plugin.
- The 143 existing English recordings retain the mapping from the [English voice catalog](https://wiki.leagueoflegends.com/en-us/Lux/Audio#Elementalist).
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and its [development guide](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/development.md) informed the bundle and service integration. [dsh-pet](https://github.com/PC2005-cloud/dsh-pet) was a reference for the separate desktop window and web overlay architecture. It is neither a dependency nor the runtime of this plugin.
- The renderer bundles matrix, vector and quaternion math from Three.js. See THREE-LICENSE.txt. The full local Windows build includes Electron 45.5.0 with its license and Chromium notices in the runtime directory. The plugin archive omits Electron and includes the Windows x64 speech engine.

## Recorded lines

The CSV includes 1,199 Chinese event and form memberships for 746 unique WEM IDs. A line can appear under more than one event. Of these rows, 1,134 use a gear switch, 53 use a named transformation event and 12 are shared. Gear order is Light, Air, Dark, Fire, Ice, Magma, Mystic, Nature, Storm, Water. The verification folder records each event, container chain and media ID. The companion plays only events linked to supported actions. One correction overrides the switch mapping. In this client, Air's E and toggle branches resolve to no playable media. Take 2040302072 (“劲风！”) is present under LuxLightstrikeToggle_cast3D for Dark, Ice and Storm. After listening to the take and checking the requested line, the companion routes it only to the first Air E. The CSV keeps all three original rows and records Air:E in playback_route. Detonation stays silent for Air.

The English index has 678 entries. A populated local_file column identifies an included take. Captions describe the interaction and are independent of the original voice recording.

## Synthesized speech

The bundled fallback synthesizes new lines on the host using [ZipVoice](https://k2-fsa.github.io/sherpa/onnx/tts/zipvoice.html) with one local voice reference and transcript per form and language. These 20 reference clips come from the recordings above. The model receives the reference at inference time. No additional training was performed. Generated speech is an approximation and is labeled separately from recorded dialogue. The Lux synthesized WAVs are previews of the CPU engine. The Light thought and Light invitation WAVs and the dialogue in the activity preview are synthesized with VoxCPM2. Air E.wav contains the original recorded performance. The installed default is the separately provisioned local VoxCPM2 engine. See [local settings](LOCAL-PATCHES.md) for optional online narration.

- [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) Node and Windows x64 runtime packages 1.13.8, [ONNX Runtime](https://github.com/microsoft/onnxruntime) and [eSpeak NG](https://github.com/espeak-ng/espeak-ng) language data.
- [ZipVoice](https://github.com/k2-fsa/ZipVoice) distilled int8 Chinese and English Emilia model, archive SHA-256 `77219c8b40f4ee8d73a7f902305ff6c1128ef9b54461c41b4ca6ed890b6c2803`.
- [Vocos](https://github.com/gemelo-ai/vocos) 24 kHz vocoder, ONNX file SHA-256 `bcb3b970e384161c4d634f0bb9e999ff1c471b34c9bc0b1049a5014065ed3cc0`.


R36 / v0.1.1 installer note: downloads the R36 runtime only. Original character, voice, extracted game data and third-party model rights remain with their holders; no additional redistribution rights are granted by the MIT-licensed installer code.
