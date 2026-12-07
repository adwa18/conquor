import Link from "next/link";
import { notFound } from "next/navigation";

const DOCS: Record<string, { title: string; body: string[] }> = {
  terms: {
    title: "Terms of Service",
    body: [
      "Eligibility: you must be 21 or older. One account per person.",
      "Stakes: tables use 50, 100, 200 or 500 ETB stakes. To join, your wallet must hold at least 2× the stake. When a match starts, 2× the stake is locked: 1× enters the pot and 1× is an Advance Reserve Deposit.",
      "Settlement: the house keeps 10% of the pot. A 1× win pays the winner the remaining 90% and refunds every Advance Reserve Deposit. A 2× win (joker finish, called-joker finish, Dobe, or a third consecutive win in the same room) pays double, funded by the losers' deposits; those deposits are not refunded.",
      "Leaving mid-match: a player who forfeits or fails to reconnect within 15 seconds is treated as a loser. If a forfeit leaves one player, that player wins immediately, at 2× only if it is their third consecutive win.",
      "Deposits and withdrawals are reviewed manually and are credited or paid only after approval. Withdrawal limits apply. Accounts under fraud review may have withdrawals held.",
      "The server is the sole authority on game results. We may suspend accounts for cheating, collusion or multiple accounts.",
    ],
  },
  privacy: {
    title: "Privacy Policy",
    body: [
      "We collect your Telegram profile details, wallet and transaction records, match history and security logs (IP address, device information).",
      "We confirm your age and Terms acceptance with a timestamp; we do not store your date of birth.",
      "Data is used to run the game, process payments, prevent fraud and meet legal duties. We do not sell personal data.",
      "Contact support to request access to, or correction of, your data.",
    ],
  },
  "responsible-gaming": {
    title: "Responsible Gaming",
    body: [
      "Play only with money you can afford to lose. Conquor is not a way to make income.",
      "Set a budget before you play and stop when you reach it. Do not chase losses.",
      "If gaming stops being fun, contact support to close your account.",
      "Players under 21 are not permitted.",
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((doc) => ({ doc }));
}

export default function LegalPage({ params }: { params: { doc: string } }) {
  const d = DOCS[params.doc];
  if (!d) notFound();
  return (
    <main className="mx-auto max-w-prose space-y-3 p-6 leading-relaxed" style={{ fontFamily: "ui-serif, Georgia, serif" }}>
      <header className="flex items-baseline justify-between border-b border-white/20 pb-2">
        <h1 className="text-2xl font-bold">{d.title}</h1>
        <Link href="/" className="text-sm underline">Back to tables</Link>
      </header>
      <p className="rounded bg-amber-400/20 p-2 text-xs">Draft text: have it reviewed by a licensed lawyer before launch.</p>
      {d.body.map((t, i) => <p key={i}>{t}</p>)}
    </main>
  );
}
