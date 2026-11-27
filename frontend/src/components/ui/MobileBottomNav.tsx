"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Receipt,
  Camera,
  DollarSign,
  MoreHorizontal,
  FileText,
  Download,
  CreditCard,
  Upload,
  X,
  Package,
} from "lucide-react";
import { useState } from "react";
import { AnimatePresence } from "framer-motion";

const mainTabs = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/upload", label: "Upload", icon: Camera, isFab: true },
  { href: "/revenue", label: "Revenue", icon: DollarSign },
  { href: "more", label: "More", icon: MoreHorizontal, isMore: true },
];

const moreItems = [
  { href: "/import", label: "Import Data", desc: "Bank CSV & Factoring", icon: Download },
  { href: "/assets", label: "Assets & CCA", desc: "Trucks & Depreciation", icon: Package },
  { href: "/export", label: "Export Reports", desc: "Accountant CSV / XLSX", icon: FileText },
  { href: "/cards", label: "Payment Cards", desc: "Manage CAD & USD cards", icon: CreditCard },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const [showMore, setShowMore] = useState(false);

  const isActive = (href: string) => {
    if (href === "more") {
      return moreItems.some(
        (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      {/* More Menu Bottom Sheet Overlay */}
      <AnimatePresence>
        {showMore && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm md:hidden"
              onClick={() => setShowMore(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className="fixed left-3 right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 md:hidden"
            >
              <div className="bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 rounded-3xl shadow-2xl shadow-black/70 overflow-hidden p-3">
                <div className="flex items-center justify-between px-2 pb-2 mb-1 border-b border-slate-800">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    More Tools
                  </span>
                  <button
                    onClick={() => setShowMore(false)}
                    className="p-1.5 rounded-full text-slate-400 active:bg-slate-800"
                    aria-label="Close menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {moreItems.map((item) => {
                    const Icon = item.icon;
                    const active =
                      pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setShowMore(false)}
                        className={`flex flex-col gap-1.5 p-3.5 rounded-2xl border transition-all active:scale-[0.98] ${
                          active
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-400"
                            : "bg-slate-800/60 border-slate-800 text-slate-200 active:bg-slate-800"
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                            active
                              ? "bg-amber-500/20 text-amber-400"
                              : "bg-slate-700/60 text-slate-300"
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold leading-tight">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-slate-400 leading-tight mt-0.5">
                            {item.desc}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden">
        <div className="bg-slate-950/95 backdrop-blur-xl border-t border-slate-800/80 shadow-[0_-8px_30px_rgba(0,0,0,0.45)]">
          <div className="flex items-end justify-around px-1 pt-1 safe-bottom">
            {mainTabs.map((tab) => {
              const Icon = tab.icon;
              const active = isActive(tab.href);

              // FAB (Upload) button — center elevated button
              if (tab.isFab) {
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    onClick={() => setShowMore(false)}
                    className="relative -mt-5 flex flex-col items-center pb-1.5 px-2 group"
                  >
                    <motion.div
                      whileTap={{ scale: 0.92 }}
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg transition-all ring-4 ring-slate-950 ${
                        active
                          ? "bg-gradient-to-br from-amber-400 to-amber-600 shadow-amber-500/40"
                          : "bg-gradient-to-br from-amber-500 to-amber-600 shadow-amber-500/25"
                      }`}
                    >
                      <Camera className="w-6 h-6 text-slate-950" />
                    </motion.div>
                    <span
                      className={`text-[10px] mt-1 font-semibold ${
                        active ? "text-amber-400" : "text-slate-400"
                      }`}
                    >
                      Scan
                    </span>
                  </Link>
                );
              }

              // "More" button — opens bottom sheet
              if (tab.isMore) {
                return (
                  <button
                    key="more"
                    type="button"
                    onClick={() => setShowMore(!showMore)}
                    className="relative flex flex-col items-center py-2 px-3 min-w-[64px] active:opacity-80"
                  >
                    <div
                      className={`p-1.5 rounded-xl transition-all ${
                        active || showMore
                          ? "text-amber-400 bg-amber-500/10"
                          : "text-slate-400"
                      }`}
                    >
                      {showMore ? (
                        <X className="w-5 h-5" />
                      ) : (
                        <Icon className="w-5 h-5" />
                      )}
                    </div>
                    <span
                      className={`text-[10px] mt-0.5 font-medium ${
                        active || showMore ? "text-amber-400" : "text-slate-400"
                      }`}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              }

              // Regular tab
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  onClick={() => setShowMore(false)}
                  className="relative flex flex-col items-center py-2 px-3 min-w-[64px] active:opacity-80"
                >
                  <div
                    className={`p-1.5 rounded-xl transition-all ${
                      active ? "text-amber-400 bg-amber-500/10" : "text-slate-400"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[10px] mt-0.5 font-medium ${
                      active ? "text-amber-400" : "text-slate-400"
                    }`}
                  >
                    {tab.label}
                  </span>
                  {active && (
                    <motion.div
                      layoutId="bottomNavIndicator"
                      className="absolute top-0 w-7 h-0.5 rounded-full bg-amber-400"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
    </>
  );
}
