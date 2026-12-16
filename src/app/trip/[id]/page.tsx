'use client';

import React, { useState, useEffect, useCallback, use, useMemo } from 'react';
import { notFound, useRouter, useSearchParams } from 'next/navigation';
import { TRIPS, TripConfig } from '@/config/trips';
import { AllTripData, ItineraryItem, TodoItem, PackingItem, ShoppingItem, ExpenseItem, CouponItem, AccommodationItem, AccommodationStatus, FlightItem, FlightType, ClimateGuide, PersonalBudgetCaps, CustomExpenseCategory } from '@/types/trip';
import { TabType, Sidebar } from '@/components/Sidebar';
import { MobileNav } from '@/components/MobileNav';
import { Header } from '@/components/Header';

import { ItineraryTab } from '@/components/tabs/ItineraryTab';
import { AccommodationsTab } from '@/components/tabs/AccommodationsTab';
import { TodoTab } from '@/components/tabs/TodoTab';
import { PackingTab } from '@/components/tabs/PackingTab';
import { ExpensesTab, parseExpenseMeta, buildExpenseNote } from '@/components/tabs/ExpensesTab';
import { ShoppingTab, parseRecipientTags } from '@/components/tabs/ShoppingTab';

import { ItineraryModal } from '@/components/modals/ItineraryModal';
import { AccommodationModal } from '@/components/modals/AccommodationModal';
import { FlightModal } from '@/components/modals/FlightModal';
import { TodoModal } from '@/components/modals/TodoModal';
import { PackingModal } from '@/components/modals/PackingModal';
import { ImportPackingModal } from '@/components/modals/ImportPackingModal';
import { ShoppingModal } from '@/components/modals/ShoppingModal';
import { ExpenseModal } from '@/components/modals/ExpenseModal';
import { BudgetCapModal } from '@/components/modals/BudgetCapModal';
import { SettingsModal } from '@/components/modals/SettingsModal';
import { LightboxModal } from '@/components/modals/LightboxModal';
import { CouponModal } from '@/components/modals/CouponModal';
import { cleanCategoryName } from '@/lib/itineraryCategories';

import {
  getAllData,
  saveItineraryData,
  deleteItineraryData,
  toggleVisitedStatus,
  toggleIgnoredStatus,
  swapItineraryTimes,
  batchUpdateItineraryTimes,
  saveTodoData,
  deleteTodoData,
  toggleTodoStatus,
  savePackingData,
  batchSavePackingData,
  deletePackingData,
  deletePackingItemsBatch,
  togglePackingStatus,
  addExpenseData,
  deleteExpenseData,
  saveShoppingData,
  deleteShoppingData,
  toggleShoppingStatus,
  toggleShoppingIgnoredStatus,
  checkoutShoppingStore,
  updateTripCoupons,
  saveAccommodationData,
  deleteAccommodationData,
  updateAccommodationStatus,
  batchUpdateAccommodationStatuses,
  saveFlightData,
  deleteFlightData,
  updateTripClimateGuide,
  updateTripSettings,
  getCachedTripData,
  getTripLastSyncedAt,
  saveCachedTripData,
} from '@/lib/supabase-client';
import { computeTripDaySequence } from '@/lib/tripDate';
import { getTodoBadgeSummary } from '@/lib/todoUtils';

import { WifiOff } from 'lucide-react';

interface PageProps {
  params: Promise<{ id: string }>;
}

const VALID_TABS: TabType[] = ['itinerary', 'accommodations', 'todo', 'packing', 'expenses', 'shopping'];


