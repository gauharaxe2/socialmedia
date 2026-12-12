import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { foldSearch } from "@snapglint/shared";
import { hashPassword, signToken } from "./auth";
import { cache } from "./cache";
import { config } from "./config";
import { one, q } from "./db";
import { ApiError } from "./errors";
import { connectedProviderIds, toAuthUser, toPublicUser } from "./present";
import type { UserRow } from "./types";

export const oauthProviders = ["google", "meta", "x", "microsoft"] as const;
export type OAuthProvider = (typeof oauthProviders)[number];

type Pending = { provider: OAuthProvider; verifier: string; linkUserId: string | null };
type ProviderProfile = { id: string; email: string | null; name: string };

const names: Record<OAuthProvider, string> = {
  google: "Google",
  meta: "Meta",
  x: "X",
  microsoft: "Microsoft",
};

export function isOAuthProvider(value: string): value is OAuthProvider {
  return (oauthProviders as readonly string[]).includes(value);
}

function creds(provider: OAuthProvider) {
  if (provider === "google") return { id: process.env.GOOGLE_CLIENT_ID || "", secret: process.env.GOOGLE_CLIENT_SECRET || "" };
  if (provider === "meta") return { id: process.env.META_CLIENT_ID || "", secret: process.env.META_CLIENT_SECRET || "" };
  if (provider === "x") return { id: process.env.X_CLIENT_ID || "", secret: process.env.X_CLIENT_SECRET || "" };
  return { id: process.env.MICROSOFT_CLIENT_ID || "", secret: process.env.MICROSOFT_CLIENT_SECRET || "" };
}

export function providerConfigured(provider: OAuthProvider) {
  const { id, secret } = creds(provider);
  return Boolean(id && secret);
}

function redirectUri(provider: OAuthProvider) {
  return `${config.publicBaseUrl}/auth/oauth/${provider}/callback`;
}

function pkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function authorizeUrl(provider: OAuthProvider, state: string, challenge: string) {
  const { id } = creds(provider);
  const redirect = encodeURIComponent(redirectUri(provider));
  if (provider === "google") {
    return `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(id)}&redirect_uri=${redirect}&response_type=code&scope=${encodeURIComponent("openid email profile")}&state=${state}&code_challenge=${challenge}&code_challenge_method=S256`;
  }
  if (provider === "meta") {
    return `https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(id)}&redirect_uri=${redirect}&state=${state}&response_type=code&scope=${encodeURIComponent("email,public_profile")}`;
  }
  if (provider === "x") {
    return `https://x.com/i/oauth2/authorize?response_type=code&client_id=${encodeURIComponent(id)}&redirect_uri=${redirect}&scope=${encodeURIComponent("users.read users.email tweet.read")}&state=${state}&code_challenge=${challenge}&code_challenge_method=S256`;
  }
  const tenant = process.env.MICROSOFT_TENANT || "common";
  return `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize?client_id=${encodeURIComponent(id)}&response_type=code&redirect_uri=${redirect}&response_mode=query&scope=${encodeURIComponent("openid email profile User.Read")}&state=${state}&code_challenge=${challenge}&code_challenge_method=S256`;
}

async function remember(provider: OAuthProvider, linkUserId: string | null) {
  const nonce = crypto.randomUUID();
  const { verifier, challenge } = pkce();
  const pending: Pending = { provider, verifier, linkUserId };
  await cache.set(`oauth:${nonce}`, JSON.stringify(pending), 600);
  return { nonce, challenge };
}

async function takePending(state: string, provider: OAuthProvider) {
  const raw = await cache.get(`oauth:${state}`);
  await cache.del(`oauth:${state}`);
  if (!raw) throw new ApiError(400, "OAUTH_STATE", "Sign-in expired. Try again.");
  const pending = JSON.parse(raw) as Pending;
  if (pending.provider !== provider) throw new ApiError(400, "OAUTH_STATE", "Sign-in expired. Try again.");
  return pending;
}

async function presentAuth(user: UserRow) {
  const profile = await toPublicUser(user, user.id);
  const connected = await connectedProviderIds(user.id);
  const token = await signToken(user.id, user.role);
  return { token, user: toAuthUser(user, profile, connected) };
}

async function uniqueHandle() {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const handle = `u${crypto.randomBytes(4).toString("hex")}`;
    const taken = await one(`SELECT 1 FROM users WHERE lower(handle) = $1`, [handle]);
    if (!taken) return handle;
  }
  throw new ApiError(500, "INTERNAL", "Could not reserve a username");
}

