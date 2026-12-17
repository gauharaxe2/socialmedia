"use client";

import { googleSignInCancelled, signInWithGoogle } from "@/lib/firebase";
import { rememberFollow } from "@/lib/audience";
import { cloudProfile } from "@/lib/search-cloud";
import { loadCloudPosts, loadOwnAvatar, savePublicProfile, uploadAvatarCloud } from "@/lib/upload-cloud";
import { EarningsPanel } from "./earnings";
import { SponsoredCard } from "./sponsored";
import { useSession } from "./providers";
import { Avatar, copyLink, useT } from "./ui";
import { api } from "@/lib/api";
import { ApiClientError, contentCategory, type AdsMeta, type OAuthProviderId, type PostCard as Post, type PublicUser, type ReportReason } from "@snapglint/shared";
import Link from "next/link";
import { useEffect, useState } from "react";

export function ProfileView({ handle, mine = false }: { handle: string; mine?: boolean }) {
  const { user, toast, refresh, login } = useSession();
  const tr = useT();
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [saved, setSaved] = useState<Post[]>([]);
  const [tab, setTab] = useState<"posts" | "saved">("posts");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [username, setUsername] = useState(handle);
  const [usernameError, setUsernameError] = useState("");
  const [reason, setReason] = useState<ReportReason>("spam");
  const [ads, setAds] = useState<AdsMeta | null>(null);

  async function reload() {
    const cloud = cloudProfile(handle).catch(() => null);
    if (user && user.handle === handle) {
      setProfile(user);
      setError("");
    }
    try {
      const next = await api.user(handle);
      setProfile(next);
      const grid = await api.userPosts(handle);
      setPosts(grid.posts);
      if (mine) setSaved((await api.saved()).posts);
    } catch (err) {
      if (user && user.handle === handle) {
        const cloudPosts = await loadCloudPosts()
          .then((items) => items.filter((post) => post.author.handle === handle))
          .catch(() => []);
        const avatarUrl = (await loadOwnAvatar().catch(() => null)) || user.avatarUrl;
        const next = { ...user, avatarUrl, counts: { ...user.counts, posts: cloudPosts.length } };
        setProfile(next);
        setPosts(cloudPosts);
        setSaved([]);
        const token = localStorage.getItem("snapglint.token");
        if (token && avatarUrl && avatarUrl !== user.avatarUrl) login(token, { ...user, avatarUrl });
        await savePublicProfile({ handle: user.handle, displayName: user.displayName, avatarUrl, bio: user.bio }).catch(() => undefined);
        return;
      }
      const found = await cloud;
      if (found) {
        setProfile(found.user);
        setPosts(found.posts);
        setSaved([]);
        setError("");
        return;
      }
      throw err;
    }
  }

  useEffect(() => {
    setUsername(handle);
    setError("");
    reload().catch((err) => setError(err instanceof ApiClientError ? err.message : tr("unavailable")));
    api.meta().then((meta) => setAds(meta.ads)).catch(() => setAds(null));
    const oauthError = new URLSearchParams(window.location.search).get("oauth_error");
    if (oauthError === "taken") toast(tr("oauthTaken"));
    if (oauthError === "failed") toast(tr("couldNotPublish"));
  }, [handle, user?.id]);

  if (error) return <main className="p-8">{error}</main>;
  if (!profile) return <main className="p-8 text-muted">{tr("profile")}</main>;

  const self = user?.id === profile.id;

  return (
    <main className="mx-auto max-w-3xl px-3 py-4">
      <header className="flex gap-4">
        <Avatar user={profile} size={88} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-4xl">{profile.displayName}</h1>
            {profile.role === "admin" ? <span className="rounded-full bg-gold px-2 py-0.5 text-xs text-navy">{tr("admin")}</span> : null}
          </div>
          <p className="text-sm text-muted">@{profile.handle}</p>
          <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm">
            {profile.bio}
          </p>
          <div className="mt-3 flex gap-4 text-sm">
            <span>
              <strong>{profile.counts.posts}</strong> {tr("posts")}
            </span>
            <span>
              <strong>{profile.counts.followers}</strong> {tr("followers")}
            </span>
            <span>
              <strong>{profile.counts.following}</strong> {tr("followingStat")}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {self ? (
              <>
                <button className="rounded-full border border-line px-4 py-1.5 text-sm" onClick={() => setEditing((value) => !value)}>
                  {tr("editProfile")}
                </button>
                <Link href="/settings" className="rounded-full border border-line px-4 py-1.5 text-sm">
                  {tr("settings")}
                </Link>
              </>
            ) : (
              <>
                <button
                  className="rounded-full bg-gold px-4 py-1.5 text-sm text-navy"
                  onClick={async () => {
                    if (!user) {
                      toast(tr("loginToContinue"));
                      return;
                    }
                    const followingNow = Boolean(profile.viewer?.following || profile.viewer?.followStatus === "pending");
                    try {
                      const next = followingNow ? await api.unfollow(profile.handle) : await api.follow(profile.handle);
                      setProfile(next);
                      await rememberFollow(profile.handle, !followingNow).catch(() => undefined);
                    } catch {
                      await rememberFollow(profile.handle, !followingNow);
                      setProfile({
                        ...profile,
                        viewer: {
                          following: !followingNow,
                          followStatus: !followingNow ? "accepted" : "none",
                          blocked: profile.viewer?.blocked ?? false,
                          muted: profile.viewer?.muted ?? false,
                          isSelf: false,
                        },
                      });
                    }
                  }}
                >
                  {profile.viewer?.followStatus === "accepted" ? tr("following") : profile.viewer?.followStatus === "pending" ? tr("requested") : tr("follow")}
                </button>
                <button
                  className="rounded-full border border-line px-4 py-1.5 text-sm"
                  onClick={async () => {
                    if (!user) {
                      toast(tr("loginToContinue"));
                      return;
                    }
                    const thread = await api.openConversation(profile.handle);
                    window.location.href = `/messages/${thread.id}`;
                  }}
                >
                  {tr("message")}
                </button>
                <button
                  className="text-sm text-muted"
                  onClick={async () => {
                    await copyLink(`/u/${profile.handle}`);
                    toast(tr("linkCopied"));
                  }}
                >
                  {tr("shareProfile")}
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      {ads?.banner.enabled && ads.banner.placementId ? (
        <div className="mt-4">
          <SponsoredCard
            placement="banner"
            placementId={ads.banner.placementId}
            creatorId={profile.id}
            viewerId={user?.id}
            layout="banner"
            context={{ country: "PK", language: profile.language, contentCategory: contentCategory({ caption: profile.bio }) }}
          />
        </div>
      ) : null}
      {self ? (
        <div className="mt-4">
          <EarningsPanel />
        </div>
      ) : null}
      {self ? (
        <section className="mt-6 grid gap-4 rounded-3xl border border-line p-4">
          <form
            className="grid gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setUsernameError("");
              try {
                await api.setUsername(username);
                toast(tr("usernameSaved"));
                await refresh();
                window.location.href = `/profile`;
              } catch (err) {
                setUsernameError(err instanceof ApiClientError ? err.message : tr("couldNotPublish"));
              }
            }}
          >
            <h2 className="text-sm text-gold">{user?.usernameSet ? tr("username") : tr("setupUsername")}</h2>
            {!user?.usernameSet ? <p className="text-sm leading-8 text-muted">{tr("chooseUsername")}</p> : null}
            <div className="flex gap-2">
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value.toLowerCase())}
                dir="ltr"
                className="min-w-0 flex-1 rounded-2xl border border-line bg-transparent px-3 py-2"
              />
              <button className="rounded-full bg-gold px-4 text-sm text-navy">{tr("saveChanges")}</button>
            </div>
            <p className="text-xs leading-8 text-muted">{tr("usernameHint")}</p>
            {usernameError ? <p className="text-sm text-red-400">{usernameError}</p> : null}
          </form>
          <div>
            <h2 className="text-sm text-gold">{tr("connectedAccounts")}</h2>
            <div className="mt-3 grid gap-2">
              {(["google", "meta", "x", "microsoft"] as OAuthProviderId[]).map((provider) => {
                const linked = user?.connectedProviders?.includes(provider);
                return (
                  <div key={provider} className="flex items-center justify-between rounded-2xl border border-line px-3 py-2 text-sm">
                    <span>{tr(provider)}</span>
                    {linked ? (
                      <span className="flex items-center gap-3">
                        <span className="text-gold">{tr("connected")}</span>
                        <button
                          className="text-muted"
                          onClick={async () => {
                            try {
                              await api.disconnectOauth(provider);
                              await refresh();
                            } catch (err) {
                              toast(err instanceof ApiClientError ? err.message : tr("lastSignIn"));
                            }
                          }}
                        >
                          {tr("disconnect")}
                        </button>
                      </span>
                    ) : (
                      <button
                        className="text-gold"
                        onClick={async () => {
                          if (provider === "google") {
                            try {
                              const idToken = await signInWithGoogle();
                              if (!idToken) return;
                              const token = localStorage.getItem("snapglint.token");
                              const response = await fetch("/api/auth/google", {
                                method: "POST",
                                headers: {
                                  "Content-Type": "application/json",
                                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                                },
                                body: JSON.stringify({ idToken }),
                              });
                              const session = (await response.json()) as { token?: string; user?: Parameters<typeof login>[1]; error?: { message?: string } };
                              if (!response.ok || !session.token || !session.user) throw new Error(session.error?.message || tr("couldNotPublish"));
                              sessionStorage.setItem("snapglint.google", idToken);
                              login(session.token, session.user);
                              await refresh().catch(() => undefined);
                            } catch (err) {
                              if (!googleSignInCancelled(err)) toast(err instanceof Error ? err.message : tr("couldNotPublish"));
                            }
                            return;
                          }
                          const prepared = await api.oauthPrepare(provider);
                          if (prepared.mode === "redirect") {
                            window.location.href = prepared.url;
                            return;
                          }
                          window.location.href = `/auth/dev?provider=${prepared.provider}&state=${encodeURIComponent(prepared.state)}`;
                        }}
                      >
                        {tr("connect")}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}
      {profile.viewer?.blocked ? <p className="mt-4 text-sm text-muted">{tr("youBlocked")}</p> : null}
      {profile.postsHidden && !self ? (
        <p className="mt-6 rounded-3xl border border-dashed border-line p-6 text-center">
          {tr("thisAccountPrivate")}
          <span className="mt-1 block text-sm text-muted">{tr("followToSee")}</span>
        </p>
      ) : null}
      {editing && self ? (
        <form
          className="mt-4 grid gap-3 rounded-3xl border border-line p-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const displayName = String(form.get("displayName") || "");
            const bio = String(form.get("bio") || "");
            try {
              let next: PublicUser;
              try {
                next = await api.updateMe({ displayName, bio });
              } catch (err) {
                const google = sessionStorage.getItem("snapglint.google");
                const token = localStorage.getItem("snapglint.token") || "";
                if (!google) throw err;
                const response = await fetch("/api/auth/profile", {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "x-google-token": google },
                  body: JSON.stringify({ displayName, bio }),
                });
                const saved = await response.json();
                if (!response.ok) throw new Error(saved.error?.message || tr("couldNotPublish"));
                next = saved;
              }
              const avatarUrl = next.avatarUrl || profile.avatarUrl;
              setProfile({ ...profile, ...next, displayName, bio, avatarUrl });
              const token = localStorage.getItem("snapglint.token");
              if (token && user) login(token, { ...user, ...next, displayName, bio, avatarUrl });
              await savePublicProfile({ handle: profile.handle, displayName, avatarUrl, bio }).catch(() => undefined);
              setEditing(false);
            } catch (err) {
              toast(err instanceof Error ? err.message : tr("couldNotPublish"));
            }
          }}
        >
          <input name="displayName" defaultValue={profile.displayName} className="rounded-2xl border border-line bg-transparent px-3 py-2" />
          <textarea name="bio" defaultValue={profile.bio} className="min-h-24 rounded-2xl border border-line bg-transparent px-3 py-2" />
          <label className="text-sm">
            {tr("photo")}
            <input
              type="file"
              accept="image/*"
              className="mt-1 block"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                try {
                  let avatarUrl = profile.avatarUrl;
                  try {
                    const next = await api.uploadAvatar(file, file.name);
                    avatarUrl = next.avatarUrl;
                    setProfile(next);
                    const token = localStorage.getItem("snapglint.token");
                    if (token && user) login(token, { ...user, avatarUrl: next.avatarUrl });
                  } catch {
                    avatarUrl = await uploadAvatarCloud(file);
                    const next = { ...profile, avatarUrl };
                    setProfile(next);
                    const token = localStorage.getItem("snapglint.token");
                    if (token && user) login(token, { ...user, avatarUrl });
                    await savePublicProfile({ handle: profile.handle, displayName: profile.displayName, avatarUrl, bio: profile.bio }).catch(() => undefined);
                  }
                } catch (err) {
                  toast(err instanceof Error ? err.message : tr("couldNotPublish"));
                }
              }}
            />
          </label>
          <button className="rounded-full bg-gold py-2 text-navy">{tr("saveChanges")}</button>
        </form>
      ) : null}
      {!self && user ? (
        <div className="mt-4 flex gap-3 text-sm text-muted">
          <button onClick={async () => setProfile(await api.mute(profile.handle))}>{tr("mute")}</button>
          <button onClick={async () => setProfile(profile.viewer?.blocked ? await api.unblock(profile.handle) : await api.block(profile.handle))}>
            {profile.viewer?.blocked ? tr("unblock") : tr("block")}
          </button>
          <button onClick={() => setReporting((value) => !value)}>{tr("reportUser")}</button>
        </div>
      ) : null}
      {reporting ? (
        <form
          className="mt-3 grid gap-2 text-sm"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            await api.report({ targetType: "user", targetId: profile.id, reason, details: String(form.get("details") || "") });
            toast(tr("submitReport"));
            setReporting(false);
          }}
        >
          <select value={reason} onChange={(event) => setReason(event.target.value as ReportReason)} className="rounded-xl border border-line bg-bg px-3 py-2">
            {(["spam", "harassment", "hate", "nudity", "violence", "other"] as ReportReason[]).map((item) => (
              <option key={item} value={item}>
                {tr(item)}
              </option>
            ))}
          </select>
          <textarea name="details" className="rounded-xl border border-line bg-transparent px-3 py-2" placeholder={tr("details")} />
          <button className="rounded-full bg-gold py-2 text-navy">{tr("submitReport")}</button>
        </form>
      ) : null}
      {self ? (
        <div className="mt-6 flex gap-4 border-b border-line text-sm">
          <button className={tab === "posts" ? "border-b-2 border-gold pb-2" : "pb-2 text-muted"} onClick={() => setTab("posts")}>
            {tr("grid")}
          </button>
          <button className={tab === "saved" ? "border-b-2 border-gold pb-2" : "pb-2 text-muted"} onClick={() => setTab("saved")}>
            {tr("savedPosts")}
          </button>
        </div>
      ) : null}
      <div className="mt-3 grid grid-cols-3 gap-1">
        {(tab === "saved" ? saved : posts).map((post) => (
          <Link key={post.id} href={`/p/${post.id}`} className="aspect-square bg-navy">
            {post.media[0] ? <img src={post.media[0].url} alt="" className="h-full w-full object-cover" /> : null}
          </Link>
        ))}
      </div>
      {(tab === "saved" ? saved : posts).length === 0 && !profile.postsHidden ? <p className="mt-6 text-muted">{tr("noPosts")}</p> : null}
    </main>
  );
}
