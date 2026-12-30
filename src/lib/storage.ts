import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** Private file storage. S3-compatible when S3_BUCKET is set, otherwise the local storage/ folder (never served directly). */
const bucket = process.env.S3_BUCKET;
let client: S3Client | undefined;
const s3 = () => (client ??= new S3Client({
  region: process.env.S3_REGION ?? "auto", endpoint: process.env.S3_ENDPOINT || undefined, forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
}));
const local = (key: string) => {
  if (!/^(resumes|media)\/[\w-]+\.\w+$/.test(key)) throw new Error("Bad storage key");
  return path.join(process.cwd(), "storage", key);
};
export async function putFile(folder: "resumes" | "media", ext: string, body: Buffer, mime: string) {
  const key = `${folder}/${randomUUID()}.${ext}`;
  if (bucket) await s3().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: mime, ServerSideEncryption: process.env.S3_ENDPOINT ? undefined : "AES256" }));
  else { await mkdir(path.dirname(local(key)), { recursive: true }); await writeFile(local(key), body); }
  return key;
}
export async function getFile(key: string): Promise<Uint8Array<ArrayBuffer>> {
  if (bucket) return new Uint8Array(await (await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body!.transformToByteArray());
  return new Uint8Array(await readFile(local(key)));
}
export async function deleteFile(key: string) {
  if (bucket) await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  else await rm(local(key), { force: true });
}
