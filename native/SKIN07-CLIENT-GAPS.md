# Lux Skin07 original-client mechanism ledger

2026-12-25 release audit. This is an engineering inventory, not a claim that every
client mechanism is implemented. Ground truth was re-read from the installed KR
and CN WADs, not inferred from the plugin or from the lossy evidence summary:

- KR WAD SHA-256 `2607ea237ad1bc383510c794249e04c817830d6b8374dbc1177f2fcf993b73e2`
- CN WAD SHA-256 `d470987a20d51a96e12af5387ddb1515265a8a039c773997398d71164a43a05a`
- `DATA/Characters/Lux/Animations/Skin7.bin`: both graphs contain the same 84 keys:
  **79 AtomicClipData, 1 SelectorClipData, 3 SequencerClipData, 1 ParametricClipData**.
  KR stores resource paths; CN stores equivalent lower-case path hashes. Semantic
  objects agree; the compressed BIN bytes are not identical.

Full findings and test evidence: `native/evidence/production/release-parity-20261225/`.

## Confirmed original behavior

### Graph and blending

- `mClipDataMap=84`; **163 events per form** = 76 Particle + 69 Sound + 18
  SubmeshVisibility. They live on Atomic clips and replay once per form; the
  five composite nodes have no events. Runtime's 790 atomic tracks × two
  notifications/selftest counters are 79 nodes × 10 forms and 163 × 10.
- `mBlendDataTable=62`: **42 TimeBlendData** (14 explicit 0, 16 explicit 0.1f,
  12 omitted `mTime`→0.2) + **20 TransitionClipBlendData** (all inserted
  `Idle_In`, only Run*/Homeguard* → Idle1..4). `mCascadeBlendValue=0`;
  `mUseCascadeBlend` is absent/default false. Missing pair = linear **0.2s**;
  explicit 0 is a hard cut; fade elapsed follows the incoming clip speed.
- Atomic graph flags: 5 clips set kLoop (`Dance_Loop`, `Run_Homeguard_Loop`,
  `Idle1`, `Channel`, `Channel_Wndup`). GLB `loopSuggested` is a separate
  export hint; e.g. `Dance_Intro` needs the product override to play once.
- **Composite nodes**:
  - `Run` Selector: `Run_Base` 92, `Run_Variation` 8 (plain weights, no PRNG
    state serialized in the graph).
  - `Dance` Sequencer: `Dance_Intro → Dance_Loop`.
  - `Run_Homeguard` Sequencer: `Run_Homeguard_IN → Run_Homeguard_Loop`.
  - `Recall` Sequencer: `Recall_Start → Recall_Exit` (Light direct child;
    form-specific exit paths are additional atoms, not fields on this node).
    None of the Sequencers serializes loop/next-phase; those routes are runtime
    policy.
  - `TURN` Parametric: points `TurnL @ −90°`, `TurnR @ +90°`; updater
    `0x564d2410 = TurnAngleParametricUpdater`, no parameters. Track `TURN`
    has `mPriority=1, mBlendMode=2 = kMultiAdditiveTrack`; Default is normal.
    Original Parametric blends the bracketing children linearly, samples both
    at the same normalized progress, and blends duration by the same weight.
    Multi-additive TURN adds concurrent copies; it is not a single smoothed
    additive clip. See Meta Wiki TurnAngleParametricUpdater/TrackData.

### Events

- Raw defaults applied by consumers: `mIsLoop=true`, `mIsKillEvent=true`,
  `mIsDetachable=false`, `mIsSelfOnly=false`; omitted fields are not false.
- Particle 76: all have a one-entry `mParticleEventDataPairList`; 33 resolve to
  real joints (weapon_1 3, weapon_upper 3, layout_loc 25, ground_loc 1,
  chest_loc 1), 39 name absent hash `95dabe4f`, 4 omit the bone name. Those 43
  spawn at model origin, not at a missing joint. `mEndFrame` is present on 32.
  `mIsLoop=0` explicit on 73, `mIsKillEvent=0` explicit on 29, detachable only
  two hideflash records. They are NOT the dance phantoms.
