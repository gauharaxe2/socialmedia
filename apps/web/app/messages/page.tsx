"use client";

import { useSession } from "@/components/providers";
import { Avatar, useT, when } from "@/components/ui";
import { api } from "@/lib/api";
import type { Conversation } from "@snapglint/shared";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function MessagesPage() {
  const { user, lang } = useSession();
  const tr = useT();
  const [rows, setRows] = useState<Conversation[]>([]);
  useEffect(() => {
    if (!user) return;
    api.conversations().then((result) => setRows(result.conversations));
  }, [user]);
  if (!user) return <main className="p-8">{tr("loginToContinue")}</main>;
  return (
    <main className="mx-auto max-w-lg px-3 py-4">
      <h1 className="font-display text-4xl">{tr("messages")}</h1>
      {rows.length === 0 ? <p className="mt-6 text-muted">{tr("startChat")}</p> : null}
      <div className="mt-4 grid gap-2">
        {rows.map((row) => (
          <Link key={row.id} href={`/messages/${row.id}`} className="flex items-center gap-3 rounded-3xl border border-line px-3 py-3">
            <Avatar user={row.other} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                {row.other.displayName}
                {row.pending ? <span className="ms-2 text-xs text-gold">{tr("messageRequest")}</span> : null}
              </span>
              <span className="block truncate text-sm text-muted">{row.lastMessage?.body || tr("photo")}</span>
            </span>
            <span className="text-xs text-muted">{row.lastMessage ? when(lang, row.lastMessage.createdAt) : ""}</span>
            {row.unread ? <span className="h-2 w-2 rounded-full bg-gold" /> : null}
          </Link>
        ))}
      </div>
    </main>
  );
}
