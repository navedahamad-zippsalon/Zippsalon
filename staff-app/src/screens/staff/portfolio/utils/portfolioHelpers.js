export function mediaUrl(value, baseUrl) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, baseUrl);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

export function normalizePortfolio(data) {
  if (!Array.isArray(data?.posts) || !Number.isInteger(data.pagination?.page) || !Number.isInteger(data.pagination?.totalPages)) {
    throw new Error("The server returned an incomplete portfolio response.");
  }
  return {
    posts: data.posts.filter((post) => post?.id && post.status !== "DELETED"),
    pagination: data.pagination,
  };
}

export function mergePosts(current, incoming) {
  const posts = new Map(current.map((post) => [post.id, post]));
  incoming.forEach((post) => posts.set(post.id, post));
  return [...posts.values()];
}

export function validatePhotos(assets) {
  if (!assets.length || assets.length > 10) throw new Error("Select between 1 and 10 photos.");
  assets.forEach((asset) => {
    const mime = asset.mimeType || asset.file?.type;
    const name = asset.fileName || asset.file?.name || asset.uri?.split("?")[0];
    const supported = mime ? ["image/jpeg", "image/png", "image/webp"].includes(mime) : /\.(jpe?g|png|webp)$/i.test(name || "");
    if (!supported) throw new Error("Choose JPG, PNG, or WEBP photos. Export HEIC photos as JPG first.");
    if ((asset.fileSize ?? asset.file?.size ?? 0) > 10 * 1024 * 1024) throw new Error("Each photo must be 10 MB or smaller.");
  });
  return assets;
}
