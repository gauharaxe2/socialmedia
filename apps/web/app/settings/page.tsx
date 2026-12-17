"use client";

import { EarningsPanel } from "@/components/earnings";
import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { brand } from "@snapglint/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SettingsPage() {
  const { user, lang, setLang, theme, setTheme, logout, refresh } = useSession();
  const tr = useT();
  const router = useRouter();
  const [words, setWords] = useState(user?.hiddenWords.join(", ") || "");
  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  if (!user) return <main className="p-8">{tr("loginToContinue")}</main>;
  return (
    <main className="mx-auto grid max-w-lg gap-6 px-3 py-4">
      <h1 className="font-display text-4xl">{tr("settings")}</h1>
      <section className="rounded-3xl border border-line p-4">
        <h2 className="text-sm text-gold">{tr("appearance")}</h2>
        <div className="mt-3 flex gap-2">
          <button className={`rounded-full px-4 py-2 ${lang === "en" ? "bg-gold text-navy" : "border border-line"}`} onClick={() => setLang("en")}>
            English
          </button>
          <button className={`rounded-full px-4 py-2 ${lang === "ur" ? "bg-gold text-navy" : "border border-line"}`} onClick={() => setLang("ur")}>
            اردو
          </button>
          <button className="rounded-full border border-line px-4 py-2" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? tr("light") : tr("dark")}
          </button>
        </div>
      </section>
      <section className="rounded-3xl border border-line p-4">
        <h2 className="text-sm text-gold">{tr("safety")}</h2>
        <label className="mt-3 grid grid-cols-[1fr_auto] items-start gap-4 text-sm">
          <span>
            <span className="block">{tr("privateAccount")}</span>
            <span className="mt-2 block text-xs leading-8 text-muted">{tr("privateHint")}</span>
          </span>
          <input
            type="checkbox"
            className="mt-2"
            checked={isPrivate}
            onChange={async (event) => {
              setIsPrivate(event.target.checked);
              await api.updateMe({ isPrivate: event.target.checked });
              await refresh();
            }}
          />
        </label>
        <label className="mt-6 grid gap-2 text-sm">
          <span>{tr("hiddenWords")}</span>
          <span className="text-xs leading-8 text-muted">{tr("hiddenWordsHint")}</span>
          <input value={words} onChange={(event) => setWords(event.target.value)} className="rounded-2xl border border-line bg-transparent px-3 py-2" />
        </label>
        <button
          className="mt-3 rounded-full bg-gold px-4 py-2 text-sm text-navy"
          onClick={async () => {
            await api.updateMe({
              hiddenWords: words
                .split(",")
                .map((word) => word.trim())
                .filter(Boolean),
            });
            await refresh();
          }}
        >
          {tr("saveChanges")}
        </button>
      </section>
      <EarningsPanel />
      <section className="grid gap-2">
        <button
          className="rounded-full border border-line py-2"
          onClick={async () => {
            const data = await api.exportMe();
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${brand.name.toLowerCase()}-export.json`;
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          {tr("exportData")}
        </button>
        <button
          className="rounded-full border border-red-400 py-2 text-red-300"
          onClick={async () => {
            if (!window.confirm(tr("deleteConfirm"))) return;
            await api.deleteMe();
            await logout();
            router.push("/");
          }}
        >
          {tr("deleteAccount")}
        </button>
        <button
          className="rounded-full border border-line py-2"
          onClick={async () => {
            await logout();
            router.push("/");
          }}
        >
          {tr("logOut")}
        </button>
      </section>
    </main>
  );
}
