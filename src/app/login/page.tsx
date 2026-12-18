import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { Wordmark } from "@/components/AppHeader";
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
    <div className="flex flex-1 flex-col">
      <header className="px-6 pt-6 sm:px-10 sm:pt-8">
        <Wordmark />
      </header>
      <main className="flex flex-1 items-center justify-center px-6 pb-24 pt-12 sm:px-10">
        <div className="w-full max-w-lg">
          <LoginForm next={next} />
        </div>
      </main>
    </div>
  );
}
