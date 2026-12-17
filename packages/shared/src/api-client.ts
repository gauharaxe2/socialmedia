import type {
  AuthUser,
  OAuthProviderId,
  Comment,
  Conversation,
  DirectMessage,
  FeedResponse,
  FollowRequest,
  Lang,
  MediaAsset,
  ModerationQueue,
  NotificationItem,
  PostCard,
  PublicUser,
  SearchResponse,
  StoryItem,
  StoryRing,
} from "./types";
import type { AdsMeta, CreatorEarnings } from "./ads";

export class ApiClientError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type UploadFile = Blob | { uri: string; name: string; type: string };

export type ApiClientOptions = {
  baseUrl: string;
  getToken?: () => string | null;
};

export function createApiClient(options: ApiClientOptions) {
  let token: string | null = null;

  const authHeader = (): Record<string, string> => {
    const value = options.getToken?.() ?? token;
    return value ? { Authorization: `Bearer ${value}` } : {};
  };

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    const bearer = authHeader();
    if (bearer.Authorization) headers.set("Authorization", bearer.Authorization);
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (!isForm && init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(`${options.baseUrl}${path}`, { ...init, headers });
    if (response.status === 204) return undefined as T;
    const data = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
    };
    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        data.error?.code ?? "REQUEST_FAILED",
        data.error?.message ?? response.statusText,
      );
    }
    return data as T;
  }

  function appendFile(form: FormData, file: UploadFile, filename: string) {
    const append = form.append.bind(form) as (name: string, value: unknown, fileName?: string) => void;
    append("file", file, filename);
  }

  return {
    setToken(next: string | null) {
      token = next;
    },
    signup(body: { email: string; password: string; handle: string; displayName: string; language?: Lang }) {
      return request<{ token: string; user: AuthUser }>("/auth/signup", { method: "POST", body: JSON.stringify(body) });
    },
    login(body: { email: string; password: string }) {
      return request<{ token: string; user: AuthUser }>("/auth/login", { method: "POST", body: JSON.stringify(body) });
    },
    logout() {
      return request<void>("/auth/logout", { method: "POST" });
    },
    oauthPrepare(provider: OAuthProviderId) {
      return request<
        | { mode: "redirect"; url: string; label: string }
        | { mode: "dev"; provider: OAuthProviderId; state: string; label: string }
      >(`/auth/oauth/${provider}/prepare`, { method: "POST" });
    },
    oauthDev(body: { provider: OAuthProviderId; state: string; displayName?: string }) {
      return request<{ code: string }>("/auth/oauth/dev", { method: "POST", body: JSON.stringify(body) });
    },
    googleSession(idToken: string) {
      return request<{ token: string; user: AuthUser }>("/auth/oauth/google/session", {
        method: "POST",
        body: JSON.stringify({ idToken }),
      });
    },
    oauthExchange(code: string) {
      return request<{ token: string; user: AuthUser; next: "home" | "profile" | "setup" }>("/auth/oauth/exchange", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
    },
    setUsername(handle: string) {
      return request<AuthUser>("/me/username", { method: "PATCH", body: JSON.stringify({ handle }) });
    },
    disconnectOauth(provider: OAuthProviderId) {
      return request<AuthUser>(`/me/oauth/${provider}`, { method: "DELETE" });
    },
    me() {
      return request<AuthUser>("/auth/me");
    },
    updateMe(body: {
      displayName?: string;
      bio?: string;
      language?: Lang;
      isPrivate?: boolean;
      hiddenWords?: string[];
    }) {
      return request<AuthUser>("/me", { method: "PATCH", body: JSON.stringify(body) });
    },
    uploadAvatar(file: UploadFile, filename = "avatar.png") {
      const form = new FormData();
      appendFile(form, file, filename);
      return request<AuthUser>("/me/avatar", { method: "POST", body: form });
    },
    deleteMe() {
      return request<void>("/me", { method: "DELETE" });
    },
    exportMe() {
      return request<unknown>("/me/export");
    },
    feed(cursor?: string | null) {
      const q = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      return request<FeedResponse>(`/feed${q}`);
    },
    explore(cursor?: string | null) {
      const q = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      return request<FeedResponse>(`/explore${q}`);
    },
    search(q: string) {
      return request<SearchResponse>(`/search?q=${encodeURIComponent(q)}`);
    },
    user(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}`);
    },
    userPosts(handle: string) {
      return request<{ posts: PostCard[] }>(`/users/${encodeURIComponent(handle)}/posts`);
    },
    follow(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}/follow`, { method: "POST" });
    },
    unfollow(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}/follow`, { method: "DELETE" });
    },
    block(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}/block`, { method: "POST" });
    },
    unblock(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}/block`, { method: "DELETE" });
    },
    mute(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}/mute`, { method: "POST" });
    },
    unmute(handle: string) {
      return request<PublicUser>(`/users/${encodeURIComponent(handle)}/mute`, { method: "DELETE" });
    },
    followRequests() {
      return request<{ requests: FollowRequest[] }>("/me/follow-requests");
    },
    acceptFollow(handle: string) {
      return request<void>(`/me/follow-requests/${encodeURIComponent(handle)}/accept`, { method: "POST" });
    },
    declineFollow(handle: string) {
      return request<void>(`/me/follow-requests/${encodeURIComponent(handle)}/decline`, { method: "POST" });
    },
    saved() {
      return request<{ posts: PostCard[] }>("/me/saved");
    },
    uploadMedia(file: UploadFile, filename = "upload.jpg") {
      const form = new FormData();
      appendFile(form, file, filename);
      return request<MediaAsset>("/media", { method: "POST", body: form });
    },
    createPost(body: { caption: string; mediaIds: string[]; language?: Lang }) {
      return request<PostCard>("/posts", { method: "POST", body: JSON.stringify(body) });
    },
    getPost(id: string) {
      return request<PostCard>(`/posts/${id}`);
    },
    deletePost(id: string) {
      return request<void>(`/posts/${id}`, { method: "DELETE" });
    },
    like(id: string) {
      return request<PostCard>(`/posts/${id}/like`, { method: "POST" });
    },
    unlike(id: string) {
      return request<PostCard>(`/posts/${id}/like`, { method: "DELETE" });
    },
    savePost(id: string) {
      return request<PostCard>(`/posts/${id}/save`, { method: "POST" });
    },
    unsavePost(id: string) {
      return request<PostCard>(`/posts/${id}/save`, { method: "DELETE" });
    },
    comments(id: string) {
      return request<{ comments: Comment[] }>(`/posts/${id}/comments`);
    },
    addComment(id: string, body: string, parentId?: string | null) {
      return request<Comment>(`/posts/${id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body, parentId: parentId ?? null }),
      });
    },
    storyTray() {
      return request<{ users: StoryRing[] }>("/stories/tray");
    },
    userStories(handle: string) {
      return request<{ stories: StoryItem[] }>(`/stories/user/${encodeURIComponent(handle)}`);
    },
    createStory(file: UploadFile, filename = "story.jpg") {
      const form = new FormData();
      appendFile(form, file, filename);
      return request<StoryItem>("/stories", { method: "POST", body: form });
    },
    viewStory(id: string) {
      return request<void>(`/stories/${id}/view`, { method: "POST" });
    },
    conversations() {
      return request<{ conversations: Conversation[] }>("/conversations");
    },
    openConversation(handle: string) {
      return request<Conversation>("/conversations", { method: "POST", body: JSON.stringify({ handle }) });
    },
    messages(id: string) {
      return request<{ messages: DirectMessage[]; conversation: Conversation }>(`/conversations/${id}/messages`);
    },
    sendMessage(id: string, body: string) {
      return request<DirectMessage>(`/conversations/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      });
    },
    sendMessageMedia(id: string, file: UploadFile, filename: string, body?: string) {
      const form = new FormData();
      appendFile(form, file, filename);
      if (body) form.append("body", body);
      return request<DirectMessage>(`/conversations/${id}/messages`, { method: "POST", body: form });
    },
    acceptConversation(id: string) {
      return request<Conversation>(`/conversations/${id}/accept`, { method: "POST" });
    },
    notifications() {
      return request<{ notifications: NotificationItem[]; unread: number }>("/notifications");
    },
    markNotificationsRead() {
      return request<void>("/notifications/read", { method: "POST", body: JSON.stringify({ all: true }) });
    },
    report(body: { targetType: string; targetId: string; reason: string; details?: string }) {
      return request<{ id: string }>("/reports", { method: "POST", body: JSON.stringify(body) });
    },
    moderationQueue() {
      return request<ModerationQueue>("/moderation/queue");
    },
    moderate(id: string, action: "dismiss" | "remove_content" | "suspend_user", note?: string) {
      return request<void>(`/moderation/reports/${id}`, {
        method: "POST",
        body: JSON.stringify({ action, note }),
      });
    },
    releasePost(id: string) {
      return request<void>(`/moderation/posts/${id}/release`, { method: "POST" });
    },
    meta() {
      return request<{ brand: string; ads: AdsMeta; languages: Lang[] }>("/meta");
    },
    earnings(query?: { from?: string; to?: string }) {
      const params = new URLSearchParams();
      if (query?.from) params.set("from", query.from);
      if (query?.to) params.set("to", query.to);
      const suffix = params.toString() ? `?${params.toString()}` : "";
      return request<CreatorEarnings>(`/me/earnings${suffix}`);
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
