import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
const N = 2 ** 15, r = 8, p = 1;
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize("NFKC"), salt, 64, { N, r, p, maxmem: 128 * N * r * 2 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${(await derive(pw, salt)).toString("base64")}`; }
export async function verifyPassword(pw: string, stored: string) {
  const [, salt, key] = stored.split("$");
  if (!salt || !key) return false;
  const want = Buffer.from(key, "base64"), got = await derive(pw, Buffer.from(salt, "base64"));
  return want.length === got.length && timingSafeEqual(want, got);
}
export function passwordProblem(pw: string) {
  if (pw.length < 12) return "Use at least 12 characters.";
  if (pw.length > 200) return "Use 200 characters or fewer.";
  if (!/[a-z]/i.test(pw) || !/[^a-z]/i.test(pw)) return "Mix letters with numbers or symbols.";
  if (/^(.)\1+$/.test(pw) || /password|velora|12345678/i.test(pw)) return "That password is too easy to guess.";
  return null;
}
