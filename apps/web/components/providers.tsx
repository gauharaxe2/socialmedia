"use client";

import { api } from "@/lib/api";
import { brand, dirFor, type AuthUser, type Lang } from "@snapglint/shared";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

type Theme = "dark" | "light";

type SessionValue = {
  ready: boolean;
  user: AuthUser | null;
  lang: Lang;
  theme: Theme;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  login: (token: string, user: AuthUser) => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  toast: (message: string) => void;
};

const SessionContext = createContext<SessionValue | null>(null);

function applyDocument(lang: Lang, theme: Theme) {
  document.documentElement.lang = lang === "ur" ? "ur" : "en";
  document.documentElement.dir = dirFor(lang);
  document.documentElement.classList.toggle("light", theme === "light");
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lang, setLangState] = useState<Lang>("en");
  const [theme, setThemeState] = useState<Theme>("dark");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const storedLang = (localStorage.getItem("snapglint.lang") as Lang | null) || "en";
    const storedTheme = (localStorage.getItem("snapglint.theme") as Theme | null) || "dark";
    const token = localStorage.getItem("snapglint.token");
    setLangState(storedLang === "ur" ? "ur" : "en");
    setThemeState(storedTheme === "light" ? "light" : "dark");
    applyDocument(storedLang === "ur" ? "ur" : "en", storedTheme === "light" ? "light" : "dark");
    if (!token) {
      setReady(true);
      return;
    }
    api.setToken(token);
    api
      .me()
      .then((next) => {
        localStorage.setItem("snapglint.user", JSON.stringify(next));
        setUser(next);
        if (next.language === "ur" || next.language === "en") {
          setLangState(next.language);
          localStorage.setItem("snapglint.lang", next.language);
          applyDocument(next.language, storedTheme === "light" ? "light" : "dark");
        }
      })
      .catch(() => {
        const cached = localStorage.getItem("snapglint.user");
        if (!cached) {
          localStorage.removeItem("snapglint.token");
          api.setToken(null);
          return;
        }
        try {
          setUser(JSON.parse(cached));
        } catch {
          localStorage.removeItem("snapglint.token");
          localStorage.removeItem("snapglint.user");
          api.setToken(null);
        }
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2400);
    return () => window.clearTimeout(timer);
  }, [message]);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      user,
      lang,
      theme,
      setLang: (next) => {
        setLangState(next);
        localStorage.setItem("snapglint.lang", next);
        applyDocument(next, theme);
        if (user) {
          api.updateMe({ language: next }).then(setUser).catch(() => undefined);
        }
      },
      setTheme: (next) => {
        setThemeState(next);
        localStorage.setItem("snapglint.theme", next);
        applyDocument(lang, next);
      },
      login: (token, next) => {
        localStorage.setItem("snapglint.token", token);
        localStorage.setItem("snapglint.user", JSON.stringify(next));
        api.setToken(token);
        setUser(next);
        if (next.language === "en" || next.language === "ur") {
          setLangState(next.language);
          localStorage.setItem("snapglint.lang", next.language);
          applyDocument(next.language, theme);
        }
      },
      logout: async () => {
        await api.logout().catch(() => undefined);
        localStorage.removeItem("snapglint.token");
        localStorage.removeItem("snapglint.user");
        api.setToken(null);
        setUser(null);
      },
      refresh: async () => {
        const next = await api.me();
        setUser(next);
      },
      toast: (text) => setMessage(text),
    }),
    [ready, user, lang, theme],
  );

  return (
    <SessionContext.Provider value={value}>
      {children}
      {message ? (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gold px-4 py-2 text-sm font-medium text-navy shadow-card">
          {message}
        </div>
      ) : null}
      <span className="sr-only">{brand.name}</span>
    </SessionContext.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Session missing");
  return value;
}
