'use client';

import React, { useState, useEffect } from 'react';
import { ExpenseItem, ShoppingItem, PersonalBudgetCaps, CustomExpenseCategory, AccommodationItem } from '@/types/trip';
import { getShoppingItemTotal, parseRecipientTags, inferOwnerFromName } from '@/components/tabs/ShoppingTab';
import { getTodayInTimezone } from '@/lib/tripDate';
import { TaxRefundModal } from '@/components/modals/TaxRefundModal';
import { Plus, Trash2, Banknote, DollarSign, Users, Copy, Check, PieChart, ChevronDown, ChevronUp, Tag, Target, Square, X } from 'lucide-react';

interface ExpensesTabProps {
  data: ExpenseItem[];
  shopping: ShoppingItem[];
  accommodations?: AccommodationItem[];
  fxRate: number;
  foreignCurrency?: string;
  companions?: string;
  timezone?: string;
  budgetCaps?: PersonalBudgetCaps;
  customCategories?: CustomExpenseCategory[];
  onOpenBudgetModal?: (defaultMember?: string) => void;
  onRecordAccommodationExpense?: (acc: AccommodationItem) => void;
  onSkipAccommodationAutoExpense?: (accId: string) => Promise<void>;
  onAddExpense: (formData: any) => Promise<void>;
  onDeleteExpense: (rowIndex: number, id?: string) => Promise<void>;
  onOpenModal?: (item?: ExpenseItem) => void;
  onUpdateShoppingPrice?: (rowIndex: number, newPrice: number) => Promise<void>;
  onToggleShopping?: (rowIndex: number, currentStatus: boolean, id?: string) => Promise<void> | void;
}

const CATEGORY_EMOJIS: Record<string, string> = {
  '🍔': '美食',
  '✈️': '機票',
  '🛒': '購物',
  '🚗': '交通',
  '⚾': '球場',
  '🏨': '住宿',
  '❔': '其他',
};

export interface ExpenseMeta {
  customTwd?: number;      // 刷卡折算台幣（網銀通知）
  customFx?: number;       // 實質匯率
  proxyAmount?: number;    // 代購總額 (外幣)
  proxyTwd?: number;       // 代購總額 (台幣)
  taxRefund?: number;      // 退稅實拿金額 (原幣別)
  taxRefundTwd?: number;   // 退稅折算台幣 (台幣)
  taxRefundSplit?: Record<string, number>; // 手動微調後之各成員退稅後應負擔金額 (原幣別)
  realAmount?: number;     // 自用淨額 (原幣別，已扣除代購與退稅)
  realTwd?: number;        // 自用淨額 (台幣，已扣除代購與退稅)
  proxyShoppingRows?: number[]; // 關聯之購物清單 rowIndex
  date?: string;           // 消費日期 YYYY-MM-DD
  accId?: string;          // 關聯之已確認住宿 ID（轉記帳後自動替換預估）
  cleanNote: string;
}

/** 解析記帳中繼資料（折算台幣、代購代墊款、退稅金額、實質匯率、日期） */
export function parseExpenseMeta(rawNote?: string): ExpenseMeta {
  if (!rawNote) return { cleanNote: '' };

  const metaMatch = rawNote.match(/<!--(?:EXP_META:([\s\S]*?)|TWD:(\d+)(?:,FX:([\d.]+))?)-->/);

  let customTwd: number | undefined;
  let customFx: number | undefined;
  let proxyAmount: number | undefined;
  let proxyTwd: number | undefined;
  let taxRefund: number | undefined;
  let taxRefundTwd: number | undefined;
  let taxRefundSplit: Record<string, number> | undefined;
  let realAmount: number | undefined;
  let realTwd: number | undefined;
  let proxyShoppingRows: number[] | undefined;
  let date: string | undefined;
  let accId: string | undefined;

  if (metaMatch) {
    if (metaMatch[1]) {
      const pairs = metaMatch[1].split(',');
      pairs.forEach((p) => {
        const [k, v] = p.split('=');
        if (!k || !v) return;
        const key = k.trim().toUpperCase();
        const val = v.trim();
        if (key === 'TWD') customTwd = parseFloat(val);
        else if (key === 'FX') customFx = parseFloat(val);
        else if (key === 'PROXY_AMT') proxyAmount = parseFloat(val);
        else if (key === 'PROXY_TWD') proxyTwd = parseFloat(val);
        else if (key === 'TAX_REFUND') taxRefund = parseFloat(val);
        else if (key === 'TAX_REFUND_TWD') taxRefundTwd = parseFloat(val);
        else if (key === 'TAX_SPLIT') {
          const map: Record<string, number> = {};
          val.split(/[|;]/).forEach((entry) => {
            const [n, a] = entry.split(/[:：]/);
            const cleanName = (n || '').trim();
            const num = parseFloat(a);
            if (cleanName && Number.isFinite(num) && num >= 0) {
              map[cleanName] = num;
            }
          });
          if (Object.keys(map).length > 0) taxRefundSplit = map;
        }
        else if (key === 'REAL_AMT') realAmount = parseFloat(val);
        else if (key === 'REAL_TWD') realTwd = parseFloat(val);
        else if (key === 'DATE') date = val;
        else if (key === 'ACC_ID') accId = val;
        else if (key === 'PROXY_ROWS') {
          proxyShoppingRows = val.split(/[|;]/).map((n) => parseInt(n, 10)).filter(Boolean);
        }
      });
    } else if (metaMatch[2]) {
      customTwd = parseFloat(metaMatch[2]);
      if (metaMatch[3]) customFx = parseFloat(metaMatch[3]);
    }
  }

  const clean = rawNote
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[(?:折算|含代購|代購墊付|退稅)[^\]]*\]/g, '')
    .trim();

  return {
    customTwd: customTwd && !isNaN(customTwd) ? customTwd : undefined,
    customFx: customFx && !isNaN(customFx) ? customFx : undefined,
    proxyAmount: proxyAmount && !isNaN(proxyAmount) ? proxyAmount : undefined,
    proxyTwd: proxyTwd && !isNaN(proxyTwd) ? proxyTwd : undefined,
    taxRefund: taxRefund && !isNaN(taxRefund) ? taxRefund : undefined,
    taxRefundTwd: taxRefundTwd && !isNaN(taxRefundTwd) ? taxRefundTwd : undefined,
    taxRefundSplit,
    realAmount: realAmount !== undefined && !isNaN(realAmount) ? realAmount : undefined,
    realTwd: realTwd !== undefined && !isNaN(realTwd) ? realTwd : undefined,
    proxyShoppingRows,
    date,
    accId,
    cleanNote: clean,
  };
}

/** 建構記帳備註中繼標記 */
export function buildExpenseNote(
  userNote: string,
  meta: {
    customTwd?: number;
    customFx?: number;
    proxyAmount?: number;
    proxyTwd?: number;
    taxRefund?: number;
    taxRefundTwd?: number;
    taxRefundSplit?: Record<string, number>;
    realAmount?: number;
    realTwd?: number;
    proxyShoppingRows?: number[];
    date?: string;
    accId?: string;
  }
): string {
  const metaParts: string[] = [];
  if (meta.customTwd !== undefined && meta.customTwd > 0) metaParts.push(`TWD=${meta.customTwd}`);
  if (meta.customFx !== undefined && meta.customFx > 0) metaParts.push(`FX=${meta.customFx.toFixed(4)}`);
  if (meta.proxyAmount !== undefined && meta.proxyAmount > 0) metaParts.push(`PROXY_AMT=${meta.proxyAmount}`);
  if (meta.proxyTwd !== undefined && meta.proxyTwd > 0) metaParts.push(`PROXY_TWD=${meta.proxyTwd}`);
  if (meta.taxRefund !== undefined && meta.taxRefund > 0) metaParts.push(`TAX_REFUND=${meta.taxRefund}`);
  if (meta.taxRefundTwd !== undefined && meta.taxRefundTwd > 0) metaParts.push(`TAX_REFUND_TWD=${meta.taxRefundTwd}`);
  if (meta.taxRefund !== undefined && meta.taxRefund > 0 && meta.taxRefundSplit) {
    const entries = Object.entries(meta.taxRefundSplit)
      .filter(([name, amt]) => name.trim() && Number.isFinite(amt) && amt >= 0)
      .map(([name, amt]) => `${name.trim()}:${Math.round(amt * 100) / 100}`);
    if (entries.length > 0) {
      metaParts.push(`TAX_SPLIT=${entries.join('|')}`);
    }
  }
  if (meta.realAmount !== undefined && meta.realAmount >= 0) metaParts.push(`REAL_AMT=${meta.realAmount}`);
  if (meta.realTwd !== undefined && meta.realTwd >= 0) metaParts.push(`REAL_TWD=${meta.realTwd}`);
  if (meta.date) metaParts.push(`DATE=${meta.date}`);
  if (meta.accId) metaParts.push(`ACC_ID=${meta.accId}`);
  if (meta.proxyShoppingRows && meta.proxyShoppingRows.length > 0) {
    metaParts.push(`PROXY_ROWS=${meta.proxyShoppingRows.join('|')}`);
  }

  if (metaParts.length === 0) return userNote.trim();

  const commentTag = `<!--EXP_META:${metaParts.join(',')}-->`;

  const labelParts: string[] = [];
  if (meta.customTwd) labelParts.push(`折算 NT$${meta.customTwd}`);
  if (meta.proxyTwd) labelParts.push(`代購墊付 NT$${meta.proxyTwd}`);
  if (meta.taxRefundTwd) labelParts.push(`退稅 NT$${meta.taxRefundTwd}`);
  const label = labelParts.length > 0 ? `[${labelParts.join(' | ')}]` : '';

  const cleanUserNote = userNote.trim();
  const visiblePart = label ? (cleanUserNote ? `${label} ${cleanUserNote}` : label) : cleanUserNote;
  return `${commentTag}${visiblePart}`;
}

/** 計算任一單位的換算台幣金額（自動支援正反向匯率，如 1 TWD = 5 JPY 或 1 JPY = 0.2 TWD） */
export function computeTwdAmount(amt: number, curr: string, fxRate: number, foreignCurrencyCode: string): number {
  if (!curr || curr === 'TWD') return amt;
  const targetCode = (foreignCurrencyCode || '').toUpperCase();
  if (!targetCode || targetCode === 'TWD') return amt;
  const numRate = Number(fxRate) || 1;
  const isReverseCurrency = ['JPY', 'KRW', 'VND', 'IDR'].includes(targetCode);

  if (isReverseCurrency) {
    if (numRate > 1) {
      // 使用者輸入 5.0 (代表 1 TWD = 5 JPY)
      return amt / numRate;
    } else {
      // 使用者輸入 0.20 (代表 1 JPY = 0.20 TWD)
      return amt * numRate;
    }
  } else {
    // USD / EUR / GBP 等強勢貨幣
    if (numRate < 1) {
      return amt / numRate;
    }
    return amt * numRate;
  }
}

/** 格式化外幣匯率提示標籤 */
export function formatFxRateLabel(fxRate: number, foreignCurrencyCode: string): string {
  const code = (foreignCurrencyCode || '').toUpperCase();
  if (!code || code === 'TWD') return '';
  const numRate = Number(fxRate) || 1;
  const isReverseCurrency = ['JPY', 'KRW', 'VND', 'IDR'].includes(code);

  if (isReverseCurrency) {
    let twdToForeign = numRate > 1 ? numRate : (1 / numRate);
    twdToForeign = Number(parseFloat(twdToForeign.toFixed(4)));
    return `1 TWD ≈ ${twdToForeign} ${code}`;
  } else {
    let foreignToTwd = numRate < 1 ? (1 / numRate) : numRate;
    foreignToTwd = Number(parseFloat(foreignToTwd.toFixed(4)));
    return `1 ${code} ≈ ${foreignToTwd} TWD`;
  }
}

/** 解析 split 欄位，支援 '均分' / 'Both' / 'ALL' / 單人名 ('Jo') 或權重格式 ('Jo:2,Will:1') */
export function parseSplitWeights(splitStr: string, members: string[]): Record<string, number> {
  const weights: Record<string, number> = {};
  const trimmed = (splitStr || '').trim();
  const EXCLUDED_KEYWORDS = ['公用', '公用錢包', '均分', 'Both', 'ALL', '全體均分', '僅公用'];

  if (!trimmed || EXCLUDED_KEYWORDS.includes(trimmed)) {
    members.forEach((m) => { weights[m] = 1; });
    return weights;
  }

  if (trimmed.includes(':') || trimmed.includes('：')) {
    const parts = trimmed.split(/[,，]+/);
    parts.forEach((part) => {
      const [name, weightStr] = part.split(/[:：]/);
      const cleanName = (name || '').trim();
      const parsedW = parseFloat(weightStr);
      const w = Number.isFinite(parsedW) ? parsedW : 1;
      if (cleanName) weights[cleanName] = w;
    });
    members.forEach((m) => {
      if (weights[m] === undefined) weights[m] = 0;
    });
    return weights;
  }

  // 單一人名 (例如 'Jo')
  members.forEach((m) => {
    weights[m] = m === trimmed ? 1 : 0;
  });
  return weights;
}

