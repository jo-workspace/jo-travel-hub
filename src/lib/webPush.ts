import { setVapidDetails, sendNotification } from 'web-push';
import { supabase } from '@/lib/supabase';

export interface StoredPushSubscription {
  id?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string | null;
  enabled?: boolean;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

let vapidConfigured = false;

export function ensureVapidConfigured(): { ok: boolean; error?: string } {
  if (vapidConfigured) return { ok: true };

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:jo.travel.hub@example.com';

  if (!publicKey || !privateKey) {
    return {
      ok: false,
      error: '缺少 VAPID 金鑰環境變數（NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY）',
    };
  }

  setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return { ok: true };
}

export async function sendPushToSubscriptions(
  subscriptions: StoredPushSubscription[],
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number; removed: number }> {
  const config = ensureVapidConfigured();
  if (!config.ok) {
    throw new Error(config.error);
  }

  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          body
        );
        sent += 1;
      } catch (err: any) {
        const statusCode = err?.statusCode;
        // 404 或 410 代表該裝置訂閱已失效或已移除，自動清理資料表
        if (statusCode === 404 || statusCode === 410) {
          await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
          removed += 1;
        } else {
          failed += 1;
          console.error('[webPush] Failed to send push:', statusCode, err?.message || err);
        }
      }
    })
  );

  return { sent, failed, removed };
}
