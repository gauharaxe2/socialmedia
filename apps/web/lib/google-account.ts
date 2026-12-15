import crypto from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { Client } from "pg";
import { foldSearch, type AuthUser } from "@snapglint/shared";

const projectId = process.env.FIREBASE_PROJECT_ID || "snap-glint-axe";
const jwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

type GoogleAccount = { uid: string; email: string | null; name: string };

export async function readGoogleAccount(idToken: string): Promise<GoogleAccount> {
  let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    payload = (await jwtVerify(idToken, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    })).payload;
  } catch {
    throw new Error("Google sign-in could not be verified");
  }
  const firebase = payload.firebase as { sign_in_provider?: string } | undefined;
  if (firebase?.sign_in_provider !== "google.com" || !payload.sub) {
    throw new Error("Sign in with Google to continue");
  }
  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : null,
    name: typeof payload.name === "string" && payload.name ? payload.name : "Google",
  };
}

function authUser(row: {
  id: string;
  handle: string;
  displayName: string;
  email: string;
  usernameSet: boolean;
  bio?: string;
  avatarUrl?: string | null;
}): AuthUser {
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl || null,
    isPrivate: false,
    bio: row.bio || "",
    language: "en",
    role: "user",
    counts: { posts: 0, followers: 0, following: 0 },
    viewer: { following: false, followStatus: "none", blocked: false, muted: false, isSelf: true },
    postsHidden: false,
    email: row.email,
    hiddenWords: [],
    usernameSet: row.usernameSet,
    passwordSet: false,
    connectedProviders: ["google"],
  };
}

