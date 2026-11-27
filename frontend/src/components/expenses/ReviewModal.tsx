"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Check,
  Loader2,
  Calendar,
  DollarSign,
  Tag,
  Building,
  CreditCard,
  MapPin,
  RefreshCw,
  Link2,
  Landmark,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { expensesApi, cardsApi, isExpenseReclassifiedToAsset } from "@/lib/firebase-api";
import { expenseIsUsdPayment } from "@/lib/bc-expense-tax";
import { ReclassifiedAssetBadge } from "@/components/expenses/ReclassifiedAssetBadge";
import { ReceiptImageViewer } from "@/components/expenses/ReceiptImageViewer";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { categoryLabels } from "@/lib/store";

interface ReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  expense: any;
  onSave: () => void;
}

export function ReviewModal({
  isOpen,
  onClose,
  expense,
  onSave,
}: ReviewModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");
  const [isLinking, setIsLinking] = useState(false);
  const [confirmLinkId, setConfirmLinkId] = useState<string | null>(null);

  // Fetch registered cards for card selection
  const { data: cards } = useQuery({
    queryKey: ["cards"],
    queryFn: () => cardsApi.list(),
    enabled: isOpen,
  });

  // Determine if this is a linkable receipt expense
  const isReceiptExpense = !!expense.receipt_image_url && !expense.bank_linked && expense.entry_type !== "bank_import";

  // Fetch unmatched bank import transactions (for manual linking)
  const { data: bankTransactions } = useQuery({
    queryKey: ["bank-transactions-unmatched"],
    queryFn: async () => {
      const result = await expensesApi.list({ per_page: 1000 });
      return result.expenses.filter((e: any) =>
        e.entry_type === "bank_import" && !e.receipt_linked && !e.receipt_image_url
      );
    },
    enabled: isOpen && isReceiptExpense,
  });

  // Filter bank transactions by search query
  const filteredBankTxns = useMemo(() => {
    if (!bankTransactions) return [];
    if (!linkSearch.trim()) return bankTransactions;
    const q = linkSearch.toLowerCase().trim();
    return bankTransactions.filter((t: any) => {
      if ((t.vendor_name || "").toLowerCase().includes(q)) return true;
      if ((t.bank_description || "").toLowerCase().includes(q)) return true;
      if ((t.notes || "").toLowerCase().includes(q)) return true;
      // Amount search
      const amtStr = String(t.cad_amount || 0);
      if (amtStr.includes(q)) return true;
      // Date search
      if (t.transaction_date) {
        const fmtDate = formatDate(t.transaction_date);
        if (fmtDate.toLowerCase().includes(q)) return true;
      }
      return false;
    });
  }, [bankTransactions, linkSearch]);

  // Handle manual link
  const handleLink = async (bankExpenseId: string) => {
    setIsLinking(true);
    try {
      await expensesApi.linkToBank(expense.id, bankExpenseId);
      toast.success("Receipt linked to bank transaction!");
      setShowLinkPanel(false);
      setConfirmLinkId(null);
      onSave(); // Refresh parent
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to link");
    } finally {
      setIsLinking(false);
    }
  };

  // Convert transaction_date to YYYY-MM-DD for the date input (timezone-safe)
  const toDateInputValue = (d: any): string => {
    if (!d) return "";
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.substring(0, 10);
    const date = d instanceof Date ? d : d?.toDate?.() || new Date(d);
    if (isNaN(date.getTime())) return "";
    // Use UTC to avoid timezone shift (e.g. 2026-02-12T00:00:00Z → Feb 11 in EST)
    return date.toISOString().substring(0, 10);
  };

  const { register, handleSubmit, watch, setValue, reset } = useForm({
    defaultValues: {
      vendor_name: expense.vendor_name || "",
      transaction_date: toDateInputValue(expense.transaction_date),
      category: expense.category || "uncategorized",
      original_amount: expense.original_amount || 0,
      gst_amount: expense.gst_amount || 0,
      hst_amount: expense.hst_amount || 0,
      pst_amount: expense.pst_amount || 0,
      card_last_4: expense.card_last_4 || (expense.payment_source === "bank_checking" ? "checking" : ""),
      notes: expense.notes || "",
    },
  });

  // Reset form when expense changes (e.g. open different expense)
  useEffect(() => {
    if (expense && isOpen) {
      reset({
        vendor_name: expense.vendor_name || "",
        transaction_date: toDateInputValue(expense.transaction_date),
        category: expense.category || "uncategorized",
        original_amount: expense.original_amount || 0,
        gst_amount: expense.gst_amount || 0,
        hst_amount: expense.hst_amount || 0,
        pst_amount: expense.pst_amount || 0,
        card_last_4: expense.card_last_4 || (expense.payment_source === "bank_checking" ? "checking" : ""),
        notes: expense.notes || "",
      });
    }
  }, [expense?.id, isOpen, reset]);

  const onSubmit = async (data: any) => {
    setIsSubmitting(true);
    try {
      // Find the selected card to determine payment_source
      const selectedCard = cards?.find((c: any) => c.last_four === data.card_last_4);

      // Store date as noon UTC to avoid timezone shift (e.g. Feb 15 local → Feb 14 in EST)
      const dateStr = data.transaction_date ? String(data.transaction_date).substring(0, 10) : null;
      const isoDate = dateStr ? `${dateStr}T12:00:00.000Z` : null;

      const usdPay = expenseIsUsdPayment(expense);
      const taxTotal = usdPay
        ? 0
        : (Number(data.gst_amount) || 0) +
          (Number(data.hst_amount) || 0) +
          (Number(data.pst_amount) || 0);
      await expensesApi.update(expense.id, {
        ...data,
        transaction_date: isoDate,
        card_last_4: data.card_last_4 === "checking" ? null : (data.card_last_4 || null),
        payment_source: data.card_last_4 === "checking"
          ? "bank_checking"
          : selectedCard
            ? (selectedCard.is_company_card ? "company_card" : "personal_card")
            : expense.payment_source || "unknown",
        gst_amount: usdPay ? 0 : Number(data.gst_amount) || 0,
        hst_amount: usdPay ? 0 : Number(data.hst_amount) || 0,
        pst_amount: usdPay ? 0 : Number(data.pst_amount) || 0,
        tax_amount: taxTotal,
        gst_itc_estimated: false,
        is_verified: true,
      });
      onSave();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || "Failed to save expense");
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyWithoutChanges = async () => {
    setIsSubmitting(true);
    try {
      const selectedCardValue = watch("card_last_4");
      // If user selected a card, save it even when verifying without other changes
      if (selectedCardValue && selectedCardValue !== (expense.card_last_4 || "")) {
        const selectedCard = cards?.find((c: any) => c.last_four === selectedCardValue);
        await expensesApi.update(expense.id, {
          card_last_4: selectedCardValue,
          payment_source: selectedCard
            ? (selectedCard.is_company_card ? "company_card" : "personal_card")
            : expense.payment_source || "unknown",
          is_verified: true,
        });
      } else {
        await expensesApi.verify(expense.id);
      }
      onSave();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || "Failed to verify expense");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
        />

        {/* Modal — Bottom sheet on mobile, centered dialog on desktop */}
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 32 }}
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="relative w-full max-w-2xl max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto bg-slate-900 rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-800 shadow-2xl"
        >
          {/* Mobile sheet handle */}
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-slate-900">
            <div className="w-10 h-1 rounded-full bg-slate-700" />
          </div>

          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3.5 sm:p-6 bg-slate-900/95 backdrop-blur-md border-b border-slate-800">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-display font-bold text-white">
                  Review Expense
                </h2>
                <ReclassifiedAssetBadge expense={expense} size="md" />
              </div>
              <p className="text-xs sm:text-sm text-slate-400">
                Verify the extracted data before saving
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-2.5 -mr-1 text-slate-400 hover:text-white hover:bg-slate-800 active:bg-slate-800 rounded-xl transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Content */}
          <div className="p-4 sm:p-6">
            {isExpenseReclassifiedToAsset(expense) && (
              <div className="mb-4 p-3 rounded-xl bg-violet-500/10 border border-violet-500/25">
                <p className="text-violet-200 text-sm font-medium">
                  Capital asset (CCA)
                </p>
                <p className="text-violet-300/80 text-xs mt-1">
                  This cash-out is excluded from operating expenses and tracked under{" "}
                  <a href="/assets" className="text-violet-200 underline hover:text-white">
                    Assets & CCA
                  </a>
                  . Keep this row for bank/receipt audit only.
                </p>
              </div>
            )}
            {/* Bank Link Banner */}
            {expense.receipt_linked && (
              <div className="mb-4 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
                <div className="flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-blue-400 flex-shrink-0" />
                  <div>
                    <p className="text-blue-300 text-sm font-medium">Linked to bank statement</p>
                    <p className="text-blue-400/70 text-xs">
                      This receipt has been matched with a bank import transaction. Your tax details and receipt image are now attached.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Bank Linked Info (receipt expense matched to bank) */}
            {expense.bank_linked && (
              <div className="mb-4 p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20">
                <div className="flex items-center gap-2 mb-1">
                  <Landmark className="w-5 h-5 text-cyan-400 flex-shrink-0" />
                  <p className="text-cyan-300 text-sm font-medium">Matched with bank transaction</p>
                </div>
                <div className="ml-7 space-y-0.5">
                  {expense.bank_description && (
                    <p className="text-cyan-400/70 text-xs">Bank desc: {expense.bank_description}</p>
                  )}
                  {expense.bank_statement_date && (
                    <p className="text-cyan-400/70 text-xs">Statement date: {expense.bank_statement_date}</p>
                  )}
                  {expense.bank_match_score && (
                    <p className="text-cyan-400/70 text-xs">
                      Match: {expense.bank_match_reason || 'auto-matched'} (score: {expense.bank_match_score})
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Manual Link to Bank Transaction */}
            {isReceiptExpense && (
              <div className="mb-4">
                <button
                  type="button"
                  onClick={() => { setShowLinkPanel(!showLinkPanel); setConfirmLinkId(null); }}
                  className="w-full flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/15 transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    <Link2 className="w-5 h-5 text-emerald-400" />
                    <div>
                      <p className="text-emerald-300 text-sm font-medium">Link to Bank Transaction</p>
                      <p className="text-emerald-400/60 text-xs">Manually match this receipt with an unmatched bank import</p>
                    </div>
                  </div>
                  {showLinkPanel ? (
                    <ChevronUp className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-emerald-400" />
                  )}
                </button>

                {showLinkPanel && (
                  <div className="mt-2 p-3 rounded-xl bg-slate-800/80 border border-slate-700/50 space-y-3">
                    {/* Search */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input
                        type="text"
                        value={linkSearch}
                        onChange={(e) => setLinkSearch(e.target.value)}
                        placeholder="Search by description, amount, date..."
                        className="input-field pl-9 text-sm"
                      />
                    </div>

                    {/* Transaction list */}
                    <div className="max-h-60 overflow-y-auto space-y-1.5 scrollbar-thin">
                      {!bankTransactions ? (
                        <div className="flex items-center justify-center py-6 text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin mr-2" />
                          Loading bank transactions...
                        </div>
                      ) : filteredBankTxns.length === 0 ? (
                        <div className="text-center py-6 text-slate-500 text-sm">
                          {linkSearch ? "No matching bank transactions found" : "No unmatched bank transactions available"}
                        </div>
                      ) : (
                        filteredBankTxns.map((txn: any) => (
                          <div
                            key={txn.id}
                            className={cn(
                              "p-2.5 rounded-lg border transition-colors cursor-pointer",
                              confirmLinkId === txn.id
                                ? "bg-emerald-500/10 border-emerald-500/30"
                                : "bg-slate-800/50 border-slate-700/30 hover:border-slate-600"
                            )}
                            onClick={() => setConfirmLinkId(confirmLinkId === txn.id ? null : txn.id)}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-white truncate">
                                  {txn.vendor_name || txn.bank_description || "Unknown"}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                                  <span className="text-xs text-slate-400">
                                    {txn.transaction_date ? formatDate(txn.transaction_date) : "No date"}
                                  </span>
                                  {txn.card_last_4 && (
                                    <span className="text-xs text-slate-500">
                                      •••• {txn.card_last_4}
                                    </span>
                                  )}
                                  {txn.bank_description && txn.vendor_name && (
                                    <span className="text-xs text-slate-500 truncate max-w-[200px]">
                                      {txn.bank_description}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="text-sm font-bold text-white flex-shrink-0">
                                {formatCurrency(txn.cad_amount || 0)}
                              </span>
                            </div>

                            {/* Confirm link button */}
                            {confirmLinkId === txn.id && (
                              <div className="mt-2 pt-2 border-t border-slate-700/50 flex items-center justify-between">
                                <p className="text-xs text-emerald-400">Link this receipt to this transaction?</p>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleLink(txn.id); }}
                                  disabled={isLinking}
                                  className="flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-500 text-white text-xs font-medium hover:bg-emerald-600 transition-colors disabled:opacity-50"
                                >
                                  {isLinking ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Link2 className="w-3 h-3" />
                                  )}
                                  Confirm Link
                                </button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <p className="text-[10px] text-slate-600">
                      {filteredBankTxns.length} unmatched bank transaction{filteredBankTxns.length !== 1 ? "s" : ""}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              {/* Receipt Preview */}
              <div>
                <h3 className="text-sm font-medium text-slate-400 mb-3">
                  Receipt Image
                </h3>
                {expense.receipt_image_url ? (
                  <ReceiptImageViewer
                    src={expense.receipt_image_url}
                    alt="Receipt"
                    aspectRatio="3/4"
                    compact={true}
                    magnifierSize={140}
                    showExternalLink={false}
                  />
                ) : (
                  <div className="aspect-[3/4] rounded-xl bg-slate-800 flex items-center justify-center text-slate-500">
                    No image available
                  </div>
                )}

                {/* Jurisdiction & Currency Info */}
                <div className="mt-4 p-4 rounded-xl bg-slate-800/50 space-y-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-slate-400" />
                    <span className="text-sm text-slate-300">
                      {expense.jurisdiction === "usa"
                        ? "🇺🇸 United States"
                        : expense.jurisdiction === "canada"
                          ? "🇨🇦 Canada"
                          : "Unknown Location"}
                    </span>
                  </div>
                  {expense.original_currency === "USD" && (
                    <div className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-slate-400" />
                      <span className="text-sm text-slate-300">
                        Rate: 1 USD = {expense.exchange_rate?.toFixed(4)} CAD
                      </span>
                    </div>
                  )}
                  {expense.card_last_4 && (
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-slate-400" />
                      <span className="text-sm text-slate-300">
                        Card ending in {expense.card_last_4}
                        {expense.payment_source === "personal_card" && (
                          <span className="ml-2 text-xs text-orange-400">
                            (Due to Shareholder)
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Edit Form */}
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                {/* Vendor Name */}
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-2">
                    <Building className="w-4 h-4" />
                    Vendor Name
                  </label>
                  <input
                    type="text"
                    {...register("vendor_name")}
                    className="input-field"
                    placeholder="Enter vendor name"
                  />
                </div>

                {/* Date */}
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-2">
                    <Calendar className="w-4 h-4" />
                    Transaction Date
                  </label>
                  <input
                    type="date"
                    {...register("transaction_date")}
                    className="input-field"
                  />
                </div>

                {/* Category */}
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-2">
                    <Tag className="w-4 h-4" />
                    Category
                  </label>
                  <select {...register("category")} className="input-field">
                    {Object.entries(categoryLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {watch("category") === "meals_entertainment" && (
                    <p className="text-xs text-orange-400 mt-1">
                      ⚠️ Only 50% of this expense is tax deductible
                    </p>
                  )}
                </div>

                {/* Amount */}
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-2">
                    <DollarSign className="w-4 h-4" />
                    Amount ({expense.original_currency})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    {...register("original_amount", { valueAsNumber: true })}
                    className="input-field"
                  />
                  {expense.original_currency === "USD" && (
                    <p className="text-sm text-slate-500 mt-1">
                      = {formatCurrency(watch("original_amount") * expense.exchange_rate)}
                    </p>
                  )}
                </div>

                {/* Payment Method */}
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-2">
                    <CreditCard className="w-4 h-4" />
                    Payment Method
                  </label>
                  <select {...register("card_last_4")} className="input-field">
                    <option value="">Not specified</option>
                    <optgroup label="Bank Account">
                      <option value="checking">🏦 Checking Account</option>
                    </optgroup>
                    {cards && (() => {
                      const cadCards = cards.filter((c: any) => c.currency === "CAD");
                      const usdCards = cards.filter((c: any) => c.currency === "USD");
                      const otherCards = cards.filter((c: any) => !c.currency);
                      return (
                        <>
                          {cadCards.length > 0 && (
                            <optgroup label="CAD Cards">
                              {cadCards.map((card: any) => (
                                <option key={card.id} value={card.last_four}>
                                  {card.card_name} (•••• {card.last_four}) - {card.is_company_card ? "Company" : "Personal"}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {usdCards.length > 0 && (
                            <optgroup label="USD Cards">
                              {usdCards.map((card: any) => (
                                <option key={card.id} value={card.last_four}>
                                  {card.card_name} (•••• {card.last_four}) - {card.is_company_card ? "Company" : "Personal"}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {otherCards.length > 0 && (
                            <optgroup label="Other Cards">
                              {otherCards.map((card: any) => (
                                <option key={card.id} value={card.last_four}>
                                  {card.card_name} (•••• {card.last_four}) - {card.is_company_card ? "Company" : "Personal"}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </>
                      );
                    })()}
                  </select>
                </div>

                {/* Tax Amounts — Canada CAD only; USD payments have no Canadian tax */}
                {expense.jurisdiction === "canada" && !expenseIsUsdPayment(expense) && (
                  <div className="space-y-4">
                    <div className="p-3 rounded-lg bg-slate-800/50 border border-slate-700">
                      <p className="text-xs text-slate-400 mb-3">
                        💡 Enter tax types separately. HST = combined GST+PST for provinces (ON, NB, NS, NL, PE)
                      </p>

                      {/* GST */}
                      <div className="mb-3">
                        <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-1">
                          GST (5%) — recoverable (ITC)
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          {...register("gst_amount", { valueAsNumber: true })}
                          className="input-field"
                          placeholder="0.00"
                        />
                        <p className="text-xs text-emerald-500 mt-0.5">Recoverable via ITC</p>
                      </div>

                      {/* HST */}
                      <div className="mb-3">
                        <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-1">
                          HST (13-15%) - Harmonized Tax
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          {...register("hst_amount", { valueAsNumber: true })}
                          className="input-field"
                          placeholder="0.00"
                        />
                        <p className="text-xs text-emerald-500 mt-0.5">Recoverable via ITC (ON, NB, NS, NL, PE)</p>
                      </div>

                      {/* PST */}
                      <div>
                        <label className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-1">
                          PST/QST (6-10%) - Provincial Tax
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          {...register("pst_amount", { valueAsNumber: true })}
                          className="input-field"
                          placeholder="0.00"
                        />
                        <p className="text-xs text-orange-400 mt-0.5">Not recoverable (BC, MB, SK, QC)</p>
                      </div>
                    </div>

                    {/* Total Tax Display */}
                    <div className="flex justify-between items-center p-2 rounded bg-slate-800/30">
                      <span className="text-sm text-slate-400">Total Tax:</span>
                      <span className="text-sm font-semibold text-white">
                        {formatCurrency(
                          (watch("gst_amount") || 0) + (watch("hst_amount") || 0) + (watch("pst_amount") || 0),
                          "CAD",
                        )}
                      </span>
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label className="text-sm font-medium text-slate-300 mb-2 block">
                    Notes (Optional)
                  </label>
                  <textarea
                    {...register("notes")}
                    rows={2}
                    className="input-field resize-none"
                    placeholder="Add any notes..."
                  />
                </div>

                {/* Sticky Actions on Mobile */}
                <div className="sticky bottom-0 -mx-4 sm:mx-0 px-4 sm:px-0 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-0 bg-slate-900/95 backdrop-blur-md sm:bg-transparent border-t border-slate-800 sm:border-0 flex gap-3 mt-4">
                  <button
                    type="button"
                    onClick={verifyWithoutChanges}
                    disabled={isSubmitting}
                    className="btn-secondary flex-1 px-3 sm:px-6 text-sm sm:text-base"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    Looks Good
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="btn-primary flex-1 px-3 sm:px-6 text-sm sm:text-base"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

