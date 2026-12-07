import Link from "next/link";

export default function PageShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-lg space-y-4 p-5" style={{ fontFamily: "ui-serif, Georgia, serif" }}>
      <header className="flex items-baseline justify-between border-b border-white/20 pb-2">
        <h1 className="text-xl font-bold">{title}</h1>
        <Link href="/" className="text-sm underline">Back to tables</Link>
      </header>
      {children}
    </main>
  );
}
