import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cache } from "./cache";
import { config } from "./config";

const secret = () => new TextEncoder().encode(config.jwtSecret);

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function signToken(userId: string, role: string) {
  const jti = crypto.randomUUID();
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret());
}

export async function readToken(token: string): Promise<{ sub: string; jti: string; role: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    const jti = String(payload.jti || "");
    const sub = String(payload.sub || "");
    if (!jti || !sub) return null;
    if (await cache.get(`deny:${jti}`)) return null;
    return { sub, jti, role: String(payload.role || "user") };
  } catch {
    return null;
  }
}

export async function revokeToken(token: string) {
  const claims = await readToken(token);
  if (!claims) return;
  await cache.set(`deny:${claims.jti}`, "1", 60 * 60 * 24 * 7);
}
