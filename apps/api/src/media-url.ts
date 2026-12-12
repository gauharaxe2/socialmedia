import crypto from "node:crypto";
import { config } from "./config";

export function signedMediaUrl(key: string, externalUrl: string | null): string {
  if (externalUrl) return externalUrl;
  const exp = Date.now() + 6 * 60 * 60 * 1000;
  const sig = crypto.createHmac("sha256", config.jwtSecret).update(`${key}.${exp}`).digest("base64url");
  return `${config.publicBaseUrl}/media/files/${key}?exp=${exp}&sig=${sig}`;
}

export function verifyMediaSignature(key: string, exp: string | undefined, sig: string | undefined): boolean {
  if (!exp || !sig) return false;
  if (Number(exp) < Date.now()) return false;
  const expected = crypto.createHmac("sha256", config.jwtSecret).update(`${key}.${exp}`).digest("base64url");
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
