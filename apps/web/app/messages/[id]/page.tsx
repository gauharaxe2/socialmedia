"use client";

import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import type { Conversation, DirectMessage } from "@snapglint/shared";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function ThreadPage() {
  const params = useParams<{ id: string }>();
  const { user } = useSession();
  const tr = useT();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [body, setBody] = useState("");

  async function reload() {
    const result = await api.messages(params.id);
    setConversation(result.conversation);
    setMessages(result.messages);
  }

  useEffect(() => {
    if (!user) return;
    reload().catch(() => undefined);
  }, [user, params.id]);

  if (!user) return <main className="p-8">{tr("loginToContinue")}</main>;

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col px-3 py-4">
      {conversation ? (
        <Link href={`/u/${conversation.other.handle}`} className="font-medium">
          {conversation.other.displayName}
        </Link>
      ) : null}
      {conversation?.pending && conversation.requestedBy !== user.id ? (
        <div className="mt-3 rounded-2xl border border-gold/40 p-3 text-sm">
          <p>{tr("messageRequest")}</p>
          <button
            className="mt-2 rounded-full bg-gold px-3 py-1 text-navy"
            onClick={async () => setConversation(await api.acceptConversation(conversation.id))}
          >
            {tr("accept")}
          </button>
        </div>
      ) : null}
      <div className="mt-4 flex flex-1 flex-col gap-2">
        {messages.map((message) => (
          <div key={message.id} dir="auto" className={`max-w-[80%] rounded-3xl px-4 py-2 text-sm leading-8 ${message.senderId === user.id ? "ms-auto bg-gold text-navy" : "bg-card"}`}>
            {message.mediaUrl ? (
              message.mediaKind === "video" ? (
                <video src={message.mediaUrl} controls className="mb-2 max-h-64 rounded-2xl" />
              ) : (
                <img src={message.mediaUrl} alt="" className="mb-2 max-h-64 rounded-2xl" />
              )
            ) : null}
            {message.body}
          </div>
        ))}
      </div>
      <form
        className="mt-4 flex gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!body.trim()) return;
          const message = await api.sendMessage(params.id, body.trim());
          setMessages((current) => [...current, message]);
          setBody("");
        }}
      >
        <label className="grid place-items-center rounded-full border border-line px-3 text-sm">
          +
          <input
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const message = await api.sendMessageMedia(params.id, file, file.name);
              setMessages((current) => [...current, message]);
            }}
          />
        </label>
        <input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={tr("writeMessage")}
          className="min-w-0 flex-1 rounded-full border border-line bg-transparent px-4 py-2"
        />
        <button className="rounded-full bg-gold px-4 text-navy">{tr("send")}</button>
      </form>
    </main>
  );
}
