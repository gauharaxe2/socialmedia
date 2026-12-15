"use client";

import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { publishPhotoCloud } from "@/lib/upload-cloud";
import { ApiClientError, type Lang } from "@snapglint/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function CreatePage() {
  const { user, lang } = useSession();
  const tr = useT();
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState("");
  const [language, setLanguage] = useState<Lang>(lang);
  const [mode, setMode] = useState<"post" | "story">("post");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <main className="p-8">
        <p>{tr("loginToContinue")}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-3 py-4">
      <div className="flex gap-2">
        <button className={`rounded-full px-4 py-2 ${mode === "post" ? "bg-gold text-navy" : "border border-line"}`} onClick={() => setMode("post")}>
          {tr("post")}
        </button>
        <button className={`rounded-full px-4 py-2 ${mode === "story" ? "bg-gold text-navy" : "border border-line"}`} onClick={() => setMode("story")}>
          {tr("story")}
        </button>
      </div>
      <p className="mt-3 text-sm text-muted">{mode === "story" ? tr("createStoryHint") : tr("carouselHint")}</p>
      <label className="mt-4 grid cursor-pointer place-items-center rounded-3xl border border-dashed border-gold px-4 py-10 text-center">
        {tr("chooseFiles")}
        <input
          type="file"
          accept={mode === "story" ? "image/*,video/*" : "image/*,video/*"}
          multiple={mode === "post"}
          className="hidden"
          onChange={(event) => setFiles([...(event.target.files || [])].slice(0, 10))}
        />
      </label>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {files.map((file) => (
          <div key={file.name + file.size} className="aspect-square overflow-hidden rounded-2xl bg-navy">
            {file.type.startsWith("video/") ? (
              <video src={URL.createObjectURL(file)} className="h-full w-full object-cover" />
            ) : (
              <img src={URL.createObjectURL(file)} alt="" className="h-full w-full object-cover" />
            )}
          </div>
        ))}
      </div>
      {mode === "post" ? (
        <>
          <textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder={tr("captionPlaceholder")}
            className="mt-4 min-h-28 w-full rounded-3xl border border-line bg-transparent px-4 py-3"
          />
          <label className="mt-3 grid gap-1 text-sm">
            {tr("language")}
            <select value={language} onChange={(event) => setLanguage(event.target.value as Lang)} className="rounded-2xl border border-line bg-bg px-3 py-2">
              <option value="en">{tr("english")}</option>
              <option value="ur">{tr("urdu")}</option>
            </select>
          </label>
        </>
      ) : null}
      {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
      <button
        disabled={busy || files.length === 0}
        className="mt-4 w-full rounded-full bg-gold py-3 font-medium text-navy disabled:opacity-50"
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            if (mode === "story") {
              await api.createStory(files[0], files[0].name);
              router.push("/home");
              return;
            }
            try {
              const uploaded = [];
              for (const file of files) uploaded.push(await api.uploadMedia(file, file.name));
              await api.createPost({ caption, mediaIds: uploaded.map((item) => item.id), language });
            } catch (err) {
              if (!files[0].type.startsWith("image/")) throw err;
              await publishPhotoCloud(files[0], caption, {
                handle: user.handle,
                displayName: user.displayName,
                avatarUrl: user.avatarUrl,
              });
            }
            router.push("/home");
          } catch (err) {
            setError(err instanceof ApiClientError ? err.message : tr("couldNotPublish"));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? tr("publishing") : tr("post")}
      </button>
      <p className="mt-3 text-xs text-muted">{tr("videoLimit")}</p>
    </main>
  );
}
