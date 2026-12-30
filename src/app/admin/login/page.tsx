import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { login } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin";
import { currentUser } from "@/lib/auth";
export const metadata: Metadata = { title: "Admin sign in", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function Login() {
  if (await currentUser()) redirect("/admin");
  return (
    <main className="on-dark grid min-h-svh place-items-center bg-navy p-5"><div className="w-full max-w-md rounded-lg bg-white p-8">
      <Image src="/brand/logo-full.webp" alt="Velora Nexus Private Limited" width={900} height={498} className="mx-auto w-56" priority />
      <h1 className="h-md mt-6 mb-5">Sign in to the admin area</h1>
      <ActionForm action={login} submit="Sign in"><label htmlFor="email" className="mb-1.5 block font-semibold">Email</label><input id="email" name="email" type="email" autoComplete="username" className="input" required /><label htmlFor="password" className="mt-4 mb-1.5 block font-semibold">Password</label><input id="password" name="password" type="password" autoComplete="current-password" className="input" required /></ActionForm>
    </div></main>
  );
}
