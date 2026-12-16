'use client';

import React, { useState, useEffect } from 'react';
import { PersonalBudgetCaps, CustomExpenseCategory } from '@/types/trip';
import { X, Target, Plus, Trash2 } from 'lucide-react';

interface BudgetCapModalProps {
  isOpen: boolean;
  members: string[];
  defaultMember?: string;
  budgetCaps?: PersonalBudgetCaps;
  customCategories?: CustomExpenseCategory[];
  showBaseballCategory?: boolean;
  onClose: () => void;
  onSave: (caps: PersonalBudgetCaps, customCategories: CustomExpenseCategory[]) => Promise<void>;
}

const BASE_ELASTIC_CATEGORIES: { emoji: string; label: string; placeholder: string }[] = [
  { emoji: '🛒', label: '購物', placeholder: '例：15000（停手線）' },
  { emoji: '🍔', label: '美食', placeholder: '不設限' },
  { emoji: '❔', label: '其他', placeholder: '不設限' },
];

const BUILTIN_EMOJIS = new Set(['🍔', '✈️', '🛒', '🚗', '⚾', '🏨', '❔']);
const QUICK_EMOJIS = ['🎟️', '🧖', '🎁', '🎢', '☕', '🍷', '🎡', '⚾'];

export const BudgetCapModal: React.FC<BudgetCapModalProps> = ({
  isOpen,
  members,
  defaultMember,
  budgetCaps = {},
  customCategories = [],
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
  const [draftCustomCats, setDraftCustomCats] = useState<CustomExpenseCategory[]>([]);
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [newEmoji, setNewEmoji] = useState('🎟️');
  const [newLabel, setNewLabel] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const hasExistingBaseballCap = Object.values(budgetCaps).some((mCaps) => (mCaps?.['⚾'] || 0) > 0);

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
    setDraftCustomCats(customCategories || []);
    setIsAddingCat(false);
    setNewEmoji('🎟️');
    setNewLabel('');
  }, [isOpen, initialMember, budgetCaps, customCategories, members]);

  if (!isOpen) return null;

  const displayCategories: { emoji: string; label: string; placeholder: string; isCustom?: boolean }[] = [
    BASE_ELASTIC_CATEGORIES[0],
    BASE_ELASTIC_CATEGORIES[1],
    ...draftCustomCats.map((c) => ({ emoji: c.emoji, label: c.label, placeholder: '不設限', isCustom: true })),
    ...(showBaseballCategory || hasExistingBaseballCap
      ? [{ emoji: '⚾', label: '球場', placeholder: '不設限' }]
      : []),
    BASE_ELASTIC_CATEGORIES[2],
  ];

  // 去重（避免自訂分類與內建衝突）
  const seen = new Set<string>();
  const categories = displayCategories.filter((c) => {
    if (seen.has(c.emoji)) return false;
    seen.add(c.emoji);
    return true;
  });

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

  const handleAddCustomCategory = () => {
    const cleanEmoji = newEmoji.trim();
    const cleanLabel = newLabel.trim();
    if (!cleanEmoji || !cleanLabel) return;
    if (seen.has(cleanEmoji)) {
      alert(`「${cleanEmoji}」分類已存在，請換一個圖示`);
      return;
    }
    if (BUILTIN_EMOJIS.has(cleanEmoji) && cleanEmoji !== '⚾') {
      alert(`「${cleanEmoji}」為內建剛需分類，請換一個圖示`);
      return;
    }
    setDraftCustomCats((prev) => [...prev, { emoji: cleanEmoji, label: cleanLabel }]);
    setNewLabel('');
    setNewEmoji(QUICK_EMOJIS.find((e) => !seen.has(e) && e !== cleanEmoji) || '✨');
    setIsAddingCat(false);
  };

  const handleRemoveCustomCategory = (emojiToRemove: string) => {
    setDraftCustomCats((prev) => prev.filter((c) => c.emoji !== emojiToRemove));
    setDraftCaps((prev) => {
      const next: Record<string, Record<string, string>> = {};
      Object.entries(prev).forEach(([m, map]) => {
        const copy = { ...map };
        delete copy[emojiToRemove];
        next[m] = copy;
      });
      return next;
    });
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
      await onSave(cleanedCaps, draftCustomCats);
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
          <div className="px-5 py-4 space-y-3.5 max-h-[70vh] overflow-y-auto no-scrollbar">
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
            <div className="space-y-2">
              {categories.map((cat) => {
                const val = activeDraft[cat.emoji] || '';
                return (
                  <div
                    key={cat.emoji}
                    className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-2xl px-3.5 py-2.5 focus-within:border-slate-900 focus-within:bg-white transition-all"
                  >
                    <div className="flex items-center space-x-2 shrink-0 min-w-0">
                      <span className="text-lg select-none">{cat.emoji}</span>
                      <span className="text-xs font-extrabold text-slate-800 truncate">{cat.label}</span>
                      {cat.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomCategory(cat.emoji)}
                          className="p-0.5 text-slate-300 hover:text-rose-500 rounded transition-colors cursor-pointer"
                          title="移除自訂類別"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center space-x-1.5 flex-1 justify-end min-w-0">
                      <span className="text-[11px] font-bold font-mono text-slate-400 shrink-0">NT$</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={val}
                        onChange={(e) => handleChange(cat.emoji, e.target.value)}
                        placeholder={cat.placeholder}
                        className="w-28 min-w-0 bg-transparent text-right text-sm font-mono font-black text-slate-900 outline-none placeholder:text-slate-400 placeholder:font-sans placeholder:font-medium placeholder:text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Custom Category */}
            {isAddingCat ? (
              <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-3 space-y-2">
                <div className="flex items-center gap-1 flex-wrap">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNewEmoji(em)}
                      className={`w-7 h-7 rounded-lg text-sm flex items-center justify-center transition-all cursor-pointer ${
                        newEmoji === em
                          ? 'bg-slate-900 scale-105 shadow-2xs'
                          : 'bg-white border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newEmoji}
                    onChange={(e) => setNewEmoji(e.target.value)}
                    maxLength={4}
                    className="w-11 text-center bg-white border border-slate-200 rounded-xl py-1.5 text-sm outline-none focus:border-slate-900"
                    title="圖示"
                  />
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomCategory();
                      }
                    }}
                    placeholder="類別名稱（例：門票、溫泉）"
                    maxLength={10}
                    autoFocus
                    className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomCategory}
                    disabled={!newEmoji.trim() || !newLabel.trim()}
                    className="px-2.5 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    加入
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddingCat(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddingCat(true)}
                className="w-full py-2 border border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/50 hover:bg-slate-50 rounded-2xl text-xs font-bold text-slate-500 hover:text-slate-800 transition-all cursor-pointer flex items-center justify-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增自訂類別</span>
              </button>
            )}

            {/* Summary */}
            <div className="flex items-center justify-between px-1 text-xs">
              <span className="text-slate-400 font-medium">同步至記帳分類 · 留空不設限</span>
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
