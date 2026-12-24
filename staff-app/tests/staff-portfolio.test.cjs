const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("@babel/core");
const root = path.resolve(__dirname, "..");

function evaluate(relative, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  const code = babel.transformSync(fs.readFileSync(path.join(root, relative), "utf8"), {
    configFile: false, babelrc: false,
    plugins: [["@babel/plugin-transform-react-jsx", { runtime: "classic" }], "@babel/plugin-transform-modules-commonjs"],
  }).code;
  vm.runInNewContext(code, { module, exports: module.exports, require: (name) => dependencies[name], URL, ...globals });
  return module.exports;
}

test("Portfolio API uploads multipart photos and sends confirmed IDs to the staff post endpoint", async () => {
  const helpers = evaluate("src/screens/staff/portfolio/utils/portfolioHelpers.js");
  const calls = [];
  let success = true;
  const client = {};
  for (const method of ["get", "post", "put", "patch", "delete"]) client[method] = async (url, body, config) => {
    calls.push({ method, url, body, config });
    const data = url.endsWith("/media/upload") ? [{ id: "m" }] : method === "get" ? { posts: [], pagination: { page: 1, totalPages: 0 } } : { id: "p", media: [] };
    return { data: { success, data } };
  };
  class Form { fields = []; append(...args) { this.fields.push(args); } }
  const api = evaluate("src/screens/staff/portfolio/api/portfolioApi.js", {
    "../../../../api/client": { __esModule: true, default: client }, "../utils/portfolioHelpers": helpers,
  }, { FormData: Form });
  const signal = new AbortController().signal;
  await api.getPosts(1, signal);
  const ids = await api.uploadPhotos([{ uri: "file:///a.jpg", fileName: "original.heic", mimeType: "image/jpeg" }], signal);
  assert.equal(calls[1].body.fields[0][0], "media");
  assert.equal(calls[1].body.fields[0][1].name, "portfolio-0.jpg");
  assert.equal(calls[1].config.signal, signal);
  assert.equal(calls[1].config.timeout, 120000);
  await api.createPost("Caption", ids, signal);
  await api.updatePost("p", "Updated", signal);
  await api.archivePost("p", signal);
  await api.deletePost("p", signal);
  assert.equal(calls[0].url, "/staff/me/posts");
  assert.equal(calls[0].body.params.page, 1);
  assert.equal(calls[1].url, "/feed/media/upload");
  assert.equal(calls[2].body.mediaIds[0], "m");
  assert.equal(calls[2].body.visibility, "PUBLIC");
  assert.equal(calls[3].method, "put");
  assert.equal(calls[4].url, "/staff/me/posts/p/archive");
  assert.equal(calls[5].method, "delete");
  success = false;
  await assert.rejects(api.createPost("Caption", ids), /could not confirm/);
});

test("Portfolio details and composer render supplied data, photo selection and failure states", () => {
  const cache = new Map();
  let state = { busy: null, actionError: null };
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), Fragment: "Fragment",
    useState: (value) => [value, () => {}], useRef: (value) => ({ current: value }), useEffect: () => {},
  };
  const native = { StyleSheet: { create: (styles) => styles }, Platform: { OS: "android" }, Alert: { alert() {} } };
  for (const type of ["View", "Text", "Pressable", "Image", "Modal", "ScrollView", "KeyboardAvoidingView", "TextInput", "ActivityIndicator"]) native[type] = type;
  function load(relative) {
    if (cache.has(relative)) return cache.get(relative);
    const dependencies = new Proxy({}, { get(_target, name) {
      if (name === "react") return React;
      if (name === "react-native") return native;
      if (name === "expo-image-picker") return {};
      if (name === "react-native-safe-area-context") return { SafeAreaView: "SafeAreaView" };
      if (name.endsWith("context/StaffPortfolioContext")) return { useStaffPortfolio: () => state };
      return load(path.join(path.dirname(relative), name + ".js"));
    } });
    const result = evaluate(relative, dependencies, { React, process: { env: { EXPO_PUBLIC_API_URL: "https://example.com/api/v1" } } });
    cache.set(relative, result);
    return result;
  }
  function expand(node, texts = []) {
    if (node == null || node === false) return texts;
    if (Array.isArray(node)) { node.forEach((child) => expand(child, texts)); return texts; }
    if (typeof node !== "object") { texts.push(String(node)); return texts; }
    if (typeof node.type === "function") return expand(node.type(node.props), texts);
    expand(node.props?.children, texts); return texts;
  }
  const prefix = "src/screens/staff/portfolio/components/";
  const Details = load(prefix + "PortfolioPostDetails.js").default;
  const Composer = load(prefix + "PortfolioComposer.js").default;
  const post = { id: "p", caption: "Fresh colour", status: "PUBLISHED", visibility: "PUBLIC", media: [{ id: "m", type: "IMAGE", url: "/public/a.jpg" }], likesCount: 0 };
  const details = expand(Details({ post }));
  assert.ok(details.includes("Fresh colour"));
  assert.ok(details.includes("0"));
  assert.ok(details.includes("Archive post"));
  assert.ok(!details.includes("Followers"));
  assert.ok(expand(Composer({})).includes("Choose photos"));
  state = { busy: "Saving caption", actionError: "Access denied" };
  assert.ok(expand(Composer({ post })).includes("Access denied"));
  assert.ok(!expand(Details({ post: { ...post, status: "ARCHIVED" } })).includes("Archive post"));
});
