// Sends one X-ray to the app's own server to be read. The file name and any DICOM details stay on
// this device: only the grey picture is sent. The server does not keep it.
export async function readOnline(want, gray, w, h, as = null) {
  let why; for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(new URL(`../api/read?want=${want}&w=${w}&h=${h}${as ? `&as=${as}` : ''}`, import.meta.url), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: gray, signal: AbortSignal.timeout(25000) }); // a request that hangs is sent again
      if (r.ok) return await r.json(); why = `The X-ray reader answered with error ${r.status}.`; if (r.status < 500 && r.status !== 429) break;
    } catch { why = 'The X-ray reader could not be reached.'; }
    await new Promise((ok) => setTimeout(ok, 700 * (i + 1)));
  }
  throw Error(why);
}
