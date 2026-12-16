'use client';

import React, { useState, useEffect } from 'react';
import { PersonalBudgetCaps } from '@/types/trip';
import { X, Target } from 'lucide-react';

interface BudgetCapModalProps {
  isOpen: boolean;
  members: string[];
  defaultMember?: string;
  budgetCaps?: PersonalBudgetCaps;
  showBaseballCategory?: boolean;
  onClose: () => void;
  onSave: (caps: PersonalBudgetCaps) => Promise<void>;
}

const BASE_ELASTIC_CATEGORIES: { emoji: string; label: string; placeholder: string }[] = [
  { emoji: '🛒', label: '購物', placeholder: '例：15000（停手線）' },
  { emoji: '🍔', label: '美食', placeholder: '不設限' },
  { emoji: '❔', label: '其他', placeholder: '不設限' },
];

export const BudgetCapModal: React.FC<BudgetCapModalProps> = ({
  isOpen,
  members,
  defaultMember,
  budgetCaps = {},
  showBaseballCategory = false,
  onClose,
  onSave,
}) => {
  const safeMembers = members.length > 0 ? members : ['Jo'];
  const initialMember =
    defaultMember && safeMembers.includes(defaultMember)
      ? defaultMember
      : safeMembers.includes('Jo')
        ? 'Jo'
        : safeMembers[0];

  const [activeMember, setActiveMember] = useState<string>(initialMember);
  const [draftCaps, setDraftCaps] = useState<Record<string, Record<string, string>>>({});
  const [isSaving, setIsSaving] = useState(false);

  const hasExistingBaseballCap = Object.values(budgetCaps).some((mCaps) => (mCaps?.['⚾'] || 0) > 0);
  const categories =
    showBaseballCategory || hasExistingBaseballCap
      ? [
          BASE_ELASTIC_CATEGORIES[0],
          BASE_ELASTIC_CATEGORIES[1],
          { emoji: '⚾', label: '球場', placeholder: '不設限' },
          BASE_ELASTIC_CATEGORIES[2],
        ]
      : BASE_ELASTIC_CATEGORIES;

  useEffect(() => {
    if (!isOpen) return;
    setActiveMember(initialMember);
    const nextDraft: Record<string, Record<string, string>> = {};
    safeMembers.forEach((m) => {
      nextDraft[m] = {};
      const mCaps = budgetCaps[m] || {};
      Object.entries(mCaps).forEach(([cat, val]) => {
        if (val > 0) {
          nextDraft[m][cat] = String(Math.round(val));
        }
      });
    });
    setDraftCaps(nextDraft);
  }, [isOpen, initialMember, budgetCaps, members]);

  if (!isOpen) return null;

  const activeDraft = draftCaps[activeMember] || {};
  const activeTotal = categories.reduce((sum, c) => {
    const num = parseInt(activeDraft[c.emoji] || '', 10);
    return sum + (Number.isFinite(num) && num > 0 ? num : 0);
  }, 0);

  const handleChange = (catEmoji: string, value: string) => {
    const cleaned = value.replace(/[^0-9]/g, '');
    setDraftCaps((prev) => ({
      ...prev,
      [activeMember]: {
        ...(prev[activeMember] || {}),
        [catEmoji]: cleaned,
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const cleanedCaps: PersonalBudgetCaps = {};
      Object.entries(draftCaps).forEach(([member, catMap]) => {
        const memberClean: Record<string, number> = {};
        Object.entries(catMap).forEach(([cat, rawVal]) => {
          const num = parseInt(rawVal, 10);
          if (Number.isFinite(num) && num > 0) {
            memberClean[cat] = num;
          }
        });
        if (Object.keys(memberClean).length > 0) {
          cleanedCaps[member] = memberClean;
        }
      });
      await onSave(cleanedCaps);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-sm rounded-3xl shadow-2xl border border-slate-100 overflow-hidden animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3.5 border-b border-slate-100">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center space-x-2">
            <Target className="w-4 h-4 text-amber-500" />
            <span>個人預算上限</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="px-5 py-4 space-y-4">
            {/* Member Switcher (only if multiple members) */}
            {safeMembers.length > 1 && (
              <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl">
                {safeMembers.map((m) => {
                  const isSelected = activeMember === m;
                  const hasAny = Object.values(draftCaps[m] || {}).some((v) => parseInt(v, 10) > 0);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setActiveMember(m)}
                      className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-1 ${
                        isSelected
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{m}</span>
                      {hasAny && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-amber-400' : 'bg-amber-500'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Category Cap Inputs */}
            <div className="space-y-2.5">
              {categories.map((cat) => {
                const val = activeDraft[cat.emoji] || '';
                return (
                  <div
                    key={cat.emoji}
                    className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200/80 rounded-2xl px-3.5 py-2.5 focus-within:border-slate-900 focus-within:bg-white transition-all"
                  >
                    <div className="flex items-center space-x-2 shrink-0">
                      <span className="text-lg select-none">{cat.emoji}</span>
                      <span className="text-xs font-extrabold text-slate-800">{cat.label}</span>
                    </div>
                    <div className="flex items-center space-x-1.5 flex-1 justify-end min-w-0">
                      <span className="text-[11px] font-bold font-mono text-slate-400 shrink-0">NT$</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={val}
                        onChange={(e) => handleChange(cat.emoji, e.target.value)}
                        placeholder={cat.placeholder}
                        className="w-32 min-w-0 bg-transparent text-right text-sm font-mono font-black text-slate-900 outline-none placeholder:text-slate-400 placeholder:font-sans placeholder:font-medium placeholder:text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Summary */}
            <div className="flex items-center justify-between px-1 text-xs">
              <span className="text-slate-400 font-medium">留空代表不設限（台幣）</span>
              {activeTotal > 0 && (
                <span className="font-mono font-extrabold text-slate-700">
                  合計 NT${activeTotal.toLocaleString()}
                </span>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end space-x-2 px-5 py-3.5 border-t border-slate-100 bg-slate-50/60">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-xl transition-all cursor-pointer disabled:opacity-50"
            >
              {isSaving ? '儲存中…' : '儲存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
