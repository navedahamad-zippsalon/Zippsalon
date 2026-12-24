import apiClient from "../../../../api/client";
import { normalizePortfolio, validatePhotos } from "../utils/portfolioHelpers";

function readResponse(response) {
  if (response.data?.success !== true || response.data.data == null) throw new Error("The server could not confirm the portfolio response.");
  return response.data.data;
}

function readPost(response) {
  const post = readResponse(response);
  if (!post.id || !Array.isArray(post.media)) throw new Error("The server did not confirm the saved post.");
  return post;
}

export async function getPosts(page, signal) {
  return normalizePortfolio(readResponse(await apiClient.get("/staff/me/posts", { params: { page, limit: 20 }, signal })));
}

export async function uploadPhotos(assets, signal) {
  validatePhotos(assets);
  const form = new FormData();
  assets.forEach((asset, index) => {
    if (asset.file) form.append("media", asset.file);
    else {
      const sourceName = asset.fileName || asset.uri?.split("?")[0] || "";
      const type = asset.mimeType || (/\.png$/i.test(sourceName) ? "image/png" : /\.webp$/i.test(sourceName) ? "image/webp" : "image/jpeg");
      const extension = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
      // A picker may convert HEIC to JPEG while retaining the original file name.
      const name = `portfolio-${index}.${extension}`;
      form.append("media", { uri: asset.uri, name, type });
    }
  });
  const data = readResponse(await apiClient.post("/feed/media/upload", form, {
    signal, timeout: 120000,
    // Override the shared JSON default. Axios/native networking supplies the multipart boundary.
    headers: { "Content-Type": "multipart/form-data" },
  }));
  if (!Array.isArray(data) || data.length !== assets.length || data.some((item) => !item.id)) throw new Error("The server did not confirm all uploaded photos.");
  return data.map((item) => item.id);
}

export async function createPost(caption, mediaIds, signal) {
  return readPost(await apiClient.post("/staff/me/posts", { caption, mediaIds, status: "PUBLISHED", visibility: "PUBLIC" }, { signal }));
}
export async function updatePost(id, caption, signal) {
  return readPost(await apiClient.put(`/staff/me/posts/${encodeURIComponent(id)}`, { caption }, { signal }));
}
export async function archivePost(id, signal) {
  return readResponse(await apiClient.patch(`/staff/me/posts/${encodeURIComponent(id)}/archive`, {}, { signal }));
}
export async function deletePost(id, signal) {
  return readResponse(await apiClient.delete(`/staff/me/posts/${encodeURIComponent(id)}`, { signal }));
}
