function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Verify `X-Axe-Signature` on the raw webhook body. The digest is HMAC-SHA256, hex, prefixed with `sha256=`. */
export async function verifyWebhookSignature(secret: string, rawBody: string, header: string | null | undefined): Promise<boolean> {
  if (!header || !secret) return false;
  const given = header.startsWith("sha256=") ? header.slice("sha256=".length) : header;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const expected = hex(signature);
  if (expected.length !== given.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) {
    diff |= expected.charCodeAt(index) ^ given.charCodeAt(index);
  }
  return diff === 0;
}
