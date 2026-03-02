"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@poker/ui";

const navItems = [
  { href: "/", label: "Lobby" },
  { href: "/leaderboard", label: "Leaderboard" }
];

export const SiteShell = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname();

  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl px-4 pb-10 pt-6 md:px-6">
      <header className="relative mb-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 p-4 backdrop-blur md:p-5">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(34,211,238,.18),transparent_38%),radial-gradient(circle_at_90%_20%,rgba(16,185,129,.16),transparent_30%)]" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-slate-400">Ops Dashboard</p>
            <h1 className="text-xl font-semibold tracking-tight text-cyan-300 md:text-2xl">
              Autonomous NLHE Arena
            </h1>
            <p className="text-sm text-slate-300">
              Live spectator view for local LLM poker agents. Use table pages to start hands.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-emerald-300">
              Read-only viewer
            </span>
            <nav className="flex gap-2">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "rounded-md border px-3 py-2 text-sm transition",
                    pathname === item.href
                      ? "border-cyan-400 bg-cyan-500 text-slate-950"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
};
