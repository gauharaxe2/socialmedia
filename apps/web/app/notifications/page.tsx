"use client";

import { useSession } from "@/components/providers";
import { Avatar, useT, when } from "@/components/ui";
import { api } from "@/lib/api";
import { notificationText, type FollowRequest, type NotificationItem } from "@snapglint/shared";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function NotificationsPage() {
  const { user, lang } = useSession();
  const tr = useT();
  const [rows, setRows] = useState<NotificationItem[]>([]);
  const [requests, setRequests] = useState<FollowRequest[]>([]);

  useEffect(() => {
    if (!user) return;
    api.notifications().then((result) => setRows(result.notifications));
    api.followRequests().then((result) => setRequests(result.requests));
  }, [user]);

  if (!user) return <main className="p-8">{tr("loginToContinue")}</main>;

  return (
    <main className="mx-auto max-w-lg px-3 py-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-4xl">{tr("notifications")}</h1>
        <button
          className="text-sm text-gold"
          onClick={async () => {
            await api.markNotificationsRead();
            setRows((current) => current.map((item) => ({ ...item, read: true })));
          }}
        >
          {tr("markRead")}
        </button>
      </div>
      {requests.length ? (
        <section className="mt-4 rounded-3xl border border-line p-4">
          <h2 className="text-sm text-gold">{tr("followRequests")}</h2>
          {requests.map((request) => (
            <div key={request.user.id} className="mt-3 flex items-center gap-3">
              <Avatar user={request.user} />
              <Link href={`/u/${request.user.handle}`} className="flex-1 text-sm">
                {request.user.displayName}
              </Link>
              <button
                className="rounded-full bg-gold px-3 py-1 text-sm text-navy"
                onClick={async () => {
                  await api.acceptFollow(request.user.handle);
                  setRequests((current) => current.filter((item) => item.user.id !== request.user.id));
                }}
              >
                {tr("accept")}
              </button>
              <button
                className="text-sm text-muted"
                onClick={async () => {
                  await api.declineFollow(request.user.handle);
                  setRequests((current) => current.filter((item) => item.user.id !== request.user.id));
                }}
              >
                {tr("decline")}
              </button>
            </div>
          ))}
        </section>
      ) : null}
      <div className="mt-4 grid gap-2">
        {rows.length === 0 ? <p className="text-muted">{tr("noNotifications")}</p> : null}
        {rows.map((item) => {
          const href = item.kind === "dm" && item.refId ? `/messages/${item.refId}` : item.kind === "follow" || item.kind === "follow_request" ? `/u/${item.actor?.handle || ""}` : item.refId ? `/p/${item.refId}` : "/notifications";
          return (
            <Link key={item.id} href={href} className={`flex items-center gap-3 rounded-3xl border border-line px-3 py-3 ${item.read ? "opacity-70" : ""}`}>
              {item.actor ? <Avatar user={item.actor} /> : <span className="h-9 w-9 rounded-full bg-gold" />}
              <span className="flex-1 text-sm">{notificationText(lang, item.kind, item.actor?.displayName || "", item.preview)}</span>
              <span className="text-xs text-muted">{when(lang, item.createdAt)}</span>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
