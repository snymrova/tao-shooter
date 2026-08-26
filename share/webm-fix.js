/* ============================================================================
 * share/webm-fix.js — make MediaRecorder WebM seekable.
 * ----------------------------------------------------------------------------
 * Chrome's live WebM muxer writes Segment with an unknown size and no
 * Segment→Info→Duration, so players report duration = Infinity and the scrub
 * bar is dead. This patches a Duration element (0x4489, float64, in
 * TimecodeScale units — ms by default) into the Info element of the header.
 * Segment's size is "unknown", nothing references byte offsets (no SeekHead /
 * Cues in live mode), so inserting bytes into Info is safe. Only the header
 * bytes are rewritten; the cluster payload is re-used untouched.
 *
 *   WebmFix.patchDuration(u8, ms)   → Uint8Array (patched header) | null
 *   WebmFix.fixDuration(blob, ms)   → Promise<Blob> (original blob on failure)
 *
 * No dependencies; also loads in node (module.exports) for tests.
 * ========================================================================== */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;

  const ID_EBML = 0x1A45DFA3, ID_SEGMENT = 0x18538067, ID_INFO = 0x1549A966;
  const ID_TIMECODE_SCALE = 0x2AD7B1, ID_DURATION = 0x4489;
  const HEADER_SCAN = 1 << 20;   // Info sits within the first few KB; 1 MB is a generous ceiling

  // Variable-length int. Returns {len, value, unknown}; ids keep their marker bit.
  function vint(u8, pos, keepMarker) {
    if (pos >= u8.length) return null;
    const b = u8[pos];
    let len = 1, mask = 0x80;
    while (len <= 8 && !(b & mask)) { len++; mask >>= 1; }
    if (len > 8 || pos + len > u8.length) return null;
    let value = keepMarker ? b : (b & (mask - 1));
    let allOnes = (b & (mask - 1)) === (mask - 1);
    for (let i = 1; i < len; i++) {
      const c = u8[pos + i];
      value = value * 256 + c;
      if (c !== 0xFF) allOnes = false;
    }
    return { len, value, unknown: !keepMarker && allOnes };
  }

  function readElement(u8, pos) {
    const id = vint(u8, pos, true); if (!id) return null;
    const size = vint(u8, pos + id.len, false); if (!size) return null;
    const dataStart = pos + id.len + size.len;
    return { id: id.value, idLen: id.len, size: size.value, unknown: size.unknown,
             dataStart, dataEnd: size.unknown ? u8.length : dataStart + size.value, start: pos };
  }

  function encodeSize(n) {
    // minimal-length size vint (n < 2^56)
    let len = 1;
    while (len < 8 && n >= Math.pow(2, 7 * len) - 1) len++;
    const out = new Uint8Array(len);
    let v = n;
    for (let i = len - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
    out[0] |= 0x80 >> (len - 1);
    return out;
  }

  function encodeId(id, idLen) {
    const out = new Uint8Array(idLen);
    let v = id;
    for (let i = idLen - 1; i >= 0; i--) { out[i] = v & 0xFF; v = Math.floor(v / 256); }
    return out;
  }

  function readUint(u8, s, e) { let v = 0; for (let i = s; i < e; i++) v = v * 256 + u8[i]; return v; }

  // Returns the patched header bytes (everything up to the end of Info, with
  // Duration written), or null if the layout isn't what we expect.
  function patchDuration(u8, ms) {
    if (!(ms > 0) || !isFinite(ms)) return null;
    const limit = Math.min(u8.length, HEADER_SCAN);
    let pos = 0;
    const ebml = readElement(u8, pos);
    if (!ebml || ebml.id !== ID_EBML || ebml.unknown) return null;
    pos = ebml.dataEnd;
    const seg = readElement(u8, pos);
    if (!seg || seg.id !== ID_SEGMENT) return null;
    pos = seg.dataStart;
    let info = null;
    while (pos < limit) {
      const el = readElement(u8, pos);
      if (!el) return null;
      if (el.id === ID_INFO) { info = el; break; }
      if (el.unknown) return null;                 // a sizeless non-Info element before Info: bail
      pos = el.dataEnd;
    }
    if (!info || info.unknown || info.dataEnd > limit) return null;

    // Rebuild Info's children: keep all but Duration, read TimecodeScale.
    let scale = 1000000, kept = [];
    for (let p = info.dataStart; p < info.dataEnd;) {
      const c = readElement(u8, p);
      if (!c || c.unknown || c.dataEnd > info.dataEnd) return null;
      if (c.id === ID_TIMECODE_SCALE) scale = readUint(u8, c.dataStart, c.dataEnd) || scale;
      if (c.id !== ID_DURATION) kept.push(u8.subarray(c.start, c.dataEnd));
      p = c.dataEnd;
    }
    const dur = new Uint8Array(2 + 1 + 8);
    dur.set(encodeId(ID_DURATION, 2), 0); dur[2] = 0x88;
    new DataView(dur.buffer).setFloat64(3, ms * 1e6 / scale, false);
    kept.push(dur);
    const bodyLen = kept.reduce((n, k) => n + k.length, 0);
    const idB = encodeId(ID_INFO, info.idLen), sizeB = encodeSize(bodyLen);
    const out = new Uint8Array(info.start + idB.length + sizeB.length + bodyLen);
    out.set(u8.subarray(0, info.start), 0);
    let o = info.start;
    out.set(idB, o); o += idB.length;
    out.set(sizeB, o); o += sizeB.length;
    for (const k of kept) { out.set(k, o); o += k.length; }
    return { header: out, tail: info.dataEnd };
  }

  async function fixDuration(blob, ms) {
    try {
      const head = new Uint8Array(await blob.slice(0, HEADER_SCAN).arrayBuffer());
      const r = patchDuration(head, ms);
      if (!r) return blob;
      return new Blob([r.header, blob.slice(r.tail)], { type: blob.type });
    } catch (e) {
      return blob;
    }
  }

  const WebmFix = { patchDuration, fixDuration, readElement };
  if (typeof module !== 'undefined' && module.exports) module.exports = WebmFix;
  root.WebmFix = WebmFix;
})();
