/** Light Roman Urdu / English folding for search. Urdu script is preserved. */
export function foldSearch(input: string): string {
  let s = input.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/[’'"]/g, "");
  s = s.replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u");
  s = s.replace(/\bchae\b/g, "chai").replace(/\bchay\b/g, "chai");
  s = s.replace(/[^a-z0-9\u0600-\u06FF\s#]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

export function extractHashtags(caption: string): string[] {
  const re = /#([\p{L}\p{N}_]{1,50})/gu;
  const set = new Set<string>();
  for (const match of caption.matchAll(re)) {
    set.add(match[1].toLowerCase());
  }
  return [...set];
}

export type ScoreInput = {
  createdAt: string | Date;
  likeCount: number;
  commentCount: number;
  saveCount: number;
  viewCount: number;
  reportCount?: number;
  language: string;
};

/** Explainable Explore score: recency decay, engagement, language match, report penalty. */
export function exploreScore(post: ScoreInput, viewerLanguage: string, now = Date.now()): number {
  const created = post.createdAt instanceof Date ? post.createdAt.getTime() : new Date(post.createdAt).getTime();
  const hours = Math.max(0, (now - created) / 36e5);
  const decay = Math.exp(-hours / 36);
  const engagement = (post.likeCount + post.commentCount * 2 + post.saveCount * 3) / Math.max(post.viewCount, 1);
  const lang = post.language === viewerLanguage ? 1.2 : 1;
  const penalty = (post.reportCount ?? 0) > 0 ? 0.45 : 1;
  return (0.15 + engagement) * decay * lang * penalty;
}
