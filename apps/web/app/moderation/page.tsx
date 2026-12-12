"use client";

import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import type { ModerationQueue } from "@snapglint/shared";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function ModerationPage() {
  const { user } = useSession();
  const tr = useT();
  const [queue, setQueue] = useState<ModerationQueue | null>(null);
  const [error, setError] = useState("");
  async function reload() {
    setQueue(await api.moderationQueue());
  }
  useEffect(() => {
    if (user?.role !== "admin") return;
    reload().catch(() => setError(tr("loginToContinue")));
  }, [user]);
  if (!user) return <main className="p-8">{tr("loginToContinue")}</main>;
  if (user.role !== "admin") return <main className="p-8">{tr("unavailable")}</main>;
  return (
    <main className="mx-auto max-w-3xl px-3 py-4">
      <h1 className="font-display text-4xl">{tr("moderation")}</h1>
      {error ? <p className="mt-3 text-red-400">{error}</p> : null}
      <h2 className="mt-6 text-sm text-gold">{tr("openReports")}</h2>
      <div className="mt-3 grid gap-3">
        {queue?.reports.length === 0 ? <p className="text-muted">{tr("noNotifications")}</p> : null}
        {queue?.reports.map((report) => (
          <article key={report.id} className="rounded-3xl border border-line p-4 text-sm">
            <p>
              {report.reporter.displayName} · {report.reason} · {report.targetType}
            </p>
            <p className="mt-1 text-muted">{report.details}</p>
            {report.targetType === "post" ? (
              <Link href={`/p/${report.targetId}`} className="mt-2 inline-block text-gold">
                {tr("posts")}
              </Link>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className="rounded-full border border-line px-3 py-1"
                onClick={async () => {
                  await api.moderate(report.id, "dismiss");
                  reload();
                }}
              >
                {tr("dismiss")}
              </button>
              <button
                className="rounded-full border border-line px-3 py-1"
                onClick={async () => {
                  await api.moderate(report.id, "remove_content");
                  reload();
                }}
              >
                {tr("removeContent")}
              </button>
              <button
                className="rounded-full border border-red-400 px-3 py-1 text-red-300"
                onClick={async () => {
                  await api.moderate(report.id, "suspend_user");
                  reload();
                }}
              >
                {tr("suspendUser")}
              </button>
            </div>
          </article>
        ))}
      </div>
      <h2 className="mt-8 text-sm text-gold">{tr("heldPosts")}</h2>
      <div className="mt-3 grid gap-3">
        {queue?.heldPosts.map((post) => (
          <article key={post.id} className="rounded-3xl border border-line p-4 text-sm">
            <p>{post.author.displayName}</p>
            <p className="mt-1">{post.caption}</p>
            <button
              className="mt-3 rounded-full bg-gold px-3 py-1 text-navy"
              onClick={async () => {
                await api.releasePost(post.id);
                reload();
              }}
            >
              {tr("accept")}
            </button>
          </article>
        ))}
      </div>
    </main>
  );
}
