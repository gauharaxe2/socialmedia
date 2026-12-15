"use client";

import { brand } from "@snapglint/shared";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "./brand-mark";
import { Icon, useT } from "./ui";
import { useSession } from "./providers";

const links = [
  { href: "/home", key: "home" as const, icon: "home" as const },
  { href: "/explore", key: "explore" as const, icon: "search" as const },
  { href: "/create", key: "create" as const, icon: "plus" as const },
  { href: "/messages", key: "messages" as const, icon: "send" as const },
  { href: "/profile", key: "profile" as const, icon: "user" as const },
];

function PoweredBy() {
  return (
    <a
      href="https://www.gauharaxe.org"
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center rounded-full border border-line bg-card px-3 py-1.5 text-xs text-muted hover:border-gold hover:text-gold"
    >
      powered by: Axe&apos;s Era Enterprises
    </a>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, lang, setLang, theme, setTheme } = useSession();
  const tr = useT();
  const bare = pathname === "/" || pathname === "/login" || pathname === "/signup" || pathname.startsWith("/auth/");

  if (bare) {
    return (
      <div className="flex min-h-screen flex-col">
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        {pathname === "/" ? null : (
          <footer className="flex justify-center px-4 py-4">
            <PoweredBy />
          </footer>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto grid min-h-screen w-full max-w-6xl grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col justify-between border-e border-line px-4 py-6 md:flex">
          <div>
            <BrandMark href={user ? "/home" : "/"} size={88} />
            <p className="mt-4 max-w-[12rem] text-xs leading-[2.6] text-muted">{brand.tagline[lang]}</p>
            <nav className="mt-8 grid gap-1">
              {links.map((link) => {
                const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`flex items-center gap-3 rounded-2xl px-3 py-3 text-sm leading-8 ${active ? "bg-gold text-navy" : "hover:bg-card"}`}
                  >
                    <Icon name={link.icon} />
                    {tr(link.key)}
                  </Link>
                );
              })}
              <Link href="/notifications" className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm leading-8 hover:bg-card">
                <Icon name="bell" />
                {tr("notifications")}
              </Link>
              {user?.role === "admin" ? (
                <Link href="/moderation" className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm leading-8 hover:bg-card">
                  {tr("moderation")}
                </Link>
              ) : null}
            </nav>
          </div>
          <div className="grid gap-2 text-sm">
            <div className="flex gap-2">
              <button className={`rounded-full px-3 py-1 ${lang === "en" ? "bg-gold text-navy" : "border border-line"}`} onClick={() => setLang("en")}>
                English
              </button>
              <button className={`rounded-full px-3 py-1 ${lang === "ur" ? "bg-gold text-navy" : "border border-line"}`} onClick={() => setLang("ur")}>
                اردو
              </button>
            </div>
            <button className="text-start text-muted" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? tr("light") : tr("dark")}
            </button>
            <Link href="/guidelines" className="text-muted">
              {tr("guidelines")}
            </Link>
            <PoweredBy />
          </div>
        </aside>
        <div className="min-w-0 pb-36 md:pb-8">
          <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-bg/90 px-4 py-3 backdrop-blur md:hidden">
            <BrandMark href={user ? "/home" : "/"} size={52} />
            <div className="flex items-center gap-2">
              <button className="text-sm text-gold" onClick={() => setLang(lang === "en" ? "ur" : "en")}>
                {lang === "en" ? "اردو" : "EN"}
              </button>
              <Link href="/notifications" aria-label={tr("notifications")}>
                <Icon name="bell" />
              </Link>
            </div>
          </header>
          {children}
        </div>
      </div>
      <footer className="fixed inset-x-0 bottom-16 z-20 flex justify-center px-3 md:hidden">
        <PoweredBy />
      </footer>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-bg/95 px-2 py-2 backdrop-blur md:hidden">
        {links.map((link) => {
          const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <Link key={link.href} href={link.href} className={`grid place-items-center ${active ? "text-gold" : "text-muted"}`} aria-label={tr(link.key)}>
              <Icon name={link.icon} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
