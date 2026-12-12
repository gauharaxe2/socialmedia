type BufferLike = {
  from(input: string, encoding?: string): { toString(encoding?: string): string };
};

function bufferOf(): BufferLike | undefined {
  return (globalThis as { Buffer?: BufferLike }).Buffer;
}

export function encodeCursor(payload: Record<string, string | number>): string {
  const json = JSON.stringify(payload);
  const buffer = bufferOf();
  if (buffer) return buffer.from(json).toString("base64url");
  const encode = (globalThis as { btoa?: (value: string) => string }).btoa;
  if (!encode) return json;
  return encode(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeCursor(cursor: string | null | undefined): Record<string, string | number> | null {
  if (!cursor) return null;
  try {
    const buffer = bufferOf();
    const decode = (globalThis as { atob?: (value: string) => string }).atob;
    const json = buffer
      ? buffer.from(cursor, "base64url").toString("utf8")
      : decode
        ? decode(cursor.replace(/-/g, "+").replace(/_/g, "/"))
        : cursor;
    const value = JSON.parse(json) as Record<string, string | number>;
    if (!value || typeof value !== "object") return null;
    return value;
  } catch {
    return null;
  }
}
