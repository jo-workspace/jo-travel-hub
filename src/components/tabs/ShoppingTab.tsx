'use client';

import React, { useState } from 'react';
import { ShoppingItem, CouponItem, ExpenseItem, PersonalBudgetCaps } from '@/types/trip';
import { computeTwdAmount, parseExpenseMeta, parseSplitWeights } from '@/components/tabs/ExpensesTab';
import { Plus, Edit3, Link as LinkIcon, Ticket, Maximize2, ChevronDown, ChevronUp, Sparkles, Target } from 'lucide-react';

interface ShoppingTabProps {
  data: ShoppingItem[];
  expenses?: ExpenseItem[];
  budgetCaps?: PersonalBudgetCaps;
  coupons?: CouponItem[];
  foreignCurrency?: string;
  fxRate: number;
  hideDone: boolean;
  companionsList?: string[];
  onToggleShopping: (rowIndex: number, currentStatus: boolean, id?: string) => void;
  onToggleIgnoreShopping?: (rowIndex: number, currentIgnored: boolean, id?: string) => void;
  onOpenModal: (item?: ShoppingItem, defaultStore?: string, defaultForWhom?: string) => void;
  onOpenLightbox: (imageUrl: string) => void;
  onOpenCouponModal?: (coupon?: CouponItem) => void;
  onCheckoutStore?: (store: string, items: ShoppingItem[]) => void;
}

export interface RecipientTag {
  name: string;
  isProxy: boolean;
  quantity: number;
  owner?: string;
}

export const inferOwnerFromName = (name: string, members: string[] = ['Jo', 'Will']): string => {
  const clean = name.trim();
  for (const m of members) {
    if (clean.toLowerCase().startsWith(m.toLowerCase())) {
      return m;
    }
  }
  return members[0] || 'Jo';
};

export const parseRecipientTags = (forWhomStr?: string, members: string[] = ['Jo', 'Will']): RecipientTag[] => {
  if (!forWhomStr) return [{ name: 'Jo', isProxy: false, quantity: 1, owner: 'Jo' }];
  const tokens = forWhomStr.split(/[\n,、+/]/).map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return [{ name: 'Jo', isProxy: false, quantity: 1, owner: 'Jo' }];

  return tokens.map((token) => {
    // 檢查代購標記：例如 媽媽(代購)、小明(代購*2)、小明(代購@Will)、小明(代購*2@Will)
    const proxyMatch = token.match(/\((代購|代)(?:[*x×](\d+))?(?:[@:：]([^)*x×]+))?(?:[*x×](\d+))?\)/);
    if (proxyMatch) {
      const cleanName = token.replace(/\((代購|代)(?:[*x×](\d+))?(?:[@:：]([^)*x×]+))?(?:[*x×](\d+))?\)/, '').trim();
      const qtyStr = proxyMatch[2] || proxyMatch[4];
      const qty = qtyStr ? parseInt(qtyStr, 10) : 1;
      const explicitOwner = proxyMatch[3]?.trim();
      let owner = explicitOwner || inferOwnerFromName(cleanName || token, members);
      // 確保歸屬人嚴格限定於 members（有分帳的人）；若誤帶入「Will 姊」等親友，自動轉化推斷為合法同行人（如 Will）
      if (owner && !members.includes(owner)) {
        owner = inferOwnerFromName(owner, members);
      }
      return {
        name: cleanName || token,
        isProxy: true,
        quantity: qty > 0 ? qty : 1,
        owner,
      };
    }
    // 檢查純數量標記：例如 同事(2)
    const qtyMatch = token.match(/\((?:[*x×]?(\d+))\)/);
    if (qtyMatch) {
      const cleanName = token.replace(/\((?:[*x×]?(\d+))\)/, '').trim();
      const qty = parseInt(qtyMatch[1], 10);
      return {
        name: cleanName || token,
        isProxy: false,
        quantity: qty > 0 ? qty : 1,
        owner: inferOwnerFromName(cleanName || token, members),
      };
    }
    return { name: token, isProxy: false, quantity: 1, owner: inferOwnerFromName(token, members) };
  });
};

