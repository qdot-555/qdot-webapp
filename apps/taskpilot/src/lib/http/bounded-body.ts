export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export class RequestBodyTooLargeError extends Error {
  constructor() {
    super("Request body is too large");
    this.name = "RequestBodyTooLargeError";
  }
}

export class InvalidRequestBodyError extends Error {
  constructor() {
    super("Invalid request body");
    this.name = "InvalidRequestBodyError";
  }
}

export async function readBoundedBytes(
  request: Request,
  maxBytes: number
): Promise<ArrayBuffer> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new RequestBodyTooLargeError();
  }

  const reader = request.body?.getReader();
  if (!reader) return new ArrayBuffer(0);

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new RequestBodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export async function readBoundedJson(
  request: Request,
  maxBytes: number
): Promise<unknown> {
  const bytes = await readBoundedBytes(request, maxBytes);
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

export async function readBoundedFormData(
  request: Request,
  maxBytes: number
): Promise<FormData> {
  const bytes = await readBoundedBytes(request, maxBytes);
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  try {
    return await new Request(request.url, {
      method: request.method,
      headers,
      body: bytes,
    }).formData();
  } catch {
    throw new InvalidRequestBodyError();
  }
}
