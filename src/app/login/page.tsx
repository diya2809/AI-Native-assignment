import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LogoMark } from "@/components/AppHeader";
import LoginForm from "./LoginForm";
import { safeNextPath } from "./safe-next";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const next = safeNextPath((await searchParams).next);
  if (await getCurrentUser()) redirect(next);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2 text-slate-900">
          <LogoMark className="h-8 w-8" />
          <span className="text-xl font-semibold tracking-tight">Ajaia Docs</span>
        </div>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
