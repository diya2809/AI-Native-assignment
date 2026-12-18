import Link from "next/link";

export default function DocumentNotFound() {
  return (
    <main className="flex flex-1 items-center justify-center bg-paper px-6 py-24">
      <div className="rise-in flex flex-col items-center gap-8 text-center">
        <h1 className="font-display text-5xl leading-tight text-ink">Document not found</h1>
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-xl bg-ink px-5 text-[15px] font-medium text-white transition-colors duration-200 ease-(--ease-smooth) hover:bg-ink-hover"
        >
          Back to documents
        </Link>
      </div>
    </main>
  );
}
