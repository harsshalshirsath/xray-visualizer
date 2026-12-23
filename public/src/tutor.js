// Asks the X-ray tutor Space for a report (no question) or an answer. Sends text only, never the scan.
// A free shared GPU answers, usually in 6 to 10 seconds. When it is busy the first try can time out
// after a minute, so one more try follows. `onRetry` lets the page tell the student.
export async function askTutor(space, facts, question = '', { signal, onRetry } = {}) {
  try {
    return await askOnce(space, facts, question, signal);
  } catch (e) {
    if (!e.busy) throw e;
    onRetry?.();
    return askOnce(space, facts, question, signal);
  }
}

async function askOnce(space, facts, question, signal) {
  const base = `${space}/gradio_api/call/tutor`;
  const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: [facts, question] }), signal });
  if (!r.ok) throw new Error('The tutor is not available right now.');
  const { event_id } = await r.json();
  const text = await (await fetch(`${base}/${event_id}`, { signal })).text();
  for (const block of text.split('\n\n')) {
    const event = /^event: (.*)$/m.exec(block)?.[1], data = /^data: (.*)$/m.exec(block)?.[1];
    if (event === 'complete') return JSON.parse(data)[0];
    if (event === 'error') {
      const busy = /No GPU was available/.test(data);
      throw Object.assign(new Error(busy ? 'The tutor is busy. Please try again in a few minutes.' : 'The tutor could not answer. Today\u2019s free limit may be used up.'), { busy });
    }
  }
  throw new Error('The tutor did not answer.');
}