- Sound 69: 42 distinct `mSoundName` values. `mIsSelfOnly=1` on 18,
  `mIsLoop=0` explicit on 65, `mIsKillEvent=0` explicit on 37. One start frame
  is explicit (Run_Variation event b3af0811 @23). **R45 implements this class:**
  the Wwise event names are the internal `Play_sfx_LuxSkin07_*` aliases; the
  installed KR/CN SFX banks are byte-identical. 32/33 SFX names resolve,
  gear-switch variants map back to all ten forms, and 9 original zh_CN
  `Play_vo_*_Unique2DTransform` takes resolve from the localized VO bank.
  121 original Opus files are bundled locally and played by WebAudio in the
  overlay. Native animation time emits start/stop serials, applies default-true
  mIsLoop/mIsKill, stops looping sounds on a new pass and stops killable cues
  when their clip stops. Target-form transforms (which use the destination
  rig's enter clips in this companion) explicitly trigger their original
  UI+buffactivate+form-voice cue group.
- SubmeshVisibility 18: all start @75; each has one `mHideSubmeshList` hash,
  no show list. Every hide hash resolves on its owning form (Death hides body,
  collar, wings, leaves, or lines as authored). **R46 implements persistence:**
  a started event ORs its resolved mask into the form's visibility state; the
  mask is not undone by end frame, loop or clip stop. Loading another form (or
  reloading the same form) resets the model and its mask together. The raw graph
  has no show list and no `ApplyOnlyToAvatarMeshes`; no field was fabricated.
- Important particle lifecycle examples:
  - `Dance_Loop/223449c4 dance_avatar`: loop=false, kill defaults true. It
    fires once on the first pass and persists across later loops; it is not
    respawned every 6.2667s. **R46:** one serialized instance stays alive
    (verified at wall age 7.0s after a wrap), follows wall/effect time rather
    than wrapped clip time, and is killed only when Dance_Loop stops.
  - `Dance_Intro/28cedc72 dance_burst` and `9dfb7923 hideflash`, Q `q_cas`,
    Spell4 `r_avatar/r_avatar2`, etc. explicitly have kill=false and no end:
    original lets them finish after the clip stops. **R46:** they survive clip
    replacement; Light Q ends naturally at ~0.75s, Ice R `r_avatar2` stays
    alive after the 3.3s clip ends and retires around its authored 6.1s wall
    lifetime. Detached anchors are captured at birth instead of re-sampled
    from the wrong age.
  - Water `Recall_Exit_Water/b2ca4525` has start=end=0: one instant
    start/stop in the same update, per BaseEventData/ParticleEventData
    semantics. **R46:** the start and end are both delivered in order and
    recorded (reason=end frame, bornWall=endedWall); it is no longer skipped by
    an `[start,end)` interval test and creates no lasting effect.
- Raw field audit for all 76 particles: only mName/mEffectKey/mStartFrame/
  mEndFrame/mIsLoop/mIsKillEvent/mIsDetachable/mParticleEventDataPairList are
  present. `mAdditionalKillConfig`, `mScalePlaySpeedWithAnimation`, `scale`,
  `SkipIfPastEndFrame`, `mFireIfAnimationEndsEarly` and target-bone variants are
  absent (defaults apply). There is no authored delayed-kill or animation-speed
  scaled particle in this skin. R46 ages effects from the wall clock because
  mScalePlaySpeedWithAnimation defaults false.

### Constraints, masks, attachments

- KR and CN Skin7 + all linked bins contain **no `rigPoseModifierData`
  (e9c98281)** and no BaseRigPoseModifierData derived object/reference:
  no spring, dynamics chain, conform, joint snap, joint orientation,
  lock-root, synced-animation or vertex-animation modifier. SKL/SKN raw bytes
  also have none. The Weapon is an independent Skeleton sibling with authored
  tracks. Do not bind it back to the hand; R41 was withdrawn.
- No `mMaskDataMap`, no `mMaskDataName`, no sync groups in this graph.
  Runtime's Gaussian TurnL/R damping and Light Collar hold are intentional
  companion tweaks (R36), not missing original mask/modifier imports.

## Implemented in the current native runtime

- Original per-form GLB clips/channels/skinning/VFX/emission/motion packs,
  original material override and full emitter parameters; `--selftest-all`
  passes on the candidate.
- R39: original 62-entry LXAB classification; default linear 0.2s, explicit
  TimeBlendData and incoming-speed fade clock; cascade false.
- R44 edge fixes: same-action (A,A) retriggers use their explicit 0.1s blend;
  target raw enter clips without an ActionTrack still use default 0.2s to
  Idle1; outgoing clip keeps its real playback speed in fade; leftover frame
  time is converted from animation seconds to wall seconds; cancelled turns
  emit completion so desktop gaze gating cannot stick.
- Generic atomic Event path exists and is not merely hand-authored: 76 Particle
  records enter VFX compilation (567/760 form×record resolve to an fx),
  18 visibility masks resolve and hide geometry, all 1630 notifications are
  accounted for. 193 unresolved
  form×particle combinations are mostly other forms' Recall-specific records.
- R45 sound lifecycle: missing BIN booleans now export as default true in LXAC
  (kill bit1, loop bit2). Native AnimationPlayer tracks sound generations and
  serials: loop=true restarts on every clip wrap, loop=false fires only on the
  first pass, kill=true stops on clip finish/replacement/fade completion,
  kill=false plays to its natural end. Native emits compact play/stop cues only
  (never PCM); overlay preloads and decodes 121 Opus buffers, mixes them in
  WebAudio and honours an `原版图音效` Desk toggle. Evidence: r45-graph-sfx.
- **R46 P0 particle/visibility instance state machine (native window path):**
  AnimationPlayer now emits real boundary signals (Start, EndFrame,
  LoopBoundary, ClipStop) for the current clip and the fading outgoing clip.
  NativeEngine owns serialized effect instances, generation, bornWall,
  natural raw-emitter lifetime and per-instance VfxSlotRuntime ids. It applies
  mIsLoop=false first-pass-only/mIsLoop=true re-fire on wraps, mIsEndFrame
  immediate effect end, mIsKillEvent=true on clip end/replacement/fade end,
  kill=false natural tails, and both sides of zero-duration events. Visibility
  masks persist on the loaded form. The old stateless `[start,end)` compiler is
  retained only for deterministic offline capture/seek screenshots, not the
  Windows playback path. `--selftest-event-instances` covers eight lifecycle
  cases; the real window regression also reports these instances alive and
  drawn. Evidence: r46-event-instances and r46-regression/graph-sfx.
- **R46 original form UI art:** `art/forms/` bundles the ten official circular
  form avatars (`lux_circle_7_*.png`) and ten original element emblems cropped
  from the top row of `elementalluxui_atlas.png`. The panel header at the
  top-left of the UI shows only the active form's circular avatar (46px),
  with no emblem overlay. The original element emblems (25px) remain in the
  Forms-tab buttons for all ten forms; the header avatar follows a real form
  change. `art/forms/manifest.json` records source
  URLs, source texture paths, crop cells and SHA-256 for every file.
- R36 product approximations intentionally retained: TurnL/R single-side,
  11-tap Gaussian, eased peak amplitude .34; Light Collar held during
  Transform_End (including its fade-out caveat). They are not claimed as
  original Parametric/mask execution.

## Remaining gaps — do not claim complete parity

1. **R46 scope notes (not remaining P0).** The live window path has the full
   particle/visibility instance behavior for fields present in Skin7. Offline
   single-shot `--capture`/legacy selftests intentionally keep the stateless
   age-based path for reproducible stills; the dedicated R46 native+window
   regressions exercise the stateful path. Product target-form transforms
   still use destination-rig enter clips, so original Transform_Start_*
   particle tracks are not inserted as skeletal playback. Loading a new form
   resets that form's particle/visibility state along with the model.
2. **R45 sound coverage notes.** `Play_sfx_LuxSkin07_Recall_leadout` has no
   CAkEvent in the extracted original SFX bank (no audio fabricated). Generic
   sounds on fading-out source clips are not fired during the 0.2s fade, and
   sounds still natural-end rather than being physically stopped if playback
   latency has not yet produced their node. Target-form SFX/VO use the original
   event files with the companion's destination-rig transform timing, not a
   full replay of the original Transform_Start_* skeletal tracks.
3. **P1 General graph evaluator.** Subset routing is hand-written and covers
   the normal public paths. Run_Variation is exported but never reached by
   normal desktop gait (only external `action Run` uses deterministic 92/8).
   TURN is an approximation, not the original Parametric updater/multi-additive
   composite. No generic Selector RNG/Sequencer/Parametric evaluator exists.
4. **Transition clips.** All 20 point to `Idle_In`; R22/R39 intentionally use
   default0.2 to Idle instead of inserting the 7.43s root-motion performance.
   This is a product exception, not complete table execution.
5. **Public clip inventory.** Public viewer exposes 79 clips; per-form runtime
   GLB has 65 and a 74-name union. Selected viewer-only clips were decoded for
   comparison; no general importer for the remainder is claimed.
6. **Intentional visual tweaks.** R36 collar hold can reveal raw collar during
   an interrupted Light Transform fade; R36 smooth turn is not original cloth
   motion. These need separate product sign-off if strict source parity is the
   release criterion.

## Evidence locations

- `native/evidence/production/release-parity-20261225/audit-report.md`
- `native/evidence/production/release-parity-20261225/native-edge-parities.json`
- `native/evidence/production/release-parity-20261225/music-dance-ownership.json`
- `native/evidence/production/release-parity-20261225/music-dance-arming-unit.json`
- `native/evidence/production/release-parity-20261225/native-edge-trace.csv`
- `native/evidence/production/r39-blending/report.json` (candidate runtime)
- `native/evidence/production/music-dance/report.json` (candidate runtime)
- `native/evidence/production/r45-graph-sfx/report.json`
- `native/evidence/production/r45-graph-sfx/graph-sfx-messages.json`
- `native/evidence/production/r46-event-instances/runtime-event-instances-selftest.json`
- `native/evidence/production/r46-form-icons/report.json` and screenshots
- `native/evidence/production/r46-regression/graph-sfx/report.json`
- `art/forms/manifest.json`
- `native/assets/sfx/manifest.json` and `lookup.json`