export const serializeRecipientTags = (tags: RecipientTag[], members: string[] = ['Jo', 'Will']): string => {
  return tags
    .map((t) => {
      const cleanName = t.name.trim();
      if (!cleanName) return '';
      if (t.isProxy) {
        // 確保歸屬人必須在 members 內
        const validOwner = (t.owner && members.includes(t.owner))
          ? t.owner
          : inferOwnerFromName(t.owner || cleanName, members);
        const inferred = inferOwnerFromName(cleanName, members);
        const hasCustomOwner = validOwner.toLowerCase() !== inferred.toLowerCase();
        const ownerPart = hasCustomOwner ? `@${validOwner}` : '';
        const qtyPart = t.quantity > 1 ? `*${t.quantity}` : '';
        return `${cleanName}(代購${qtyPart}${ownerPart})`;
      }
      return t.quantity > 1 ? `${cleanName}(${t.quantity})` : cleanName;
    })
    .filter(Boolean)
    .join(', ');
};

const ALL_STORES = '__all__';
const ALL_PEOPLE = '__all__';
const splitTokens = (value: string) => value.split(/[\n,、+/]/).map((token) => token.trim()).filter(Boolean);

export const parseShoppingQuantity = (quantity?: string): number => {
  if (!quantity) return 1;
  const parsed = parseFloat(quantity.replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

export const getShoppingItemTotal = (item: ShoppingItem): number => {
  const tags = parseRecipientTags(item.forWhom);
  const tagQtySum = tags.reduce((sum, t) => sum + t.quantity, 0);
  const explicitQty = parseShoppingQuantity(item.quantity);
  const finalQty = Math.max(explicitQty, tagQtySum);
  return (item.price || 0) * finalQty;
};

export const sortShoppingItemsByPriceDesc = (a: ShoppingItem, b: ShoppingItem): number => {
  const aDone = a.isDone || a.isIgnored || a.purchaseStatus === 'ignored';
  const bDone = b.isDone || b.isIgnored || b.purchaseStatus === 'ignored';
  if (aDone !== bDone) return aDone ? 1 : -1;
  const aOutOfStock = a.purchaseStatus === 'out_of_stock';
  const bOutOfStock = b.purchaseStatus === 'out_of_stock';
  if (aOutOfStock !== bOutOfStock) return aOutOfStock ? 1 : -1;
  const totalA = getShoppingItemTotal(a);
  const totalB = getShoppingItemTotal(b);
  if (totalB !== totalA) return totalB - totalA;
  const priceA = a.price || 0;
  const priceB = b.price || 0;
  if (priceB !== priceA) return priceB - priceA;
  return (a.rowIndex || 0) - (b.rowIndex || 0);
};

export const ShoppingTab: React.FC<ShoppingTabProps> = ({
  data,
  expenses = [],
  budgetCaps = {},
  coupons = [],
  foreignCurrency = '',
  fxRate,
  hideDone,
  companionsList,
  onToggleShopping,
  onToggleIgnoreShopping,
  onOpenModal,
  onOpenLightbox,
  onOpenCouponModal,
}) => {
  const hasForeignCurrency = Boolean(foreignCurrency && foreignCurrency.toUpperCase() !== 'TWD');
  const activeCurrencyCode = hasForeignCurrency ? foreignCurrency.toUpperCase() : 'TWD';
  const members = companionsList && companionsList.length > 0 ? companionsList : ['Jo', 'Will'];
  const [selectedStore, setSelectedStore] = useState(ALL_STORES);
  const [selectedPerson, setSelectedPerson] = useState(ALL_PEOPLE);
  const [couponsExpanded, setCouponsExpanded] = useState(true);

  const storeList = Array.from(new Set(data.flatMap((item) => splitTokens(item.store))));
  const personList = Array.from(
    new Set(data.flatMap((item) => parseRecipientTags(item.forWhom, members).map((t) => t.name)))
  ).sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true, sensitivity: 'base' }));

  const isAllStores = selectedStore === ALL_STORES;
  const isAllPeople = selectedPerson === ALL_PEOPLE;

  const handleToggleStoreFilter = (storeName: string) => {
    setSelectedStore((prev) => (prev === storeName ? ALL_STORES : storeName));
  };

  const filteredItems = data
    .filter((item) => {
      const isIgnored = item.isIgnored || item.purchaseStatus === 'ignored';
      if (hideDone && (item.isDone || isIgnored)) return false;
      const itemStores = splitTokens(item.store);
      const matchStore = isAllStores || itemStores.includes(selectedStore);
      const recipientNames = parseRecipientTags(item.forWhom, members).map((t) => t.name);
      const matchPerson = isAllPeople || recipientNames.includes(selectedPerson);
      return matchStore && matchPerson;
    })
    .sort(sortShoppingItemsByPriceDesc);

  // 計算自用伴手禮 vs 代購金額
  let personalPlannedTotal = 0;
  let proxyPlannedTotal = 0;
  let selectedEstimate = 0;

  data.forEach((item) => {
    const isIgnored = item.isIgnored || item.purchaseStatus === 'ignored';
    if (isIgnored) return; // 略過的品項不計入自用與代購預估

    const price = item.price || 0;
    const tags = parseRecipientTags(item.forWhom);
    const itemTotal = getShoppingItemTotal(item);

    let itemProxyAmount = 0;
    let itemPersonalAmount = 0;

    tags.forEach((t) => {
      if (t.isProxy) {
        itemProxyAmount += price * t.quantity;
      } else {
        itemPersonalAmount += price * t.quantity;
      }
    });

    // 如果沒有 tags 且有總價
    if (itemProxyAmount === 0 && itemPersonalAmount === 0) {
      itemPersonalAmount = itemTotal;
    }

    personalPlannedTotal += itemPersonalAmount;
    proxyPlannedTotal += itemProxyAmount;

    if (item.isDone) {
      selectedEstimate += itemTotal;
    }
  });

  const personalPlannedTwd = Math.round(computeTwdAmount(personalPlannedTotal, foreignCurrency, fxRate, foreignCurrency));
  const proxyPlannedTwd = Math.round(computeTwdAmount(proxyPlannedTotal, foreignCurrency, fxRate, foreignCurrency));

  // 計算個人購物停手線（雙軌：已記帳自用購物 ＋ 清單待買個人預估）
  const shoppingCapInfo = React.useMemo(() => {
    const candidateMember =
      selectedPerson !== ALL_PEOPLE && (budgetCaps?.[selectedPerson]?.['🛒'] || 0) > 0
        ? selectedPerson
        : (budgetCaps?.['Jo']?.['🛒'] || 0) > 0
          ? 'Jo'
          : members.find((m) => (budgetCaps?.[m]?.['🛒'] || 0) > 0);

    if (!candidateMember) return null;
    const capTwd = budgetCaps?.[candidateMember]?.['🛒'] || 0;
    if (capTwd <= 0) return null;

    // 軌道 1：已記帳個人自用購物淨額（已排除代購與退稅）
    let actualTwd = 0;
    expenses.forEach((exp) => {
      if (exp.item && exp.item.includes('系統結清')) return;
      if (exp.category !== '🛒') return;
      const amt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
      const expCurr = (exp.currency || activeCurrencyCode).toUpperCase();
      const meta = parseExpenseMeta(exp.note);
      const rawBillTwd = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeCurrencyCode);
      const realTripTwd = meta.realTwd !== undefined ? meta.realTwd : rawBillTwd;
      if (realTripTwd <= 0) return;

      const weights = parseSplitWeights(exp.split ? exp.split.trim() : '均分', members);
      const totalW = Object.values(weights).reduce((a, b) => a + b, 0);
      const mW = weights[candidateMember] || 0;
      if (totalW > 0 && mW > 0) {
        actualTwd += realTripTwd * (mW / totalW);
      }
    });

    // 軌道 2：清單中尚未購買之該成員自用預估（排除已買、略過與代購）
    let pendingPersonalForeign = 0;
    data.forEach((item) => {
      const isIgnored = item.isIgnored || item.purchaseStatus === 'ignored';
      if (item.isDone || isIgnored) return;
      const price = item.price || 0;
      if (price <= 0) return;
      const tags = parseRecipientTags(item.forWhom, members);
      tags.forEach((t) => {
        if (t.isProxy) return;
        const name = t.name.trim();
        if (name === candidateMember || (candidateMember === 'Jo' && name === '自己')) {
          pendingPersonalForeign += price * t.quantity;
        } else if (name === '公用' && members.length > 0) {
          pendingPersonalForeign += (price * t.quantity) / members.length;
        }
      });
    });

    const actualRounded = Math.round(actualTwd);
    const pendingRounded = Math.round(
      computeTwdAmount(pendingPersonalForeign, foreignCurrency, fxRate, foreignCurrency)
    );
    const projectedRounded = actualRounded + pendingRounded;
    const remainingActual = Math.round(capTwd - actualRounded);
    const remainingProjected = Math.round(capTwd - projectedRounded);

    return {
      member: candidateMember,
      capTwd,
      actualTwd: actualRounded,
      pendingTwd: pendingRounded,
      projectedTwd: projectedRounded,
      remainingActual,
      remainingProjected,
      actualPct: Math.min(100, Math.round((actualRounded / capTwd) * 100)),
      projectedPct: Math.min(100, Math.round((projectedRounded / capTwd) * 100)),
    };
  }, [selectedPerson, budgetCaps, members, expenses, data, activeCurrencyCode, foreignCurrency, fxRate]);

  return (
    <div className="space-y-4 pb-20">
      {/* 個人購物停手線（雙軌水位：已記帳實績 ＋ 清單待買預估） */}
      {shoppingCapInfo && (
        <div
          className={`rounded-2xl p-3.5 border shadow-2xs space-y-2 ${
            shoppingCapInfo.remainingActual < 0
              ? 'bg-rose-50/80 border-rose-200/80'
              : shoppingCapInfo.remainingProjected < 0
                ? 'bg-amber-50/80 border-amber-200/80'
                : 'bg-white border-slate-200/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-1.5 min-w-0">
              <Target
                className={`w-3.5 h-3.5 shrink-0 ${
                  shoppingCapInfo.remainingActual < 0
                    ? 'text-rose-500'
                    : shoppingCapInfo.remainingProjected < 0
                      ? 'text-amber-500'
                      : 'text-emerald-600'
                }`}
              />
              <span className="text-xs font-extrabold text-slate-900 truncate">
                {shoppingCapInfo.member} 購物上限
              </span>
              <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                ${shoppingCapInfo.actualTwd.toLocaleString()} / ${shoppingCapInfo.capTwd.toLocaleString()}
              </span>
            </div>
            <span
              className={`text-xs font-mono font-black shrink-0 ${
                shoppingCapInfo.remainingActual < 0
                  ? 'text-rose-600'
                  : shoppingCapInfo.actualTwd / shoppingCapInfo.capTwd >= 0.8
                    ? 'text-amber-600'
                    : 'text-emerald-600'
              }`}
            >
              {shoppingCapInfo.remainingActual < 0
                ? `超支 $${Math.abs(shoppingCapInfo.remainingActual).toLocaleString()}`
                : `剩 $${shoppingCapInfo.remainingActual.toLocaleString()}`}
            </span>
          </div>

          {/* Dual-track Progress Bar */}
          <div className="relative h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            {shoppingCapInfo.pendingTwd > 0 && (
              <div
                className={`absolute inset-y-0 left-0 rounded-full transition-all ${
                  shoppingCapInfo.remainingProjected < 0 ? 'bg-rose-300/75' : 'bg-amber-300/75'
                }`}
                style={{ width: `${shoppingCapInfo.projectedPct}%` }}
              />
            )}
            <div
              className={`relative h-full rounded-full transition-all ${
                shoppingCapInfo.remainingActual < 0
                  ? 'bg-rose-500'
                  : shoppingCapInfo.actualTwd / shoppingCapInfo.capTwd >= 0.8
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${shoppingCapInfo.actualPct}%` }}
            />
          </div>

          {shoppingCapInfo.pendingTwd > 0 && (
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-slate-500">
                含清單待買 +NT${shoppingCapInfo.pendingTwd.toLocaleString()}
              </span>
              <span
                className={`font-mono ${
                  shoppingCapInfo.remainingProjected < 0 ? 'text-rose-600 font-black' : 'text-slate-500'
                }`}
              >
                {shoppingCapInfo.remainingProjected < 0
                  ? `預估將超支 $${Math.abs(shoppingCapInfo.remainingProjected).toLocaleString()}`
                  : `預估剩 $${shoppingCapInfo.remainingProjected.toLocaleString()}`}
              </span>
            </div>
          )}
        </div>
      )}
      {/* Top Stat Cards: 自用伴手禮預估 vs 代購代墊預估 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="bg-white border border-slate-200/70 rounded-2xl p-3 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">伴手禮 / 自用</p>
          <p className="mt-1 text-base font-black font-mono text-slate-900">{personalPlannedTotal.toLocaleString()} {activeCurrencyCode}</p>
          {hasForeignCurrency && (
            <p className="mt-0.5 text-[10px] font-bold font-mono text-slate-400">約 ${personalPlannedTwd.toLocaleString()} TWD</p>
          )}
        </div>

        <div className="bg-amber-50/70 border border-amber-200/70 rounded-2xl p-3 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">代購待請款</p>
          <p className="mt-1 text-base font-black font-mono text-amber-900">{proxyPlannedTotal.toLocaleString()} {activeCurrencyCode}</p>
          {hasForeignCurrency && (
            <p className="mt-0.5 text-[10px] font-bold font-mono text-amber-600/90">約 ${proxyPlannedTwd.toLocaleString()} TWD</p>
          )}
        </div>

        <div className="col-span-2 sm:col-span-1 bg-emerald-50 border border-emerald-100 rounded-2xl p-3 shadow-2xs flex sm:block items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">已購買勾選</p>
            <p className="mt-0.5 sm:mt-1 text-base font-black font-mono text-emerald-700">{selectedEstimate.toLocaleString()} {activeCurrencyCode}</p>
          </div>
          {hasForeignCurrency && (
            <span className="text-[10px] font-bold text-emerald-600 sm:hidden bg-emerald-100/60 px-2 py-0.5 rounded-full">
              約 ${Math.round(computeTwdAmount(selectedEstimate, foreignCurrency, fxRate, foreignCurrency)).toLocaleString()} TWD
            </span>
          )}
        </div>
      </div>

      {/* 折價券 / 優惠條碼票夾 (Coupons & Passes Wallet) */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <div
            onClick={() => setCouponsExpanded(!couponsExpanded)}
            className="flex items-center space-x-2 cursor-pointer select-none group py-0.5"
          >
            <div className="w-6 h-6 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
              <Ticket className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-black text-slate-800 group-hover:text-slate-950 flex items-center space-x-1.5">
              <span>折價券 / 優惠條碼票夾</span>
              {coupons && coupons.length > 0 && (
                <span className="text-[10px] font-mono font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full">
                  {coupons.length}
                </span>
              )}
            </span>
            <span className="text-slate-400 group-hover:text-slate-600">
              {couponsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenCouponModal?.()}
            className="px-2.5 py-1 text-[11px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100/80 border border-amber-200/80 rounded-full cursor-pointer select-none whitespace-nowrap shadow-2xs transition-all active:scale-95 flex items-center space-x-1"
          >
            <Plus className="w-3 h-3" />
            <span>新增</span>
          </button>
        </div>

        {couponsExpanded && (
          <div className="mt-2.5">
            {coupons && coupons.length > 0 ? (
              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar py-0.5">
                {coupons.map((coupon) => (
                  <div
                    key={coupon.id}
                    className="min-w-[190px] max-w-[220px] sm:min-w-[210px] bg-slate-50 hover:bg-amber-50/20 border border-slate-200/80 hover:border-amber-200 rounded-xl p-2.5 flex flex-col justify-between transition-all flex-shrink-0 group shadow-2xs"
                  >
                    <div>
                      {/* Top: Store badge & Edit button */}
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <span className="text-[10px] font-extrabold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md truncate max-w-[130px]">
                          {coupon.store || '通用優惠券'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenCouponModal?.(coupon)}
                          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-white rounded-md transition-colors cursor-pointer"
                          title="編輯"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Image Thumbnail with zoom overlay */}
                      <div
                        onClick={() => onOpenLightbox(coupon.imageUrl)}
                        className="relative w-full h-24 bg-white rounded-lg border border-slate-200/70 overflow-hidden cursor-zoom-in group/img flex items-center justify-center mb-2"
                      >
                        {/* eslint-disable-next-next/no-img-element */}
                        <img
                          src={coupon.imageUrl}
                          alt={coupon.discount || coupon.store || coupon.title || 'Coupon'}
                          className="w-full h-full object-contain p-1 group-hover/img:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold space-x-1">
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>全螢幕</span>
                        </div>
                      </div>

                      {/* Discount Highlight & Note */}
                      <div className="space-y-1">
                        {coupon.discount ? (
                          <div className="mt-0.5">
                            <span className="inline-flex items-center text-[10px] font-extrabold text-amber-800 bg-amber-100/90 border border-amber-200 px-1.5 py-0.5 rounded">
                              <Sparkles className="w-2.5 h-2.5 mr-0.5 text-amber-600" />
                              {coupon.discount}
                            </span>
                          </div>
                        ) : coupon.title ? (
                          <h4 className="text-xs font-black text-slate-900 line-clamp-1 leading-snug" title={coupon.title}>
                            {coupon.title}
                          </h4>
                        ) : null}

                        {coupon.note && (
                          <p className="text-[10px] text-slate-400 font-medium line-clamp-1 leading-tight">
                            {coupon.note}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Bottom: Expiry & Quick Open */}
                    <div className="mt-2 pt-1.5 border-t border-slate-200/60 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium truncate max-w-[100px]">
                        {coupon.expiryDate ? `效期: ${coupon.expiryDate}` : '出示可享優惠'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(coupon.imageUrl)}
                        className="font-bold text-amber-700 hover:text-amber-900 flex items-center space-x-0.5 cursor-pointer select-none"
                      >
                        <span>出示</span>
                        <Maximize2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {/* Quick Add Card at the end of carousel */}
                <button
                  type="button"
                  onClick={() => onOpenCouponModal?.()}
                  className="min-w-[110px] bg-slate-50/60 hover:bg-amber-50/40 border-2 border-dashed border-slate-200 hover:border-amber-300 rounded-xl p-3 flex flex-col items-center justify-center space-y-1 cursor-pointer transition-all flex-shrink-0 text-slate-500 hover:text-amber-800 group"
                >
                  <Plus className="w-5 h-5 group-hover:scale-110 transition-transform" />
                  <span className="text-[11px] font-bold">新增</span>
                </button>
              </div>
            ) : (
              <div
                onClick={() => onOpenCouponModal?.()}
                className="border border-dashed border-slate-200 hover:border-amber-400 bg-slate-50/60 hover:bg-amber-50/30 rounded-xl p-3 text-center cursor-pointer transition-all flex items-center justify-center space-x-2 text-slate-500 group"
              >
                <div className="w-7 h-7 rounded-lg bg-amber-100/70 text-amber-700 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                  <Ticket className="w-3.5 h-3.5" />
                </div>
                <div className="text-left">
                  <p className="text-xs font-bold text-slate-800">尚未新增優惠券或條碼</p>
                  <p className="text-[10px] text-slate-400">點此上傳或貼上條碼截圖</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2">
        {/* 1st Layer: Store Filter + Add Button (單選直覺切換) */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar py-1">
          <div className="flex items-center space-x-1.5 overflow-x-auto no-scrollbar">
            <button
              onClick={() => handleToggleStoreFilter(ALL_STORES)}
              className={`px-3 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer whitespace-nowrap ${
                isAllStores
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              全部
            </button>
            {storeList.map((store) => {
              const isSelected = selectedStore === store;
              return (
                <button
                  key={store}
                  onClick={() => handleToggleStoreFilter(store)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {store}
                </button>
              );
            })}
          </div>
          <button
            onClick={() =>
              onOpenModal(
                undefined,
                isAllStores ? undefined : selectedStore,
                isAllPeople ? undefined : selectedPerson
              )
            }
            className="px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-full cursor-pointer select-none whitespace-nowrap shadow-xs transition-all active:scale-95 flex items-center space-x-1 flex-shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增</span>
          </button>
        </div>

        {/* 2nd Layer: Recipient / Person Filter (Subtle Tint without border for visual hierarchy) */}
        {personList.length > 0 && (
          <div className="flex items-center space-x-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[ALL_PEOPLE, ...personList].map((person) => {
              const isSelected = selectedPerson === person;
              return (
                <button
                  key={person}
                  onClick={() => setSelectedPerson(person)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {person === ALL_PEOPLE ? '全部對象' : person}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {filteredItems.length === 0 && (
        <div className="text-center py-16 text-slate-400 text-sm bg-white rounded-2xl border border-slate-100">目前沒有符合條件的購物清單</div>
      )}

      <div className="space-y-2.5">
        {filteredItems.map((item) => {
          const stores = splitTokens(item.store);
          const displayStores = stores;
          const recipientTags = parseRecipientTags(item.forWhom, members);
          const isOutOfStock = item.purchaseStatus === 'out_of_stock';
          const isIgnored = item.isIgnored || item.purchaseStatus === 'ignored';
          const totalQty = recipientTags.reduce((sum, t) => sum + t.quantity, 0) || parseShoppingQuantity(item.quantity);
          const itemTotal = (item.price || 0) * totalQty;

          return (
            <div
              key={item.id || item.rowIndex}
              className={`bg-white border rounded-2xl p-4 flex justify-between items-center transition-all duration-200 ${
                isOutOfStock
                  ? 'border-amber-200 bg-amber-50'
                  : item.isDone
                  ? 'border-slate-100 opacity-40 bg-slate-50'
                  : isIgnored
                  ? 'border-slate-200 opacity-60 bg-slate-50/70'
                  : 'border-slate-100 shadow-2xs hover:shadow-xs'
              }`}
            >
              <div className="flex-1 pr-4 min-w-0">
                <div className="flex items-start">
                  <div className="relative flex-shrink-0 mr-3.5 select-none">
                    {item.image && item.image.startsWith('http') ? (
                      /* eslint-disable-next-next/no-img-element */
                      <img src={item.image} onClick={() => onOpenLightbox(item.image!)} className="w-14 h-14 object-cover rounded-xl shadow-2xs cursor-zoom-in hover:scale-105 active:scale-95 transition-all" alt={item.item} />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-slate-100/80 flex items-center justify-center text-xl text-slate-400">🛍️</div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    {/* Store & Multi-Recipient Capsules */}
                    <div className="flex flex-wrap items-center gap-1 mb-1">
                      {displayStores.map((store, idx) => {
                        const isCurrent = !isAllStores && store === selectedStore;
                        return (
                          <span
                            key={`${store}-${idx}`}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap border ${
                              isCurrent
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'text-slate-500 bg-slate-100 border-slate-200/50'
                            }`}
                          >
                            {store}
                          </span>
                        );
                      })}
                      {recipientTags.map((tag, idx) => (
                        <span
                          key={`${tag.name}-${idx}`}
                          className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full tracking-wider whitespace-nowrap flex items-center space-x-1 ${
                            tag.isProxy
                              ? 'bg-amber-100 text-amber-900 border border-amber-300/80 shadow-2xs'
                              : 'bg-slate-100 text-slate-700 border border-slate-200/70'
                          }`}
                        >
                          <span>{tag.name}</span>
                          {tag.quantity > 1 && <span className="font-mono text-[9px] opacity-80">×{tag.quantity}</span>}
                          {tag.isProxy && (
                            <span className="text-[9px] font-bold opacity-80">
                              (代購{tag.owner ? `·${tag.owner}` : ''})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>

                    {/* Item Name, Quantity & Price */}
                    <div className="flex items-center space-x-1.5 flex-wrap gap-y-0.5">
                      <h3 className={`text-base font-extrabold text-slate-900 leading-tight ${item.isDone || isOutOfStock || isIgnored ? 'line-through text-slate-400' : ''}`}>
                        {item.item}
                      </h3>
                      {totalQty > 1 && (
                        <span className="text-xs font-extrabold text-slate-800 bg-slate-100 border border-slate-200/50 px-1.5 py-0.5 rounded font-mono">
                          ×{totalQty}
                        </span>
                      )}
                      {item.price !== undefined && item.price > 0 && (
                        <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-100 px-1.5 py-0.5 rounded font-mono">
                          {item.price.toLocaleString()} {activeCurrencyCode}
                          {totalQty > 1 && (
                            <span className="text-[10px] text-emerald-600/80 font-bold ml-1">
                              (共 {itemTotal.toLocaleString()})
                            </span>
                          )}
                        </span>
                      )}
                      {isOutOfStock && <span className="text-[10px] font-bold text-amber-700 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded">缺貨</span>}
                      {isIgnored && <span className="text-[10px] font-bold text-slate-500 bg-slate-200/80 border border-slate-300 px-1.5 py-0.5 rounded">略過</span>}
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-slate-700 transition-colors" title="商品連結">
                          <LinkIcon className="w-4 h-4 ml-0.5 inline-block" />
                        </a>
                      )}
                    </div>
                    {item.note && (
                      <div className="text-xs text-slate-500 font-medium mt-1 leading-relaxed whitespace-pre-line">
                        {item.note.replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/gi, '\n').trim()}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center space-x-2 flex-shrink-0">
                <button onClick={() => onOpenModal(item)} className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all flex items-center justify-center cursor-pointer active:scale-90" title="編輯"><Edit3 className="w-4 h-4" /></button>
                {isOutOfStock && <button onClick={() => onToggleShopping(item.rowIndex, true, item.id)} className="text-[10px] font-bold text-amber-700 hover:text-amber-900" title="恢復為待購">恢復</button>}
                {onToggleIgnoreShopping && !item.isDone && (
                  <button
                    type="button"
                    onClick={() => onToggleIgnoreShopping(item.rowIndex, !!isIgnored, item.id)}
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border transition-all cursor-pointer active:scale-90 ${
                      isIgnored
                        ? 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300'
                        : 'bg-white text-slate-400 border-slate-200 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50'
                    }`}
                    title={isIgnored ? '取消略過' : '略過此項（不計入預估，連動隱藏）'}
                  >
                    {isIgnored ? '已略過' : '✕ 略過'}
                  </button>
                )}
                <input
                  type="checkbox"
                  checked={item.isDone}
                  disabled={isOutOfStock || isIgnored}
                  onChange={() => onToggleShopping(item.rowIndex, item.isDone, item.id)}
                  className="w-5 h-5 rounded-md border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer transition-transform active:scale-90 disabled:cursor-not-allowed"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
