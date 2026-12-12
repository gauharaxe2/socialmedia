"use client";

import { api } from "@/lib/api";
import { brand } from "@snapglint/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/components/providers";
import { BrandMark } from "@/components/brand-mark";
import { SocialAuth } from "@/components/social-auth";
import { useT } from "@/components/ui";

const demos = [
  { email: "aisha.khan@snapglint.local", name: "Aisha Khan", note: "Lahore · photos" },
  { email: "saira.nazm@snapglint.local", name: "سائرہ نظم", note: "اردو · شاعری" },
  { email: "karachi.streets@snapglint.local", name: "کراچی سٹریٹس", note: "کراچی" },
  { email: "leila.eats@snapglint.local", name: "Leila Hassan", note: "chai · video" },
  { email: "snapglint@snapglint.local", name: "Snap Glint", note: "admin" },
];

export default function LandingPage() {
  const { user, ready, lang, setLang, theme, setTheme, login } = useSession();
  const tr = useT();
  const router = useRouter();
  useEffect(() => {
    if (ready && user) router.replace("/home");
  }, [ready, user, router]);

  return (
    <main className="mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-12 lg:grid-cols-2">
      <section>
        <BrandMark size={168} word={false} />
        <p className="mt-6 text-xs tracking-[0.22em] text-gold">Axe&apos;s Era</p>
        <h1 className="mt-3 font-display text-6xl italic text-gold md:text-7xl">{brand.name}</h1>
        <p className="mt-4 max-w-md text-lg text-muted">{brand.tagline[lang]}</p>
        <p className="mt-3 max-w-md text-sm text-muted">{tr("feedNote")}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/signup" className="rounded-full bg-gold px-5 py-2.5 font-medium text-navy">
            {tr("signUp")}
          </Link>
          <Link href="/login" className="rounded-full border border-line px-5 py-2.5">
            {tr("logIn")}
          </Link>
          <Link href="/explore" className="rounded-full border border-line px-5 py-2.5">
            {tr("explore")}
          </Link>
        </div>
        <div className="mt-8 max-w-md">
          <SocialAuth />
        </div>
        <div className="mt-6 flex gap-2 text-sm">
          <button className={lang === "en" ? "text-gold" : "text-muted"} onClick={() => setLang("en")}>
            English
          </button>
          <span className="text-muted">/</span>
          <button className={lang === "ur" ? "text-gold" : "text-muted"} onClick={() => setLang("ur")}>
            اردو
          </button>
          <button className="ms-4 text-muted" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? tr("light") : tr("dark")}
          </button>
        </div>
      </section>
      <section className="rounded-[2rem] border border-line bg-card p-6 shadow-card">
        <h2 className="font-display text-3xl">{tr("demoAccounts")}</h2>
        <p className="mt-1 text-sm text-muted">{tr("demoPassword")}</p>
        <div className="mt-5 grid gap-2">
          {demos.map((demo) => (
            <button
              key={demo.email}
              className="flex items-center justify-between rounded-2xl border border-line px-4 py-3 text-start hover:border-gold"
              onClick={async () => {
                const result = await api.login({ email: demo.email, password: "demo1234" });
                login(result.token, result.user);
                router.push("/home");
              }}
            >
              <span>
                <span className="block font-medium">{demo.name}</span>
                <span className="text-xs text-muted">{demo.email}</span>
              </span>
              <span className="text-xs text-gold">{demo.note}</span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
