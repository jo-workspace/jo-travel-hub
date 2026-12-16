import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendPushToSubscriptions } from '@/lib/webPush';
import { getTodayInTimezone, normalizeDateToYMD, parseYMD } from '@/lib/tripDate';

interface ReminderItem {
  tripId: string;
  tripTitle: string;
  task: string;
  dueDate: string;
  diffDays: number; // < 0 逾期, 0 今天, 1 明天
}

export async function GET(req: NextRequest) {
  // 驗證 Vercel Cron 或外部排程金鑰
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get('authorization') || '';
    const querySecret = req.nextUrl.searchParams.get('secret') || '';
    if (authHeader !== `Bearer ${cronSecret}` && querySecret !== cronSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  try {
    const [subsRes, tripsRes, todosRes] = await Promise.all([
      supabase
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth, enabled')
        .eq('enabled', true),
      supabase.from('trips').select('id, title, badge_text'),
      supabase.from('todo_items').select('*'),
    ]);

    if (subsRes.error) {
      return NextResponse.json({ error: `查詢訂閱失敗: ${subsRes.error.message}` }, { status: 500 });
    }
    if (tripsRes.error) {
      return NextResponse.json({ error: `查詢旅程失敗: ${tripsRes.error.message}` }, { status: 500 });
    }
    if (todosRes.error) {
      return NextResponse.json({ error: `查詢待辦失敗: ${todosRes.error.message}` }, { status: 500 });
    }

    const subscriptions = subsRes.data || [];
    if (subscriptions.length === 0) {
      return NextResponse.json({ ok: true, skipped: 'no_subscriptions', reminders: 0 });
    }

    // 建立未封存旅程對照表
    const activeTrips = new Map<string, string>();
    for (const trip of tripsRes.data || []) {
      if (trip.badge_text === '已封存') continue;
      activeTrips.set(trip.id, trip.title || trip.id);
    }

    // 以台灣時間作為每日待辦到期基準
    const todayYmd = getTodayInTimezone('Asia/Taipei');
    const todayMs = parseYMD(todayYmd);
    if (todayMs === null) {
      return NextResponse.json({ error: '無法解析今日日期' }, { status: 500 });
    }

    const reminders: ReminderItem[] = [];

    for (const row of todosRes.data || []) {
      const tripId = row.trip_id;
      if (!tripId || !activeTrips.has(tripId)) continue;

      const isDone = Boolean(row.completed ?? row.is_done ?? row.Is_Done ?? false);
      if (isDone) continue;

      const rawNote = String(row.note || row.Note || '');
      const dueMatch = rawNote.match(/<!--DUE:([\d-]+)-->/);
      const rawDue = row.due_date || row.dueDate || row.deadline || (dueMatch ? dueMatch[1] : '');
      const dueNorm = normalizeDateToYMD(rawDue);
      if (!dueNorm) continue;

      const dueMs = parseYMD(dueNorm);
      if (dueMs === null) continue;

      const diffDays = Math.round((dueMs - todayMs) / 86400000);
      // 篩選：已逾期 (< 0)、今天到期 (0)、明天到期 (1)
      if (diffDays <= 1) {
        const taskName = String(row.task || row.Task || row.task_name || '未命名待辦').trim();
        reminders.push({
          tripId,
          tripTitle: activeTrips.get(tripId) || tripId,
          task: taskName,
          dueDate: dueNorm,
          diffDays,
        });
      }
    }

    if (reminders.length === 0) {
      return NextResponse.json({ ok: true, skipped: 'no_due_todos', today: todayYmd, reminders: 0 });
    }

    // 依緊急程度排序（已逾期 → 今天 → 明天）
    reminders.sort((a, b) => a.diffDays - b.diffDays);

    const uniqueTripIds = Array.from(new Set(reminders.map((r) => r.tripId)));
    const targetUrl =
      uniqueTripIds.length === 1 ? `/trip/${uniqueTripIds[0]}?tab=todo` : '/';

    const formatTag = (diff: number) => {
      if (diff < 0) return `逾期${Math.abs(diff)}天`;
      if (diff === 0) return '今天';
      return '明天';
    };

    const previewLines = reminders.slice(0, 3).map((r) => {
      const prefix = uniqueTripIds.length > 1 ? `[${r.tripTitle}] ` : '';
      return `• ${prefix}${r.task}（${formatTag(r.diffDays)}）`;
    });
    if (reminders.length > 3) {
      previewLines.push(`…另有 ${reminders.length - 3} 項待辦`);
    }

    const title =
      uniqueTripIds.length === 1
        ? `${reminders[0].tripTitle}・${reminders.length} 項待辦提醒`
        : `旅程待辦提醒（${reminders.length} 項）`;

    const result = await sendPushToSubscriptions(subscriptions, {
      title,
      body: previewLines.join('\n'),
      url: targetUrl,
      tag: `todo-reminder-${todayYmd}`,
    });

    return NextResponse.json({
      ok: true,
      today: todayYmd,
      reminders: reminders.length,
      result,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || '執行待辦提醒失敗' }, { status: 500 });
  }
}
