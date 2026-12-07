export type Lang = "en" | "am";

const dict = {
  en: {
    play: "Play", wallet: "Wallet", leaderboard: "Leaderboard", verify: "Verify Shuffle",
    deposit: "Deposit", withdraw: "Withdraw", rank: "Rank", player: "Player", rating: "Rating",
    serverSeed: "Server seed", serverSeedHash: "Server seed hash", check: "Check",
    fair: "Match is provably fair: hash matches.", unfair: "Hash does NOT match.",
    profile: "Profile", history: "History", referrals: "Referrals", alerts: "Alerts",
    support: "Support", admin: "Admin Desk", rules: "Rules", terms: "Terms",
    backToTables: "Back to tables",
  },
  am: {
    play: "ተጫወት", wallet: "የኪስ ቦርሳ", leaderboard: "የደረጃ ሰንጠረዥ", verify: "የካርድ ድብልቅን አረጋግጥ",
    deposit: "ገንዘብ አስገባ", withdraw: "ገንዘብ አውጣ", rank: "ደረጃ", player: "ተጫዋች", rating: "ነጥብ",
    serverSeed: "የሰርቨር ዘር", serverSeedHash: "የሰርቨር ዘር ሃሽ", check: "አረጋግጥ",
    fair: "ጨዋታው ፍትሃዊ ነው፤ ሃሽ ይዛመዳል።", unfair: "ሃሽ አይዛመድም።",
    profile: "መገለጫ", history: "ታሪክ", referrals: "ግብዣ", alerts: "ማሳወቂያዎች",
    support: "ድጋፍ", admin: "አስተዳደር", rules: "ህጎች", terms: "ውል",
    backToTables: "ወደ ጠረጴዛዎች ተመለስ",
  },
} as const;

export type Key = keyof (typeof dict)["en"];

export function getLang(): Lang {
  if (typeof window === "undefined") return "en";
  return (localStorage.getItem("lang") as Lang) || (navigator.language.startsWith("am") ? "am" : "en");
}
export function setLang(l: Lang) { try { localStorage.setItem("lang", l); } catch {} }
export function t(key: Key, lang: Lang = getLang()): string { return dict[lang][key]; }
