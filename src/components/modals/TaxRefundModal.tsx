'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { ExpenseItem } from '@/types/trip';
import {
  computeTwdAmount,
  parseExpenseMeta,
  buildExpenseNote,
  getExpenseSortDate,
  computeSplitShares,
  formatSharesOriginal,
  formatCurrencyAmount,
} from '@/components/tabs/ExpensesTab';
import { X, Search, Tag, Check, Pencil, RotateCcw } from 'lucide-react';

interface TaxRefundModalProps {
  isOpen: boolean;
  expenses: ExpenseItem[];
  members?: string[];
  foreignCurrency?: string;
  fxRate?: number;
  onClose: () => void;
  onSave: (formData: any) => Promise<void>;
}

export const TaxRefundModal: React.FC<TaxRefundModalProps> = ({
  isOpen,
  expenses,
  members = ['Jo', 'Will'],
  foreignCurrency = '',
  fxRate = 1,
  onClose,
  onSave,
}) => {
  const hasForeignCurrency = Boolean(foreignCurrency && foreignCurrency.toUpperCase() !== 'TWD');
  const activeForeignCode = hasForeignCurrency ? foreignCurrency.toUpperCase() : 'TWD';

  const [filterTab, setFilterTab] = useState<'pending' | 'all'>('pending');
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [refundInput, setRefundInput] = useState('');
  const [isEditingSplit, setIsEditingSplit] = useState(false);
  const [hasCustomSplit, setHasCustomSplit] = useState(false);
  const [customSplitInputs, setCustomSplitInputs] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 可退稅候選交易（排除系統結清，依日期新到舊）
  const eligibleExpenses = useMemo(() => {
    return expenses
      .filter((exp) => !(exp.item && exp.item.includes('系統結清')))
      .sort((a, b) => {
        const dA = getExpenseSortDate(a);
        const dB = getExpenseSortDate(b);
        if (dA !== dB) return dB.localeCompare(dA);
        return (b.rowIndex || 0) - (a.rowIndex || 0);
      });
  }, [expenses]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligibleExpenses.filter((exp) => {
      const meta = parseExpenseMeta(exp.note);
      const hasRefund = Boolean(meta.taxRefund && meta.taxRefund > 0);
      if (filterTab === 'pending' && hasRefund) return false;
      if (!q) return true;
      return (
        (exp.item || '').toLowerCase().includes(q) ||
        (meta.cleanNote || '').toLowerCase().includes(q) ||
        (exp.category || '').includes(q)
      );
    });
  }, [eligibleExpenses, filterTab, search]);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setSelectedKey(null);
      setRefundInput('');
      setIsEditingSplit(false);
      setHasCustomSplit(false);
      setCustomSplitInputs({});
      setFilterTab('pending');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const getExpKey = (exp: ExpenseItem) => exp.id || `row-${exp.rowIndex}`;
  const selectedExp = eligibleExpenses.find((exp) => getExpKey(exp) === selectedKey) || null;

  const handleSelectExpense = (exp: ExpenseItem) => {
    const key = getExpKey(exp);
    setSelectedKey(key);
    const meta = parseExpenseMeta(exp.note);
    setRefundInput(meta.taxRefund && meta.taxRefund > 0 ? String(meta.taxRefund) : '');
    setIsEditingSplit(false);
    if (meta.taxRefundSplit && Object.keys(meta.taxRefundSplit).length > 0) {
      const inputs: Record<string, string> = {};
      Object.entries(meta.taxRefundSplit).forEach(([name, val]) => {
        inputs[name] = String(val);
      });
      setCustomSplitInputs(inputs);
      setHasCustomSplit(true);
    } else {
      setCustomSplitInputs({});
      setHasCustomSplit(false);
    }
  };

  // 計算選定交易之退稅預覽（若有代購，退稅按原額比例分攤至自用與代購）
  let maxRefundable = 0;
  let expAmt = 0;
  let expCurr = activeForeignCode;
  let previewRefundNum = parseFloat(refundInput) || 0;
  let previewRefundTwd = 0;
  let previewNetAmt = 0;
  let previewNetTwd = 0;
  let previewProxyRefundTwd = 0;
  let hasProxyInExp = false;

  if (selectedExp) {
    expAmt = typeof selectedExp.amount === 'number' ? selectedExp.amount : parseFloat(selectedExp.amount) || 0;
    expCurr = (selectedExp.currency || activeForeignCode).toUpperCase();
    const meta = parseExpenseMeta(selectedExp.note);
    const proxyAmt = meta.proxyAmount || 0;
    const proxyTwd = meta.proxyTwd || 0;
    hasProxyInExp = proxyAmt > 0;
    maxRefundable = Math.max(0, Math.round(expAmt * 100) / 100);

    const effectiveFx =
      meta.customFx && meta.customFx > 0
        ? meta.customFx
        : meta.customTwd && expAmt > 0
        ? meta.customTwd / expAmt
        : 0;

    if (previewRefundNum > 0) {
      previewRefundTwd =
        effectiveFx > 0
          ? Math.round(previewRefundNum * effectiveFx)
          : Math.round(computeTwdAmount(previewRefundNum, expCurr, fxRate, activeForeignCode));
    }

    const rawBillTwd = meta.customTwd || Math.round(computeTwdAmount(expAmt, expCurr, fxRate, activeForeignCode));
    const proxyRatio = expAmt > 0 && proxyAmt > 0 ? Math.min(1, proxyAmt / expAmt) : 0;
    const proxyRefundForeign = previewRefundNum * proxyRatio;
    previewProxyRefundTwd = Math.round(previewRefundTwd * proxyRatio);
    const selfRefundForeign = previewRefundNum - proxyRefundForeign;
    const selfRefundTwd = previewRefundTwd - previewProxyRefundTwd;

    previewNetAmt = Math.max(0, Math.round((expAmt - proxyAmt - selfRefundForeign) * 100) / 100);
    previewNetTwd = Math.max(0, rawBillTwd - proxyTwd - selfRefundTwd);
  }

  const isZeroDecimalCurr = ['TWD', 'JPY', 'KRW', 'VND', 'IDR'].includes(expCurr);
  const roundAmt = (v: number) => (isZeroDecimalCurr ? Math.round(v) : Math.round(v * 100) / 100);

  const proportionalShares =
    selectedExp && previewRefundNum > 0
      ? computeSplitShares(selectedExp.split || '均分', members, previewNetAmt, previewNetTwd)
      : [];

  const activeSplitMembers = proportionalShares.map((s) => s.name);

  const customSplitMap: Record<string, number> | undefined =
    hasCustomSplit && activeSplitMembers.length > 1
      ? activeSplitMembers.reduce<Record<string, number>>((acc, name) => {
          acc[name] = Math.max(0, parseFloat(customSplitInputs[name]) || 0);
          return acc;
        }, {})
      : undefined;

  const previewSplitShares =
    selectedExp && previewRefundNum > 0
      ? computeSplitShares(selectedExp.split || '均分', members, previewNetAmt, previewNetTwd, customSplitMap)
      : [];

  const customSplitSum = activeSplitMembers.reduce(
    (sum, name) => sum + Math.max(0, parseFloat(customSplitInputs[name]) || 0),
    0
  );
  const customSplitDiff = roundAmt(previewNetAmt - customSplitSum);

  const seedCustomSplitFromProportional = () => {
    const seeded: Record<string, string> = {};
    let running = 0;
    proportionalShares.forEach((s, idx) => {
      if (idx === proportionalShares.length - 1) {
        seeded[s.name] = String(Math.max(0, roundAmt(previewNetAmt - running)));
      } else {
        const val = roundAmt(s.foreign);
        running += val;
        seeded[s.name] = String(val);
      }
    });
    setCustomSplitInputs(seeded);
  };

  const handleToggleEditSplit = () => {
    if (!isEditingSplit && (!hasCustomSplit || Object.keys(customSplitInputs).length === 0)) {
      seedCustomSplitFromProportional();
    }
    setIsEditingSplit((prev) => !prev);
  };

  const handleSplitInputChange = (memberName: string, rawVal: string) => {
    setHasCustomSplit(true);
    const nextInputs: Record<string, string> = { ...customSplitInputs, [memberName]: rawVal };
    if (activeSplitMembers.length === 2) {
      const otherMember = activeSplitMembers.find((m) => m !== memberName);
      const parsed = parseFloat(rawVal);
      if (otherMember && Number.isFinite(parsed) && parsed >= 0 && parsed <= previewNetAmt) {
        nextInputs[otherMember] = String(Math.max(0, roundAmt(previewNetAmt - parsed)));
      }
    }
    setCustomSplitInputs(nextInputs);
  };

  const handleResetCustomSplit = () => {
    setHasCustomSplit(false);
    setCustomSplitInputs({});
    setIsEditingSplit(false);
  };

  const handleSyncRefundFromSplit = () => {
    if (!selectedExp || hasProxyInExp) return;
    const impliedRefund = roundAmt(expAmt - customSplitSum);
    if (impliedRefund >= 0 && impliedRefund <= maxRefundable) {
      setRefundInput(String(impliedRefund));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExp) return;

    const refundVal = Math.max(0, parseFloat(refundInput) || 0);
    if (refundVal > maxRefundable) {
      alert(`退稅金額 ($${refundVal}) 不可大於消費總額 ($${maxRefundable})。`);
      return;
    }

    const meta = parseExpenseMeta(selectedExp.note);
    const proxyAmt = meta.proxyAmount || 0;
    const proxyTwd = meta.proxyTwd || 0;
    const effectiveFx =
      meta.customFx && meta.customFx > 0
        ? meta.customFx
        : meta.customTwd && expAmt > 0
        ? meta.customTwd / expAmt
        : 0;

    const refundTwd =
      refundVal > 0
        ? effectiveFx > 0
          ? Math.round(refundVal * effectiveFx)
          : Math.round(computeTwdAmount(refundVal, expCurr, fxRate, activeForeignCode))
        : 0;

    const rawBillTwd = meta.customTwd || Math.round(computeTwdAmount(expAmt, expCurr, fxRate, activeForeignCode));
    const proxyRatio = expAmt > 0 && proxyAmt > 0 ? Math.min(1, proxyAmt / expAmt) : 0;
    const selfRefundForeign = refundVal * (1 - proxyRatio);
    const selfRefundTwd = refundTwd - Math.round(refundTwd * proxyRatio);

    const hasOverride = proxyAmt > 0 || refundVal > 0;
    const nextRealAmt = Math.max(0, Math.round((expAmt - proxyAmt - selfRefundForeign) * 100) / 100);
    const nextRealTwd = Math.max(0, rawBillTwd - proxyTwd - selfRefundTwd);

    let finalTaxRefundSplit: Record<string, number> | undefined;
    if (refundVal > 0 && hasCustomSplit && activeSplitMembers.length > 1) {
      const map: Record<string, number> = {};
      let sum = 0;
      activeSplitMembers.forEach((name) => {
        const val = Math.max(0, parseFloat(customSplitInputs[name]) || 0);
        map[name] = roundAmt(val);
        sum += map[name];
      });
      if (Math.abs(sum - nextRealAmt) > 0.01) {
        if (!confirm(`各人退稅後總和 (${formatCurrencyAmount(sum, expCurr)}) 與自用淨額 (${formatCurrencyAmount(nextRealAmt, expCurr)}) 不符，確定仍要儲存嗎？`)) {
          return;
        }
      }
      finalTaxRefundSplit = map;
    }

    const finalNote = buildExpenseNote(meta.cleanNote, {
      customTwd: meta.customTwd,
      customFx: meta.customFx,
      proxyAmount: meta.proxyAmount,
      proxyTwd: meta.proxyTwd,
      taxRefund: refundVal > 0 ? refundVal : undefined,
      taxRefundTwd: refundTwd > 0 ? refundTwd : undefined,
      taxRefundSplit: finalTaxRefundSplit,
      realAmount: hasOverride ? nextRealAmt : undefined,
      realTwd: hasOverride ? nextRealTwd : undefined,
      proxyShoppingRows: meta.proxyShoppingRows,
      date: selectedExp.date || meta.date,
      accId: meta.accId,
    });

    setIsSubmitting(true);
    try {
      await onSave({
        id: selectedExp.id,
        rowIndex: selectedExp.rowIndex,
        item: selectedExp.item,
        amount: expAmt,
        currency: expCurr,
        category: selectedExp.category,
        paidBy: selectedExp.paidBy,
        split: selectedExp.split,
        note: finalNote,
        date: selectedExp.date || meta.date,
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 text-white rounded-3xl p-5 md:p-6 w-full max-w-lg shadow-2xl border border-slate-800 max-h-[90vh] flex flex-col space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 flex-shrink-0">
          <div className="flex items-center space-x-2">
            <Tag className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-extrabold text-white tracking-tight">退稅回填</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="關閉"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter & Search */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="flex bg-slate-800 p-0.5 rounded-xl border border-slate-700/80 text-xs flex-shrink-0">
            <button
              type="button"
              onClick={() => setFilterTab('pending')}
              className={`px-2.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                filterTab === 'pending'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              未退稅
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-2.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                filterTab === 'all'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              全部
            </button>
          </div>

          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋品項或備註..."
              className="w-full bg-slate-800 border border-slate-700 text-white text-xs pl-8 pr-3 py-2 rounded-xl outline-none focus:border-emerald-400 transition-all min-w-0"
            />
          </div>
        </div>

        {/* Transaction List */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1 max-h-60 no-scrollbar">
          {filteredList.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 bg-slate-800/40 rounded-2xl border border-slate-800">
              {filterTab === 'pending' ? '目前沒有待退稅的交易 ✨' : '找不到符合的交易紀錄'}
            </div>
          ) : (
            filteredList.map((exp) => {
              const key = getExpKey(exp);
              const isSelected = key === selectedKey;
              const amt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
              const curr = (exp.currency || activeForeignCode).toUpperCase();
              const meta = parseExpenseMeta(exp.note);
              const dateStr = exp.date || meta.date;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectExpense(exp)}
                  className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/15 border-emerald-400 shadow-sm'
                      : 'bg-slate-800/70 border-slate-700/60 hover:bg-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                    <span className="text-xl flex-shrink-0">{exp.category || '🛒'}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-white truncate">{exp.item}</span>
                        {dateStr && (
                          <span className="text-[10px] font-mono text-slate-400">
                            {dateStr.length >= 10 ? dateStr.slice(5) : dateStr}
                          </span>
                        )}
                        {meta.taxRefund !== undefined && meta.taxRefund > 0 && (
                          <span className="text-[10px] font-black font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.2 rounded">
                            已退 -{meta.taxRefund.toLocaleString()} {curr}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {exp.paidBy} 付 · 原額 ${amt.toLocaleString()} {curr}
                      </span>
                    </div>
                  </div>
                  <div className="flex-shrink-0">
                    {isSelected ? (
                      <span className="w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="text-xs font-mono font-bold text-slate-300">
                        ${amt.toLocaleString()}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Refund Input Section */}
        {selectedExp ? (
          <form onSubmit={handleSubmit} className="bg-slate-800/90 border border-emerald-500/40 rounded-2xl p-4 space-y-3 flex-shrink-0">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300 truncate pr-2">
                {selectedExp.category} {selectedExp.item}
              </span>
              <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                上限 ${maxRefundable.toLocaleString()} {expCurr}
              </span>
            </div>

            <div className="relative flex items-center bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 focus-within:border-emerald-400 focus-within:ring-1 focus-within:ring-emerald-400 transition-all">
              <span className="text-xs font-bold text-slate-400 mr-2 whitespace-nowrap">實拿退稅</span>
              <input
                type="number"
                min="0"
                step="any"
                autoFocus
                value={refundInput}
                onChange={(e) => setRefundInput(e.target.value)}
                placeholder="0（留空可清除退稅）"
                className="w-full bg-transparent text-emerald-300 text-base font-black font-mono outline-none placeholder:text-slate-600 placeholder:text-xs min-w-0"
              />
              <span className="text-xs font-black font-mono text-slate-400 ml-2 flex-shrink-0">
                {expCurr}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-slate-400">
                {previewRefundNum > 0
                  ? hasProxyInExp
                    ? `總退 -NT$${previewRefundTwd.toLocaleString()} (含代購 -NT$${previewProxyRefundTwd.toLocaleString()})`
                    : `退稅折算 -NT$${previewRefundTwd.toLocaleString()}`
                  : '輸入退稅實拿金額以回吐分帳'}
              </span>
              <span className="font-black text-emerald-400">
                自用淨額 ${previewNetAmt.toLocaleString()} {expCurr}
                {expCurr !== 'TWD' ? ` (NT$${previewNetTwd.toLocaleString()})` : ''}
              </span>
            </div>

            {activeSplitMembers.length > 1 && previewRefundNum > 0 && (
              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 space-y-2">
                <div
                  className="flex items-center justify-between gap-2 text-[11px] font-mono"
                  title={previewSplitShares.map((s) => `${s.name} NT$${s.twd.toLocaleString()}`).join(' · ')}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-emerald-300/80 font-bold shrink-0">
                      {hasCustomSplit ? '退稅後 · 自訂' : '退稅後'}
                    </span>
                    {!isEditingSplit && (
                      <span className="text-emerald-300 font-black truncate">
                        {formatSharesOriginal(previewSplitShares, expCurr)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {hasCustomSplit && (
                      <button
                        type="button"
                        onClick={handleResetCustomSplit}
                        className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-slate-700/60 transition-colors cursor-pointer"
                        title="回復按比例分攤"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleEditSplit}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                        isEditingSplit
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-slate-800/80 text-emerald-300 hover:bg-slate-700'
                      }`}
                      title="手動微調各人退稅後應負擔金額"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                      <span>{isEditingSplit ? '完成' : '微調'}</span>
                    </button>
                  </div>
                </div>

                {isEditingSplit && (
                  <div className="space-y-1.5 pt-1.5 border-t border-emerald-500/20">
                    <div className="grid grid-cols-2 gap-1.5">
                      {activeSplitMembers.map((m) => (
                        <div
                          key={`tax-split-${m}`}
                          className="flex items-center justify-between gap-1.5 bg-slate-900/90 border border-slate-700/80 focus-within:border-emerald-400 rounded-lg px-2.5 py-1.5"
                        >
                          <span className="text-[11px] font-bold text-slate-300 truncate">{m}</span>
                          <input
                            type="number"
                            min="0"
                            step={isZeroDecimalCurr ? '1' : 'any'}
                            value={customSplitInputs[m] ?? ''}
                            onChange={(e) => handleSplitInputChange(m, e.target.value)}
                            className="w-20 bg-transparent text-right text-xs font-mono font-black text-emerald-300 outline-none min-w-0"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono pt-0.5">
                      <span
                        className={
                          Math.abs(customSplitDiff) < 0.01
                            ? 'text-emerald-400 font-bold'
                            : customSplitDiff > 0
                            ? 'text-amber-300 font-bold'
                            : 'text-rose-400 font-bold'
                        }
                      >
                        {Math.abs(customSplitDiff) < 0.01
                          ? '✓ 與淨額吻合'
                          : customSplitDiff > 0
                          ? `差 ${formatCurrencyAmount(customSplitDiff, expCurr)}`
                          : `多 ${formatCurrencyAmount(Math.abs(customSplitDiff), expCurr)}`}
                      </span>
                      {Math.abs(customSplitDiff) >= 0.01 && !hasProxyInExp && customSplitSum <= expAmt && (
                        <button
                          type="button"
                          onClick={handleSyncRefundFromSplit}
                          className="text-emerald-300 hover:text-emerald-200 underline underline-offset-2 font-bold cursor-pointer"
                        >
                          同步退稅額 ({formatCurrencyAmount(roundAmt(expAmt - customSplitSum), expCurr)})
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-bold text-slate-300 hover:text-white bg-slate-700/60 hover:bg-slate-700 rounded-xl transition-all cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-black text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-xl transition-all active:scale-95 cursor-pointer"
              >
                {isSubmitting ? '儲存中...' : previewRefundNum > 0 ? '確認回填' : '清除退稅'}
              </button>
            </div>
          </form>
        ) : (
          <div className="text-center py-2 text-[11px] text-slate-400 flex-shrink-0">
            請點選上方一筆交易以填寫退稅金額
          </div>
        )}
      </div>
    </div>
  );
};