/** 格式化費用列表顯示之分擔標籤 (例如 "均分"、"Jo ¥9,200 · Will ¥5,800" 或 "Jo 2份 · Will 1份") */
export function formatSplitLabel(splitStr: string, members: string[], currency?: string): string {
  const weights = parseSplitWeights(splitStr, members);
  const activeMembers = Object.keys(weights).filter((m) => weights[m] > 0);

  if (activeMembers.length === 0) return '均分';

  // 判斷是否為實際指定金額格式（任一數值 >= 10 或含小數）
  const isAmountFormat = activeMembers.some((m) => weights[m] >= 10 || !Number.isInteger(weights[m]));
  if (isAmountFormat) {
    return activeMembers
      .map((m) => `${m} ${currency ? formatCurrencyAmount(weights[m], currency) : `$${weights[m].toLocaleString()}`}`)
      .join(' · ');
  }

  const isAllEqual = activeMembers.length === members.length && activeMembers.every((m) => weights[m] === weights[activeMembers[0]]);
  if (isAllEqual) {
    if (weights[activeMembers[0]] > 1) {
      return `均分 (各 ${weights[activeMembers[0]]} 份)`;
    }
    return '均分';
  }

  if (activeMembers.length === 1) {
    return `${activeMembers[0]} 獨享`;
  }

  return activeMembers.map((m) => `${m} ${weights[m]}份`).join(' · ');
}

/** 取得有效分擔權重：若已有退稅且手動微調各人退稅後金額，優先採用之；否則依原始 split 計算 */
export function getEffectiveSplitWeights(
  splitStr: string | undefined,
  meta: Pick<ExpenseMeta, 'taxRefund' | 'taxRefundSplit'>,
  members: string[]
): Record<string, number> {
  if (meta.taxRefund && meta.taxRefund > 0 && meta.taxRefundSplit) {
    const entries = Object.entries(meta.taxRefundSplit);
    const total = entries.reduce((sum, [, v]) => sum + (v > 0 ? v : 0), 0);
    if (total > 0) {
      const weights: Record<string, number> = {};
      members.forEach((m) => { weights[m] = 0; });
      entries.forEach(([name, v]) => {
        weights[name] = v > 0 ? v : 0;
      });
      return weights;
    }
  }
  return parseSplitWeights((splitStr || '').trim() || '均分', members);
}

/** 計算各分擔成員之原幣與台幣份額（僅回傳權重 > 0 之成員；若有手動微調退稅後金額則直接採用） */
export function computeSplitShares(
  splitStr: string,
  members: string[],
  netForeignAmount: number,
  netTwdAmount: number,
  customTaxSplit?: Record<string, number>
): { name: string; foreign: number; twd: number }[] {
  if (customTaxSplit) {
    const activeEntries = Object.entries(customTaxSplit).filter(([, v]) => Number.isFinite(v) && v > 0);
    const customTotal = activeEntries.reduce((sum, [, v]) => sum + v, 0);
    if (customTotal > 0) {
      return activeEntries.map(([name, val]) => ({
        name,
        foreign: Math.round(val * 100) / 100,
        twd: Math.round(netTwdAmount * (val / customTotal)),
      }));
    }
  }
  const weights = parseSplitWeights(splitStr, members);
  const activeMembers = Object.keys(weights).filter((m) => weights[m] > 0);
  const totalWeight = activeMembers.reduce((sum, m) => sum + weights[m], 0);
  if (totalWeight <= 0) return [];
  return activeMembers.map((name) => {
    const ratio = weights[name] / totalWeight;
    return {
      name,
      foreign: Math.round(netForeignAmount * ratio * 100) / 100,
      twd: Math.round(netTwdAmount * ratio),
    };
  });
}

const ZERO_DECIMAL_CURRENCIES = ['TWD', 'JPY', 'KRW', 'VND', 'IDR'];

const CURRENCY_SYMBOLS: Record<string, string> = {
  TWD: 'NT$',
  JPY: '¥',
  USD: '$',
  EUR: '€',
  KRW: '₩',
  GBP: '£',
  THB: '฿',
  HKD: 'HK$',
  SGD: 'S$',
  AUD: 'A$',
  CAD: 'C$',
  CNY: '¥',
};

/** 統一幣別金額格式化（例：JPY → ¥5,736、TWD → NT$1,200、USD → $45.5） */
export function formatCurrencyAmount(amount: number, currency: string): string {
  const curr = (currency || 'TWD').toUpperCase();
  const isZeroDecimal = ZERO_DECIMAL_CURRENCIES.includes(curr);
  const numStr = (isZeroDecimal ? Math.round(amount) : Math.round(amount * 100) / 100).toLocaleString();
  const sym = CURRENCY_SYMBOLS[curr];
  return sym ? `${sym}${numStr}` : `${numStr} ${curr}`;
}

/** 格式化各成員原幣分擔字串（精簡無冗詞；無小數幣別如 JPY/TWD 自動四捨五入取整） */
export function formatSharesOriginal(
  shares: { name: string; foreign: number; twd: number }[],
  currency: string
): string {
  return shares.map((s) => `${s.name} ${formatCurrencyAmount(s.foreign, currency)}`).join(' · ');
}

/** 獲取記帳項目的標準排序日期 (YYYY-MM-DD) */
export function getExpenseSortDate(exp: ExpenseItem): string {
  const meta = parseExpenseMeta(exp.note);
  const rawDate = (exp.date || meta.date || '').trim();
  if (!rawDate) return '';
  const normalized = rawDate.replace(/\//g, '-');
  return normalized.length >= 10 ? normalized.slice(0, 10) : normalized;
}

/** 獲取記帳項目的排序金額（若篩選成員則計算該成員應負擔份額，否則為實質自用總額換算台幣） */
export function getExpenseSortAmount(
  exp: ExpenseItem,
  selectedMemberFilter: string | null,
  activeForeignCode: string,
  fxRate: number,
  members: string[]
): number {
  const amt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
  const expCurr = (exp.currency || activeForeignCode).toUpperCase();
  const meta = parseExpenseMeta(exp.note);
  const rawBillTwd = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeForeignCode);
  const realTripTwd = meta.realTwd !== undefined ? meta.realTwd : rawBillTwd;

  if (selectedMemberFilter) {
    const weights = getEffectiveSplitWeights(exp.split, meta, members);
    const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
    const memberWeight = weights[selectedMemberFilter] || 0;
    if (totalWeight > 0 && memberWeight > 0) {
      return realTripTwd * (memberWeight / totalWeight);
    }
    return 0;
  }

  return realTripTwd;
}

