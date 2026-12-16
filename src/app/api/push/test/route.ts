import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendPushToSubscriptions } from '@/lib/webPush';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const targetEndpoint = body?.endpoint?.trim();
    const targetUrl = body?.url?.trim() || '/';

    let query = supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth, enabled')
      .eq('enabled', true);

    if (targetEndpoint) {
      query = query.eq('endpoint', targetEndpoint);
    }

    const { data: subscriptions, error } = await query;
    if (error) {
      return NextResponse.json({ error: `讀取推播訂閱失敗: ${error.message}` }, { status: 500 });
    }

    if (!subscriptions || subscriptions.length === 0) {
      return NextResponse.json({ error: '找不到已啟用的推播裝置，請先開啟通知' }, { status: 404 });
    }

    const result = await sendPushToSubscriptions(subscriptions, {
      title: 'Jo Travel Hub 推播測試成功',
      body: '每天 09:00 會自動提醒您即將到期或已逾期的待辦事項',
      url: targetUrl,
      tag: 'todo-reminder-test',
    });

    if (result.sent === 0) {
      return NextResponse.json(
        { error: '推播發送失敗，請確認環境變數 VAPID 金鑰是否正確設定', result },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, result });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || '測試推播失敗' }, { status: 500 });
  }
}