export default function TripPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const tripId = resolvedParams.id;
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const rawConfig: TripConfig | undefined = TRIPS[tripId];
  const tripConfig: TripConfig = rawConfig || {
    id: tripId,
    title: tripId.replace('trip-', '旅程 '),
    dates: '2026',
    coverGradient: 'from-indigo-600 to-purple-800',
    badgeText: '進行中',
    apiUrl: 'supabase',
    description: '專屬隨身旅程',
  };

  const [currentTab, setCurrentTab] = useState<TabType>(() => {
    if (tabFromUrl && VALID_TABS.includes(tabFromUrl as TabType)) {
      return tabFromUrl as TabType;
    }
    if (typeof window !== 'undefined') {
      return (localStorage.getItem(`activeTab_${tripId}`) as TabType) || 'itinerary';
    }
    return 'itinerary';
  });

  const handleTabChange = (tab: TabType) => {
    setCurrentTab(tab);
    localStorage.setItem(`activeTab_${tripId}`, tab);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/trip/${tripId}?tab=${tab}`);
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/trip/${tripId}?tab=${currentTab}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製旅程連結！');
    } catch {
      showToast(`複製失敗，請手動複製：${url}`);
    }
  };
  const [hideVisited, setHideVisited] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Main data state
  const [tripData, setTripData] = useState<AllTripData>({
    itinerary: [],
    accommodations: [],
    flights: [],
    todo: [],
    packing: [],
    expenses: [],
    shopping: [],
    fxRate: 1,
    tripNote: '',
    startDate: '',
    budgetTwd: 0,
    budgetCaps: {},
    customExpenseCategories: [],
    foreignCurrency: '',
    tripTitle: '',
    tripDates: '',
    timezone: tripConfig?.timezone || 'Asia/Taipei',
  });



  // 動態更新當前旅程的 Favicon 與 Apple Touch Icon (安全更新 href，切勿刪除 DOM 節點以免損壞 React 19 Fiber 樹)
  useEffect(() => {
    if (!tripConfig) return;

    const displayTitle = tripData.tripTitle || tripConfig.title;
    const displayDates = tripData.tripDates || tripConfig.dates || '';
    const ogBannerUrl = `/api/og?title=${encodeURIComponent(displayTitle)}&dates=${encodeURIComponent(displayDates)}`;

    // 動態更新社群分享縮圖 (og:image & twitter:image)
    let metaOg = document.querySelector("meta[property='og:image']") as HTMLMetaElement | null;
    if (!metaOg) {
      metaOg = document.createElement('meta');
      metaOg.setAttribute('property', 'og:image');
      document.head.appendChild(metaOg);
    }
    metaOg.content = ogBannerUrl;

    let metaTwitter = document.querySelector("meta[name='twitter:image']") as HTMLMetaElement | null;
    if (!metaTwitter) {
      metaTwitter = document.createElement('meta');
      metaTwitter.name = 'twitter:image';
      document.head.appendChild(metaTwitter);
    }
    metaTwitter.content = ogBannerUrl;

    // 動態更新瀏覽器標籤頁 Favicon (更新 href，不移除元素)
    const currentFavicon = (tripData.customIcon && tripData.customIcon.trim())
      ? tripData.customIcon.trim()
      : (tripData.svgIcon && tripData.svgIcon.trim())
        ? tripData.svgIcon.trim()
        : '/hub-logo.png';

    let iconLink = document.querySelector("link[rel*='icon']:not([rel*='apple'])") as HTMLLinkElement | null;
    if (iconLink) {
      iconLink.href = currentFavicon;
      iconLink.type = currentFavicon.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/png';
    } else {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      iconLink.type = currentFavicon.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/png';
      iconLink.href = currentFavicon;
      document.head.appendChild(iconLink);
    }

    let appleLink = document.querySelector("link[rel*='apple-touch-icon']") as HTMLLinkElement | null;
    if (appleLink) {
      appleLink.href = currentFavicon;
    } else {
      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      appleLink.href = currentFavicon;
      document.head.appendChild(appleLink);
    }

    if (displayTitle) {
      document.title = `${displayTitle} - Jo Travel Hub`;
    }
  }, [tripConfig, tripData.tripTitle, tripData.tripDates, tripData.customIcon, tripData.svgIcon]);

  // Modal states
  const [itineraryModalOpen, setItineraryModalOpen] = useState(false);
  const [activeItineraryItem, setActiveItineraryItem] = useState<ItineraryItem | null>(null);
  const [defaultItineraryDay, setDefaultItineraryDay] = useState<string>('Day 1');

  const [todoModalOpen, setTodoModalOpen] = useState(false);
  const [activeTodoItem, setActiveTodoItem] = useState<TodoItem | null>(null);

  const [packingModalOpen, setPackingModalOpen] = useState(false);
  const [importPackingModalOpen, setImportPackingModalOpen] = useState(false);
  const [activePackingItem, setActivePackingItem] = useState<PackingItem | null>(null);
  const [defaultPackingPerson, setDefaultPackingPerson] = useState<string>('');
  const [defaultPackingCategory, setDefaultPackingCategory] = useState<string>('');
  const [defaultPackingLocation, setDefaultPackingLocation] = useState<string>('');

  const [shoppingModalOpen, setShoppingModalOpen] = useState(false);
  const [activeShoppingItem, setActiveShoppingItem] = useState<ShoppingItem | null>(null);
  const [defaultShoppingStore, setDefaultShoppingStore] = useState<string>('');
  const [defaultShoppingPerson, setDefaultShoppingPerson] = useState<string>('Jo');

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [activeExpenseItem, setActiveExpenseItem] = useState<ExpenseItem | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetModalDefaultMember, setBudgetModalDefaultMember] = useState<string>('Jo');

  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [activeCoupon, setActiveCoupon] = useState<CouponItem | null>(null);

  const [accommodationModalOpen, setAccommodationModalOpen] = useState(false);
  const [activeAccommodationItem, setActiveAccommodationItem] = useState<AccommodationItem | null>(null);
  const [defaultAccommodationDate, setDefaultAccommodationDate] = useState<string>('');

  const [flightModalOpen, setFlightModalOpen] = useState(false);
  const [activeFlightItem, setActiveFlightItem] = useState<FlightItem | null>(null);
  const [defaultFlightType, setDefaultFlightType] = useState<FlightType>('outbound');



  // 判斷旅程是否有 Will 同行（基本資訊 checkbox 或設定中包含 Will）
  const companionTokens = useMemo(() => {
    return (tripData.companions || '').split(/[\n,，]+/).map((p) => p.trim()).filter(Boolean);
  }, [tripData.companions]);
  const hasWillCompanion = companionTokens.includes('Will');

  // 嚴格限定於「當前旅程同行人員 / 記帳分帳成員」（Jo 預設永遠加入，嚴格尊重使用者設定，不從舊記帳歷史撈取已勾掉人員）
  const currentCompanions = useMemo(() => {
    const set = new Set<string>();
    set.add('Jo');
    const EXCLUDED_KEYWORDS = ['公用', '公用錢包', '均分', 'Both', 'ALL', '全體均分', '僅公用'];
    if (tripData.companions && tripData.companions.trim()) {
      tripData.companions.split(/[\n,，]+/).forEach((p) => {
        const trimmed = p.trim();
        if (trimmed && !EXCLUDED_KEYWORDS.includes(trimmed)) set.add(trimmed);
      });
    } else if (hasWillCompanion) {
      set.add('Will');
    }
    return Array.from(set);
  }, [tripData.companions, hasWillCompanion]);

  // 嚴格限定於「當前旅程攜帶人員」（Jo 預設永遠加入；若 Will 同行才加入 Will 與公用；財務分帳旅伴絕不加入）
  const currentPackingPersons = useMemo(() => {
    const set = new Set<string>();
    set.add('Jo');
    if (hasWillCompanion) {
      set.add('Will');
      set.add('公用');
    }
    // 若歷史打包清單中有其他人員（若 Will 沒去，過濾掉誤留的 Will 與公用）
    tripData.packing.forEach((p) => {
      if (p.person) {
        p.person.split(/[\n,，]+/).forEach((name) => {
          const trimmed = name.trim();
          if (!hasWillCompanion && (trimmed === 'Will' || trimmed === '公用')) return;
          if (trimmed && !['公用', '公用錢包', '均分', 'Both', 'ALL', '全體均分', '僅公用'].includes(trimmed)) {
            set.add(trimmed);
          }
        });
      }
    });
    return Array.from(set);
  }, [tripData.packing, hasWillCompanion]);

  // 嚴格限定於「當前旅程購物幫買/對象」（Jo 永遠排首位，同行人員固定排前 ＋ 其餘對象按名字自然排序）
  const currentShoppingPersons = useMemo(() => {
    const EXCLUDED_KEYWORDS = ['公用', '公用錢包', '均分', 'Both', 'ALL', '全體均分', '僅公用'];
    const companionSet = new Set<string>();
    const companionList: string[] = ['Jo'];
    companionSet.add('Jo');

    if (hasWillCompanion) {
      companionList.push('Will');
      companionSet.add('Will');
    }

    if (tripData.companions) {
      tripData.companions.split(/[\n,，]+/).forEach((p) => {
        const trimmed = p.trim();
        if (trimmed && !EXCLUDED_KEYWORDS.includes(trimmed) && !companionSet.has(trimmed)) {
          companionSet.add(trimmed);
          companionList.push(trimmed);
        }
      });
    }

    const otherPersonsSet = new Set<string>();
    tripData.shopping.forEach((s) => {
      if (s.forWhom && s.forWhom !== '公用') {
        const tags = parseRecipientTags(s.forWhom);
        tags.forEach((tag) => {
          const cleanName = tag.name.trim();
          if (cleanName && !EXCLUDED_KEYWORDS.includes(cleanName) && !companionSet.has(cleanName)) {
            otherPersonsSet.add(cleanName);
          }
        });
      }
    });

    const sortedOtherPersons = Array.from(otherPersonsSet).sort((a, b) =>
      a.localeCompare(b, 'zh-Hant', { numeric: true, sensitivity: 'base' })
    );

    return [...companionList, ...sortedOtherPersons];
  }, [tripData.companions, tripData.shopping, hasWillCompanion]);

  // 跨旅程歷史打包類別（純歷史資料，過濾掉誤填為類別的位置或公用關鍵字）
  const currentPackingCategories = useMemo(() => {
    const set = new Set<string>();
    const INVALID_CATEGORIES = ['公用', '公用物品', '隨身', '行李', '託運', '托運', '手提', '穿著', '其他', '全部'];
    (tripData.historicalPackingCategories || []).forEach((cat) => {
      const trimmed = cat.trim();
      if (trimmed && !INVALID_CATEGORIES.includes(trimmed)) set.add(trimmed);
    });
    tripData.packing.forEach((p) => {
      const cat = (p.category || '').trim();
      if (cat && !INVALID_CATEGORIES.includes(cat)) {
        set.add(cat);
      }
    });
    return Array.from(set);
  }, [tripData.packing, tripData.historicalPackingCategories]);

  // 當前旅程物品已有的擺放位置
  const currentPackingLocations = useMemo(() => {
    const set = new Set<string>();
    tripData.packing.forEach((p) => {
      const loc = (p.location || '').trim();
      if (loc) {
        set.add(loc);
      }
    });
    return Array.from(set);
  }, [tripData.packing]);

  // 待辦分頁 2 階未完成標註狀態
  const todoBadgeSummary = useMemo(() => {
    return getTodoBadgeSummary(tripData.todo, tripData.timezone);
  }, [tripData.todo, tripData.timezone]);

  // 當前旅程中已使用之行程分類（經清洗與去重）
  const currentItineraryCategories = useMemo(() => {
    const set = new Set<string>();
    tripData.itinerary.forEach((item) => {
      const clean = cleanCategoryName(item.type);
      if (clean) {
        set.add(clean);
      }
    });
    return Array.from(set);
  }, [tripData.itinerary]);

  // 嚴格限定於「當前旅程」的購物店家
  const currentShoppingStores = useMemo(() => {
    const set = new Set<string>();
    tripData.shopping.forEach((s) => {
      if (s.store) {
        s.store.split(/[\n,、+/]+/).forEach((store) => {
          const trimmed = store.trim();
          if (trimmed) set.add(trimmed);
        });
      }
    });
    return Array.from(set);
  }, [tripData.shopping]);

  // 旅程真實起始日：去程航班日期為最高真實度，若無則採用設定的 startDate
  const effectiveStartDate = useMemo(() => {
    const outboundFlight = tripData.flights?.find((f) => f.type === 'outbound');
    return outboundFlight?.departureDate || tripData.startDate || '';
  }, [tripData.flights, tripData.startDate]);

  // 全旅程所有完整天數序列 (結合航班去程/回程日、startDate、tripDates 與行程最大天數)
  const allTripDaySequence = useMemo(() => {
    const outboundFlight = tripData.flights?.find((f) => f.type === 'outbound');
    const inboundFlight = tripData.flights?.find((f) => f.type === 'inbound');
    const existingDays = Array.from(new Set(tripData.itinerary.map((i) => i.day))).filter(Boolean);
    return computeTripDaySequence({
      startDate: tripData.startDate,
      tripDates: tripData.tripDates || tripConfig?.dates,
      outboundDate: outboundFlight?.departureDate,
      inboundDate: inboundFlight?.departureDate || inboundFlight?.arrivalDate,
      existingDays,
    });
  }, [tripData.flights, tripData.startDate, tripData.tripDates, tripConfig?.dates, tripData.itinerary]);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [hasHydratedCache, setHasHydratedCache] = useState<boolean>(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // 監聽裝置網路連線狀態
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);
    setLastSyncedAt(getTripLastSyncedAt(tripId));

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [tripId]);

  // 進頁瞬間優先由本機快取秒開（船上無網路或弱網環境零等待）
  useEffect(() => {
    const cached = getCachedTripData(tripId);
    if (cached) {
      setTripData(cached);
      setIsLoading(false);
    }
    setHasHydratedCache(true);
  }, [tripId]);

  // 當本地狀態變更（如離線勾選已去過/已打包）時，同步更新本機快取
  useEffect(() => {
    if (!hasHydratedCache) return;
    if (
      tripData.itinerary.length > 0 ||
      tripData.todo.length > 0 ||
      tripData.packing.length > 0 ||
      tripData.expenses.length > 0 ||
      tripData.shopping.length > 0
    ) {
      saveCachedTripData(tripId, tripData, false);
    }
  }, [tripId, tripData, hasHydratedCache]);

  // Fetch data from Supabase
  const fetchData = useCallback(async (bypassCache = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOffline(true);
      const cached = getCachedTripData(tripId);
      if (cached) {
        setTripData(cached);
        setLastSyncedAt(getTripLastSyncedAt(tripId));
        if (bypassCache) {
          showToast('目前無網路，已載入本機離線資料');
        }
      } else if (bypassCache) {
        showToast('目前無網路連線');
      }
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const start = Date.now();
    try {
      const res = await getAllData(bypassCache, tripId);
      if (res) {
        setTripData(res);
        setLastSyncedAt(getTripLastSyncedAt(tripId));
        if (bypassCache) {
          showToast('已完成最新資料同步 ✨');
        }
      }
    } catch (err: any) {
      const cached = getCachedTripData(tripId);
      if (cached) {
        setTripData(cached);
        setIsOffline(true);
      } else {
        showToast(`資料載入失敗: ${err.message || err}`);
      }
    } finally {
      const elapsed = Date.now() - start;
      if (elapsed < 300 && !getCachedTripData(tripId)) {
        await new Promise((r) => setTimeout(r, 300 - elapsed));
      }
      setIsLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  if (!tripConfig) {
    notFound();
  }

  // Itinerary Handlers
  const handleToggleVisited = async (rowIndex: number, currentStatus: boolean, id?: string) => {
    const nextStatus = !currentStatus;
    setTripData((prev) => ({
      ...prev,
      itinerary: prev.itinerary.map((i) => {
        const matches = id ? i.id === id : i.rowIndex === rowIndex;
        return matches ? { ...i, isVisited: nextStatus, isIgnored: false } : i;
      }),
    }));

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('離線模式：已暫存於本機');
      return;
    }

    try {
      await toggleVisitedStatus(id ? { id, rowIndex } : rowIndex, nextStatus, tripId);
    } catch (err: any) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showToast('離線模式：已暫存於本機');
        return;
      }
      showToast(`更新失敗，正在還原: ${err.message}`);
      fetchData(false);
    }
  };

  const handleToggleIgnored = async (rowIndex: number, currentIgnored: boolean, id?: string) => {
    const nextIgnored = !currentIgnored;
    setTripData((prev) => ({
      ...prev,
      itinerary: prev.itinerary.map((i) => {
        const matches = id ? i.id === id : i.rowIndex === rowIndex;
        return matches ? { ...i, isVisited: nextIgnored, isIgnored: nextIgnored } : i;
      }),
    }));

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('離線模式：已暫存於本機');
      return;
    }

    try {
      const msg = await toggleIgnoredStatus(id ? { id, rowIndex } : rowIndex, currentIgnored, tripId);
      showToast(msg);
    } catch (err: any) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showToast('離線模式：已暫存於本機');
        return;
      }
      showToast(`略過更新失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleSaveItinerary = async (formData: any) => {
    try {
      showToast('正在儲存行程...');
      await saveItineraryData(formData, tripId);
      showToast('行程儲存成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
    }
  };

  const handleDeleteItinerary = async (target: number | { id?: string; rowIndex?: number }) => {
    try {
      showToast('正在刪除行程...');
      await deleteItineraryData(target, tripId);
      showToast('刪除成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
    }
  };

  const handleSwapItineraryTimes = async (itemA: ItineraryItem, itemB: ItineraryItem) => {
    try {
      showToast('正在對調行程順序...');
      await swapItineraryTimes(itemA, itemB, tripId);
      showToast('順序已更新！');
      fetchData(true);
    } catch (err: any) {
      showToast(`更新失敗: ${err.message}`);
    }
  };

  const handleBatchUpdateItineraryTimes = async (
    updates: Array<{ rowIndex: number; time: string }>
  ) => {
    try {
      showToast('正在套用最順動線...');
      await batchUpdateItineraryTimes(updates, tripId);
      showToast('🎉 最順動線已成功套用！');
      fetchData(true);
    } catch (err: any) {
      showToast(`套用失敗: ${err.message}`);
    }
  };

  // Todo Handlers
  const handleToggleTodo = async (rowIndex: number, currentStatus: boolean, itemId?: string) => {
    const nextStatus = !currentStatus;
    setTripData((prev) => ({
      ...prev,
      todo: prev.todo.map((t) => {
        const matches = itemId ? t.id === itemId : t.rowIndex === rowIndex;
        return matches ? { ...t, isDone: nextStatus } : t;
      }),
    }));

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('離線模式：已暫存於本機');
      return;
    }

    try {
      await toggleTodoStatus(rowIndex, nextStatus, tripId, itemId);
    } catch (err: any) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showToast('離線模式：已暫存於本機');
        return;
      }
      showToast(`更新失敗，正在還原: ${err.message}`);
      fetchData(false);
    }
  };

  const handleSaveTodo = async (formData: any) => {
    try {
      showToast('正在儲存待辦...');
      await saveTodoData(formData, tripId);
      showToast('待辦儲存成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
    }
  };

  const handleDeleteTodo = async (rowIndex: number, itemId?: string) => {
    setTripData((prev) => ({
      ...prev,
      todo: prev.todo.filter((t) => !(itemId ? t.id === itemId : t.rowIndex === rowIndex)),
    }));

    try {
      showToast('正在刪除待辦...');
      await deleteTodoData(rowIndex, tripId, itemId);
      showToast('刪除成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
      fetchData(false);
    }
  };

  // Packing Handlers
  const handleTogglePacking = async (rowIndex: number, currentStatus: boolean, itemId?: string) => {
    const nextStatus = !currentStatus;
    setTripData((prev) => ({
      ...prev,
      packing: prev.packing.map((p) => {
        const matches = itemId ? p.id === itemId : p.rowIndex === rowIndex;
        return matches ? { ...p, isPacked: nextStatus } : p;
      }),
    }));

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('離線模式：已暫存於本機');
      return;
    }

    try {
      await togglePackingStatus(rowIndex, nextStatus, tripId, itemId);
    } catch (err: any) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showToast('離線模式：已暫存於本機');
        return;
      }
      showToast(`更新失敗，正在還原: ${err.message}`);
      fetchData(false);
    }
  };

  const handleSavePacking = async (formData: any) => {
    try {
      if (formData.batchItems && Array.isArray(formData.batchItems)) {
        const count = formData.batchItems.length;
        showToast(`正在儲存 ${count} 個打包項...`);
        for (const itemName of formData.batchItems) {
          await savePackingData({ ...formData, item: itemName, batchItems: undefined }, tripId);
        }
      } else {
        showToast('正在儲存打包項...');
        await savePackingData(formData, tripId);
      }
      showToast('打包項儲存成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
    }
  };

  const handleQuickAddPacking = async (newItem: {
    item: string;
    category: string;
    person: string;
    location: string;
  }) => {
    const finalPerson = newItem.person || 'Jo';
    const tempRowIndex = (tripData.packing[tripData.packing.length - 1]?.rowIndex || 1) + 1;
    const optimisticItem: PackingItem = {
      rowIndex: tempRowIndex,
      category: newItem.category,
      person: finalPerson,
      item: newItem.item,
      note: '',
      location: newItem.location,
      isPacked: false,
    };

    setTripData((prev) => ({
      ...prev,
      packing: [...prev.packing, optimisticItem],
    }));

    try {
      await savePackingData(
        {
          rowIndex: 0,
          category: newItem.category,
          person: finalPerson,
          item: newItem.item,
          note: '',
          location: newItem.location,
          isPacked: false,
        },
        tripId
      );
      fetchData(false);
    } catch (err: any) {
      showToast(`新增失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleDeletePacking = async (rowIndex: number, itemId?: string) => {
    setTripData((prev) => ({
      ...prev,
      packing: prev.packing.filter((p) => !(itemId ? p.id === itemId : p.rowIndex === rowIndex)),
    }));

    try {
      showToast('正在刪除打包項...');
      await deletePackingData(rowIndex, tripId, itemId);
      showToast('刪除成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleBatchDeletePacking = async (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const count = ids.length;
    setTripData((prev) => ({
      ...prev,
      packing: prev.packing.filter((p) => !p.id || !ids.includes(p.id)),
    }));

    try {
      showToast(`正在批次刪除 ${count} 項行李...`);
      await deletePackingItemsBatch(ids, tripId);
      showToast(`成功刪除 ${count} 個項目！`);
      fetchData(true);
    } catch (err: any) {
      showToast(`批次刪除失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleBatchImportPacking = async (items: Array<{ category: string; person: string; item: string; note?: string; location?: string }>) => {
    try {
      showToast(`正在匯入 ${items.length} 項行李...`);
      await batchSavePackingData(items, tripId);
      showToast(`成功匯入 ${items.length} 項行李！`);
      fetchData(true);
    } catch (err: any) {
      showToast(`匯入失敗: ${err.message}`);
    }
  };

  // Expense Handlers
  const handleAddExpense = async (formData: any) => {
    try {
      showToast(formData.id || (formData.rowIndex && formData.rowIndex >= 2) ? '正在儲存記帳...' : '正在新增記帳...');
      await addExpenseData(formData, tripId);
      showToast(formData.id || (formData.rowIndex && formData.rowIndex >= 2) ? '記帳更新成功！' : '記帳成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`記帳失敗: ${err.message}`);
    }
  };

  const handleDeleteExpense = async (rowIndex: number, itemId?: string) => {
    try {
      showToast('正在刪除記帳...');
      await deleteExpenseData(rowIndex, tripId, itemId);
      showToast('刪除成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
    }
  };

  // Shopping Handlers
  const handleToggleShopping = async (rowIndex: number, currentStatus: boolean, itemId?: string) => {
    const nextStatus = !currentStatus;
    setTripData((prev) => ({
      ...prev,
      shopping: prev.shopping.map((s) =>
        (itemId ? s.id === itemId : s.rowIndex === rowIndex)
          ? { ...s, isDone: nextStatus, purchaseStatus: nextStatus ? 'purchased' : 'pending', isIgnored: false }
          : s
      ),
    }));

    try {
      await toggleShoppingStatus(rowIndex, nextStatus, tripId, itemId);
    } catch (err: any) {
      showToast(`更新失敗，正在還原: ${err.message}`);
      fetchData(false);
    }
  };

  const handleToggleShoppingIgnored = async (rowIndex: number, currentIgnored: boolean, itemId?: string) => {
    const nextIgnored = !currentIgnored;
    setTripData((prev) => ({
      ...prev,
      shopping: prev.shopping.map((s) => {
        const matches = itemId ? s.id === itemId : s.rowIndex === rowIndex;
        return matches
          ? {
              ...s,
              isIgnored: nextIgnored,
              purchaseStatus: nextIgnored ? 'ignored' : 'pending',
            }
          : s;
      }),
    }));

    try {
      const msg = await toggleShoppingIgnoredStatus(rowIndex, currentIgnored, tripId, itemId);
      showToast(msg);
    } catch (err: any) {
      showToast(`略過更新失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleSaveShopping = async (formData: any) => {
    try {
      showToast('正在儲存購物項...');
      await saveShoppingData(formData, tripId);
      showToast('購物項儲存成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
    }
  };

  const handleDeleteShopping = async (rowIndex: number, itemId?: string) => {
    try {
      showToast('正在刪除購物項...');
      await deleteShoppingData(rowIndex, tripId, itemId);
      showToast('刪除成功！');
      fetchData(true);
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
    }
  };

  const handleUpdateShoppingPrice = async (rowIndex: number, newPrice: number) => {
    // 樂觀更新
    setTripData((prev) => ({
      ...prev,
      shopping: prev.shopping.map((item) =>
        item.rowIndex === rowIndex ? { ...item, price: newPrice } : item
      ),
    }));

    const targetItem = tripData.shopping.find((item) => item.rowIndex === rowIndex);
    if (!targetItem) return;

    try {
      await saveShoppingData({ ...targetItem, price: String(newPrice) }, tripId);
      showToast('單價已更新！');
    } catch (err: any) {
      showToast(`價格更新失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleSaveCoupon = async (couponData: Partial<CouponItem>) => {
    try {
      showToast('正在儲存優惠券...');
      const currentCoupons = tripData.coupons || [];
      let updatedCoupons: CouponItem[];

      if (couponData.id) {
        updatedCoupons = currentCoupons.map((c) =>
          c.id === couponData.id ? ({ ...c, ...couponData } as CouponItem) : c
        );
      } else {
        const newCoupon: CouponItem = {
          id: `coupon-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          title: couponData.title || '',
          store: couponData.store,
          discount: couponData.discount,
          expiryDate: couponData.expiryDate,
          imageUrl: couponData.imageUrl || '',
          note: couponData.note,
          createdAt: Date.now(),
        };
        updatedCoupons = [newCoupon, ...currentCoupons];
      }

      setTripData((prev) => ({ ...prev, coupons: updatedCoupons }));
      await updateTripCoupons(tripId, updatedCoupons);
      showToast('優惠券儲存成功！');
    } catch (err: any) {
      showToast(`儲存優惠券失敗: ${err.message}`);
    }
  };

  const handleDeleteCoupon = async (couponId: string) => {
    try {
      showToast('正在刪除優惠券...');
      const currentCoupons = tripData.coupons || [];
      const updatedCoupons = currentCoupons.filter((c) => c.id !== couponId);

      setTripData((prev) => ({ ...prev, coupons: updatedCoupons }));
      await updateTripCoupons(tripId, updatedCoupons);
      showToast('優惠券已刪除！');
    } catch (err: any) {
      showToast(`刪除優惠券失敗: ${err.message}`);
    }
  };

  const handleSaveAccommodation = async (formData: Partial<AccommodationItem>) => {
    try {
      showToast('正在儲存住宿資訊...');
      const updated = await saveAccommodationData(formData, tripId, tripData.accommodations || []);
      setTripData((prev) => ({
        ...prev,
        accommodations: updated,
      }));
      showToast('住宿儲存成功！');
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
    }
  };

  const handleDeleteAccommodation = async (id: string) => {
    try {
      showToast('正在刪除住宿...');
      const updated = await deleteAccommodationData(id, tripId, tripData.accommodations || []);
      setTripData((prev) => ({
        ...prev,
        accommodations: updated,
      }));
      showToast('刪除成功！');
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
    }
  };

  const handleAccommodationStatusChange = async (id: string, status: AccommodationStatus) => {
    try {
      const updated = await updateAccommodationStatus(id, status, tripId, tripData.accommodations || []);
      setTripData((prev) => ({
        ...prev,
        accommodations: updated,
      }));
    } catch (err: any) {
      showToast(`狀態更新失敗: ${err.message}`);
    }
  };

  const handleBatchAccommodationStatusChange = async (
    updates: Array<{ id: string; status: AccommodationStatus }>
  ) => {
    try {
      const updated = await batchUpdateAccommodationStatuses(updates, tripId, tripData.accommodations || []);
      setTripData((prev) => ({
        ...prev,
        accommodations: updated,
      }));
    } catch (err: any) {
      showToast(`批次狀態更新失敗: ${err.message}`);
    }
  };

  const handleOpenFlightModal = (flight?: FlightItem | null, defaultType?: 'outbound' | 'inbound') => {
    setActiveFlightItem(flight || null);
    setDefaultFlightType(defaultType || (flight?.type as FlightType) || 'outbound');
    setFlightModalOpen(true);
  };

  const handleSaveFlight = async (formData: Partial<FlightItem>) => {
    try {
      showToast('正在儲存班機資訊...');
      const updated = await saveFlightData(formData, tripId, tripData.flights || []);
      setTripData((prev) => ({
        ...prev,
        flights: updated,
      }));
      showToast('班機資訊儲存成功！');
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
    }
  };

  const handleDeleteFlight = async (id: string) => {
    try {
      showToast('正在刪除班機資訊...');
      const updated = await deleteFlightData(id, tripId, tripData.flights || []);
      setTripData((prev) => ({
        ...prev,
        flights: updated,
      }));
      showToast('班機資訊已刪除！');
    } catch (err: any) {
      showToast(`刪除失敗: ${err.message}`);
    }
  };

  const handleSaveClimateGuide = async (guide: ClimateGuide) => {
    try {
      setTripData((prev) => ({
        ...prev,
        climateGuide: guide,
      }));
      await updateTripClimateGuide(tripId, guide);
      showToast('已更新歷史氣候與穿搭指南！');
    } catch (err: any) {
      console.warn('Failed to save climate guide:', err);
    }
  };

  const handleSaveBudgetCaps = async (
    nextCaps: PersonalBudgetCaps,
    nextCustomCategories: CustomExpenseCategory[]
  ) => {
    setTripData((prev) => ({
      ...prev,
      budgetCaps: nextCaps,
      customExpenseCategories: nextCustomCategories,
    }));
    try {
      await updateTripSettings(tripId, {
        budgetCaps: nextCaps,
        customExpenseCategories: nextCustomCategories,
      });
      showToast('個人預算上限已更新 ✨');
      fetchData(false);
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
      fetchData(false);
    }
  };

  // 已綁定記帳的住宿 ID 集合
  const recordedAccommodationIds = useMemo(() => {
    const ids = new Set<string>();
    tripData.expenses.forEach((exp) => {
      const meta = parseExpenseMeta(exp.note);
      if (meta.accId) ids.add(meta.accId);
    });
    return ids;
  }, [tripData.expenses]);

  // 勾選／點擊已確認住宿 → 開啟預填記帳彈窗（儲存後自動替換預估）
  const handleRecordAccommodationExpense = (acc: AccommodationItem) => {
    const defaultPayer =
      acc.booker && currentCompanions.includes(acc.booker.trim())
        ? acc.booker.trim()
        : currentCompanions[0] || 'Jo';
    const prefilled: ExpenseItem = {
      rowIndex: 0,
      category: '🏨',
      item: acc.name,
      amount: acc.price || 0,
      currency: (acc.currency || tripData.foreignCurrency || 'TWD').toUpperCase(),
      paidBy: defaultPayer,
      split: '均分',
      date: acc.checkInDate || undefined,
      note: buildExpenseNote('', {
        accId: acc.id,
        date: acc.checkInDate || undefined,
      }),
    };
    setActiveExpenseItem(prefilled);
    setExpenseModalOpen(true);
  };

  const handleSkipAccommodationAutoExpense = async (accId: string) => {
    const target = (tripData.accommodations || []).find((a) => a.id === accId);
    if (!target) return;
    await handleSaveAccommodation({ ...target, skipAutoExpense: true });
    showToast(`已略過「${target.name}」的待記帳預估`);
  };

  const handleSaveTripNote = async (newNote: string) => {
    setTripData((prev) => ({
      ...prev,
      tripNote: newNote,
    }));
    try {
      showToast('正在儲存重要備註...');
      await updateTripSettings(tripId, { tripNote: newNote });
      showToast('重要備註已儲存！');
      fetchData(false);
    } catch (err: any) {
      showToast(`儲存失敗: ${err.message}`);
      fetchData(false);
    }
  };

  const handleOpenAccommodationModal = (item?: AccommodationItem | null, defaultDate?: string) => {
    setActiveAccommodationItem(item || null);
    setDefaultAccommodationDate(defaultDate || '');
    setAccommodationModalOpen(true);
  };

  return (


    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      {/* Desktop Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleTabChange}
        hideVisited={hideVisited}
        onToggleHideVisited={() => setHideVisited(!hideVisited)}
        tripTitle={tripData.tripTitle || tripConfig.title}
        customIcon={tripData.customIcon || tripData.svgIcon}
        todoBadge={todoBadgeSummary}
        onRefresh={() => fetchData(true)}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onShare={handleShare}
        isLoading={isLoading}
      />

      {/* Main Container */}
      <div className="flex-1 md:ml-64 flex flex-col">
        {/* Header (Visible on Mobile only via md:hidden) */}
        <Header
          hideVisited={hideVisited}
          onToggleHideVisited={() => setHideVisited(!hideVisited)}
          onRefresh={() => fetchData(true)}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onShare={handleShare}
          isLoading={isLoading}
          tripTitle={tripData.tripTitle || tripConfig.title}
          customIcon={tripData.customIcon || tripData.svgIcon}
        />

        {/* Offline Mode Status Banner */}
        {isOffline && (
          <div className="bg-amber-50 border-b border-amber-200/80 px-4 py-2 flex items-center justify-between text-xs text-amber-900 md:px-8">
            <div className="flex items-center space-x-2 font-bold min-w-0">
              <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">離線瀏覽 · 已載入本機快取</span>
            </div>
            {lastSyncedAt && (
              <span className="text-[11px] font-semibold text-amber-700/80 shrink-0 ml-2 font-mono">
                {new Date(lastSyncedAt).toLocaleString('zh-TW', {
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </span>
            )}
          </div>
        )}

        {/* Content Area */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 mt-4 md:px-8">
          {isLoading && tripData.itinerary.length === 0 && tripData.expenses.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <div className="w-8 h-8 border-4 border-slate-900 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-extrabold text-slate-400">正在讀取雲端資料庫...</p>
            </div>
          ) : (
            <>
              {currentTab === 'itinerary' && (
                <ItineraryTab
                  data={tripData.itinerary}
                  tripNote={tripData.tripNote}
                  hideVisited={hideVisited}
                  startDate={effectiveStartDate}
                  timezone={tripData.timezone}
                  citySchedule={tripData.citySchedule}
                  isTaiwanTrip={tripData.isTaiwanTrip}
                  flights={tripData.flights || []}
                  accommodations={tripData.accommodations || []}
                  onOpenFlightModal={handleOpenFlightModal}
                  onOpenAccommodationModal={handleOpenAccommodationModal}
                  showToast={showToast}
                  onToggleVisited={handleToggleVisited}
                  onToggleIgnored={handleToggleIgnored}
                  onSaveTripNote={handleSaveTripNote}
                  onOpenModal={(item, initialDay) => {
                    setActiveItineraryItem(item || null);
                    if (initialDay) setDefaultItineraryDay(initialDay);
                    setItineraryModalOpen(true);
                  }}
                  onOpenLightbox={(img) => setLightboxUrl(img)}
                  onSwapItemTimes={handleSwapItineraryTimes}
                  onBatchUpdateTimes={handleBatchUpdateItineraryTimes}
                />
              )}

              {currentTab === 'accommodations' && (
                <AccommodationsTab
                  accommodations={tripData.accommodations || []}
                  tripId={tripId}
                  fxRate={tripData.fxRate}
                  foreignCurrency={tripData.foreignCurrency}
                  timezone={tripData.timezone}
                  companions={tripData.companions}
                  startDate={effectiveStartDate}
                  itineraryDays={allTripDaySequence}
                  onSave={handleSaveAccommodation}
                  onDelete={handleDeleteAccommodation}
                  onStatusChange={handleAccommodationStatusChange}
                  onBatchStatusChange={handleBatchAccommodationStatusChange}
                  onOpenModal={(item, defaultDate) => handleOpenAccommodationModal(item, defaultDate)}
                  recordedAccommodationIds={recordedAccommodationIds}
                  onRecordExpense={handleRecordAccommodationExpense}
                  showToast={showToast}
                />
              )}

              {currentTab === 'todo' && (
                <TodoTab
                  data={tripData.todo}
                  hideDone={hideVisited}
                  timezone={tripData.timezone}
                  onToggleHideDone={() => setHideVisited(!hideVisited)}
                  onToggleTodo={handleToggleTodo}
                  onOpenModal={(item) => {
                    setActiveTodoItem(item || null);
                    setTodoModalOpen(true);
                  }}
                />
              )}

              {currentTab === 'packing' && (
                <PackingTab
                  data={tripData.packing}
                  hidePacked={hideVisited}
                  citySchedule={tripData.citySchedule}
                  startDate={tripData.startDate}
                  tripTitle={tripData.tripTitle || tripConfig.title}
                  tripDates={tripData.tripDates || tripConfig?.dates || ''}
                  tripId={tripId}
                  climateGuide={tripData.climateGuide}
                  onSaveClimateGuide={handleSaveClimateGuide}
                  itinerary={tripData.itinerary}
                  flights={tripData.flights}
                  accommodations={tripData.accommodations}
                  onTogglePacking={handleTogglePacking}
                  onDeletePacking={handleDeletePacking}
                  onBatchDeletePacking={handleBatchDeletePacking}
                  onQuickAdd={handleQuickAddPacking}
                  onOpenImportModal={() => setImportPackingModalOpen(true)}
                  onOpenModal={(item, defaultPerson, defaultCategory, defaultLocation) => {
                    setActivePackingItem(item || null);
                    setDefaultPackingPerson(defaultPerson || (hasWillCompanion ? '' : 'Jo'));
                    setDefaultPackingCategory(defaultCategory || '');
                    setDefaultPackingLocation(defaultLocation || '');
                    setPackingModalOpen(true);
                  }}
                />
              )}

              {currentTab === 'expenses' && (
                <ExpensesTab
                  data={tripData.expenses}
                  shopping={tripData.shopping}
                  accommodations={tripData.accommodations || []}
                  fxRate={tripData.fxRate}
                  foreignCurrency={tripData.foreignCurrency || ''}
                  companions={tripData.companions}
                  timezone={tripData.timezone}
                  budgetCaps={tripData.budgetCaps || {}}
                  customCategories={tripData.customExpenseCategories || []}
                  onOpenBudgetModal={(member) => {
                    setBudgetModalDefaultMember(member || 'Jo');
                    setBudgetModalOpen(true);
                  }}
                  onRecordAccommodationExpense={handleRecordAccommodationExpense}
                  onSkipAccommodationAutoExpense={handleSkipAccommodationAutoExpense}
                  onAddExpense={handleAddExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onOpenModal={(item) => {
                    setActiveExpenseItem(item || null);
                    setExpenseModalOpen(true);
                  }}
                  onUpdateShoppingPrice={handleUpdateShoppingPrice}
                  onToggleShopping={handleToggleShopping}
                />
              )}

              {currentTab === 'shopping' && (
                <ShoppingTab
                  data={tripData.shopping}
                  expenses={tripData.expenses}
                  budgetCaps={tripData.budgetCaps || {}}
                  coupons={tripData.coupons || []}
                  foreignCurrency={tripData.foreignCurrency || ''}
                  fxRate={tripData.fxRate}
                  hideDone={hideVisited}
                  companionsList={currentCompanions}
                  onToggleShopping={handleToggleShopping}
                  onToggleIgnoreShopping={handleToggleShoppingIgnored}
                  onOpenModal={(item, defaultStore, defaultForWhom) => {
                    setActiveShoppingItem(item || null);
                    setDefaultShoppingStore(defaultStore || '');
                    setDefaultShoppingPerson(defaultForWhom || 'Jo');
                    setShoppingModalOpen(true);
                  }}
                  onOpenCouponModal={(coupon) => {
                    setActiveCoupon(coupon || null);
                    setCouponModalOpen(true);
                  }}
                  onOpenLightbox={(img) => setLightboxUrl(img)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNav currentTab={currentTab} onSelectTab={handleTabChange} todoBadge={todoBadgeSummary} />

      {/* Modals */}
      <ItineraryModal
        isOpen={itineraryModalOpen}
        item={activeItineraryItem}
        defaultDay={defaultItineraryDay}
        startDate={tripData.startDate}
        existingCategories={currentItineraryCategories}
        onClose={() => setItineraryModalOpen(false)}
        onSave={handleSaveItinerary}
        onDelete={handleDeleteItinerary}
      />

      <AccommodationModal
        isOpen={accommodationModalOpen}
        item={activeAccommodationItem}
        companions={tripData.companions}
        defaultCurrency={tripData.foreignCurrency || 'TWD'}
        tripStartDate={tripData.startDate}
        defaultCheckInDate={defaultAccommodationDate}
        onClose={() => setAccommodationModalOpen(false)}
        onSave={handleSaveAccommodation}
        onDelete={handleDeleteAccommodation}
      />

      <FlightModal
        isOpen={flightModalOpen}
        item={activeFlightItem}
        tripStartDate={tripData.startDate}
        defaultFlightType={defaultFlightType}
        onClose={() => setFlightModalOpen(false)}
        onSave={handleSaveFlight}
        onDelete={handleDeleteFlight}
      />



      <TodoModal
        isOpen={todoModalOpen}
        item={activeTodoItem}
        tripStartDate={tripData.startDate || ''}
        timezone={tripData.timezone}
        onClose={() => setTodoModalOpen(false)}
        onSave={handleSaveTodo}
        onDelete={handleDeleteTodo}
      />

      <PackingModal
        isOpen={packingModalOpen}
        item={activePackingItem}
        defaultPerson={defaultPackingPerson}
        defaultCategory={defaultPackingCategory}
        defaultLocation={defaultPackingLocation}
        existingCategories={currentPackingCategories}
        existingLocations={currentPackingLocations}
        companionsList={currentPackingPersons}
        hasWill={hasWillCompanion}
        onClose={() => setPackingModalOpen(false)}
        onSave={handleSavePacking}
        onDelete={handleDeletePacking}
      />

      <ImportPackingModal
        isOpen={importPackingModalOpen}
        currentTripId={tripId}
        existingItems={tripData.packing}
        hasWill={hasWillCompanion}
        onClose={() => setImportPackingModalOpen(false)}
        onImport={handleBatchImportPacking}
      />

      <ShoppingModal
        isOpen={shoppingModalOpen}
        item={activeShoppingItem}
        defaultStore={defaultShoppingStore}
        defaultForWhom={defaultShoppingPerson}
        existingStores={currentShoppingStores}
        companionsList={currentCompanions}
        recipientPresets={currentShoppingPersons}
        onClose={() => setShoppingModalOpen(false)}
        onSave={handleSaveShopping}
        onDelete={handleDeleteShopping}
      />

      <ExpenseModal
        isOpen={expenseModalOpen}
        item={activeExpenseItem}
        companionsList={currentCompanions}
        foreignCurrency={tripData.foreignCurrency || ''}
        fxRate={tripData.fxRate}
        shopping={tripData.shopping}
        customCategories={tripData.customExpenseCategories || []}
        timezone={tripData.timezone}
        onToggleShopping={handleToggleShopping}
        onClose={() => setExpenseModalOpen(false)}
        onSave={handleAddExpense}
        onDelete={handleDeleteExpense}
      />

      <BudgetCapModal
        isOpen={budgetModalOpen}
        members={currentCompanions}
        defaultMember={budgetModalDefaultMember}
        budgetCaps={tripData.budgetCaps || {}}
        customCategories={tripData.customExpenseCategories || []}
        showBaseballCategory={tripData.expenses.some((e) => e.category === '⚾')}
        onClose={() => setBudgetModalOpen(false)}
        onSave={handleSaveBudgetCaps}
      />

      <SettingsModal
        isOpen={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        onSaved={() => {
          showToast('旅程設定已成功同步至雲端 ✨');
          fetchData(true);
        }}
        tripId={tripId}
        tripTitle={tripData.tripTitle || tripConfig.title}
        tripDates={tripData.tripDates || tripConfig.dates || ''}
        startDate={tripData.startDate || ''}
        fxRate={tripData.fxRate}
        budgetTwd={tripData.budgetTwd || 0}
        tripNote={tripData.tripNote}
        foreignCurrency={tripData.foreignCurrency || ''}
        timezone={tripData.timezone}
        companions={tripData.companions}
        customIcon={tripData.customIcon || tripData.svgIcon}
        citySchedule={tripData.citySchedule}
        badgeText={tripData.badgeText || tripConfig.badgeText || '進行中'}
        isTaiwanTrip={tripData.isTaiwanTrip}
        onOpenFlights={() => handleOpenFlightModal(null, 'outbound')}
        onOpenBudgetCaps={() => {
          setBudgetModalDefaultMember('Jo');
          setBudgetModalOpen(true);
        }}
      />


      <CouponModal
        isOpen={couponModalOpen}
        coupon={activeCoupon}
        existingStores={currentShoppingStores}
        onClose={() => setCouponModalOpen(false)}
        onSave={handleSaveCoupon}
        onDelete={handleDeleteCoupon}
      />

      <LightboxModal imageUrl={lightboxUrl} onClose={() => setLightboxUrl(null)} />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-md z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-800 text-xs font-extrabold flex items-center justify-between animate-scale-up">
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="ml-2 text-slate-400 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
