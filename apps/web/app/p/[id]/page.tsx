"use client";

import { PostCard } from "@/components/post-card";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { ApiClientError, type PostCard as Post } from "@snapglint/shared";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function PostPage() {
  const params = useParams<{ id: string }>();
  const tr = useT();
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .getPost(params.id)
      .then(setPost)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : tr("noPosts")));
  }, [params.id]);
  if (error) return <main className="p-8">{error}</main>;
  if (!post) return <main className="p-8 text-muted">{tr("posts")}</main>;
  return (
    <main className="mx-auto max-w-lg px-3 py-4">
      <PostCard post={post} onChange={setPost} />
    </main>
  );
}