async function tokenFor(userId: string) {
  const secret = new TextEncoder().encode(process.env.JWT_SECRET || "dev-only-change-me-please");
  return new SignJWT({ role: "user" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
}

async function withPg<T>(run: (db: Client) => Promise<T>): Promise<T | null> {
  const db = new Client({ connectionString: process.env.DATABASE_URL || "postgres://snapglint:snapglint@127.0.0.1:5432/snapglint" });
  try {
    await db.connect();
  } catch {
    return null;
  }
  try {
    return await run(db);
  } finally {
    await db.end().catch(() => undefined);
  }
}

async function savePostgres(account: GoogleAccount, linkUserId: string | null) {
  return withPg(async (db) => {
    const existing = await db.query("SELECT user_id FROM oauth_accounts WHERE provider = 'google' AND provider_user_id = $1", [account.uid]);
    const linkedId = linkUserId || existing.rows[0]?.user_id;
    if (linkedId) {
      if (!existing.rows[0]) {
        await db.query(
          "INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, 'google', $2, $3) ON CONFLICT (user_id, provider) DO UPDATE SET provider_user_id = EXCLUDED.provider_user_id, email = EXCLUDED.email",
          [linkedId, account.uid, account.email],
        );
      }
      const user = await db.query("SELECT * FROM users WHERE id = $1", [linkedId]);
      return user.rows[0] ?? null;
    }
    if (account.email) {
      const byEmail = await db.query("SELECT * FROM users WHERE lower(email) = lower($1)", [account.email]);
      if (byEmail.rows[0]) {
        await db.query(
          "INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, 'google', $2, $3) ON CONFLICT (user_id, provider) DO UPDATE SET provider_user_id = EXCLUDED.provider_user_id, email = EXCLUDED.email",
          [byEmail.rows[0].id, account.uid, account.email],
        );
        return byEmail.rows[0];
      }
    }
    const handle = `u${crypto.randomBytes(4).toString("hex")}`;
    const email = (account.email || `google-${account.uid}@users.snapglint.local`).toLowerCase();
    const created = await db.query(
      `INSERT INTO users (handle, email, password_hash, display_name, folded_name, username_set, password_set)
       VALUES ($1, $2, $3, $4, $5, false, false) RETURNING *`,
      [handle, email, crypto.randomBytes(24).toString("base64url"), account.name.slice(0, 50), account.name.toLowerCase()],
    );
    await db.query("INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email) VALUES ($1, 'google', $2, $3)", [
      created.rows[0].id,
      account.uid,
      account.email,
    ]);
    return created.rows[0];
  });
}

function userFromRow(row: { id: string; handle: string; display_name: string; email: string; username_set: boolean; bio?: string }) {
  return authUser({
    id: row.id,
    handle: row.handle,
    displayName: row.display_name,
    email: row.email,
    usernameSet: row.username_set !== false,
    bio: row.bio || "",
  });
}

const firestoreBase = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/snapglint/documents`;

async function firestoreUser(account: GoogleAccount, idToken: string) {
  const url = `${firestoreBase}/users/${account.uid}`;
  const current = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  if (current.ok) {
    const doc = (await current.json()) as { fields?: Record<string, { stringValue?: string; booleanValue?: boolean }> };
    return authUser({
      id: account.uid,
      handle: doc.fields?.handle?.stringValue || `u${account.uid.slice(0, 8)}`,
      displayName: doc.fields?.displayName?.stringValue || account.name,
      email: doc.fields?.email?.stringValue || account.email || "",
      usernameSet: doc.fields?.usernameSet?.booleanValue === true,
      bio: doc.fields?.bio?.stringValue || "",
      avatarUrl: doc.fields?.avatarUrl?.stringValue || null,
    });
  }
  const handle = `u${account.uid.slice(0, 8).toLowerCase()}`;
  const created = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        email: { stringValue: account.email || "" },
        displayName: { stringValue: account.name },
        handle: { stringValue: handle },
        bio: { stringValue: "" },
        usernameSet: { booleanValue: false },
      },
    }),
  });
  if (!created.ok) return null;
  return authUser({
    id: account.uid,
    handle,
    displayName: account.name,
    email: account.email || "",
    usernameSet: false,
  });
}

export async function openGoogleSession(idToken: string, linkUserId: string | null) {
  const account = await readGoogleAccount(idToken);
  const row = await savePostgres(account, linkUserId);
  const user = row ? userFromRow(row) : await firestoreUser(account, idToken);
  if (!user) throw new Error("Could not open your Google account");
  return { token: await tokenFor(user.id), user };
}

export async function saveGoogleUsername(idToken: string, userId: string, handle: string) {
  if (!/^[a-z0-9._]{3,24}$/.test(handle)) throw new Error("Username must be 3–24 characters: letters, numbers, dots, underscores");
  const saved = await withPg(async (db) => {
    const taken = await db.query("SELECT 1 FROM users WHERE lower(handle) = $1 AND id <> $2", [handle, userId]);
    if (taken.rowCount) throw new Error("That username is already taken");
    const updated = await db.query("UPDATE users SET handle = $2, username_set = true WHERE id = $1 RETURNING *", [userId, handle]);
    return updated.rows[0] ? userFromRow(updated.rows[0]) : null;
  });
  if (saved) return saved;
  const url = `${firestoreBase}/users/${userId}?updateMask.fieldPaths=handle&updateMask.fieldPaths=usernameSet`;
  const updated = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: { handle: { stringValue: handle }, usernameSet: { booleanValue: true } },
    }),
  });
  if (!updated.ok) throw new Error("Could not save that username");
  const account = await readGoogleAccount(idToken);
  const current = await firestoreUser(account, idToken);
  return authUser({
    id: userId,
    handle,
    displayName: current?.displayName || account.name,
    email: account.email || "",
    usernameSet: true,
    bio: current?.bio || "",
    avatarUrl: current?.avatarUrl || null,
  });
}

export async function saveProfileDetails(idToken: string, userId: string, displayName: string, bio: string) {
  const name = displayName.trim().slice(0, 50);
  const about = bio.trim().slice(0, 160);
  if (!name) throw new Error("Name is required");
  const saved = await withPg(async (db) => {
    const updated = await db.query(
      "UPDATE users SET display_name = $2, bio = $3, folded_name = $4 WHERE id = $1 RETURNING *",
      [userId, name, about, foldSearch(name)],
    );
    return updated.rows[0] ? userFromRow(updated.rows[0]) : null;
  });
  if (saved) return saved;
  const url = `${firestoreBase}/users/${userId}?updateMask.fieldPaths=displayName&updateMask.fieldPaths=bio`;
  const updated = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        displayName: { stringValue: name },
        bio: { stringValue: about },
      },
    }),
  });
  if (!updated.ok) throw new Error("Could not save your profile");
  const account = await readGoogleAccount(idToken);
  const current = await firestoreUser(account, idToken);
  return authUser({
    id: userId,
    handle: current?.handle || `u${account.uid.slice(0, 8).toLowerCase()}`,
    displayName: name,
    email: current?.email || account.email || "",
    usernameSet: current?.usernameSet ?? true,
    bio: about,
    avatarUrl: current?.avatarUrl || null,
  });
}
