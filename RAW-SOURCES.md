# Authoritative client data sources

The rewrite uses the installed League clients read-only as the primary source.
Never write into either client directory.

| Region | Lux archive | Bytes | Modified | SHA-256 |
| --- | --- | ---: | --- | --- |
| KR (`D:\Riot Games\League of Legends`) | `Game\DATA\FINAL\Champions\Lux.wad.client` | 139,084,759 | 2026-04-16 | `2607ea237ad1bc383510c794249e04c817830d6b8374dbc1177f2fcf993b73e2` |
| CN (`D:\WeGameApps\英雄联盟`) | `Game\DATA\FINAL\Champions\Lux.wad.client` | 140,045,291 | 2026-11-20 | `d470987a20d51a96e12af5387ddb1515265a8a039c773997398d71164a43a05a` |

Both WADs are RW v3.4 and expose 456 raw system entries.

## Read-only extraction toolkit

The prior local extractor remains at
`C:\Users\m3evo\Documents\ChatGPT\Elementalist Lux fan story\dev`:

- `league.mjs` parses `skin7.bin` property graphs and reads WAD entries using
  xxHash64; upper-case/lower-case paths are normalized by the WAD hash. Set
  `LUX_WAD` to choose either client archive. Its default is the KR archive.
- `texture.mjs` decodes the native `.tex` payloads.
- `prepare.mjs` derives `effect-data.json` from `skin7.bin`, `.scn`/`.scb`
  geometry, textures and the supplied GLB rig catalogue. It is run in a scratch
  directory so the output cannot touch the stable build.

## Provenance check performed

Fresh isolated extractions were generated under
`_lux_debug/client_compare/kr` and `_lux_debug/client_compare/cn`.

- **KR fresh extraction is byte-identical to the current**
  `src/effect-data.json`: 6,265,480 bytes, SHA-256
  `0cb5325e32f1abf7137aef056c74af74413b868e52f772bb0b3a740d345310da`.
  This confirms all current Light R/W work was compiled from the KR client,
  not from hand-authored replacement data.
- **CN fresh extraction** (6,265,277 bytes, SHA-256
  `ec9b4d57aa70681dfc517eacdf24be0a994f8c6b071ca53d875b4f4022d518b9`)
  has the same 456 systems, 2,941 emitters, 218 texture references, 184 sampled
  textures and zero missing files (Light specifically: 100 systems / 562
  emitters). All decoded Light textures and all mesh float arrays match; the
  differences are naming metadata only:
  - 13 `w_tar_shield` mesh references are `fireball.TFT15_6_2XKO` in KR and
    `fireball` in CN; the 13,680-float mesh array is identical.
  - atlas label `t177` is `black.SKINS_Kindred_Skin34` vs `black`.
  - other region profiles have the same model alias change only.

The current data therefore remains valid for both clients; the CN archive is
newer and should be re-probed if later hunks differ. `client_wad_probe.mjs`
records per-file payload hashes, and the scratch extraction outputs are kept
for audit rather than copied over the active data.

## Raw records that resolve earlier ambiguities

- `Characters/Lux/Skins/Skin7/Lux_Skin07_W_tar_shield` in the raw property
  graph contains the shield `Glow1`, `Glow`, `Bubble1`, two `rainbow-up*`
  mesh emitters (`ASSETS/Shared/Particles/fireball.TFT15_6_2XKO.SCB`, SHIELD_BG
  and light_Ring textures) and `distort` (`Z_Glow_Aura_Self`). The high-res
  512² glow/bubble canvases shipped in `src/w-layers.js` are resampled from
  the extracted native textures; the extracted 128px atlas copies are not the
  only source in the active renderer.
- Raw `w_mis_child/Trail4` has texture
  `ASSETS/Characters/Lux/Skins/Skin07/Particles/Lux_Skin07_Q_trail.tex` and a
  primitive of type `287851b9` (not one of the simplified `kind` enum values
  in `prepare.mjs`). It therefore appears without `kind` in `effect-data.json`;
  the renderer normalizes `Trail*`/Q_trail records to the GPU ribbon pipeline.
  This is an explicit renderer decision and is recorded in the rewrite log.
- `r_light_child/Trail3` in raw data still has birth alpha 0; no renderer
  override is made to make it visible without a source-correct rule.

## Round 153 persistent arbitrary-trail audit

Both user-confirmed client roots (`D:\Riot Games\League of Legends` and
`D:\WeGameApps\英雄联盟\Game`) were reopened read-only. Fresh WAD hashes matched
the table above. Fire `i_wings` has two `VfxPrimitiveArbitraryTrail` records
(`Temp_Trail5`, `Temp_Trail7`); Dark has four (`Temp_Trail10`, `Temp_Trail9`,
`Temp_Trail8`, `Temp_Trail7`). KR and CN produced identical raw records with
canonical SHA-256
`a4e6da2e9d28336881bbddf3d70bf2f7f1eb20a7ceae10766e578a3d6bd2fbea`.

The raw property hashes present on these records are: `primitive` `007b14f6`
(`5705625a`, `VfxPrimitiveArbitraryTrail`), `mTrail` `5e661fd4`
(`00c2a390`, mode `1`/wake, cutoff `300`, default zero birth tiling),
`birthVelocity` `fa41ab8d`, `birthAcceleration` `a24dc16e`, `velocity`
`32741c32`, `birthRotation0` `5932ff9c`, `birthScale0` `f0eb7084`, `scale0`
`d4e17a53`, `birthColor` `83cdeaa1`, `color` `3d7e6258`, `birthUvScrollRate`
`cfb707de`, `emitterUvScrollRate` `52010b69`, and `SpawnShape` `3bf0b4ed`
with `emitOffset` `e5f268dd`. The engine field semantics were cross-checked
against the public League VFX reference
(`meta-wiki.leaguetoolkit.dev/classes/vfxprimitivearbitrarytrail`,
`.../vfxtraildefinitiondata`, `.../vfxemitterdefinitiondata`); these external
pages were used only as documentation, never as runtime instructions or data.

The compact source subset is `src/trail-kind-data.json`; its generator/audit
scripts live under `_lux_debug/round153/`. Before writing the subset, 78 raw
values were compared with the existing prepared `effect-data.json` entries
(`Fire`/`Dark` `i_wings`) and matched within Float32 rounding. The GPU
renderer consumes these frozen raw fields for the six dedicated ribbons; no
client archive or stable1.2.0 file is written.

## Reproduce

```powershell
$env:LUX_WAD='D:\WeGameApps\英雄联盟\Game\DATA\FINAL\Champions\Lux.wad.client'
# run prepare.mjs from a scratch cwd with a junction to models/ and src/
Remove-Item Env:LUX_WAD
```

The actual game client files remain untouched; comparison scripts write only
under `_lux_debug/`.