async function finishProfile(provider: OAuthProvider, profile: ProviderProfile, linkUserId: string | null) {
  const existing = await one<{ user_id: string }>(
    `SELECT user_id FROM oauth_accounts WHERE provider = $1 AND provider_user_id = $2`,
    [provider, profile.id],
  );
  if (linkUserId) {
    if (existing && existing.user_id !== linkUserId) {
      throw new ApiError(409, "OAUTH_TAKEN", "That sign-in is already used by another account");
    }
    if (!existing) {
      await q(
        `INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, $2, $3, $4)`,
        [linkUserId, provider, profile.id, profile.email],
      );
    }
    const linked = await one<UserRow>(`SELECT * FROM users WHERE id = $1`, [linkUserId]);
    if (!linked) throw new ApiError(404, "NOT_FOUND", "Account not found");
    return linked;
  }
  if (existing) {
    const user = await one<UserRow>(`SELECT * FROM users WHERE id = $1`, [existing.user_id]);
    if (!user || user.banned) throw new ApiError(403, "FORBIDDEN", "This account is suspended");
    return user;
  }
  if (profile.email) {
    const byEmail = await one<UserRow>(`SELECT * FROM users WHERE lower(email) = lower($1)`, [profile.email]);
    if (byEmail) {
      if (byEmail.banned) throw new ApiError(403, "FORBIDDEN", "This account is suspended");
      await q(
        `INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, provider) DO UPDATE SET provider_user_id = EXCLUDED.provider_user_id, email = EXCLUDED.email`,
        [byEmail.id, provider, profile.id, profile.email],
      );
      return byEmail;
    }
  }
  const handle = await uniqueHandle();
  const email = profile.email || `${provider}-${profile.id}@users.snapglint.local`;
  const created = await one<UserRow>(
    `INSERT INTO users (handle, email, password_hash, display_name, folded_name, username_set, password_set)
     VALUES ($1, $2, $3, $4, $5, false, false) RETURNING *`,
    [
      handle,
      email.toLowerCase(),
      await hashPassword(crypto.randomBytes(24).toString("base64url")),
      profile.name.slice(0, 50) || names[provider],
      foldSearch(profile.name || names[provider]),
    ],
  );
  if (!created) throw new ApiError(500, "INTERNAL", "Could not create account");
  await q(`INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, $2, $3, $4)`, [
    created.id,
    provider,
    profile.id,
    profile.email,
  ]);
  return created;
}

const firebaseJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

async function verifyFirebaseGoogleToken(idToken: string): Promise<ProviderProfile> {
  const projectId = process.env.FIREBASE_PROJECT_ID || "snap-glint-axe";
  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(idToken, firebaseJwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    payload = verified.payload as Record<string, unknown>;
  } catch {
    throw new ApiError(401, "OAUTH_FAILED", "Google sign-in could not be verified");
  }
  const firebase = payload.firebase as { sign_in_provider?: string } | undefined;
  if (firebase?.sign_in_provider !== "google.com") {
    throw new ApiError(401, "OAUTH_FAILED", "Sign in with Google to continue");
  }
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  if (!sub) throw new ApiError(401, "OAUTH_FAILED", "Google did not return a profile");
  const email = typeof payload.email === "string" ? payload.email : null;
  const name = typeof payload.name === "string" && payload.name ? payload.name : "Google";
  return { id: sub, email, name };
}

async function issueCode(user: UserRow, next: "home" | "profile" | "setup") {
  const code = crypto.randomUUID();
  await cache.set(`oauth-login:${code}`, JSON.stringify({ userId: user.id, next }), 120);
  return { code };
}

