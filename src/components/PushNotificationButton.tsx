'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Bell, BellRing, BellOff, Send, X, Check } from 'lucide-react';

interface PushNotificationButtonProps {
  currentPath?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const PushNotificationButton: React.FC<PushNotificationButtonProps> = ({
  currentPath,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [isIosBrowserNotPwa, setIsIosBrowserNotPwa] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const syncSubscriptionState = useCallback(async () => {
    if (typeof window === 'undefined') return;

    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as any).standalone);

    setIsIosBrowserNotPwa(isIos && !isStandalone);

    const supported =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setIsSupported(supported);
    if (!supported) return;

    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setIsSubscribed(Boolean(sub));
      setEndpoint(sub?.endpoint || null);
    } catch {
      setIsSubscribed(false);
      setEndpoint(null);
    }
  }, []);

  useEffect(() => {
    syncSubscriptionState();
  }, [syncSubscriptionState]);

  const handleEnable = async () => {
    setFeedback(null);
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!vapidPublicKey) {
      setFeedback({ type: 'err', text: '尚未設定 VAPID 公鑰環境變數' });
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setFeedback({ type: 'err', text: '通知權限未允許，請至手機設定開啟' });
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = sub.toJSON();
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '訂閱失敗');
      }

      setIsSubscribed(true);
      setEndpoint(sub.endpoint);
      setFeedback({ type: 'ok', text: '已開啟每日待辦推播' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || '開啟推播失敗' });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const targetEndpoint = sub?.endpoint || endpoint;

      if (sub) {
        await sub.unsubscribe();
      }
      if (targetEndpoint) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: targetEndpoint }),
        });
      }

      setIsSubscribed(false);
      setEndpoint(null);
      setFeedback({ type: 'ok', text: '已關閉推播提醒' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || '關閉失敗' });
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const url = currentPath || (typeof window !== 'undefined' ? window.location.pathname + '?tab=todo' : '/');
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint, url }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '發送測試推播失敗');
      }
      setFeedback({ type: 'ok', text: '已發送測試通知' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || '測試推播失敗' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFeedback(null);
          setIsOpen(true);
          syncSubscriptionState();
        }}
        className={`inline-flex items-center space-x-1 text-[11px] font-medium transition-colors cursor-pointer py-0.5 px-1.5 rounded-md ${
          isSubscribed
            ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
        }`}
        title={isSubscribed ? '待辦推播已開啟' : '開啟待辦推播提醒'}
      >
        {isSubscribed ? (
          <BellRing className="w-3.5 h-3.5" />
        ) : (
          <Bell className="w-3.5 h-3.5" />
        )}
        <span>{isSubscribed ? '提醒開' : '提醒'}</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl space-y-4 animate-scale-up border border-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                {isSubscribed ? (
                  <BellRing className="w-5 h-5 text-emerald-600" />
                ) : (
                  <Bell className="w-5 h-5 text-slate-700" />
                )}
                <h3 className="text-base font-extrabold text-slate-900">待辦推播提醒</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              每天台灣時間 <span className="font-bold text-slate-700">09:00</span> 自動推播已逾期、今天與明天到期的未完成待辦。
            </p>

            {isIosBrowserNotPwa ? (
              <div className="bg-amber-50 border border-amber-200/80 text-amber-800 text-xs rounded-2xl p-3.5 leading-relaxed">
                請先透過 Safari 分享選單「加入主畫面」，並從主畫面圖示開啟 App 即可啟用 iPhone 系統推播。
              </div>
            ) : !isSupported ? (
              <div className="bg-slate-50 border border-slate-200 text-slate-500 text-xs rounded-2xl p-3.5">
                目前瀏覽器不支援 Web Push 推播通知。
              </div>
            ) : (
              <div className="space-y-2.5">
                {!isSubscribed ? (
                  <button
                    type="button"
                    onClick={handleEnable}
                    disabled={busy}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center space-x-1.5"
                  >
                    <BellRing className="w-4 h-4" />
                    <span>{busy ? '處理中...' : '開啟推播'}</span>
                  </button>
                ) : (
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={handleTest}
                      disabled={busy}
                      className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center space-x-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{busy ? '發送中...' : '測試通知'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDisable}
                      disabled={busy}
                      className="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-sm px-4 py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center space-x-1"
                    >
                      <BellOff className="w-4 h-4" />
                      <span>關閉</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {feedback && (
              <div
                className={`text-xs font-semibold px-3 py-2 rounded-xl flex items-center space-x-1.5 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-600'
                }`}
              >
                {feedback.type === 'ok' && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
