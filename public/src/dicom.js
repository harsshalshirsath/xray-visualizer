// Reads the first frame of an uncompressed DICOM X-ray. Enough for CR and DX films.
export function readDicom(buf) {
  const d = new DataView(buf), u8 = new Uint8Array(buf), str = (o, n) => String.fromCharCode(...u8.subarray(o, o + n)).replace(/\0/g, '').trim();
  let o = 0, syntax = '1.2.840.10008.1.2'; if (str(128, 4) === 'DICM') o = 132;
  const tags = {}, long = new Set(['OB', 'OW', 'OF', 'OD', 'OL', 'SQ', 'UN', 'UT', 'UC', 'UR']);
  let le = true, explicit = o === 132;
  while (o + 8 <= buf.byteLength) {
    let g = d.getUint16(o, le);
    if (g !== 2 && tags['2,16'] && !tags.done) { syntax = str(tags['2,16'].o, tags['2,16'].n); tags.done = true; explicit = syntax !== '1.2.840.10008.1.2'; le = syntax !== '1.2.840.10008.1.2.2'; g = d.getUint16(o, le); }
    const e = d.getUint16(o + 2, le); let vr = '', n; o += 4;
    if (explicit && g !== 0xfffe) { vr = str(o, 2); if (long.has(vr)) { n = d.getUint32(o + 4, le); o += 8; } else { n = d.getUint16(o + 2, le); o += 4; } } else { n = d.getUint32(o, le); o += 4; }
    if (g === 0xfffe) { continue; }
    if (g === 0x7fe0 && e === 0x10) { tags.px = { o, n }; break; }
    if (n === 0xffffffff || vr === 'SQ') { if (n === 0xffffffff) continue; o += n; continue; }
    if (!(`${g},${e}` in tags)) tags[`${g},${e}`] = { o, n }; o += n;
  }
  const kind = tags['8,96'] ? str(tags['8,96'].o, tags['8,96'].n) : ''; if (kind === 'CT' || kind === 'MR' || kind === 'PT') throw new Error('This is one slice of a CT or MRI scan. Open the whole scan in the “CT and MRI” tab.');
  if (!tags.px) throw new Error('This DICOM file has no image in it.');
  if (!['1.2.840.10008.1.2', '1.2.840.10008.1.2.1', '1.2.840.10008.1.2.2'].includes(syntax)) throw new Error('This DICOM file is compressed. Export it as JPEG or PNG, or as uncompressed DICOM, and open that.');
  const us = (k, z) => tags[k] ? d.getUint16(tags[k].o, le) : z, ds = (k) => tags[k] ? str(tags[k].o, tags[k].n).split('\\').map(Number) : null;
  const h = us('40,16'), w = us('40,17'), bits = us('40,256', 8), signed = us('40,259', 0), spp = us('40,2', 1), inv = tags['40,4'] && str(tags['40,4'].o, tags['40,4'].n) === 'MONOCHROME1';
  const px = new Float32Array(w * h); let lo = 1e9, hi = -1e9;
  for (let i = 0; i < px.length; i++) { const at = tags.px.o + i * spp * (bits / 8); px[i] = bits === 8 ? u8[at] : signed ? d.getInt16(at, le) : d.getUint16(at, le); lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); }
  const c = ds('40,4176'), ww = ds('40,4177'), sl = ds('40,4179')?.[0] ?? 1, ic = ds('40,4178')?.[0] ?? 0; if (c && ww && ww[0] > 1) { lo = (c[0] - ww[0] / 2 - ic) / sl; hi = (c[0] + ww[0] / 2 - ic) / sl; }
  const gray = Uint8ClampedArray.from(px, (v) => { const t = (v - lo) / (hi - lo || 1) * 255; return inv ? 255 - t : t; });
  return { gray, width: w, height: h, spacing: (ds('24,4452') ?? ds('40,48'))?.[0] ?? null };
}