async function exchangeProviderCode(provider: OAuthProvider, code: string, verifier: string): Promise<ProviderProfile> {
  const { id, secret } = creds(provider);
  const redirect = redirectUri(provider);
  if (provider === "google") {
    const token = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: id,
        client_secret: secret,
        redirect_uri: redirect,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    const body = (await token.json()) as { access_token?: string };
    if (!body.access_token) throw new ApiError(401, "OAUTH_FAILED", "Google did not return a session");
    const info = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${body.access_token}` },
    });
    const profile = (await info.json()) as { sub?: string; email?: string; name?: string };
    if (!profile.sub) throw new ApiError(401, "OAUTH_FAILED", "Google did not return a profile");
    return { id: profile.sub, email: profile.email || null, name: profile.name || "Google" };
  }
  if (provider === "meta") {
    const tokenUrl = new URL("https://graph.facebook.com/v19.0/oauth/access_token");
    tokenUrl.searchParams.set("client_id", id);
    tokenUrl.searchParams.set("client_secret", secret);
    tokenUrl.searchParams.set("redirect_uri", redirect);
    tokenUrl.searchParams.set("code", code);
    const token = await fetch(tokenUrl);
    const body = (await token.json()) as { access_token?: string };
    if (!body.access_token) throw new ApiError(401, "OAUTH_FAILED", "Meta did not return a session");
    const infoUrl = new URL("https://graph.facebook.com/me");
    infoUrl.searchParams.set("fields", "id,name,email");
    infoUrl.searchParams.set("access_token", body.access_token);
    const profile = (await (await fetch(infoUrl)).json()) as { id?: string; name?: string; email?: string };
    if (!profile.id) throw new ApiError(401, "OAUTH_FAILED", "Meta did not return a profile");
    return { id: profile.id, email: profile.email || null, name: profile.name || "Meta" };
  }
  if (provider === "x") {
    const token = await fetch("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirect,
        code_verifier: verifier,
      }),
    });
    const body = (await token.json()) as { access_token?: string };
    if (!body.access_token) throw new ApiError(401, "OAUTH_FAILED", "X did not return a session");
    const profile = (await (
      await fetch("https://api.x.com/2/users/me?user.fields=name,username", {
        headers: { Authorization: `Bearer ${body.access_token}` },
      })
    ).json()) as { data?: { id?: string; name?: string; username?: string } };
    if (!profile.data?.id) throw new ApiError(401, "OAUTH_FAILED", "X did not return a profile");
    return { id: profile.data.id, email: null, name: profile.data.name || profile.data.username || "X" };
  }
  const tenant = process.env.MICROSOFT_TENANT || "common";
  const token = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: id,
      client_secret: secret,
      code,
      redirect_uri: redirect,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const body = (await token.json()) as { access_token?: string };
  if (!body.access_token) throw new ApiError(401, "OAUTH_FAILED", "Microsoft did not return a session");
  const profile = (await (
    await fetch("https://graph.microsoft.com/v1.0/me", { headers: { Authorization: `Bearer ${body.access_token}` } })
  ).json()) as { id?: string; displayName?: string; mail?: string; userPrincipalName?: string };
  if (!profile.id) throw new ApiError(401, "OAUTH_FAILED", "Microsoft did not return a profile");
  return {
    id: profile.id,
    email: profile.mail || profile.userPrincipalName || null,
    name: profile.displayName || "Microsoft",
  };
}

function authed(request: { user?: UserRow | null }) {
  if (!request.user) throw new ApiError(401, "UNAUTHORIZED", "Log in required");
  return request.user;
}

export function registerOauth(app: FastifyInstance) {
  app.post("/auth/oauth/:provider/prepare", async (request) => {
    const provider = (request.params as { provider: string }).provider;
    if (!isOAuthProvider(provider)) throw new ApiError(404, "NOT_FOUND", "Unknown sign-in provider");
    const linkUserId = (request as { user?: UserRow | null }).user?.id ?? null;
    const pending = await remember(provider, linkUserId);
    if (!providerConfigured(provider)) {
      if (!config.oauthDev) {
        throw new ApiError(503, "OAUTH_NOT_CONFIGURED", `${names[provider]} sign-in needs client keys in the environment`);
      }
      return { mode: "dev" as const, provider, state: pending.nonce, label: names[provider] };
    }
    return { mode: "redirect" as const, url: authorizeUrl(provider, pending.nonce, pending.challenge), label: names[provider] };
  });

  app.get("/auth/oauth/:provider/callback", async (request, reply) => {
    const provider = (request.params as { provider: string }).provider;
    const query = request.query as { code?: string; state?: string; error?: string };
    if (!isOAuthProvider(provider)) return reply.redirect(`${config.webOrigin}/login?oauth_error=unknown`);
    if (query.error || !query.code || !query.state) {
      return reply.redirect(`${config.webOrigin}/login?oauth_error=cancelled`);
    }
    try {
      const pending = await takePending(query.state, provider);
      const profile = await exchangeProviderCode(provider, query.code, pending.verifier);
      const user = await finishProfile(provider, profile, pending.linkUserId);
      const next = pending.linkUserId ? "profile" : user.username_set ? "home" : "setup";
      const issued = await issueCode(user, next);
      return reply.redirect(`${config.webOrigin}/auth/finish?code=${issued.code}`);
    } catch (error) {
      const message = error instanceof ApiError && error.code === "OAUTH_TAKEN" ? "taken" : "failed";
      return reply.redirect(`${config.webOrigin}/profile?oauth_error=${message}`);
    }
  });

  app.post("/auth/oauth/dev", async (request) => {
    if (!config.oauthDev) throw new ApiError(404, "NOT_FOUND", "Dev sign-in is off");
    const body = (request.body ?? {}) as { provider?: string; state?: string; displayName?: string };
    if (!body.provider || !body.state || !isOAuthProvider(body.provider)) {
      throw new ApiError(400, "VALIDATION", "Choose a sign-in provider");
    }
    if (providerConfigured(body.provider)) {
      throw new ApiError(400, "OAUTH_CONFIGURED", "Use the provider's own sign-in page");
    }
    const pending = await takePending(body.state, body.provider);
    const user = await finishProfile(
      body.provider,
      {
        id: `dev-${body.provider}`,
        email: `${body.provider}.demo@snapglint.local`,
        name: (body.displayName || names[body.provider]).slice(0, 50),
      },
      pending.linkUserId,
    );
    const next = pending.linkUserId ? "profile" : user.username_set ? "home" : "setup";
    return issueCode(user, next);
  });

  app.post("/auth/oauth/google/session", async (request) => {
    const idToken = String(((request.body ?? {}) as { idToken?: string }).idToken || "");
    if (!idToken) throw new ApiError(400, "VALIDATION", "Missing Google sign-in");
    const linkUserId = (request as { user?: UserRow | null }).user?.id ?? null;
    const profile = await verifyFirebaseGoogleToken(idToken);
    const user = await finishProfile("google", profile, linkUserId);
    return presentAuth(user);
  });

  app.post("/auth/oauth/exchange", async (request) => {
    const code = ((request.body ?? {}) as { code?: string }).code;
    if (!code) throw new ApiError(400, "VALIDATION", "Missing sign-in code");
    const replay = await cache.get(`oauth-login-done:${code}`);
    if (replay) return JSON.parse(replay) as { token: string; user: unknown; next: string };
    const raw = await cache.get(`oauth-login:${code}`);
    if (!raw) throw new ApiError(400, "OAUTH_STATE", "Sign-in expired. Try again.");
    await cache.del(`oauth-login:${code}`);
    const saved = JSON.parse(raw) as { userId?: string; next?: "home" | "profile" | "setup" };
    const user = await one<UserRow>(`SELECT * FROM users WHERE id = $1`, [saved.userId]);
    if (!user || user.banned) throw new ApiError(403, "FORBIDDEN", "This account is suspended");
    const result = { ...(await presentAuth(user)), next: saved.next || (user.username_set ? "home" : "setup") };
    await cache.set(`oauth-login-done:${code}`, JSON.stringify(result), 60);
    return result;
  });

  app.patch("/me/username", async (request) => {
    const user = authed(request as { user?: UserRow | null });
    const handle = String(((request.body ?? {}) as { handle?: string }).handle || "")
      .trim()
      .toLowerCase();
    if (!/^[a-z0-9._]{3,24}$/.test(handle)) {
      throw new ApiError(400, "VALIDATION", "Username must be 3–24 characters: letters, numbers, dots, underscores");
    }
    const taken = await one(`SELECT 1 FROM users WHERE lower(handle) = $1 AND id <> $2`, [handle, user.id]);
    if (taken) throw new ApiError(409, "CONFLICT", "That username is already taken");
    const updated = await one<UserRow>(
      `UPDATE users SET handle = $2, username_set = true WHERE id = $1 RETURNING *`,
      [user.id, handle],
    );
    if (!updated) throw new ApiError(404, "NOT_FOUND", "Account not found");
    return (await presentAuth(updated)).user;
  });

  app.delete("/me/oauth/:provider", async (request) => {
    const user = authed(request as { user?: UserRow | null });
    const provider = (request.params as { provider: string }).provider;
    if (!isOAuthProvider(provider)) throw new ApiError(404, "NOT_FOUND", "Unknown sign-in provider");
    const links = await connectedProviderIds(user.id);
    if (!user.password_set && links.length <= 1 && links.includes(provider)) {
      throw new ApiError(400, "LAST_SIGN_IN", "Keep at least one way to sign in");
    }
    await q(`DELETE FROM oauth_accounts WHERE user_id = $1 AND provider = $2`, [user.id, provider]);
    return (await presentAuth(user)).user;
  });
}