export const ExpensesTab: React.FC<ExpensesTabProps> = ({
  data,
  shopping,
  accommodations = [],
  fxRate = 1,
  foreignCurrency = '',
  companions = 'Jo, Will',
  timezone,
  budgetCaps = {},
  customCategories = [],
  onOpenBudgetModal,
  onRecordAccommodationExpense,
  onSkipAccommodationAutoExpense,
  onAddExpense,
  onDeleteExpense,
  onOpenModal,
  onUpdateShoppingPrice,
  onToggleShopping,
}) => {
  const categoryLabelMap = React.useMemo(() => {
    const map: Record<string, string> = { ...CATEGORY_EMOJIS };
    customCategories.forEach((c) => {
      if (c.emoji && c.label) map[c.emoji] = c.label;
    });
    return map;
  }, [customCategories]);
  const hasForeignCurrency = Boolean(foreignCurrency && foreignCurrency.toUpperCase() !== 'TWD');
  const activeForeignCode = hasForeignCurrency ? foreignCurrency.toUpperCase() : 'TWD';
  const fxLabel = hasForeignCurrency ? formatFxRateLabel(fxRate, activeForeignCode) : '';
  const shoppingPlannedTwd = shopping.reduce(
    (total, item) => total + computeTwdAmount(getShoppingItemTotal(item), activeForeignCode, fxRate, activeForeignCode),
    0,
  );
  const shoppingActualTwd = data.reduce((total, expense) => {
    if (expense.category !== '🛒') return total;
    const meta = parseExpenseMeta(expense.note);
    const rawTwd = meta.customTwd || computeTwdAmount(expense.amount || 0, expense.currency, fxRate, activeForeignCode);
    const realTwd = meta.realTwd !== undefined ? meta.realTwd : rawTwd;
    return total + realTwd;
  }, 0);

  // 解析同行人員清單（排除公用與分帳關鍵字）
  const companionSet = new Set<string>();
  const EXCLUDED_KEYWORDS = ['公用', '公用錢包', '均分', 'Both', 'ALL', '全體均分', '僅公用'];

  if (companions) {
    companions.split(/[\n,，]+/).forEach((p) => {
      const trimmed = p.trim();
      if (trimmed && !EXCLUDED_KEYWORDS.includes(trimmed)) {
        companionSet.add(trimmed);
      }
    });
  }
  // 如果舊資料有非清單內的人員，自動補充進去（排除公用與關鍵字，並排除帶有冒號權重之字串）
  data.forEach((exp) => {
    const p = (exp.paidBy || '').trim();
    const s = (exp.split || '').trim();
    if (p && !EXCLUDED_KEYWORDS.includes(p) && !p.includes(':') && !p.includes('：')) companionSet.add(p);
    if (s && !EXCLUDED_KEYWORDS.includes(s) && !s.includes(':') && !s.includes('：')) companionSet.add(s);
  });
  const members = Array.from(companionSet).length > 0 ? Array.from(companionSet) : ['Jo', 'Will'];

  // 提取購物清單中所有代購品項
  const availableProxyItems = React.useMemo(() => {
    const list: {
      rowIndex: number;
      id?: string;
      itemName: string;
      personName: string;
      quantity: number;
      price: number;
      totalForeign: number;
      isDone: boolean;
      owner?: string;
    }[] = [];

    shopping.forEach((s) => {
      const tags = parseRecipientTags(s.forWhom, members);
      const price = s.price || 0;
      tags.forEach((tag) => {
        if (tag.isProxy) {
          const qty = tag.quantity || 1;
          const owner = tag.owner || inferOwnerFromName(tag.name, members);
          list.push({
            rowIndex: s.rowIndex,
            id: s.id,
            itemName: s.item,
            personName: tag.name,
            quantity: qty,
            price: price,
            totalForeign: price * qty,
            isDone: !!s.isDone,
            owner,
          });
        }
      });
    });
    return list;
  }, [shopping, members]);

  // Form states
  const [item, setItem] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<string>(activeForeignCode);
  const [category, setCategory] = useState('🍔');
  const [paidBy, setPaidBy] = useState<string>(members[0] || 'Jo');
  const [splitMode, setSplitMode] = useState<'equal' | 'weighted' | 'exact' | 'single'>('equal');
  const [selectedSingleMember, setSelectedSingleMember] = useState<string>(members[0] || 'Jo');
  const [memberWeights, setMemberWeights] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    members.forEach((m) => { initial[m] = 1; });
    return initial;
  });
  const [memberAmounts, setMemberAmounts] = useState<Record<string, string>>({});
  const [customTwd, setCustomTwd] = useState('');
  const [hasProxy, setHasProxy] = useState(false);
  const [selectedProxyRows, setSelectedProxyRows] = useState<number[]>([]);
  const [date, setDate] = useState(() => getTodayInTimezone(timezone));
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isMatrixOpen, setIsMatrixOpen] = useState(true);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);
  const [selectedMemberFilter, setSelectedMemberFilter] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<'date' | 'amount'>('date');
  const [keywordFilter, setKeywordFilter] = useState<string>('');
  const [isTaxRefundOpen, setIsTaxRefundOpen] = useState(false);
  const [isUnrecordedHotelsOpen, setIsUnrecordedHotelsOpen] = useState(false);
  const [isSettlementHistoryOpen, setIsSettlementHistoryOpen] = useState(false);

  // 當時區變更時同步預設消費日期
  useEffect(() => {
    setDate(getTodayInTimezone(timezone));
  }, [timezone]);

  // 當外幣設定變更時同步預設外幣代碼
  useEffect(() => {
    setCurrency(activeForeignCode);
  }, [activeForeignCode]);

  // 當同行人員改變時，若目前選擇的付款人不符，重置為第一個，並更新權重物件
  useEffect(() => {
    if (!members.includes(paidBy)) {
      setPaidBy(members[0] || 'Jo');
    }
    setMemberWeights((prev) => {
      const next: Record<string, number> = {};
      members.forEach((m) => {
        next[m] = prev[m] ?? 1;
      });
      return next;
    });
  }, [companions]);

  // 動態多人群體分帳計算
  let totalTWD = 0;
  let totalTaxRefundTwd = 0;
  const paidTWD: Record<string, number> = {};
  const shareTWD: Record<string, number> = {};
  const proxyFrontedTWD: Record<string, number> = {};
  const proxyOwedTWD: Record<string, number> = {};
  const settlementOffsetTWD: Record<string, number> = {};
  // 類別 × 旅伴花費透視統計 (Category x Person Breakdown)
  const categoryPersonShares: Record<string, Record<string, number>> = {};
  const categoryTotals: Record<string, number> = {};

  members.forEach((m) => {
    paidTWD[m] = 0;
    shareTWD[m] = 0;
    proxyFrontedTWD[m] = 0;
    proxyOwedTWD[m] = 0;
    settlementOffsetTWD[m] = 0;
  });

  const shoppingMap = new Map<number, ShoppingItem>();
  shopping.forEach((s) => shoppingMap.set(s.rowIndex, s));

  data.forEach((exp) => {
    let amt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
    const expCurr = (exp.currency || activeForeignCode).toUpperCase();
    const meta = parseExpenseMeta(exp.note);

    // 處理系統結清對沖紀錄
    if (exp.item && exp.item.includes('系統結清')) {
      const settleAmtTWD = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeForeignCode);
      if (exp.paidBy && settlementOffsetTWD[exp.paidBy] !== undefined) {
        settlementOffsetTWD[exp.paidBy] += settleAmtTWD;
      }
      if (exp.split && settlementOffsetTWD[exp.split] !== undefined) {
        settlementOffsetTWD[exp.split] -= settleAmtTWD;
      }
      return;
    }

    const rawBillTwd = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeForeignCode);
    // 自用真實旅費金額（若有代購或退稅扣除，只計算淨額 realTwd）：
    const realTripTwd = meta.realTwd !== undefined ? meta.realTwd : rawBillTwd;
    if (meta.taxRefundTwd && meta.taxRefundTwd > 0) {
      totalTaxRefundTwd += meta.taxRefundTwd;
    }

    // 累計全旅程總花費：只計算自用真實旅費，徹底與外人代購代墊款脫鉤
    totalTWD += realTripTwd;

    // 累計付款金額（付款人墊付的旅費，扣除外人代購墊付款，外人代購由代購請款區向委託人請款）
    const payer = exp.paidBy ? exp.paidBy.trim() : members[0];
    if (paidTWD[payer] !== undefined) {
      paidTWD[payer] += realTripTwd;
    }

    // 累計應分攤金額（各旅伴只分攤自用真實旅費 realTripTwd）
    const weights = getEffectiveSplitWeights(exp.split, meta, members);
    const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);

    // 累計類別 × 旅伴真實自用花費
    if (realTripTwd > 0) {
      const cat = exp.category || '❔';
      if (!categoryPersonShares[cat]) {
        categoryPersonShares[cat] = {};
        members.forEach((m) => { categoryPersonShares[cat][m] = 0; });
        categoryTotals[cat] = 0;
      }
      categoryTotals[cat] += realTripTwd;

      if (totalWeight > 0) {
        members.forEach((m) => {
          const w = weights[m] || 0;
          const memberShare = realTripTwd * (w / totalWeight);
          categoryPersonShares[cat][m] = (categoryPersonShares[cat][m] || 0) + memberShare;
        });
      }
    }

    if (totalWeight > 0) {
      members.forEach((m) => {
        const w = weights[m] || 0;
        const memberShare = realTripTwd * (w / totalWeight);
        shareTWD[m] = (shareTWD[m] || 0) + memberShare;
      });
    }

    // --- 處理跨旅伴代購代墊款 (Three-Way Proxy Settlement) ---
    if (meta.proxyShoppingRows && meta.proxyShoppingRows.length > 0) {
      const proxyItemsInExp: { itemForeign: number; owner: string }[] = [];
      meta.proxyShoppingRows.forEach((rIdx) => {
        const s = shoppingMap.get(rIdx);
        if (!s) return;
        const tags = parseRecipientTags(s.forWhom, members);
        const price = s.price || 0;
        tags.forEach((tag) => {
          if (tag.isProxy) {
            const foreignVal = price * tag.quantity;
            const owner = tag.owner || inferOwnerFromName(tag.name, members);
            proxyItemsInExp.push({ itemForeign: foreignVal, owner });
          }
        });
      });

      const totalForeignInExp = proxyItemsInExp.reduce((sum, p) => sum + p.itemForeign, 0);
      const taxRefundRatio = meta.taxRefund && amt > 0 ? Math.min(1, meta.taxRefund / amt) : 0;

      proxyItemsInExp.forEach((p) => {
        let itemTwd = 0;
        if (meta.proxyTwd !== undefined && totalForeignInExp > 0) {
          itemTwd = Math.round(meta.proxyTwd * (p.itemForeign / totalForeignInExp));
        } else if (meta.customFx) {
          itemTwd = Math.round(p.itemForeign * meta.customFx);
        } else {
          itemTwd = Math.round(computeTwdAmount(p.itemForeign, expCurr, fxRate, activeForeignCode));
        }
        if (taxRefundRatio > 0) {
          itemTwd = Math.round(itemTwd * (1 - taxRefundRatio));
        }

        // 若代購歸屬人與刷卡付款人不同，付款人代墊、歸屬人應給付
        if (p.owner && p.owner !== payer && members.includes(p.owner) && members.includes(payer)) {
          proxyFrontedTWD[payer] = (proxyFrontedTWD[payer] || 0) + itemTwd;
          proxyOwedTWD[p.owner] = (proxyOwedTWD[p.owner] || 0) + itemTwd;
        }
      });
    }
  });

  // 依消費總額由大到小排序類別
  const sortedCategories = Object.keys(categoryTotals).sort(
    (a, b) => (categoryTotals[b] || 0) - (categoryTotals[a] || 0)
  );

  // 個人預算上限顯示對象（優先跟隨目前篩選成員，否則預設 Jo）
  const defaultCapMember = members.includes('Jo') ? 'Jo' : members[0];
  const activeCapMember = selectedMemberFilter || defaultCapMember;
  const activeMemberCaps = budgetCaps?.[activeCapMember] || {};
  const CAP_DISPLAY_ORDER = ['🛒', '🍔', '⚾', '❔'];
  const activeCappedCategories = Object.keys(activeMemberCaps)
    .filter((cat) => (activeMemberCaps[cat] || 0) > 0)
    .sort((a, b) => {
      const idxA = CAP_DISPLAY_ORDER.indexOf(a);
      const idxB = CAP_DISPLAY_ORDER.indexOf(b);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });
  const hasAnyBudgetCaps = Object.values(budgetCaps || {}).some((mCaps) =>
    Object.values(mCaps || {}).some((v) => v > 0)
  );

  // 已確認但尚未轉為正式記帳的住宿清單（避免與已記帳重複計算）
  const recordedAccIds = new Set<string>();
  data.forEach((exp) => {
    const meta = parseExpenseMeta(exp.note);
    if (meta.accId) recordedAccIds.add(meta.accId);
  });

  const unrecordedHotels = accommodations
    .filter(
      (acc) =>
        acc.status === 'confirmed' &&
        (acc.price || 0) > 0 &&
        !acc.skipAutoExpense &&
        !recordedAccIds.has(acc.id)
    )
    .map((acc) => {
      const curr = (acc.currency || activeForeignCode).toUpperCase();
      const totalTwd = Math.round(computeTwdAmount(acc.price || 0, curr, fxRate, activeForeignCode));
      const memberShareTwd = Math.round(totalTwd / Math.max(1, members.length));
      return { acc, totalTwd, memberShareTwd };
    });

  // 整趟個人預計總花費 = 未設上限分類實績(剛需) + 已確認待記帳住宿個人預估 + 有設上限分類 max(已花, 上限)
  const uncappedActualTwd = Object.keys(categoryPersonShares).reduce((sum, cat) => {
    if ((activeMemberCaps[cat] || 0) > 0) return sum;
    return sum + (categoryPersonShares[cat]?.[activeCapMember] || 0);
  }, 0);
  const cappedProjectedTwd = activeCappedCategories.reduce((sum, cat) => {
    const cap = activeMemberCaps[cat] || 0;
    const spent = categoryPersonShares[cat]?.[activeCapMember] || 0;
    return sum + Math.max(spent, cap);
  }, 0);
  const unrecordedHotelShareTwd = unrecordedHotels.reduce((sum, h) => sum + h.memberShareTwd, 0);
  const projectedTotalTwd = Math.round(uncappedActualTwd + cappedProjectedTwd + unrecordedHotelShareTwd);

  // 提取所有系統結清（轉帳對沖）紀錄，供結算卡片展開檢視、編輯或刪除
  const settlementRecords = data
    .filter((exp) => exp.item && exp.item.includes('系統結清'))
    .sort((a, b) => (b.rowIndex || 0) - (a.rowIndex || 0));

  // 支援依類別與成員個人花費篩選下方明細，並依指定模式（日期新到舊 / 金額大到小）排序
  const filteredExpenses = data
    .filter((exp) => {
      if (exp.item && exp.item.includes('系統結清')) return false;

      // 類別篩選
      if (selectedCategoryFilter && (exp.category || '❔') !== selectedCategoryFilter) {
        return false;
      }

      // 關鍵字篩選（比對品項名稱與備註文字）
      if (keywordFilter.trim()) {
        const kw = keywordFilter.trim().toLowerCase();
        const meta = parseExpenseMeta(exp.note);
        const inItem = (exp.item || '').toLowerCase().includes(kw);
        const inNote = meta.cleanNote.toLowerCase().includes(kw);
        if (!inItem && !inNote) return false;
      }

      // 成員個人花費篩選 (含僅該人或分攤中有該人份額)
      if (selectedMemberFilter) {
        const amt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
        const expCurr = (exp.currency || activeForeignCode).toUpperCase();
        const meta = parseExpenseMeta(exp.note);
        const rawBillTwd = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeForeignCode);
        const realTripTwd = meta.realTwd !== undefined ? meta.realTwd : rawBillTwd;
        if (realTripTwd <= 0) return false;

        const weights = getEffectiveSplitWeights(exp.split, meta, members);
        const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
        const memberWeight = weights[selectedMemberFilter] || 0;
        if (memberWeight <= 0 || totalWeight <= 0) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (sortMode === 'amount') {
        const amtA = getExpenseSortAmount(a, selectedMemberFilter, activeForeignCode, fxRate, members);
        const amtB = getExpenseSortAmount(b, selectedMemberFilter, activeForeignCode, fxRate, members);
        if (Math.abs(amtB - amtA) > 0.01) {
          return amtB - amtA;
        }
      }

      // 預設或金額相同時，依消費日期新到舊 (最新在最上面)
      const dateA = getExpenseSortDate(a);
      const dateB = getExpenseSortDate(b);
      const dateDiff = dateB.localeCompare(dateA);
      if (dateDiff !== 0) return dateDiff;

      // 日期相同時，依建立順序 (rowIndex 倒序，新建立在上)
      return (b.rowIndex || 0) - (a.rowIndex || 0);
    });

  // 計算目前篩選條件下的總額 (若篩選成員，顯示該成員在篩選條件下的負擔總額)
  let filteredSubtotalTwd = totalTWD;
  if (keywordFilter.trim()) {
    // 關鍵字篩選時，直接從 filteredExpenses 重算加總
    filteredSubtotalTwd = Math.round(filteredExpenses.reduce((acc, exp) => {
      const a = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
      const c = (exp.currency || activeForeignCode).toUpperCase();
      const m = parseExpenseMeta(exp.note);
      if (selectedMemberFilter) {
        const rawBill = m.customTwd || computeTwdAmount(a, c, fxRate, activeForeignCode);
        const realTripTwd = m.realTwd !== undefined ? m.realTwd : rawBill;
        const weights = getEffectiveSplitWeights(exp.split, m, members);
        const totalW = Object.values(weights).reduce((s, v) => s + v, 0);
        const mW = weights[selectedMemberFilter] || 0;
        return acc + (totalW > 0 ? realTripTwd * (mW / totalW) : 0);
      }
      const rawBill = m.customTwd || computeTwdAmount(a, c, fxRate, activeForeignCode);
      return acc + (m.realTwd !== undefined ? m.realTwd : rawBill);
    }, 0));
  } else if (selectedMemberFilter && selectedCategoryFilter) {
    filteredSubtotalTwd = Math.round(categoryPersonShares[selectedCategoryFilter]?.[selectedMemberFilter] || 0);
  } else if (selectedMemberFilter) {
    filteredSubtotalTwd = Math.round(shareTWD[selectedMemberFilter] || 0);
  } else if (selectedCategoryFilter) {
    filteredSubtotalTwd = Math.round(categoryTotals[selectedCategoryFilter] || 0);
  }

  // 計算每人淨餘額 (+ 表示溢付/應收，- 表示欠款/應付)
  const netBalances: Record<string, number> = {};
  members.forEach((m) => {
    netBalances[m] =
      (paidTWD[m] || 0) - (shareTWD[m] || 0) +
      (proxyFrontedTWD[m] || 0) - (proxyOwedTWD[m] || 0) +
      (settlementOffsetTWD[m] || 0);
  });

  // 生成結算指示 (債務撮合演算法)
  const debtors: { name: string; amount: number }[] = [];
  const creditors: { name: string; amount: number }[] = [];

  members.forEach((m) => {
    const bal = Math.round(netBalances[m] || 0);
    if (bal < -1) debtors.push({ name: m, amount: Math.abs(bal) });
    else if (bal > 1) creditors.push({ name: m, amount: bal });
  });

  const settlementInstructions: string[] = [];
  let dIdx = 0;
  let cIdx = 0;

  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];
    const settleAmt = Math.min(debtor.amount, creditor.amount);

    if (settleAmt > 1) {
      settlementInstructions.push(`${debtor.name} 應給 ${creditor.name} $${settleAmt.toLocaleString()}`);
    }

    debtor.amount -= settleAmt;
    creditor.amount -= settleAmt;

    if (debtor.amount <= 1) dIdx++;
    if (creditor.amount <= 1) cIdx++;
  }

  // 解析購物清單中所有代購項目（含已買與待買）
  interface ProxyReceivableItem {
    rowIndex: number;
    itemName: string;
    quantity: number;
    unitPrice: number;
    totalForeign: number;
    totalTwd: number;
    isDone: boolean;
    hasLinkedFx?: boolean;
    hasTaxRefund?: boolean;
    payer?: string;
    owner: string;
  }

  const [copiedPerson, setCopiedPerson] = useState<string | null>(null);
  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);
  const [editPriceVal, setEditPriceVal] = useState<string>('');
  const proxyReceivables: Record<string, ProxyReceivableItem[]> = {};
  let totalProxyTwd = 0;
  let totalProxyForeign = 0;
  let purchasedProxyTwd = 0;
  let purchasedProxyForeign = 0;
  let personalShoppingPlannedTwd = 0;

  // 建立代購品項與實際刷卡匯率、退稅比例的對照表 (從已記帳項目中提取)
  const proxyItemEffectiveFxMap = new Map<number, { customFx?: number; payer?: string; taxRefundRatio?: number }>();
  data.forEach((exp) => {
    const meta = parseExpenseMeta(exp.note);
    const expAmt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
    const taxRefundRatio = meta.taxRefund && expAmt > 0 ? Math.min(1, meta.taxRefund / expAmt) : 0;
    if (meta.proxyShoppingRows && meta.proxyShoppingRows.length > 0) {
      meta.proxyShoppingRows.forEach((rowIdx) => {
        proxyItemEffectiveFxMap.set(rowIdx, {
          customFx: meta.customFx,
          payer: exp.paidBy,
          taxRefundRatio,
        });
      });
    }
  });

  shopping.forEach((sItem) => {
    const tags = parseRecipientTags(sItem.forWhom, members);
    const price = sItem.price || 0;

    tags.forEach((tag) => {
      const rawItemForeign = price * tag.quantity;
      const linkedExpenseFx = proxyItemEffectiveFxMap.get(sItem.rowIndex);
      const hasLinkedFx = !!(linkedExpenseFx && linkedExpenseFx.customFx);
      const taxRefundRatio = linkedExpenseFx?.taxRefundRatio || 0;
      const hasTaxRefund = taxRefundRatio > 0;
      const rawItemTwd = hasLinkedFx
        ? Math.round(rawItemForeign * linkedExpenseFx.customFx!)
        : Math.round(computeTwdAmount(rawItemForeign, activeForeignCode, fxRate, activeForeignCode));
      const itemForeign = hasTaxRefund ? Math.round(rawItemForeign * (1 - taxRefundRatio) * 100) / 100 : rawItemForeign;
      const itemTwd = hasTaxRefund ? Math.round(rawItemTwd * (1 - taxRefundRatio)) : rawItemTwd;

      if (tag.isProxy) {
        const personName = tag.name.trim();
        if (!personName) return;

        if (!proxyReceivables[personName]) {
          proxyReceivables[personName] = [];
        }

        const owner = tag.owner || inferOwnerFromName(tag.name, members);

        proxyReceivables[personName].push({
          rowIndex: sItem.rowIndex,
          itemName: sItem.item,
          quantity: tag.quantity,
          unitPrice: price,
          totalForeign: itemForeign,
          totalTwd: itemTwd,
          isDone: !!sItem.isDone,
          hasLinkedFx,
          hasTaxRefund,
          payer: linkedExpenseFx?.payer,
          owner,
        });

        totalProxyForeign += itemForeign;
        totalProxyTwd += itemTwd;
        if (sItem.isDone) {
          purchasedProxyForeign += itemForeign;
          purchasedProxyTwd += itemTwd;
        }
      } else {
        personalShoppingPlannedTwd += itemTwd;
      }
    });
  });

  const hasProxyItems = Object.keys(proxyReceivables).length > 0;

  const handleCopyProxyMessage = (personName: string, items: ProxyReceivableItem[]) => {
    const purchasedItems = items.filter((i) => i.isDone);
    const targetItems = purchasedItems.length > 0 ? purchasedItems : items;
    const personForeignTotal = targetItems.reduce((s, i) => s + i.totalForeign, 0);
    const personTwdTotal = targetItems.reduce((s, i) => s + i.totalTwd, 0);
    const owner = targetItems[0]?.owner || inferOwnerFromName(personName, members);

    const hasAnyLinked = targetItems.some((i) => i.hasLinkedFx);
    const hasAnyRefund = targetItems.some((i) => i.hasTaxRefund);
    const summaryTags: string[] = [];
    if (hasAnyLinked) summaryTags.push('含刷卡實質匯率結算');
    if (hasAnyRefund) summaryTags.push('已扣除退稅');

    const lines = [
      `【代購請款明細 - ${personName}】`,
      ...targetItems.map(
        (i, idx) =>
          hasForeignCurrency
            ? `${idx + 1}. ${i.itemName} ×${i.quantity} = ${i.totalForeign.toLocaleString()} ${activeForeignCode} (約 $${i.totalTwd.toLocaleString()} TWD${i.hasLinkedFx ? ' / 實質匯率' : ''}${i.hasTaxRefund ? ' / 已扣退稅' : ''})${i.isDone ? ' [已買✓]' : ' [待購]'}`
            : `${idx + 1}. ${i.itemName} ×${i.quantity} = $${i.totalTwd.toLocaleString()} TWD${i.hasTaxRefund ? ' (已扣退稅)' : ''}${i.isDone ? ' [已買✓]' : ' [待購]'}`
      ),
      `───────────────`,
      hasForeignCurrency
        ? `合計應付：$${personTwdTotal.toLocaleString()} TWD (${personForeignTotal.toLocaleString()} ${activeForeignCode})${summaryTags.length > 0 ? ` (${summaryTags.join('、')})` : ''}`
        : `合計應付：$${personTwdTotal.toLocaleString()} TWD${hasAnyRefund ? ' (已扣除退稅)' : ''}`,
      `收款人：${owner}（請匯款給 ${owner}，謝謝！）`,
    ];

    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedPerson(personName);
    setTimeout(() => setCopiedPerson(null), 2500);
  };

  const parsedAmount = parseFloat(amount) || 0;
  const customTwdNum = parseFloat(customTwd) || 0;

  // 勾選的代購品項外幣加總
  const selectedProxyItems = availableProxyItems.filter((p) => selectedProxyRows.includes(p.rowIndex));
  const proxyForeignTotal = hasProxy ? selectedProxyItems.reduce((sum, p) => sum + p.totalForeign, 0) : 0;

  // 實質匯率 (若有折算台幣且有金額)
  const effectiveFx = customTwdNum > 0 && parsedAmount > 0 ? (customTwdNum / parsedAmount) : 0;

  // 代購折算台幣
  let proxyTwdTotal = 0;
  if (hasProxy && proxyForeignTotal > 0) {
    if (customTwdNum > 0 && parsedAmount > 0) {
      proxyTwdTotal = Math.round(proxyForeignTotal * effectiveFx);
    } else {
      proxyTwdTotal = Math.round(computeTwdAmount(proxyForeignTotal, currency, fxRate, activeForeignCode));
    }
  }

  // 帳單總換算台幣 (未扣除代購)
  const rawTotalTwd = customTwdNum > 0 ? customTwdNum : Math.round(computeTwdAmount(parsedAmount, currency, fxRate, activeForeignCode));

  // 自用真實外幣與台幣
  const realAmount = Math.max(0, Math.round((parsedAmount - proxyForeignTotal) * 100) / 100);
  const realTwd = Math.max(0, rawTotalTwd - proxyTwdTotal);

  const liveTwdEst = Math.round(computeTwdAmount(parsedAmount, currency, fxRate, activeForeignCode));

  // 快速記帳當下即時預算試算（依目前分攤方式算出目標個人份額）
  const liveCapPreview = React.useMemo(() => {
    if (realTwd <= 0) return null;
    const targetMember =
      splitMode === 'single'
        ? selectedSingleMember
        : members.includes('Jo') && (budgetCaps?.['Jo']?.[category] || 0) > 0
          ? 'Jo'
          : members.find((m) => (budgetCaps?.[m]?.[category] || 0) > 0);

    if (!targetMember) return null;
    const cap = budgetCaps?.[targetMember]?.[category] || 0;
    if (cap <= 0) return null;

    let memberRatio = 0;
    if (splitMode === 'single') {
      memberRatio = selectedSingleMember === targetMember ? 1 : 0;
    } else if (splitMode === 'equal') {
      memberRatio = members.length > 0 ? 1 / members.length : 1;
    } else if (splitMode === 'weighted') {
      const totalW = members.reduce((sum, m) => sum + (memberWeights[m] ?? 1), 0);
      memberRatio = totalW > 0 ? (memberWeights[targetMember] ?? 1) / totalW : 0;
    } else if (splitMode === 'exact') {
      const totalA = members.reduce((sum, m) => sum + (parseFloat(memberAmounts[m]) || 0), 0);
      const mAmt = parseFloat(memberAmounts[targetMember]) || 0;
      memberRatio = totalA > 0 ? mAmt / totalA : 0;
    }

    const addTwd = Math.round(realTwd * memberRatio);
    if (addTwd <= 0) return null;

    const currentSpent = Math.round(categoryPersonShares[category]?.[targetMember] || 0);
    const remainingBefore = Math.round(cap - currentSpent);
    const remainingAfter = Math.round(cap - currentSpent - addTwd);
    return {
      member: targetMember,
      cap,
      remainingBefore,
      remainingAfter,
      ratioAfter: (currentSpent + addTwd) / cap,
    };
  }, [realTwd, splitMode, selectedSingleMember, members, budgetCaps, category, memberWeights, memberAmounts, categoryPersonShares]);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item.trim() || !amount || parseFloat(amount) <= 0) return;

    // 驗證自用金額不可小於 0
    if (hasProxy && proxyForeignTotal > parsedAmount) {
      alert(`代購金額 ($${proxyForeignTotal}) 大於消費總額 ($${parsedAmount})，請確認勾選品項與金額。`);
      return;
    }

    let finalSplit = '均分';
    if (splitMode === 'equal') {
      finalSplit = '均分';
    } else if (splitMode === 'single') {
      finalSplit = selectedSingleMember;
    } else if (splitMode === 'exact') {
      // 實際指定金額分攤模式
      const activeAmounts = members
        .filter((m) => (parseFloat(memberAmounts[m]) || 0) > 0)
        .map((m) => `${m}:${parseFloat(memberAmounts[m]) || 0}`);

      if (activeAmounts.length === 0) {
        alert('請至少填寫一位成員的分攤金額');
        return;
      }
      finalSplit = activeAmounts.join(',');
    } else {
      // 權重/比例分攤模式
      const activeWeights = members.map((m) => `${m}:${memberWeights[m] ?? 1}`);
      const isAllOnes = members.every((m) => (memberWeights[m] ?? 1) === 1);
      if (isAllOnes) {
        finalSplit = '均分';
      } else {
        finalSplit = activeWeights.join(',');
      }
    }

    const finalNote = buildExpenseNote(note, {
      customTwd: customTwdNum > 0 ? customTwdNum : undefined,
      customFx: effectiveFx > 0 ? effectiveFx : undefined,
      proxyAmount: hasProxy && proxyForeignTotal > 0 ? proxyForeignTotal : undefined,
      proxyTwd: hasProxy && proxyTwdTotal > 0 ? proxyTwdTotal : undefined,
      realAmount: hasProxy && proxyForeignTotal > 0 ? realAmount : undefined,
      realTwd: hasProxy && proxyTwdTotal > 0 ? realTwd : undefined,
      proxyShoppingRows: hasProxy && selectedProxyRows.length > 0 ? selectedProxyRows : undefined,
      date: date || undefined,
    });

    setIsSubmitting(true);
    try {
      await onAddExpense({
        category,
        item: item.trim(),
        currency,
        amount: parsedAmount,
        paidBy,
        split: finalSplit,
        note: finalNote,
        date: date || undefined,
      });

      // 同步將勾選的代購品項標記為已買
      if (hasProxy && selectedProxyRows.length > 0 && onToggleShopping) {
        for (const pRow of selectedProxyRows) {
          const sItem = shopping.find((s) => s.rowIndex === pRow);
          if (sItem && !sItem.isDone) {
            try {
              await onToggleShopping(sItem.rowIndex, false, sItem.id);
            } catch (err) {
              console.error('Failed to toggle shopping item status', err);
            }
          }
        }
      }

      setItem('');
      setAmount('');
      setCustomTwd('');
      setHasProxy(false);
      setSelectedProxyRows([]);
      setMemberAmounts({});
      setNote('');
      setDate(getTodayInTimezone(timezone));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClearSettlement = async () => {
    if (settlementInstructions.length === 0) return;
    const firstInstr = settlementInstructions[0];
    const match = firstInstr.match(/(.+) 應給 (.+) \$([\d,]+)/);
    if (!match) return;

    const [, debtorName, creditorName, amtStr] = match;
    const amountVal = parseInt(amtStr.replace(/,/g, ''), 10);

    if (!confirm(`確認進行結清清算？將新增一筆 ${debtorName} 支付 ${creditorName} $${amountVal} TWD 的系統紀錄。`)) return;

    setIsSubmitting(true);
    try {
      await onAddExpense({
        category: '💵',
        item: `系統結清: ${debtorName} 支付 ${creditorName}`,
        currency: 'TWD',
        amount: amountVal,
        paidBy: debtorName,
        split: creditorName,
        note: '點擊一鍵結清產生的對沖紀錄',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Left Column: Settlement Dashboard & Quick Input Form */}
        <div className="md:col-span-5 space-y-4">
          {/* Settlement Banner */}
          <div className="bg-gradient-to-br from-slate-800 to-slate-900 text-white p-5 rounded-2xl shadow-sm border border-slate-700/50 text-center space-y-2">
            <div className="flex items-center justify-center space-x-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              <Users className="w-3.5 h-3.5" />
              <span>分帳結算 (同行 {members.length} 人 · {fxLabel})</span>
            </div>

            <div className="space-y-1">
              {settlementInstructions.length === 0 ? (
                <div className="text-lg font-extrabold text-emerald-400 tracking-tight">
                  目前帳目兩不相欠！✨
                </div>
              ) : (
                settlementInstructions.map((instr, idx) => (
                  <div key={idx} className="text-lg font-extrabold text-amber-400 tracking-tight">
                    {instr}
                  </div>
                ))
              )}
            </div>

            {settlementInstructions.length > 0 && (
              <button
                onClick={handleClearSettlement}
                disabled={isSubmitting}
                className="mt-2 px-4 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl transition-all active:scale-95 cursor-pointer shadow-xs inline-flex items-center space-x-1"
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>一鍵結清</span>
              </button>
            )}

            {settlementRecords.length > 0 && (
              <div className="pt-2.5 mt-2 border-t border-slate-700/70 text-left">
                <button
                  type="button"
                  onClick={() => setIsSettlementHistoryOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors cursor-pointer px-1"
                >
                  <span>轉帳紀錄 ({settlementRecords.length})</span>
                  {isSettlementHistoryOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {isSettlementHistoryOpen && (
                  <div className="mt-2 space-y-1.5">
                    {settlementRecords.map((rec) => {
                      const recAmt = typeof rec.amount === 'number' ? rec.amount : parseFloat(rec.amount) || 0;
                      const recCurr = (rec.currency || 'TWD').toUpperCase();
                      const recDate = getExpenseSortDate(rec);
                      return (
                        <div
                          key={rec.id || rec.rowIndex}
                          onClick={() => onOpenModal?.(rec)}
                          className="flex items-center justify-between gap-2 bg-slate-950/50 hover:bg-slate-950/80 border border-slate-700/60 rounded-xl px-3 py-2 transition-all cursor-pointer"
                          title="點擊編輯轉帳紀錄"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-100 truncate">
                              {rec.paidBy} → {rec.split}
                            </div>
                            {recDate && (
                              <div className="text-[10px] font-mono text-slate-400">
                                {recDate}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center space-x-2 shrink-0">
                            <span className="text-xs font-mono font-black text-emerald-400">
                              {recCurr === 'TWD' ? `NT$${Math.round(recAmt).toLocaleString()}` : `${recAmt.toLocaleString()} ${recCurr}`}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (confirm(`確定要刪除「${rec.paidBy} → ${rec.split} $${Math.round(recAmt).toLocaleString()}」這筆轉帳紀錄嗎？`)) {
                                  onDeleteExpense(rec.rowIndex, rec.id);
                                }
                              }}
                              className="p-1 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                              title="刪除轉帳紀錄"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* User Spend Breakdown Grid */}
          <div className={`grid gap-2.5 ${members.length > 2 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {members.map((m) => {
              const share = Math.round(shareTWD[m] || 0);
              const owed = Math.round(proxyOwedTWD[m] || 0);
              const fronted = Math.round(proxyFrontedTWD[m] || 0);
              return (
                <div key={m} className="bg-white border border-slate-100 p-3 rounded-2xl text-center shadow-2xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block truncate">
                    {m} 旅費負擔
                  </span>
                  <span className="text-base font-mono font-black text-slate-900 mt-0.5 block truncate">
                    ${share.toLocaleString()}
                  </span>
                  {owed > 0 && (
                    <span className="text-[10px] font-bold text-purple-600 block mt-0.5 truncate" title="旅伴代墊代購，結算時需給付旅伴">
                      +代購應付 ${owed.toLocaleString()}
                    </span>
                  )}
                  {fronted > 0 && (
                    <span className="text-[10px] font-bold text-emerald-600 block mt-0.5 truncate" title="幫旅伴代墊代購，結算時旅伴會償還">
                      -代墊代購 ${fronted.toLocaleString()}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Quick Expense Form (Directly below Jo/Will breakdown) */}
          <form
            onSubmit={handleQuickSubmit}
            className="bg-slate-900 text-white p-5 rounded-2xl shadow-md space-y-4 border border-slate-800"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-extrabold text-amber-400 flex items-center space-x-1.5">
                <DollarSign className="w-4 h-4" />
                <span>記帳</span>
              </h3>
              {fxLabel ? <span className="text-[10px] text-slate-400 font-mono">{fxLabel}</span> : null}
            </div>

            {/* Item Title & Amount */}
            <div className="grid grid-cols-5 gap-2">
              <input
                type="text"
                value={item}
                onChange={(e) => setItem(e.target.value)}
                placeholder="品項"
                required
                className="col-span-3 bg-slate-800 text-white text-sm font-semibold px-3.5 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-amber-400 transition-all border border-slate-700 placeholder:text-slate-500"
              />
              <div className="col-span-2 relative flex items-center">
                <input
                  type="number"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="金額"
                  required
                  className="w-full bg-slate-800 text-white text-sm font-bold pl-3 pr-12 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-amber-400 transition-all border border-slate-700 placeholder:text-slate-500 font-mono"
                />
                {hasForeignCurrency ? (
                  <button
                    type="button"
                    onClick={() => setCurrency(currency === activeForeignCode ? 'TWD' : activeForeignCode)}
                    className="absolute right-1 text-[10px] font-black bg-amber-400 text-slate-950 px-2 py-1 rounded-lg cursor-pointer select-none active:scale-95 transition-all"
                  >
                    {currency}
                  </button>
                ) : (
                  <span className="absolute right-3 text-xs font-black text-slate-400 font-mono select-none">
                    TWD
                  </span>
                )}
              </div>
            </div>

            {/* 折合台幣與含代購合併單列 */}
            <div className="flex items-center gap-2">
              {/* 折合台幣 (外幣時顯示輸入框) */}
              {hasForeignCurrency && currency !== 'TWD' ? (
                <div className="flex-1 relative flex items-center bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 focus-within:border-amber-400 focus-within:ring-1 focus-within:ring-amber-400 transition-all min-w-0">
                  <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap mr-1.5 select-none flex-shrink-0">
                    折合台幣
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={customTwd}
                    onChange={(e) => setCustomTwd(e.target.value)}
                    placeholder={`約 $${liveTwdEst.toLocaleString()}`}
                    className="w-full bg-transparent text-white text-xs font-bold font-mono outline-none placeholder:text-slate-500 min-w-0"
                  />
                  {customTwdNum > 0 && effectiveFx > 0 && (
                    <span className="text-[9px] font-black font-mono text-amber-400 bg-amber-400/15 border border-amber-400/30 px-1.5 py-0.5 rounded whitespace-nowrap ml-1 flex-shrink-0">
                      1 {currency} ≈ {effectiveFx.toFixed(2)}
                    </span>
                  )}
                </div>
              ) : null}

              {/* 含代購核取方塊 */}
              <label className={`flex items-center space-x-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer select-none transition-all whitespace-nowrap flex-shrink-0 ${
                hasProxy
                  ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                  : 'bg-slate-800/60 border-slate-700/50 text-slate-300 hover:text-white'
              }`}>
                <input
                  type="checkbox"
                  checked={hasProxy}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    setHasProxy(nextVal);
                    if (!nextVal) setSelectedProxyRows([]);
                  }}
                  className="w-3.5 h-3.5 rounded text-amber-400 bg-slate-800 border-slate-600 focus:ring-amber-400 cursor-pointer"
                />
                <span>含代購</span>
                {hasProxy && proxyForeignTotal > 0 && (
                  <span className="text-[10px] font-mono font-black text-amber-400 ml-0.5">
                    (${proxyForeignTotal.toLocaleString()})
                  </span>
                )}
              </label>
            </div>

            {/* Collapsible Proxy Items Selection List */}
            {hasProxy && (
              <div className="bg-slate-800/90 p-3 rounded-xl border border-amber-400/30 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 border-b border-slate-700 pb-1.5">
                  <span>選擇本次刷卡的代購品項</span>
                  <span>自用旅費: <span className="font-mono text-emerald-400 font-black">${realAmount.toLocaleString()} {currency} {hasForeignCurrency && currency !== 'TWD' ? `(NT$${realTwd.toLocaleString()})` : ''}</span></span>
                </div>
                  {availableProxyItems.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2 text-center">購物清單中目前無標記 (代購) 的品項 🛍️</p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 no-scrollbar pr-1">
                      {availableProxyItems.map((p) => {
                        const isChecked = selectedProxyRows.includes(p.rowIndex);
                        return (
                          <label
                            key={`${p.rowIndex}-${p.personName}`}
                            className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                              isChecked
                                ? 'bg-amber-400/15 border-amber-400/50 text-white'
                                : 'bg-slate-900/60 border-slate-700/50 text-slate-300 hover:bg-slate-900'
                            }`}
                          >
                            <div className="flex items-center space-x-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedProxyRows((prev) => [...prev, p.rowIndex]);
                                  } else {
                                    setSelectedProxyRows((prev) => prev.filter((r) => r !== p.rowIndex));
                                  }
                                }}
                                className="rounded text-amber-400 bg-slate-800 border-slate-600 focus:ring-amber-400"
                              />
                              <span className="font-bold truncate">{p.itemName}</span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-amber-300 border border-amber-400/20 whitespace-nowrap">
                                {p.personName} ×{p.quantity} {p.owner ? `(${p.owner})` : ''}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-amber-400 text-xs ml-2 whitespace-nowrap">
                              ${p.totalForeign.toLocaleString()} {currency}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            {/* Category Emoji Selector */}
            <div className="bg-slate-800/80 p-1.5 rounded-xl flex flex-wrap gap-1">
              {Object.keys(categoryLabelMap).map((catEmoji) => {
                const isSelected = category === catEmoji;
                return (
                  <button
                    key={catEmoji}
                    type="button"
                    onClick={() => setCategory(catEmoji)}
                    className={`h-9 min-w-[40px] flex-1 flex items-center justify-center text-base rounded-lg transition-all cursor-pointer ${
                      isSelected ? 'bg-amber-400 scale-105 shadow-xs' : 'hover:bg-slate-700/60'
                    }`}
                    title={categoryLabelMap[catEmoji]}
                  >
                    {catEmoji}
                  </button>
                );
              })}
            </div>

            {/* PaidBy & Split Selector */}
            <div className="space-y-2.5 text-xs font-bold">
              {/* Paid By Selection */}
              <div>
                <label className="block text-slate-400 text-[10px] uppercase mb-1">付款人</label>
                <div className="flex items-center space-x-1 bg-slate-800 p-1 rounded-xl overflow-x-auto no-scrollbar">
                  {members.map((m) => (
                    <button
                      key={`paidBy-${m}`}
                      type="button"
                      onClick={() => setPaidBy(m)}
                      className={`flex-1 py-1.5 px-2.5 rounded-lg text-center transition-all cursor-pointer whitespace-nowrap ${
                        paidBy === m
                          ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Split Mode Selector (4 Full-width Direct Tabs) */}
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1 bg-slate-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSplitMode('equal')}
                    className={`py-1.5 text-center text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      splitMode === 'equal'
                        ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    均分
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('weighted')}
                    className={`py-1.5 text-center text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      splitMode === 'weighted'
                        ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    比例
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('exact')}
                    className={`py-1.5 text-center text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      splitMode === 'exact'
                        ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    自訂金額
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('single')}
                    className={`py-1.5 text-center text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      splitMode === 'single'
                        ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    單人
                  </button>
                </div>

                {/* Conditional Sub-panel */}
                {splitMode === 'single' ? (
                  <div className="flex items-center space-x-1.5 bg-slate-800/60 p-1.5 rounded-xl overflow-x-auto no-scrollbar">
                    {members.map((m) => (
                      <button
                        key={`single-${m}`}
                        type="button"
                        onClick={() => setSelectedSingleMember(m)}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold text-center transition-all cursor-pointer whitespace-nowrap ${
                          selectedSingleMember === m
                            ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                            : 'text-slate-400 hover:text-white bg-slate-800'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                ) : splitMode === 'weighted' ? (
                  <div className="bg-slate-800/60 p-2.5 rounded-xl space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      {members.map((m) => {
                        const currentWeight = memberWeights[m] ?? 1;
                        return (
                          <div
                            key={`weight-${m}`}
                            className="flex items-center justify-between bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-700/50"
                          >
                            <span className="text-xs font-bold text-slate-200 truncate mr-2">{m}</span>
                            <div className="flex items-center space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (currentWeight > 0) {
                                    setMemberWeights((prev) => ({ ...prev, [m]: currentWeight - 1 }));
                                  }
                                }}
                                className="w-8 h-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 active:bg-slate-500 rounded-lg text-white font-bold text-base cursor-pointer active:scale-95 transition-all select-none"
                              >
                                -
                              </button>
                              <span className="font-mono text-amber-400 font-black text-sm w-4 text-center">
                                {currentWeight}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setMemberWeights((prev) => ({ ...prev, [m]: currentWeight + 1 }));
                                }}
                                className="w-8 h-8 flex items-center justify-center bg-slate-700 hover:bg-slate-600 active:bg-slate-500 rounded-lg text-white font-bold text-base cursor-pointer active:scale-95 transition-all select-none"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : splitMode === 'exact' ? (
                  <div className="space-y-2 bg-slate-800/60 p-2.5 rounded-xl">
                    {(() => {
                      const targetTotal = hasProxy ? realAmount : parsedAmount;
                      const totalAllocated = members.reduce((sum, m) => sum + (parseFloat(memberAmounts[m]) || 0), 0);
                      const remaining = Math.round((targetTotal - totalAllocated) * 100) / 100;
                      return (
                        <>
                          <div className="flex items-center justify-between text-[11px] px-1 font-bold">
                            <span className="text-slate-400">
                              各人自用分擔 ({currency}) {hasProxy ? `(待分擔: $${targetTotal})` : ''}
                            </span>
                            <span
                              className={
                                Math.abs(remaining) < 0.01 && targetTotal > 0
                                  ? 'text-emerald-400 font-mono font-black'
                                  : remaining > 0
                                  ? 'text-amber-300 font-mono'
                                  : 'text-rose-400 font-mono'
                              }
                            >
                              {targetTotal <= 0
                                ? '請先輸入金額'
                                : Math.abs(remaining) < 0.01
                                ? '✓ 金額完全吻合'
                                : remaining > 0
                                ? `未分配: $${remaining.toLocaleString()}`
                                : `超出總額: $${Math.abs(remaining).toLocaleString()}`}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {members.map((m) => {
                              const currentVal = memberAmounts[m] || '';
                              return (
                                <div key={`exact-${m}`} className="flex items-center justify-between bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-700/50 gap-2">
                                  <span className="text-xs font-bold text-slate-300 truncate min-w-[50px]">{m}</span>
                                  <div className="flex items-center space-x-1.5 flex-1 justify-end">
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={currentVal}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setMemberAmounts((prev) => ({ ...prev, [m]: val }));
                                      }}
                                      placeholder="0"
                                      className="w-24 bg-slate-900 text-white font-mono font-bold text-xs px-2.5 py-1 rounded-lg outline-none border border-slate-700 focus:border-amber-400 text-right"
                                    />
                                    {remaining > 0 && (!currentVal || parseFloat(currentVal) === 0) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setMemberAmounts((prev) => ({
                                            ...prev,
                                            [m]: String(remaining),
                                          }));
                                        }}
                                        className="text-[11px] font-bold bg-amber-400/20 text-amber-300 hover:bg-amber-400/30 px-2 py-1 rounded-md transition-all cursor-pointer whitespace-nowrap"
                                      >
                                        填入剩餘
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Date & Note Inputs */}
            <div className="flex items-center gap-2">
              <div className="relative flex items-center bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 focus-within:border-amber-400 focus-within:ring-1 focus-within:ring-amber-400 flex-shrink-0 min-w-0">
                <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap mr-1 select-none flex-shrink-0">
                  📅
                </span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="bg-transparent text-white text-xs font-bold font-mono outline-none cursor-pointer [color-scheme:dark] w-28 min-w-0 appearance-none min-h-[28px] [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-left [&::-webkit-date-and-time-value]:min-h-[1.5em]"
                  title="消費日期"
                />
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="備註..."
                className="flex-1 bg-slate-800 text-white text-xs px-3.5 py-2 rounded-xl outline-none focus:ring-1 focus:ring-amber-400 transition-all border border-slate-700 placeholder:text-slate-500 min-w-0"
              />
            </div>

            {/* Live Budget Cap Brake Preview */}
            {liveCapPreview && (
              <div
                className={`flex items-center justify-between px-3 py-2 rounded-xl text-[11px] font-bold border ${
                  liveCapPreview.remainingAfter < 0
                    ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                    : liveCapPreview.ratioAfter >= 0.8
                      ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                      : 'bg-slate-800/80 border-slate-700/80 text-slate-300'
                }`}
              >
                <span className="truncate">
                  {category} {liveCapPreview.member} 剩 NT${Math.max(0, liveCapPreview.remainingBefore).toLocaleString()}
                </span>
                <span className="font-mono font-black shrink-0 ml-2">
                  {liveCapPreview.remainingAfter < 0
                    ? `→ 將超支 NT$${Math.abs(liveCapPreview.remainingAfter).toLocaleString()}`
                    : `→ 記完剩 NT$${liveCapPreview.remainingAfter.toLocaleString()}`}
                </span>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm py-2.5 rounded-xl transition-all shadow-md active:scale-98 cursor-pointer disabled:opacity-50 flex items-center justify-center space-x-1.5"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>{isSubmitting ? '處理中...' : '記帳'}</span>
            </button>
          </form>

          {/* Proxy Receivables Settlement Section (代購請款清冊 - 置於表單下方) */}
          {hasProxyItems && (
            <div className="bg-amber-50/70 border border-amber-200/80 p-4 rounded-2xl shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-amber-900 font-extrabold text-xs">
                  代購請款清冊
                </span>
                <div className="text-right">
                  <span className="text-xs font-black text-amber-900 font-mono">
                    已買待收 ${purchasedProxyTwd.toLocaleString()}
                  </span>
                  {totalProxyTwd > purchasedProxyTwd && (
                    <span className="text-[10px] text-amber-600/80 font-bold block">
                      (預估共 ${totalProxyTwd.toLocaleString()})
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                {Object.entries(proxyReceivables).map(([personName, pItems]) => {
                  const purchasedList = pItems.filter((i) => i.isDone);
                  const personTwd = pItems.reduce((s, i) => s + i.totalTwd, 0);
                  const personPurchasedTwd = purchasedList.reduce((s, i) => s + i.totalTwd, 0);
                  const isCopied = copiedPerson === personName;
                  const owner = pItems[0]?.owner || inferOwnerFromName(personName, members);
                  const crossPayers = Array.from(
                    new Set(pItems.filter((i) => i.payer && i.payer !== owner).map((i) => i.payer!))
                  );

                  return (
                    <div key={personName} className="bg-white p-3 rounded-xl border border-amber-200/60 shadow-2xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                          <span className="text-xs font-black text-slate-900">{personName}</span>
                          <span className="text-[10px] font-bold text-amber-900 bg-amber-100/90 border border-amber-300/80 px-1.5 py-0.2 rounded" title="此親友代購歸屬同行人，負責對外請款">
                            👤 由 {owner} 請款
                          </span>
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200/60 px-1.5 py-0.2 rounded">
                            {purchasedList.length}/{pItems.length} 已買
                          </span>
                          {crossPayers.length > 0 && (
                            <span className="text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-200/70 px-1.5 py-0.2 rounded" title="由旅伴代墊刷卡，同行人結算已自動計入轉付">
                              💳 {crossPayers.join(', ')} 代墊刷卡
                            </span>
                          )}
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-black font-mono text-amber-950">
                            ${personPurchasedTwd.toLocaleString()} TWD
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyProxyMessage(personName, pItems)}
                            className={`p-1 px-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer flex items-center space-x-1 ${
                              isCopied
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                            title="複製此人請款明細（可直接貼至 LINE）"
                          >
                            {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{isCopied ? '已複製' : '請款'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Items breakdown with click-to-edit unit price */}
                      <div className="text-[11px] text-slate-500 space-y-1 pt-1 border-t border-slate-100">
                        {pItems.map((pItem, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2">
                            <span className={`truncate flex-1 min-w-0 ${pItem.isDone ? 'text-slate-900 font-semibold' : 'text-slate-400 line-through'}`}>
                              {pItem.isDone ? '✓ ' : '⏳ '}{pItem.itemName} ×{pItem.quantity}
                            </span>

                            {editingRowIndex === pItem.rowIndex ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const num = parseFloat(editPriceVal);
                                  if (!isNaN(num) && num >= 0 && onUpdateShoppingPrice) {
                                    await onUpdateShoppingPrice(pItem.rowIndex, num);
                                  }
                                  setEditingRowIndex(null);
                                }}
                                className="inline-flex items-center space-x-1 flex-shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="number"
                                  autoFocus
                                  min="0"
                                  step="any"
                                  value={editPriceVal}
                                  onChange={(e) => setEditPriceVal(e.target.value)}
                                  onBlur={async () => {
                                    const num = parseFloat(editPriceVal);
                                    if (!isNaN(num) && num >= 0 && onUpdateShoppingPrice) {
                                      await onUpdateShoppingPrice(pItem.rowIndex, num);
                                    }
                                    setEditingRowIndex(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setEditingRowIndex(null);
                                  }}
                                  className="w-18 bg-amber-50 border border-amber-400 rounded px-1.5 py-0.5 text-xs font-mono font-black text-amber-950 outline-none shadow-2xs text-right"
                                />
                                <span className="text-[10px] text-slate-400">{activeForeignCode}</span>
                              </form>
                            ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRowIndex(pItem.rowIndex);
                                    setEditPriceVal(String(pItem.unitPrice || ''));
                                  }}
                                  className="font-mono text-slate-700 flex-shrink-0 text-[10px] hover:text-amber-950 hover:bg-amber-100/80 px-1.5 py-0.5 rounded transition-all cursor-pointer select-none"
                                  title={`${pItem.hasLinkedFx ? '已同步刷卡實質匯率' : '點擊直接修改實際單價'}${pItem.hasTaxRefund ? ' · 已按比例扣除退稅' : ''}`}
                                >
                                  {pItem.totalForeign.toLocaleString()} {activeForeignCode} (約 ${pItem.totalTwd.toLocaleString()}{pItem.hasLinkedFx ? ' 💳' : ''}{pItem.hasTaxRefund ? ' 🏷️' : ''})
                                </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Category Breakdown & Expense History List */}
        <div className="md:col-span-7 space-y-4">
          {/* 類別 × 旅伴花費交叉統計透視表 ＋ 個人彈性預算上限 ＋ 待記帳住宿 */}
          {(sortedCategories.length > 0 && totalTWD > 0) || hasAnyBudgetCaps || unrecordedHotels.length > 0 || onOpenBudgetModal ? (
            <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsMatrixOpen(!isMatrixOpen)}
                  className="flex items-center space-x-1.5 text-xs font-extrabold text-slate-800 hover:text-amber-600 transition-colors cursor-pointer"
                >
                  <PieChart className="w-4 h-4 text-amber-500" />
                  <span>{totalTWD > 0 ? '類別 × 旅伴花費統計' : '個人預算與預計花費'}</span>
                  {isMatrixOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
                <div className="flex items-center space-x-1.5">
                  {totalTWD > 0 && (
                    <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/60">
                      自用 NT${Math.round(totalTWD).toLocaleString()}
                    </span>
                  )}
                  {onOpenBudgetModal && (
                    <button
                      type="button"
                      onClick={() => onOpenBudgetModal(activeCapMember)}
                      className={`inline-flex items-center space-x-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer active:scale-95 ${
                        activeCappedCategories.length > 0
                          ? 'bg-slate-900 text-amber-400 border-slate-900 hover:bg-slate-800'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                      title="設定個人彈性預算上限與自訂類別"
                    >
                      <Target className="w-3 h-3" />
                      <span>{activeCappedCategories.length > 0 ? '上限' : '設上限'}</span>
                    </button>
                  )}
                </div>
              </div>

              {isMatrixOpen && (
                <div className="space-y-3">
                  {/* 整趟個人預計總花費 ＋ 個人彈性預算進度列 */}
                  {(activeCappedCategories.length > 0 || unrecordedHotels.length > 0) && (
                    <div className="space-y-2.5 bg-slate-50/80 border border-slate-200/70 rounded-xl p-3">
                      {/* 整趟個人預計總花費摘要 */}
                      <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-slate-200/70">
                        <div className="min-w-0">
                          <span className="text-xs font-extrabold text-slate-800">
                            {activeCapMember} 預計總花費
                          </span>
                          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-bold text-slate-400 font-mono mt-0.5">
                            {Math.round(uncappedActualTwd) > 0 && (
                              <span>已記剛需 ${Math.round(uncappedActualTwd).toLocaleString()}</span>
                            )}
                            {unrecordedHotelShareTwd > 0 && (
                              <span className="text-amber-700">+ 待記住宿 ${unrecordedHotelShareTwd.toLocaleString()}</span>
                            )}
                            {Math.round(cappedProjectedTwd) > 0 && (
                              <span>+ 彈性封頂 ${Math.round(cappedProjectedTwd).toLocaleString()}</span>
                            )}
                          </div>
                        </div>
                        <span className="text-base font-mono font-black text-slate-900 shrink-0">
                          NT${projectedTotalTwd.toLocaleString()}
                        </span>
                      </div>

                      {activeCappedCategories.length > 0 && (
                      <div className="space-y-2">
                        {activeCappedCategories.map((cat) => {
                          const cap = activeMemberCaps[cat] || 0;
                          const spent = Math.round(categoryPersonShares[cat]?.[activeCapMember] || 0);
                          const remaining = Math.round(cap - spent);
                          const pct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
                          const isOver = remaining < 0;
                          const isWarn = !isOver && spent / cap >= 0.8;
                          const isSelected = selectedCategoryFilter === cat && selectedMemberFilter === activeCapMember;

                          return (
                            <button
                              key={`cap-${activeCapMember}-${cat}`}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedCategoryFilter(null);
                                  setSelectedMemberFilter(null);
                                } else {
                                  setSelectedCategoryFilter(cat);
                                  setSelectedMemberFilter(activeCapMember);
                                  setSortMode('amount');
                                }
                              }}
                              className={`w-full text-left space-y-1 p-2 rounded-lg transition-all cursor-pointer border ${
                                isSelected
                                  ? 'bg-amber-50 border-amber-300'
                                  : 'bg-white border-slate-200/60 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-extrabold text-slate-800 flex items-center space-x-1">
                                  <span>{cat}</span>
                                  <span>{categoryLabelMap[cat] || '其他'}</span>
                                </span>
                                <div className="flex items-center space-x-2 font-mono">
                                  <span className="text-[11px] text-slate-400 font-bold">
                                    ${spent.toLocaleString()} / ${cap.toLocaleString()}
                                  </span>
                                  <span
                                    className={`text-xs font-black ${
                                      isOver
                                        ? 'text-rose-600'
                                        : isWarn
                                          ? 'text-amber-600'
                                          : 'text-emerald-600'
                                    }`}
                                  >
                                    {isOver
                                      ? `超支 $${Math.abs(remaining).toLocaleString()}`
                                      : `剩 $${remaining.toLocaleString()}`}
                                  </span>
                                </div>
                              </div>
                              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    isOver
                                      ? 'bg-rose-500'
                                      : isWarn
                                        ? 'bg-amber-400'
                                        : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      )}

                      {/* 已確認待記帳住宿（預設收合為單列總額，點擊展開轉記帳） */}
                      {unrecordedHotels.length > 0 && (
                        <div className="pt-1 space-y-1.5">
                          <button
                            type="button"
                            onClick={() => setIsUnrecordedHotelsOpen((prev) => !prev)}
                            className="w-full flex items-center justify-between gap-2 bg-amber-50/70 hover:bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-2 text-xs transition-all cursor-pointer"
                          >
                            <span className="font-bold text-amber-900 flex items-center space-x-1.5">
                              <span>🏨</span>
                              <span>待記帳住宿 ({unrecordedHotels.length})</span>
                            </span>
                            <span className="flex items-center space-x-1.5 font-mono font-black text-amber-800 shrink-0">
                              <span>NT${unrecordedHotelShareTwd.toLocaleString()}</span>
                              {isUnrecordedHotelsOpen ? (
                                <ChevronUp className="w-3.5 h-3.5 text-amber-600" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-amber-600" />
                              )}
                            </span>
                          </button>

                          {isUnrecordedHotelsOpen && (
                            <div className="space-y-1.5">
                              {unrecordedHotels.map(({ acc, totalTwd, memberShareTwd }) => (
                                <div
                                  key={acc.id}
                                  className="flex items-center justify-between gap-2 bg-white border border-amber-200/80 rounded-lg px-2.5 py-2"
                                >
                                  <button
                                    type="button"
                                    onClick={() => onRecordAccommodationExpense?.(acc)}
                                    className="flex items-center space-x-2 min-w-0 flex-1 text-left group cursor-pointer"
                                    title="點擊確認金額並轉為正式記帳（自動替換預估）"
                                  >
                                    <Square className="w-4 h-4 text-amber-500 group-hover:text-emerald-600 shrink-0 transition-colors" />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-extrabold text-slate-800 truncate group-hover:text-amber-700">
                                        {acc.name}
                                      </div>
                                      <div className="text-[10px] font-mono text-slate-400 truncate">
                                        {acc.checkInDate ? acc.checkInDate.slice(5) : ''} · 全額 ${totalTwd.toLocaleString()}
                                        {members.length > 1 ? ` · 均分 $${memberShareTwd.toLocaleString()}` : ''}
                                      </div>
                                    </div>
                                  </button>
                                  <div className="flex items-center space-x-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => onRecordAccommodationExpense?.(acc)}
                                      className="px-2 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-black cursor-pointer transition-all active:scale-95"
                                    >
                                      記帳
                                    </button>
                                    {onSkipAccommodationAutoExpense && (
                                      <button
                                        type="button"
                                        onClick={() => onSkipAccommodationAutoExpense(acc.id)}
                                        className="p-1 text-slate-300 hover:text-slate-600 rounded transition-colors cursor-pointer"
                                        title="已手動記過帳，略過此預估"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {sortedCategories.length > 0 && totalTWD > 0 && (
                    <div className="space-y-1.5">
                      <div className="overflow-x-auto rounded-xl border border-slate-200/80 no-scrollbar">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/90 text-slate-500 font-bold border-b border-slate-200/80">
                        <tr>
                          <th className="py-2.5 px-3 whitespace-nowrap">消費類別</th>
                          {members.map((m) => {
                            const isColActive = selectedMemberFilter === m;
                            return (
                              <th
                                key={`th-${m}`}
                                onClick={() => {
                                  const next = isColActive ? null : m;
                                  setSelectedMemberFilter(next);
                                  if (next) setSortMode('amount');
                                }}
                                className={`py-2.5 px-3 text-right font-mono whitespace-nowrap cursor-pointer transition-colors select-none ${
                                  isColActive
                                    ? 'bg-amber-100 text-amber-950 font-black ring-1 ring-amber-400'
                                    : 'text-slate-700 hover:text-amber-700 hover:bg-slate-100/70'
                                }`}
                                title={isColActive ? `點擊取消篩選 ${m}` : `點擊篩選 ${m} 的全部花費 (含獨享與分攤)`}
                              >
                                <div className="flex items-center justify-end space-x-1">
                                  <span>{m} 應負擔</span>
                                  {isColActive && (
                                    <span className="text-[9px] bg-amber-400 text-slate-950 font-black px-1 py-0.2 rounded">
                                      已選
                                    </span>
                                  )}
                                </div>
                              </th>
                            );
                          })}
                          <th className="py-2.5 px-3 text-right font-mono text-slate-900 whitespace-nowrap">類別總計</th>
                          <th className="py-2.5 px-3 text-right text-slate-400 whitespace-nowrap">佔比</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {sortedCategories.map((cat) => {
                          const catTotal = categoryTotals[cat] || 0;
                          const percentage = totalTWD > 0 ? ((catTotal / totalTWD) * 100).toFixed(1) : '0';
                          const isCatSelected = selectedCategoryFilter === cat;

                          return (
                            <tr
                              key={`tr-${cat}`}
                              className={`transition-colors select-none ${
                                isCatSelected
                                  ? 'bg-amber-50/90 font-bold text-slate-900'
                                  : 'hover:bg-slate-50/70 text-slate-700'
                              }`}
                            >
                              <td
                                onClick={() => {
                                  const next = isCatSelected ? null : cat;
                                  setSelectedCategoryFilter(next);
                                  if (next) setSortMode('amount');
                                }}
                                className={`py-2.5 px-3 whitespace-nowrap flex items-center space-x-1.5 cursor-pointer transition-colors ${
                                  isCatSelected ? 'text-amber-950 font-black' : 'hover:text-amber-700'
                                }`}
                                title={isCatSelected ? '點擊取消類別篩選' : '點擊篩選此類別明細'}
                              >
                                <span className="text-sm">{cat}</span>
                                <span className="font-bold">{categoryLabelMap[cat] || '其他'}</span>
                                {isCatSelected && (
                                  <span className="text-[9px] bg-amber-400 text-slate-950 font-black px-1 py-0.2 rounded ml-1">
                                    篩選中
                                  </span>
                                )}
                              </td>
                              {members.map((m) => {
                                const mShare = Math.round(categoryPersonShares[cat]?.[m] || 0);
                                const isCellSelected = selectedCategoryFilter === cat && selectedMemberFilter === m;
                                const isColSelected = selectedMemberFilter === m;

                                return (
                                  <td
                                    key={`td-${cat}-${m}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isCellSelected) {
                                        setSelectedCategoryFilter(null);
                                        setSelectedMemberFilter(null);
                                      } else {
                                        setSelectedCategoryFilter(cat);
                                        setSelectedMemberFilter(m);
                                        setSortMode('amount');
                                      }
                                    }}
                                    className={`py-2.5 px-3 text-right font-mono whitespace-nowrap cursor-pointer transition-colors ${
                                      isCellSelected
                                        ? 'bg-amber-200/90 font-black text-amber-950 ring-2 ring-amber-400 shadow-2xs'
                                        : isColSelected
                                        ? 'bg-amber-100/70 font-bold text-amber-900'
                                        : isCatSelected
                                        ? 'bg-amber-50/40 text-slate-900'
                                        : 'hover:bg-amber-50/60 text-slate-700'
                                    }`}
                                    title={
                                      isCellSelected
                                        ? '點擊取消篩選'
                                        : `點擊鎖定篩選【${m}】在【${categoryLabelMap[cat] || cat}】的花費`
                                    }
                                  >
                                    ${mShare.toLocaleString()}
                                  </td>
                                );
                              })}
                              <td
                                onClick={() => {
                                  const next = isCatSelected ? null : cat;
                                  setSelectedCategoryFilter(next);
                                  if (next) setSortMode('amount');
                                }}
                                className="py-2.5 px-3 text-right font-mono font-black text-slate-900 whitespace-nowrap cursor-pointer"
                                title={isCatSelected ? '點擊取消類別篩選' : '點擊篩選此類別明細'}
                              >
                                ${Math.round(catTotal).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-400 whitespace-nowrap">
                                {percentage}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-amber-50/60 font-black border-t-2 border-amber-200/80 text-slate-900">
                        <tr>
                          <td className="py-2.5 px-3 whitespace-nowrap">個人總花費</td>
                          {members.map((m) => {
                            const isColActive = selectedMemberFilter === m;
                            return (
                              <td
                                key={`tf-${m}`}
                                onClick={() => {
                                  const next = isColActive ? null : m;
                                  setSelectedMemberFilter(next);
                                  if (next) setSortMode('amount');
                                }}
                                className={`py-2.5 px-3 text-right font-mono whitespace-nowrap cursor-pointer transition-colors ${
                                  isColActive
                                    ? 'bg-amber-200 text-amber-950 font-black ring-1 ring-amber-400'
                                    : 'text-amber-900 hover:bg-amber-100/70'
                                }`}
                                title={isColActive ? `點擊取消篩選 ${m}` : `點擊篩選 ${m} 的全部花費 (含獨享與分攤)`}
                              >
                                ${Math.round(shareTWD[m] || 0).toLocaleString()}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-3 text-right font-mono text-amber-950 font-black whitespace-nowrap">
                            ${Math.round(totalTWD).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700 whitespace-nowrap">
                            100%
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className="text-[10px] text-slate-400 text-right pr-1 select-none">
                    💡 點擊類別或人員可快速篩選
                  </p>
                </div>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {/* Keyword Search Input */}
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none select-none">🔍</span>
            <input
              type="text"
              value={keywordFilter}
              onChange={(e) => setKeywordFilter(e.target.value)}
              placeholder="搜尋名稱或備註"
              className="w-full bg-white border border-slate-200 text-slate-800 text-xs pl-8 pr-8 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-amber-400/50 focus:border-amber-400 transition-all placeholder:text-slate-400 shadow-2xs"
            />
            {keywordFilter && (
              <button
                type="button"
                onClick={() => setKeywordFilter('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 font-black text-sm cursor-pointer transition-colors"
                title="清除關鍵字"
              >
                ×
              </button>
            )}
          </div>

          {/* Filter Banner */}
          {(selectedCategoryFilter || selectedMemberFilter || keywordFilter.trim()) && (
            <div className="flex items-center justify-between bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 rounded-xl text-xs shadow-2xs">
              <div className="flex items-center flex-wrap gap-1.5 font-bold text-amber-900">
                <span className="text-amber-700 font-medium">正在篩選：</span>
                {selectedMemberFilter && (
                  <span className="bg-amber-400/25 text-amber-950 px-2 py-0.5 rounded-md border border-amber-400/40 flex items-center space-x-1">
                    <span>👤 {selectedMemberFilter} 的個人花費</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedMemberFilter(null);
                      }}
                      className="ml-1 text-amber-700 hover:text-amber-950 font-black cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                )}
                {selectedCategoryFilter && (
                  <span className="bg-amber-400/25 text-amber-950 px-2 py-0.5 rounded-md border border-amber-400/40 flex items-center space-x-1">
                    <span>{selectedCategoryFilter}</span>
                    <span>{categoryLabelMap[selectedCategoryFilter] || '其他'}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCategoryFilter(null);
                      }}
                      className="ml-1 text-amber-700 hover:text-amber-950 font-black cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                )}
                {keywordFilter.trim() && (
                  <span className="bg-amber-400/25 text-amber-950 px-2 py-0.5 rounded-md border border-amber-400/40 flex items-center space-x-1">
                    <span>🔍 &quot;{keywordFilter.trim()}&quot;</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setKeywordFilter('');
                      }}
                      className="ml-1 text-amber-700 hover:text-amber-950 font-black cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                )}
                <span className="text-amber-700 font-normal">
                  （共 {filteredExpenses.length} 筆，
                  {selectedMemberFilter ? `${selectedMemberFilter} 應負擔` : '小計'} NT$ {filteredSubtotalTwd.toLocaleString()}）
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryFilter(null);
                  setSelectedMemberFilter(null);
                  setKeywordFilter('');
                  setSortMode('date');
                }}
                className="text-[11px] font-bold text-amber-800 hover:text-amber-950 px-2.5 py-1 rounded-lg hover:bg-amber-100/80 transition-all cursor-pointer whitespace-nowrap ml-2 flex-shrink-0"
              >
                清除全部 ×
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pl-1 flex-wrap gap-2">
            <div className="flex items-center space-x-2">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                費用明細 (共 {filteredExpenses.length} 筆)
              </h3>
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 text-[11px] shadow-2xs">
                <button
                  type="button"
                  onClick={() => setSortMode('date')}
                  className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                    sortMode === 'date'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  title="依消費日期排序（新到舊）"
                >
                  <span>📅</span>
                  <span>日期新到舊</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('amount')}
                  className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                    sortMode === 'amount'
                      ? 'bg-amber-500 text-slate-950 font-black shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  title={selectedMemberFilter ? `依 ${selectedMemberFilter} 應負擔金額排序（大到小）` : '依消費金額排序（大到小）'}
                >
                  <span>💰</span>
                  <span>金額大到小</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsTaxRefundOpen(true)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 transition-all cursor-pointer flex items-center space-x-1 shadow-2xs active:scale-95"
                title="選擇交易並回填實拿退稅金額"
              >
                <Tag className="w-3 h-3" />
                <span>退稅</span>
              </button>
            </div>

            <div className="flex items-center space-x-2">
              {totalTaxRefundTwd > 0 && !selectedCategoryFilter && !selectedMemberFilter && (
                <span className="text-[11px] font-black font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                  已退稅 -NT${Math.round(totalTaxRefundTwd).toLocaleString()}
                </span>
              )}
              <span className="font-mono text-xs font-bold text-slate-600">
                {selectedCategoryFilter || selectedMemberFilter
                  ? `篩選小計: $${filteredSubtotalTwd.toLocaleString()} TWD`
                  : `總計: $${Math.round(totalTWD).toLocaleString()} TWD`}
              </span>
            </div>
          </div>

          {filteredExpenses.length === 0 && (
            <div className="text-center py-16 text-slate-400 text-sm bg-white rounded-2xl border border-slate-100">
              {selectedCategoryFilter ? '該類別尚無記帳紀錄 💵' : '目前無記帳紀錄 💵'}
            </div>
          )}

          <div className="space-y-2">
            {filteredExpenses.map((exp) => {
              const isSettlement = exp.item && exp.item.includes('系統結清');
              const amt = typeof exp.amount === 'number' ? exp.amount : parseFloat(exp.amount) || 0;
              const expCurr = (exp.currency || activeForeignCode).toUpperCase();
              const meta = parseExpenseMeta(exp.note);
              const amtTWD = Math.round(computeTwdAmount(amt, expCurr, fxRate, activeForeignCode));

              return (
                <div
                  key={exp.rowIndex}
                  onClick={() => {
                    if (onOpenModal && !isSettlement) {
                      onOpenModal(exp);
                    }
                  }}
                  className={`border rounded-2xl p-4 flex items-center justify-between transition-all ${
                    isSettlement
                      ? 'bg-amber-50/60 border-amber-200/80'
                      : 'bg-white border-slate-100 shadow-2xs hover:shadow-xs hover:border-slate-200 cursor-pointer active:scale-[0.99]'
                  }`}
                >
                  <div className="flex items-center space-x-3 flex-1 min-w-0 pr-3">
                    <span className="text-2xl select-none flex-shrink-0">
                      {exp.category || '🍔'}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      {/* Row 1: 標題 + 日期 */}
                      <div className="flex items-baseline gap-2 min-w-0">
                        <h4 className="text-sm font-extrabold text-slate-900 truncate">
                          {exp.item}
                        </h4>
                        {(exp.date || meta.date) && (
                          <span className="text-[11px] font-mono font-medium text-slate-400 shrink-0">
                            {(exp.date || meta.date)!.length >= 10 ? (exp.date || meta.date)!.slice(5) : (exp.date || meta.date)}
                          </span>
                        )}
                      </div>

                      {/* Row 2: 付款人 · 實際分攤（退稅時直接顯示退稅後金額）+ 修飾標籤 */}
                      {(() => {
                        const hasTaxRefund = Boolean(meta.taxRefund && meta.taxRefund > 0);
                        const rawBill = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeForeignCode);
                        const realTripTwd = meta.realTwd !== undefined ? meta.realTwd : rawBill;
                        const netForeign = meta.realAmount !== undefined
                          ? meta.realAmount
                          : Math.max(0, Math.round((amt - (meta.proxyAmount || 0) - (meta.taxRefund || 0)) * 100) / 100);
                        const refundShares = hasTaxRefund
                          ? computeSplitShares(exp.split || '均分', members, netForeign, realTripTwd, meta.taxRefundSplit)
                          : [];
                        const showPostRefundShares = hasTaxRefund && refundShares.length > 1;
                        const twdTooltip = showPostRefundShares
                          ? refundShares.map((s) => `${s.name} NT$${s.twd.toLocaleString()}`).join(' · ')
                          : '';

                        return (
                          <div className="flex items-center flex-wrap gap-x-1.5 gap-y-1 text-[11px] leading-tight">
                            <span className="text-slate-500 font-semibold whitespace-nowrap">
                              {exp.paidBy || members[0]} 付
                            </span>
                            <span className="text-slate-300 select-none">·</span>
                            {showPostRefundShares ? (
                              <span
                                className="font-mono font-bold text-emerald-700"
                                title={`退稅前：${formatSplitLabel(exp.split, members, expCurr)}｜約 ${twdTooltip}`}
                              >
                                {formatSharesOriginal(refundShares, expCurr)}
                              </span>
                            ) : (
                              <span className="text-slate-500 font-mono">
                                {formatSplitLabel(exp.split, members, expCurr)}
                              </span>
                            )}
                            {hasTaxRefund && (
                              <span
                                className="text-[10px] font-bold font-mono bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-1.5 py-0.5 rounded-md whitespace-nowrap"
                                title={expCurr !== 'TWD' && meta.taxRefundTwd ? `退稅折算 -NT$${meta.taxRefundTwd.toLocaleString()}` : undefined}
                              >
                                退稅 -{formatCurrencyAmount(meta.taxRefund!, expCurr)}
                              </span>
                            )}
                            {meta.proxyTwd !== undefined && (
                              <span className="text-[10px] font-bold font-mono bg-purple-50 text-purple-700 border border-purple-200/80 px-1.5 py-0.5 rounded-md whitespace-nowrap">
                                代墊 NT${meta.proxyTwd.toLocaleString()}
                              </span>
                            )}
                            {meta.customTwd !== undefined && meta.realTwd !== undefined && (
                              <span className="text-[10px] font-bold font-mono bg-amber-50 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded-md whitespace-nowrap">
                                刷卡 NT${meta.customTwd.toLocaleString()}
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {meta.cleanNote && (
                        <p className="text-[11px] text-slate-400 truncate">{meta.cleanNote}</p>
                      )}
                    </div>
                  </div>

                  {/* Amount & Delete */}
                  <div className="flex items-center space-x-3 flex-shrink-0">
                    <div className="text-right">
                      {selectedMemberFilter ? (
                        (() => {
                          const rawBill = meta.customTwd || computeTwdAmount(amt, expCurr, fxRate, activeForeignCode);
                          const realTripTwd = meta.realTwd !== undefined ? meta.realTwd : rawBill;
                          const realForeignAmt = meta.realAmount !== undefined ? meta.realAmount : amt;
                          const weights = getEffectiveSplitWeights(exp.split, meta, members);
                          const totalW = Object.values(weights).reduce((a, b) => a + b, 0);
                          const mWeight = weights[selectedMemberFilter] || 0;
                          const mRatio = totalW > 0 ? (mWeight / totalW) : 0;
                          const mShareTwd = Math.round(realTripTwd * mRatio);
                          const customForeignVal = meta.taxRefund && meta.taxRefund > 0 ? meta.taxRefundSplit?.[selectedMemberFilter] : undefined;
                          const mShareForeign = customForeignVal !== undefined
                            ? (ZERO_DECIMAL_CURRENCIES.includes(expCurr) ? Math.round(customForeignVal) : Math.round(customForeignVal * 100) / 100)
                            : ZERO_DECIMAL_CURRENCIES.includes(expCurr)
                            ? Math.round(realForeignAmt * mRatio)
                            : Math.round(realForeignAmt * mRatio * 100) / 100;
                          const isSole = mWeight > 0 && mWeight === totalW;

                          if (expCurr === 'TWD') {
                            return (
                              <>
                                <div className="text-sm font-black font-mono text-slate-900">
                                  NT${mShareTwd.toLocaleString()}
                                </div>
                                <div className="text-[10px] font-bold font-mono text-slate-400">
                                  {isSole
                                    ? (meta.realTwd !== undefined ? `獨享 · 全單 ${formatCurrencyAmount(amt, expCurr)}` : '獨享')
                                    : `全單 ${formatCurrencyAmount(amt, expCurr)}`}
                                </div>
                              </>
                            );
                          }

                          return (
                            <>
                              <div className="text-sm font-black font-mono text-slate-900">
                                NT${mShareTwd.toLocaleString()}
                              </div>
                              <div className="text-[10px] font-bold font-mono text-slate-400">
                                {isSole
                                  ? `${formatCurrencyAmount(mShareForeign, expCurr)} · 獨享`
                                  : `${formatCurrencyAmount(mShareForeign, expCurr)} / ${formatCurrencyAmount(amt, expCurr)}`}
                              </div>
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <div className="text-sm font-black font-mono text-slate-900">
                            {formatCurrencyAmount(amt, expCurr)}
                          </div>
                          {expCurr !== 'TWD' ? (
                            <div className="text-[10px] font-bold font-mono text-slate-400">
                              {meta.realTwd !== undefined
                                ? `${meta.taxRefund && !meta.proxyTwd ? '退稅後' : '自用'} NT$${meta.realTwd.toLocaleString()}`
                                : meta.customTwd !== undefined
                                ? `刷卡 NT$${meta.customTwd.toLocaleString()}`
                                : `≈ NT$${amtTWD.toLocaleString()}`}
                            </div>
                          ) : meta.realTwd !== undefined ? (
                            <div className="text-[10px] font-bold font-mono text-slate-400">
                              {meta.taxRefund && !meta.proxyTwd ? '退稅後' : '自用'} NT${meta.realTwd.toLocaleString()}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`確定要刪除「${exp.item}」這筆記帳嗎？`)) {
                          onDeleteExpense(exp.rowIndex, exp.id);
                        }
                      }}
                      className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-all cursor-pointer active:scale-90"
                      title="刪除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <TaxRefundModal
        isOpen={isTaxRefundOpen}
        expenses={data}
        members={members}
        foreignCurrency={foreignCurrency}
        fxRate={fxRate}
        onClose={() => setIsTaxRefundOpen(false)}
        onSave={onAddExpense}
      />
    </div>
  );
};
