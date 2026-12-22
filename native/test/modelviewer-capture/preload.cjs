// Read-only instrumentation of the public modelviewer page's WASM instance.
// It never writes into the site or replaces its renderer; it only records exported VFX stats.
const origInstantiate = WebAssembly.instantiate;
WebAssembly.instantiate = function (...args) {
  return origInstantiate.apply(this, args).then(result => {
    const instance = result && result.instance ? result.instance : result;
    const ex = instance && instance.exports;
    if (ex && ex.lol_vfx_frame) {
      window.__lolInstances = window.__lolInstances || [];
      if (!window.__lolInstances.includes(ex)) window.__lolInstances.push(ex);
      window.__lolExports = window.__lolInstances.slice().sort((a,b) => (b.lol_vfx_count ? b.lol_vfx_count() : 0) - (a.lol_vfx_count ? a.lol_vfx_count() : 0))[0] || ex;
      window.__lolStats = () => {
        const x = window.__lolInstances.slice().sort((a,b) => (b.lol_vfx_count ? b.lol_vfx_count() : 0) - (a.lol_vfx_count ? a.lol_vfx_count() : 0))[0] || window.__lolExports;
        if (!x) return null;
        const mem = () => new Uint8Array(x.memory.buffer);
        const str = p => {
          if (!p) return '';
          const a = mem(), out = [];
          for (let i = p; i < a.length && a[i] && out.length < 512; i++) out.push(a[i]);
          return new TextDecoder().decode(Uint8Array.from(out));
        };
        const n = x.lol_vfx_count();
        const systems = [];
        for (let i = 0; i < n; i++) {
          const key = str(x.lol_vfx_key(i));
          const fam = ['attached', 'mesh', 'skinned', 'card', 'trail', 'ray'][x.lol_vfx_fam(i)] || null;
          const visible = x.lol_vfx_visible(i) !== 0;
          // This public build exposes no lol_vfx_slot_count export (the JS wrapper's vfxSlots is unused);
          // lol_vfx_part_count is the available per-system slot/part count for system-level stats.
          const partCount = x.lol_vfx_part_count ? x.lol_vfx_part_count(i) : 0;
          const slots = Math.min(64, x.lol_vfx_slot_count ? x.lol_vfx_slot_count(i) : partCount);
          const slotOn = [], slotAge = [], slotXform = [], slotStreams = [], slotPalettes = [], slotDrives = [];
          let anyOn = false;
          for (let s = 0; s < slots; s++) {
            const on = x.lol_vfx_slot_on(i, s) !== 0;
            slotOn.push(on); if (on) anyOn = true;
            try { slotAge.push(x.lol_vfx_slot_age(i, s)); } catch (_) { slotAge.push(null); }
            try {
              const xp = x.lol_vfx_slot_xform(i, s), xl = x.lol_vfx_slot_xform_len ? x.lol_vfx_slot_xform_len(i, s) : 12;
              slotXform.push(xp ? Array.from(new Float32Array(x.memory.buffer, xp, xl)) : null);
            } catch (_) { slotXform.push(null); }
            const streams = [];
            for (let k = 0; k < 4; k++) {
              try {
                const p = x.lol_vfx_slot_stream(i, s, k), len = x.lol_vfx_slot_stream_len(i, s, k);
                streams.push(p ? { ptr: p, floatCount: len, f32: len >= 4 && len <= 4096 ? Array.from(new Float32Array(x.memory.buffer, p, len)) : undefined } : { ptr: 0, floatCount: len });
              } catch (_) { streams.push(null); }
            }
            slotStreams.push(streams);
            try {
              const p = x.lol_vfx_slot_palette(i, s), len = x.lol_vfx_slot_palette_len(i, s);
              slotPalettes.push({ floatCount: len, present: !!p });
            } catch (_) { slotPalettes.push(null); }
            try {
              const p = x.lol_vfx_slot_drive(i, s), len = x.lol_vfx_slot_drive_len(i, s);
              slotDrives.push(p && len ? Array.from(new Float32Array(x.memory.buffer, p, len)) : []);
            } catch (_) { slotDrives.push(null); }
          }
          const streamLens = [];
          for (let k = 0; k < 6; k++) { try { streamLens.push(x.lol_vfx_stream_len(i, k)); } catch (_) { streamLens.push(null); } }
          const cards = x.lol_vfx_cards(i), indexCount = x.lol_vfx_index_count(i);
          const active = anyOn || cards > 0 || indexCount > 0 || visible;
          if (!active) continue;
          systems.push({
            i, key, fam, visible, overDepth: x.lol_vfx_over_depth ? x.lol_vfx_over_depth(i) !== 0 : null,
            cards, indexCount, streamLens, partCount, slots, slotOn, slotAge, slotXform,
            kids: x.lol_vfx_kid_count ? x.lol_vfx_kid_count(i) : null,
            slotStreams: slotStreams.map(ss => ss && ss.map(v => v ? { floatCount: v.floatCount, sample: v.f32 ? v.f32.slice(0, Math.min(24, v.f32.length)) : undefined } : null)),
            slotPalettes, slotDrives
          });
        }
        let activeGen = null; try { activeGen = x.lol_vfx_active_gen(); } catch (_) {}
        let activeMap = null; try { activeMap = str(x.lol_vfx_active()); } catch (_) {}
        return { timestamp: Date.now(), activeGen, activeMap, count: n, activeSystemCount: systems.length, systems };
      };
    }
    return result;
  });
};
