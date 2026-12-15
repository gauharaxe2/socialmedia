"use client";

import { api } from "@/lib/api";
import { ApiClientError, type PostCard as Post, type ReportReason } from "@snapglint/shared";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "./providers";
import { Avatar, Icon, copyLink, useT, when } from "./ui";

export function PostCard({ post, onChange }: { post: Post; onChange?: (post: Post) => void }) {
  const { user, lang, toast } = useSession();
  const tr = useT();
  const [index, setIndex] = useState(0);
  const [openComments, setOpenComments] = useState(false);
  const [comments, setComments] = useState<{ id: string; body: string; author: { handle: string; displayName: string; avatarUrl: string | null }; parentId: string | null }[]>([]);
  const [draft, setDraft] = useState("");
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>("spam");
  const media = post.media[index] ?? post.media[0];

  async function act(kind: "like" | "save") {
    if (!user) {
      toast(tr("loginToContinue"));
      return;
    }
    const next =
      kind === "like"
        ? post.liked
          ? await api.unlike(post.id)
          : await api.like(post.id)
        : post.saved
          ? await api.unsavePost(post.id)
          : await api.savePost(post.id);
    onChange?.(next);
  }

  async function loadComments() {
    const result = await api.comments(post.id);
    setComments(result.comments);
    setOpenComments(true);
  }

  async function sendComment() {
    if (!user) {
      toast(tr("loginToContinue"));
      return;
    }
    if (!draft.trim()) return;
    try {
      const comment = await api.addComment(post.id, draft.trim());
      setComments((current) => [...current, comment]);
      setDraft("");
      onChange?.({ ...post, commentCount: post.commentCount + 1 });
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : tr("couldNotPublish"));
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl border border-line bg-card shadow-card">
      <header className="flex items-center gap-3 px-4 py-3">
        <Link href={`/u/${post.author.handle}`}>
          <Avatar user={post.author} />
        </Link>
        <div className="min-w-0 flex-1 py-1">
          <Link href={`/u/${post.author.handle}`} dir="auto" className="block font-medium">
            {post.author.displayName}
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <Link href={`/u/${post.author.handle}`} dir="ltr">
              @{post.author.handle}
            </Link>
            <span>{when(lang, post.createdAt)}</span>
          </p>
        </div>
        <button aria-label={tr("more")} onClick={() => setMenu((value) => !value)}>
          <Icon name="more" />
        </button>
      </header>
      {menu ? (
        <div className="mx-4 mb-3 grid gap-2 rounded-2xl border border-line p-3 text-sm">
          <button
            className="text-start"
            onClick={async () => {
              await copyLink(`/p/${post.id}`);
              toast(tr("linkCopied"));
              setMenu(false);
            }}
          >
            {tr("copyLink")}
          </button>
          {user && user.id !== post.author.id ? (
            <>
              <button
                className="text-start"
                onClick={async () => {
                  await api.mute(post.author.handle);
                  toast(tr("mute"));
                  setMenu(false);
                }}
              >
                {tr("mute")}
              </button>
              <button
                className="text-start"
                onClick={async () => {
                  await api.block(post.author.handle);
                  toast(tr("block"));
                  setMenu(false);
                }}
              >
                {tr("block")}
              </button>
              <button className="text-start text-gold" onClick={() => setReporting(true)}>
                {tr("report")}
              </button>
            </>
          ) : null}
          {user && (user.id === post.author.id || user.role === "admin") ? (
            <button
              className="text-start text-red-400"
              onClick={async () => {
                await api.deletePost(post.id);
                toast(tr("delete"));
                onChange?.({ ...post, id: "" });
              }}
            >
              {tr("delete")}
            </button>
          ) : null}
        </div>
      ) : null}
      {media ? (
        <div className="relative bg-navy">
          {media.kind === "video" ? (
            <video src={media.url} controls playsInline className="aspect-[4/5] w-full bg-black object-contain" />
          ) : (
            <Link href={`/u/${post.author.handle}`} className="block">
              <img src={media.url} alt="" className="aspect-[4/5] w-full object-cover" />
            </Link>
          )}
          {post.media.length > 1 ? (
            <>
              <button
                className="absolute start-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-navy/70 text-white"
                onClick={() => setIndex((value) => (value - 1 + post.media.length) % post.media.length)}
                aria-label="Previous"
              >
                ‹
              </button>
              <button
                className="absolute end-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-navy/70 text-white"
                onClick={() => setIndex((value) => (value + 1) % post.media.length)}
                aria-label="Next"
              >
                ›
              </button>
              <div className="absolute bottom-3 flex w-full justify-center gap-1">
                {post.media.map((item, dot) => (
                  <span key={item.id} className={`h-1.5 w-1.5 rounded-full ${dot === index ? "bg-gold" : "bg-white/60"}`} />
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="px-4 py-3">
        <div className="flex items-center gap-4">
          <button aria-label={tr("like")} className={post.liked ? "text-gold" : ""} onClick={() => act("like")}>
            <Icon name="heart" />
          </button>
          <button aria-label={tr("comment")} onClick={() => (openComments ? setOpenComments(false) : loadComments())}>
            <Icon name="comment" />
          </button>
          <button
            aria-label={tr("share")}
            onClick={async () => {
              await copyLink(`/p/${post.id}`);
              toast(tr("linkCopied"));
            }}
          >
            <Icon name="send" />
          </button>
          <button aria-label={tr("save")} className={`ms-auto ${post.saved ? "text-gold" : ""}`} onClick={() => act("save")}>
            <Icon name="bookmark" />
          </button>
        </div>
        <p className="mt-2 text-sm font-medium">{tr("likes", { n: post.likeCount })}</p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 whitespace-pre-wrap text-sm">
          <Link href={`/u/${post.author.handle}`} dir="auto" className="font-semibold">
            {post.author.displayName}
          </Link>
          <span dir="auto">{post.caption}</span>
        </p>
        {post.hashtags.length ? (
          <p className="mt-1 text-sm text-gold">
            {post.hashtags.map((tag) => (
              <Link key={tag} href={`/explore?q=${encodeURIComponent(`#${tag}`)}`} className="me-2">
                #{tag}
              </Link>
            ))}
          </p>
        ) : null}
        {post.commentCount > 0 && !openComments ? (
          <button className="mt-2 text-sm text-muted" onClick={loadComments}>
            {tr("viewComments")} · {post.commentCount}
          </button>
        ) : null}
        {openComments ? (
          <div className="mt-3 grid gap-3">
            {comments.length === 0 ? <p className="text-sm text-muted">{tr("noComments")}</p> : null}
            {comments.map((comment) => (
              <div key={comment.id} className={comment.parentId ? "ms-6" : ""}>
                <p className="flex flex-wrap gap-x-2 text-sm">
                  <Link href={`/u/${comment.author.handle}`} dir="auto" className="font-semibold">
                    {comment.author.displayName}
                  </Link>
                  <span dir="auto">{comment.body}</span>
                </p>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={tr("commentPlaceholder")}
                className="min-w-0 flex-1 rounded-full border border-line bg-transparent px-3 py-2 text-sm outline-none"
              />
              <button className="text-sm text-gold" onClick={sendComment}>
                {tr("reply")}
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {reporting ? (
        <form
          className="grid gap-2 border-t border-line px-4 py-3 text-sm"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!user) {
              toast(tr("loginToContinue"));
              return;
            }
            const form = new FormData(event.currentTarget);
            await api.report({
              targetType: "post",
              targetId: post.id,
              reason,
              details: String(form.get("details") || ""),
            });
            toast(tr("submitReport"));
            setReporting(false);
          }}
        >
          <label className="grid gap-1">
            {tr("reason")}
            <select value={reason} onChange={(event) => setReason(event.target.value as ReportReason)} className="rounded-xl border border-line bg-bg px-3 py-2">
              {(["spam", "harassment", "hate", "nudity", "violence", "other"] as ReportReason[]).map((item) => (
                <option key={item} value={item}>
                  {tr(item)}
                </option>
              ))}
            </select>
          </label>
          <textarea name="details" placeholder={tr("details")} className="rounded-xl border border-line bg-transparent px-3 py-2" />
          <div className="flex gap-2">
            <button className="rounded-full bg-gold px-4 py-2 text-navy" type="submit">
              {tr("submitReport")}
            </button>
            <button type="button" onClick={() => setReporting(false)}>
              {tr("cancel")}
            </button>
          </div>
        </form>
      ) : null}
    </article>
  );
}
