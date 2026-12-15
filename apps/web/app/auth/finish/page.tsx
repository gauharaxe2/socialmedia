"use client";

import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function FinishSignIn() {
  const params = useSearchParams();
  const code = params.get("code") || "";
  const { login } = useSession();
  const router = useRouter();
  const tr = useT();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!code) {
      setError(tr("couldNotPublish"));
      return;
    }
    api
      .oauthExchange(code)
      .then((result) => {
        login(result.token, result.user);
        router.replace(result.next === "profile" ? "/profile" : result.next === "setup" ? "/setup-username" : "/home");
      })
      .catch((err) => setError(err instanceof Error ? err.message : tr("couldNotPublish")));
  }, [code]);

  return (
    <main className="grid w-full flex-1 place-items-center px-6">
      <p className={error ? "text-red-400" : "text-muted"}>{error || tr("logIn")}</p>
    </main>
  );
}

export default function FinishPage() {
  return (
    <Suspense>
      <FinishSignIn />
    </Suspense>
  );
}
