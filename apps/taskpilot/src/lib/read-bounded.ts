/**
 * A request body read up to a size limit, without trusting Content-Length: the
 * stream is counted as it arrives and abandoned the moment it passes `max`, so
 * an oversized upload is never held in memory whole.
 *
 * Null when the body is over the limit; empty when there is no body.
 */
export async function readBoundedBytes(request: Request, max: number): Promise<Uint8Array | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return body;
}
