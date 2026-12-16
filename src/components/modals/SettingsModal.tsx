'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { X, Settings2, Calendar, DollarSign, LogOut, Upload, Image as ImageIcon, Trash2, Archive, Plane, Target } from 'lucide-react';
import { updateTripSettings } from '@/lib/supabase-client';
import { computeAutoTripStatus } from '@/lib/tripDate';
import { resolveTimezone } from '@/lib/timezone';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  tripId: string;
  tripTitle: string;
  tripDates: string;
  startDate: string;
  fxRate: number;
  budgetTwd: number;
  tripNote: string;
  foreignCurrency: string;
  companions?: string;
  timezone?: string;
  customIcon?: string;
  svgIcon?: string;
  citySchedule?: string;
  badgeText?: string;
  isTaiwanTrip?: boolean;
  onOpenFlights?: () => void;
  onOpenBudgetCaps?: () => void;
}


export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  tripId,
  tripTitle,
  tripDates,
  startDate,
  fxRate,
  budgetTwd,
  tripNote,
  foreignCurrency,
  companions,
  timezone,
  customIcon,
  svgIcon,
  citySchedule,
  badgeText,
  isTaiwanTrip,
  onOpenFlights,
  onOpenBudgetCaps,
}) => {

  const [title, setTitle] = useState('');
  const [dates, setDates] = useState('');
  const [isArchived, setIsArchived] = useState(false);
  const [start, setStart] = useState('');
  const [rate, setRate] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('');
  const [hasWill, setHasWill] = useState(true);
  const [otherCompanions, setOtherCompanions] = useState('');
  const [tz, setTz] = useState('Asia/Taipei');
  const [citySched, setCitySched] = useState('');
  const [isTaiwan, setIsTaiwan] = useState(false);
  const [iconDataUrl, setIconDataUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  const tzResolution = React.useMemo(() => resolveTimezone(tz), [tz]);

  const handleLogout = async () => {
    await fetch('/api/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const prevIsOpenRef = useRef(false);

  // 僅在彈窗「開啟的一瞬間」（isOpen 由 false 變 true）初始化載入目前值，避免打字過程中被重新渲染覆蓋
  useEffect(() => {
    if (isOpen && !prevIsOpenRef.current) {
      setTitle(tripTitle || '');
      setDates(tripDates || '');
      setIsArchived(badgeText === '已封存');
      setStart(startDate || '');
      const initCurr = foreignCurrency || '';
      setCurrency(initCurr);
      // 若無外幣，則匯率不填入 32.5 預設值
      setRate(initCurr && fxRate ? String(fxRate) : (fxRate && fxRate !== 1 && fxRate !== 32.5 ? String(fxRate) : ''));
      setBudget(budgetTwd ? String(budgetTwd) : '');
      const tokens = (companions || '').split(/[\n,，]+/).map((p) => p.trim()).filter(Boolean);
      setHasWill(tokens.includes('Will'));
      setOtherCompanions(tokens.filter((p) => p !== 'Jo' && p !== 'Will').join(', '));
      setTz(timezone || 'Asia/Taipei');
      setCitySched(citySchedule || '');
      const defaultTaiwan =
        isTaiwanTrip !== undefined
          ? isTaiwanTrip
          : ((tripTitle || '').includes('台灣') || (tripTitle || '').includes('武嶺') || (tripTitle || '').includes('南投') || (citySchedule || '').includes('武嶺'));
      setIsTaiwan(Boolean(defaultTaiwan));
      setIconDataUrl(customIcon || svgIcon || '');
      setError('');
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, tripTitle, tripDates, startDate, fxRate, budgetTwd, foreignCurrency, companions, timezone, customIcon, svgIcon, citySchedule, badgeText, isTaiwanTrip]);

  if (!isOpen) return null;

  // 圖片選擇後，透通 Canvas 自動裁切正方形並壓縮成 180x180 PNG Data URI
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 180;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, 180, 180);
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, 180, 180);
          const pngData = canvas.toDataURL('image/png', 0.9);
          setIconDataUrl(pngData);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError('');

    const otherTokens = otherCompanions
      .split(/[\n,，]+/)
      .map((p) => p.trim())
      .filter((p) => p && p !== 'Jo' && p !== 'Will');
    const combined = ['Jo', ...(hasWill ? ['Will'] : []), ...otherTokens];
    const finalCompanions = Array.from(new Set(combined)).join(', ');

    const trimmedCurrency = currency.trim().toUpperCase();
    const finalDates = start.trim()
      ? start.trim().slice(0, 7).replace('-', '/')
      : dates.trim();

    const autoStatus = computeAutoTripStatus(start.trim(), finalDates, tz.trim());
    const finalBadgeText = isArchived ? '已封存' : autoStatus;
    const finalFxRate = rate ? parseFloat(rate) : (trimmedCurrency ? (['JPY', 'KRW', 'VND', 'IDR'].includes(trimmedCurrency) ? 5.05 : 32.5) : 1);

    try {
      await updateTripSettings(tripId, {
        title: title.trim(),
        dates: finalDates,
        badgeText: finalBadgeText,
        startDate: start.trim(),
        fxRate: finalFxRate,
        budgetTwd: budget ? parseInt(budget, 10) : 0,
        foreignCurrency: trimmedCurrency,
        companions: finalCompanions,
        timezone: tzResolution.iana,
        citySchedule: citySched.trim(),
        customIcon: iconDataUrl,
        isTaiwanTrip: isTaiwan,
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || '儲存失敗，請再試一次');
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
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100">
          <h3 className="text-lg font-extrabold text-slate-900 flex items-center space-x-2">
            <Settings2 className="w-5 h-5 text-slate-700" />
            <span>旅程設定</span>
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto overflow-x-hidden max-h-[75vh]">
          <div className="px-6 py-4 space-y-5">

            {/* 基本與日程資訊 */}
            <div className="space-y-3">
              {/* Row 1: 名稱 + 圖示 */}
              <div className="flex items-end gap-2.5">
                <div className="flex-1 min-w-0">
                  <label className="block text-xs font-bold text-slate-600 mb-1">名稱</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="2026 LA Trip"
                    className="w-full bg-slate-50 border border-slate-200 text-sm px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-medium h-[38px]"
                  />
                </div>

                <div className="w-28 shrink-0">
                  <label className="block text-xs font-bold text-slate-600 mb-1">圖示</label>
                  {iconDataUrl ? (
                    <div className="flex items-center justify-between bg-slate-50 border border-slate-200 px-2 py-1 rounded-xl h-[38px]">
                      <img
                        src={iconDataUrl}
                        alt="圖示"
                        className="w-7 h-7 rounded-lg object-cover border border-slate-200 shadow-2xs"
                      />
                      <button
                        type="button"
                        onClick={() => setIconDataUrl('')}
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                        title="清除圖示"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center space-x-1.5 w-full h-[38px] border border-dashed border-slate-300 hover:border-slate-400 bg-slate-50 hover:bg-slate-100/80 rounded-xl transition-all cursor-pointer group px-2">
                      <Upload className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                      <span className="text-xs font-bold text-slate-500 group-hover:text-slate-700">選擇圖片</span>
                      <input
                        type="file"
                        accept="image/png, image/jpeg, image/webp"
                        onChange={handleImageChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Row 2: 出發日 + 時區 */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-600 mb-1">出發日</label>
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="w-full min-w-0 appearance-none min-h-[38px] bg-slate-50 border border-slate-200 text-sm px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-medium text-slate-800 h-[38px] [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-left [&::-webkit-date-and-time-value]:min-h-[1.5em]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-600 mb-1">時區</label>
                  <input
                    type="text"
                    value={tz}
                    onChange={(e) => setTz(e.target.value)}
                    placeholder="例：JST、+9 或日本"
                    className="w-full min-w-0 bg-slate-50 border border-slate-200 text-sm px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-medium h-[38px]"
                  />
                  {/* 即時回饋預覽標籤 */}
                  <div className="mt-1 flex items-center min-w-0 text-[11px] font-medium leading-tight">
                    {tzResolution.isValid ? (
                      <span className="text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md flex items-center space-x-1 truncate" title={`IANA: ${tzResolution.iana}`}>
                        <span className="truncate">✓ {tzResolution.displayText}</span>
                        <span className="text-emerald-600/70 shrink-0 font-mono">· 當地 {tzResolution.localTime}</span>
                      </span>
                    ) : (
                      <span className="text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md flex items-center space-x-1 truncate">
                        <span>⚠️ 未識別，維持台灣 (GMT+8)</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Row 3: 城市日程 (整行完整寬度，台灣 checkbox 無膠囊外框) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-600">城市日程</label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none py-0.5" title="台灣氣象署 (CWA) 預報">
                    <input
                      type="checkbox"
                      checked={isTaiwan}
                      onChange={(e) => setIsTaiwan(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-slate-900 bg-white border-slate-300 focus:ring-slate-900 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-slate-600">台灣</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={citySched}
                  onChange={(e) => setCitySched(e.target.value)}
                  placeholder={isTaiwan ? "例：Day 1-2: 武嶺, Day 3: 日月潭" : "例：Day 1-3: LA, Day 4-5: LV"}
                  className="w-full bg-slate-50 border border-slate-200 text-sm px-3.5 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-sans text-slate-800 h-[38px]"
                />
              </div>

              {/* Row 4: 外幣 + 匯率 */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">外幣</label>
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    placeholder="留空即純台幣"
                    maxLength={5}
                    className="w-full bg-slate-50 border border-slate-200 text-sm px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-mono tracking-widest h-[38px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    匯率
                    {currency ? (
                      <span className="text-amber-600 font-bold ml-1">
                        {['JPY', 'KRW', 'VND', 'IDR'].includes(currency.toUpperCase())
                          ? `(1 TWD = ? ${currency})`
                          : `(1 ${currency} = ? TWD)`}
                      </span>
                    ) : null}
                  </label>
                  <div className="relative">
                    <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      placeholder={
                        currency
                          ? (['JPY', 'KRW', 'VND', 'IDR'].includes(currency.toUpperCase()) ? '5.05' : '32.5')
                          : '留空'
                      }
                      className="w-full bg-slate-50 border border-slate-200 text-sm pl-7 pr-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-mono font-bold h-[38px]"
                    />
                  </div>
                </div>
              </div>

              {/* Row 5: 分帳成員 (Will 同行 checkbox 無膠囊外框) */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">分帳成員</label>
                <div className="flex items-center space-x-2.5">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0 py-1">
                    <input
                      type="checkbox"
                      checked={hasWill}
                      onChange={(e) => setHasWill(e.target.checked)}
                      className="w-4 h-4 rounded text-slate-900 bg-white border-slate-300 focus:ring-slate-900 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-slate-700">Will</span>
                  </label>
                  <input
                    type="text"
                    value={otherCompanions}
                    onChange={(e) => setOtherCompanions(e.target.value)}
                    placeholder="其他成員（例：Ting, Amy）"
                    className="flex-1 min-w-0 bg-slate-50 border border-slate-200 text-sm px-3.5 py-2 rounded-xl outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white transition-all font-semibold h-[38px]"
                  />
                </div>
              </div>
            </div>

            {/* 班機資訊捷徑 */}
            {onOpenFlights && (
              <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-400/20 text-amber-500 flex items-center justify-center">
                    <Plane className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800">班機資訊</div>
                    <div className="text-[10px] text-slate-500">設定去程/回程航班、報到狀態與行李額度</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFlights();
                  }}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center space-x-1"
                >
                  <span>管理航班</span>
                </button>
              </div>
            )}

            {/* 個人預算上限捷徑 */}
            {onOpenBudgetCaps && (
              <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
                    <Target className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800">個人預算上限</div>
                    <div className="text-[10px] text-slate-500">設定彈性支出封頂與自訂類別</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBudgetCaps();
                  }}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center space-x-1"
                >
                  <span>設定上限</span>
                </button>
              </div>
            )}

            <div className="border-t border-slate-100" />




            {/* Error */}
            {error && (
              <p className="text-xs font-bold text-red-500 bg-red-50 px-3 py-2 rounded-xl">{error}</p>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between space-x-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-red-500 hover:bg-red-50 rounded-xl transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>登出</span>
            </button>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setIsArchived(!isArchived)}
                className={`flex items-center space-x-1 px-3 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer border ${
                  isArchived
                    ? 'bg-amber-100 text-amber-800 border-amber-300 shadow-2xs'
                    : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
                title={isArchived ? "解除封存" : "封存旅程"}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{isArchived ? '已封存' : '封存'}</span>
              </button>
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
          </div>
        </form>
      </div>
    </div>
  );
};
