import { api, errorMessage } from "./client";

export const OFFLINE_MESSAGE = "Couldn't connect. Check your internet and try again.";

// Like errorMessage, but when the server never answered (offline, timeout) it shows
// a friendly sentence instead of technical text like "Network Error".
export function feedErrorMessage(error) {
  return error?.response ? errorMessage(error) : OFFLINE_MESSAGE;
}

// The server stores media as relative paths like "/public/uploads/feed/abc.png".
// We turn them into full URLs using the same host the API runs on.
const SERVER_ORIGIN = String(api.defaults.baseURL || "").replace(/\/api\/v1\/?$/, "");

export function toAbsoluteUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${SERVER_ORIGIN}${path.startsWith("/") ? "" : "/"}${path}`;
}

function fullName(person) {
  if (!person) return "";
  return [person.firstName, person.lastName].filter(Boolean).join(" ").trim();
}

function normalizeMedia(item) {
  const isVideo = item?.type === "VIDEO";
  const url = toAbsoluteUrl(item?.url);
  // For videos the server sometimes saves the video URL as the thumbnail, so only trust it for images.
  const thumbnailUrl = isVideo ? null : toAbsoluteUrl(item?.thumbnailUrl) || url;

  return {
    id: item?.id,
    type: isVideo ? "video" : "image",
    url,
    thumbnailUrl,
    width: item?.width ?? null,
    height: item?.height ?? null,
  };
}

// Turns a raw feed post from the server into the shape the Discover screen uses.
export function normalizePost(post) {
  const media = (post?.media || [])
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map(normalizeMedia);

  const firstMedia = media[0] || null;
  const authorName = fullName(post?.staff?.user) || fullName(post?.vendor) || post?.salon?.name || "ZippSalon";

  return {
    id: post?.id,
    // The backend has no post type yet, so a video post is a reel and everything else is a style post.
    kind: firstMedia?.type === "video" ? "reel" : "post",
    caption: post?.caption || "",
    media,
    image: firstMedia?.type === "image" ? firstMedia.url : null,
    videoUrl: firstMedia?.type === "video" ? firstMedia.url : null,
    author: { id: post?.vendor?.id ?? null, name: authorName },
    salon: { id: post?.salon?.id ?? null, name: post?.salon?.name || "" },
    branch: post?.branch ? { id: post.branch.id, name: post.branch.name } : null,
    likeCount: post?.likeCount ?? post?._count?.likes ?? 0,
    commentCount: post?.commentCount ?? post?._count?.comments ?? 0,
    shareCount: post?.shareCount ?? post?._count?.shares ?? 0,
    isLiked: Boolean(post?.isLiked),
    createdAt: post?.createdAt || null,
  };
}

export function normalizeComment(comment) {
  return {
    id: comment?.id,
    message: comment?.message || "",
    userId: comment?.user?.id ?? comment?.userId ?? null,
    authorName: fullName(comment?.user) || "Customer",
    createdAt: comment?.createdAt || null,
  };
}

// Reasons accepted by POST /feed/posts/:id/report
export const REPORT_REASONS = [
  { value: "SPAM", label: "Spam" },
  { value: "INAPPROPRIATE", label: "Inappropriate content" },
  { value: "HARASSMENT", label: "Harassment" },
  { value: "COPYRIGHT", label: "Copyright issue" },
  { value: "OTHER", label: "Something else" },
];

export const feedApi = {
  // One page of published posts. Pass salonId to get posts from a single salon.
  list: async ({ page = 1, limit = 10, salonId } = {}) => {
    const params = { page, limit };
    if (salonId) params.salonId = salonId;

    const res = await api.get("/feed/posts", { params });
    const data = res.data?.data || {};
    const posts = (data.items || []).map(normalizePost);
    const total = Number(data.total ?? posts.length);

    return {
      posts,
      page,
      total,
      hasMore: page * limit < total,
    };
  },

  byId: async (postId) => {
    const res = await api.get(`/feed/posts/${postId}`);
    return normalizePost(res.data?.data);
  },

  // Call like() only when the post is not liked yet, and unlike() only when it is.
  // (POST on the server toggles, so calling it twice would undo the like.)
  like: async (postId) => {
    const res = await api.post(`/feed/posts/${postId}/like`);
    return res.data?.data;
  },

  unlike: async (postId) => {
    const res = await api.delete(`/feed/posts/${postId}/like`);
    return res.data?.data;
  },

  comments: async (postId) => {
    const res = await api.get(`/feed/posts/${postId}/comments`);
    const list = Array.isArray(res.data?.data) ? res.data.data : [];
    return list.map(normalizeComment);
  },

  addComment: async (postId, message) => {
    const res = await api.post(`/feed/posts/${postId}/comments`, { message });
    return normalizeComment(res.data?.data);
  },

  deleteComment: async (commentId) => {
    await api.delete(`/feed/comments/${commentId}`);
  },

  // Records the share and returns the server's share link (may be null).
  share: async (postId, platform = "NATIVE") => {
    const res = await api.post(`/feed/posts/${postId}/share`, { platform });
    return res.data?.data?.shareUrl || null;
  },

  report: async (postId, reason, description) => {
    const body = { reason };
    if (description) body.description = description;
    await api.post(`/feed/posts/${postId}/report`, body);
  },

  // Counts a view. Safe to call more than once; the server only stores one view per user.
  view: async (postId) => {
    await api.post(`/feed/posts/${postId}/view`);
  },
};

// "Following" uses the customer's favourite salons.
export const followApi = {
  // Returns full salon objects for the customer's favourite salons.
  list: async () => {
    const res = await api.get("/customer/favorites");
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  // Returns the list of salon IDs the customer follows.
  followedSalonIds: async () => {
    const salons = await followApi.list();
    return salons.map((salon) => salon.id).filter(Boolean);
  },

  follow: async (salonId) => {
    await api.post(`/customer/favorites/${salonId}`);
  },

  unfollow: async (salonId) => {
    await api.delete(`/customer/favorites/${salonId}`);
  },
};
