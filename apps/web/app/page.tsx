"use client";

import { brand } from "@snapglint/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/components/providers";
import { BrandMark } from "@/components/brand-mark";
import { SocialAuth } from "@/components/social-auth";
import { useT } from "@/components/ui";

export default function LandingPage() {
  const { user, ready, lang, setLang, theme, setTheme } = useSession();
  const tr = useT();
  const router = useRouter();
  useEffect(() => {
    if (ready && user) router.replace("/home");
  }, [ready, user, router]);

  return (
    <div className="home-backdrop">
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-6">
      <section>
        <h1 className="font-normal">
          <BrandMark size={188} />
        </h1>
        <p className="mt-4 max-w-md text-lg text-muted">{brand.tagline[lang]}</p>
        <p className="mt-3 max-w-md text-sm text-muted">{tr("feedNote")}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/signup" className="rounded-full bg-gold px-5 py-2.5 font-medium text-navy">
            {tr("signUp")}
          </Link>
          <Link href="/login" className="rounded-full border border-line bg-[#070b14]/70 px-5 py-2.5 backdrop-blur-sm">
            {tr("logIn")}
          </Link>
          <Link href="/explore" className="rounded-full border border-line bg-[#070b14]/70 px-5 py-2.5 backdrop-blur-sm">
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
    </main>
    </div>
  );
}
