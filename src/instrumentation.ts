export async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routePath?: string }) {
  const e = err as Error & { digest?: string };
  const report = { app: "velora-website", time: new Date().toISOString(), message: e.message, digest: e.digest, method: request.method, path: request.path.split("?")[0], route: context.routePath };
  console.error("[error]", JSON.stringify(report));
  if (process.env.ERROR_WEBHOOK_URL) await fetch(process.env.ERROR_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report) }).catch(() => {});
}
