"use client";

import { Receipt } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/upload", label: "Upload Receipt" },
  { href: "/import", label: "Import" },
  { href: "/expenses", label: "Expenses" },
  { href: "/assets", label: "Assets" },
  { href: "/revenue", label: "Revenue" },
  { href: "/cards", label: "Cards" },
  { href: "/export", label: "Export" },
];

export function Header() {
  const pathname = usePathname();
  const activeItem = navItems.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <header className="sticky top-0 z-30 bg-slate-950/85 backdrop-blur-xl border-b border-slate-800/60 safe-top">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6">
        <div className="flex items-center justify-between h-13 py-2.5 md:py-0 md:h-16">
          {/* Logo */}
          <Link href="/dashboard" className="flex items-center gap-2 active:opacity-80 transition-opacity">
            <div className="w-8 h-8 md:w-9 md:h-9 bg-gradient-to-br from-amber-400 to-amber-600 rounded-xl flex items-center justify-center shadow-lg shadow-amber-500/20">
              <Receipt className="w-4 h-4 md:w-5 md:h-5 text-slate-950" />
            </div>
            <span className="text-lg md:text-xl font-bold bg-gradient-to-r from-amber-400 to-orange-500 bg-clip-text text-transparent">
              QuickYel
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isCurrent =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                    isCurrent
                      ? "bg-amber-500/10 text-amber-500"
                      : "text-slate-400 hover:text-white hover:bg-slate-800"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Mobile: Active section pill */}
          <div className="md:hidden flex items-center">
            {activeItem && (
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300">
                {activeItem.label}
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
