import { createClient } from "@supabase/supabase-js";
import { TODAY_STR } from "./constants.js";

export const _supabase = createClient(
  "https://bgrgmrxlahtrpgrnigid.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJncmdtcnhsYWh0cnBncm5pZ2lkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5NjUzOTQsImV4cCI6MjA4OTU0MTM5NH0.-HRgZaFoWuXWizdHe4ANaRfuo3QCQlP7aYUasofNj4s"
);

// ─── 관리자 알림 브로드캐스트 ────────────────────────────────────────────────
// App.jsx에서 단일 채널 인스턴스로 통합 관리 (동일 클라이언트 내 중복 채널명 방지)
// 채널 인스턴스는 App.jsx의 adminNotifChRef에 저장되며 onBookingNotif prop으로 전달됨

// camelCase ↔ snake_case 변환 헬퍼
export function toSnake(m) {
  return {
    id:               m.id,
    gender:           m.gender,
    name:             m.name,
    admin_nickname:   m.adminNickname ?? "",
    admin_note:       m.adminNote ?? "",
    phone4:           m.phone4 ?? "",
    phone:            m.phone ?? "",
    manual_status:    m.manualStatus ?? null,
    first_date:       m.firstDate ?? null,
    member_type:      m.memberType ?? null,
    is_new:           m.isNew ?? false,
    total:            m.total ?? 0,
    start_date:       m.startDate ?? null,
    end_date:         m.endDate ?? null,
    extension_days:   m.extensionDays ?? 0,
    holding_days:     m.holdingDays ?? 0,
    holding:          m.holding ?? null,
    renewal_history:  m.renewalHistory ?? [],
    holding_history:  m.holdingHistory ?? [],  // 완료된 홀딩 이력 [{startDate,endDate,workdays}]
    bonus_days:       m.bonusDays ?? 0,        // 60회권 기본 보너스 및 관리자 보너스 연장일
    payment_pending:  m.paymentPending ?? false, // 현장결제 대기
    card_color:       m.cardColor ?? "",       // 회원카드 배경색 (hex, 비어있으면 기본)
    noshow_penalties:      m.noshowPenalties ?? 0,      // 관리자가 "적용" 확정한 노쇼 차감 횟수
    noshow_threshold_ack:  m.noshowThresholdAck ?? 0,   // 관리자가 검토 완료한 임계값 크로싱 수
    updated_at:       new Date().toISOString(),
  };
}
export function fromSnakeMember(r) {
  return {
    id:             r.id,
    gender:         r.gender,
    name:           r.name,
    adminNickname:  r.admin_nickname ?? "",
    adminNote:      r.admin_note ?? "",
    phone4:         r.phone4 ?? "",
    phone:          r.phone ?? "",
    manualStatus:   r.manual_status ?? null,
    firstDate:      r.first_date ?? null,
    memberType:     r.member_type ?? null,
    isNew:          r.is_new ?? false,
    total:          r.total ?? 0,
    startDate:      r.start_date ?? null,
    endDate:        r.end_date ?? null,
    extensionDays:  r.extension_days ?? 0,
    holdingDays:    r.holding_days ?? 0,
    holding:        r.holding ?? null,
    renewalHistory: r.renewal_history ?? [],
    holdingHistory: r.holding_history ?? [],  // 완료된 홀딩 이력
    bonusDays:      r.bonus_days ?? 0,        // 60회권 기본 보너스 및 관리자 보너스 연장일
    paymentPending: r.payment_pending ?? false, // 현장결제 대기
    cardColor:      r.card_color ?? "",        // 회원카드 배경색
    noshowPenalties:     r.noshow_penalties ?? 0,
    noshowThresholdAck:  r.noshow_threshold_ack ?? 0,
  };
}
export function bookingToSnake(b) {
  return {
    id:               b.id,
    date:             b.date,
    member_id:        b.memberId ?? null,
    oneday_name:      b.onedayName ?? null,
    time_slot:        b.timeSlot,
    walk_in:          b.walkIn ?? false,
    status:           b.status,
    confirmed_attend: b.confirmedAttend ?? null,
    cancel_note:      b.cancelNote ?? "",
    cancelled_by:     b.cancelledBy ?? "",
    renewal_pending:  b.renewalPending ?? false,
    // 미분류 기존 예약에는 새 필드를 보내지 않는다 (단계적 DB 적용 지원).
    ...(b.onedaySource !== undefined ? {
      oneday_source: b.onedaySource,
      oneday_mode: b.onedayMode ?? null,
      oneday_payment: b.onedayPayment ?? null,
      oneday_sale_id: b.onedaySaleId ?? null,
      oneday_membership_sale_id: b.onedayMembershipSaleId ?? null,
    } : {}),
    updated_at:       new Date().toISOString(),
  };
}
export function fromSnakeBooking(r) {
  return {
    id:              r.id,
    date:            r.date,
    memberId:        r.member_id ?? null,
    onedayName:      r.oneday_name ?? null,
    timeSlot:        r.time_slot,
    walkIn:          r.walk_in ?? false,
    status:          r.status,
    confirmedAttend: r.confirmed_attend ?? null,
    cancelNote:      r.cancel_note ?? "",
    cancelledBy:     r.cancelled_by ?? "",
    renewalPending:  r.renewal_pending ?? false,
    ...(Object.hasOwn(r, 'oneday_source') ? {
      onedaySource: r.oneday_source,
      onedayMode: r.oneday_mode,
      onedayPayment: r.oneday_payment,
      onedaySaleId: r.oneday_sale_id,
      onedayMembershipSaleId: r.oneday_membership_sale_id,
    } : {}),
  };
}
export function noticeToSnake(n) {
  return {
    id:                  n.id,
    title:               n.title,
    content:             n.content ?? "",
    pinned:              n.pinned ?? false,
    created_at:          n.createdAt ?? TODAY_STR,
    target_member_id:    n.targetMemberId ?? null,
    is_popup:            n.isPopup ?? false,
    popup_target_type:   n.popupTargetType ?? null,
    popup_target_date:   n.popupTargetDate ?? null,
    updated_at:          new Date().toISOString(),
  };
}
export function fromSnakeNotice(r) {
  return {
    id:               r.id,
    title:            r.title,
    content:          r.content ?? "",
    pinned:           r.pinned ?? false,
    createdAt:        r.created_at ?? TODAY_STR,
    targetMemberId:   r.target_member_id ?? null,
    isPopup:          r.is_popup ?? false,
    popupTargetType:  r.popup_target_type ?? null,
    popupTargetDate:  r.popup_target_date ?? null,
  };
}
export function specialToSnake(s) {
  return {
    id:            s.id,
    date:          s.date,
    label:         s.label ?? "",
    type:          s.type ?? null,
    fee_note:      s.feeNote ?? "",
    active_slots:  s.activeSlots ?? [],
    custom_times:  s.customTimes ?? {},
    slot_capacity: s.slotCapacity ?? {},   // DB 컬럼 필요: ALTER TABLE special_schedules ADD COLUMN IF NOT EXISTS slot_capacity jsonb DEFAULT '{}'::jsonb;
    daily_note:    s.dailyNote ?? "",      // DB 컬럼 필요: ALTER TABLE special_schedules ADD COLUMN IF NOT EXISTS daily_note text DEFAULT '';
    updated_at:    new Date().toISOString(),
  };
}
export function fromSnakeSpecial(r) {
  return {
    id:           r.id,
    date:         r.date,
    label:        r.label ?? "",
    type:         r.type ?? null,
    feeNote:      r.fee_note ?? "",
    activeSlots:  r.active_slots ?? [],
    customTimes:  r.custom_times ?? {},
    slotCapacity: r.slot_capacity ?? {},
    dailyNote:    r.daily_note ?? "",
  };
}
export function saleToSnake(s) {
  return {
    id:          s.id,
    date:        s.date,
    type:        s.type ?? "other",
    member_id:   s.memberId ?? null,
    member_name: s.memberName ?? "",
    member_type: s.memberType ?? null,
    total:       s.total ?? null,
    amount:      s.amount ?? 0,
    payment:     s.payment ?? "",
    memo:        s.memo ?? "",
    updated_at:  new Date().toISOString(),
  };
}
export function fromSnakeSale(r) {
  return {
    id:         r.id,
    date:       r.date,
    type:       r.type ?? "other",
    memberId:   r.member_id ?? null,
    memberName: r.member_name ?? "",
    memberType: r.member_type ?? null,
    total:      r.total ?? null,
    amount:     r.amount ?? 0,
    payment:    r.payment ?? "",
    memo:       r.memo ?? "",
    onedayBookingId: r.oneday_booking_id ?? null,
    onedayAuto: r.oneday_auto ?? false,
    onedayStatus: r.oneday_status ?? null,
  };
}
export function closureToSnake(c) {
  return {
    id:                 c.id,
    date:               c.date,
    time_slot:          c.timeSlot ?? null,
    reason:             c.reason ?? "",
    closure_type:       c.closureType ?? null,
    extension_override: c.extensionOverride ?? 0,
    updated_at:         new Date().toISOString(),
  };
}
export function fromSnakeClosure(r) {
  return {
    id:                r.id,
    date:              r.date,
    timeSlot:          r.time_slot ?? null,
    reason:            r.reason ?? "",
    closureType:       r.closure_type ?? null,
    extensionOverride: r.extension_override ?? 0,
  };
}

// ---------- DB 직접 조작 함수들 ----------

// 예약 알림 수신 후에는 예약만 조회한다. 기존 정렬과 범위를 유지한다.
export async function dbLoadBookings() {
  const {data, error} = await _supabase.from("bookings").select("*")
    .order("date", {ascending:false}).order("id", {ascending:false}).limit(10000);
  if(error) throw error;
  return (data || []).map(fromSnakeBooking);
}

// 초기 로드와 명시적 새로고침은 전체 데이터를 조회한다.
export async function dbLoadAll() {
  // ⚠️ Supabase JS의 기본 row limit = 1000. 초과 시 최신 데이터가 잘림 → limit 명시 필수
  const [mRes, bRes, nRes, sRes, cRes, slRes] = await Promise.all([
    _supabase.from("members").select("*").order("id").limit(2000),
    // 최신순 로드 — Supabase 서버 max_rows=1000 제한 우회: 최신 데이터 우선 확보
    // 전체 1057건이므로 최신순으로 받으면 오늘 출석 포함 최근 데이터가 잘리지 않음
    _supabase.from("bookings").select("*").order("date", { ascending: false }).order("id", { ascending: false }).limit(10000),
    _supabase.from("notices").select("*").order("id", { ascending: false }).limit(500),
    _supabase.from("special_schedules").select("*").order("date").limit(2000),
    _supabase.from("closures").select("*").order("date").limit(2000),
    _supabase.from("sales").select("*").order("date").limit(5000),
  ]);
  // 필수 데이터 조회 실패를 빈 목록으로 숨기면 회원이 로그인/예약 상태를 오인한다.
  // 매출은 기존처럼 별도 실패 처리한다(원데이 스키마의 단계적 적용 유지).
  const loadError = [mRes,bRes,nRes,sRes,cRes].find(result=>result.error)?.error;
  if(loadError) throw loadError;
  if (bRes.data?.length >= 10000) console.warn("bookings 10000개 초과 — limit 상향 필요");
  let onedayReady = !!bRes.data?.some(b=>Object.hasOwn(b,'oneday_source')) && !!slRes.data?.some(s=>Object.hasOwn(s,'oneday_status'));
  if(!onedayReady && !bRes.error && !slRes.error && (!bRes.data?.length || !slRes.data?.length)) {
    const [bc,sc] = await Promise.all([_supabase.from('bookings').select('oneday_source').limit(0),_supabase.from('sales').select('oneday_status').limit(0)]);
    onedayReady = !bc.error && !sc.error;
  }
  let scheduleTemplate = {};
  try {
    const tmplRes = await _supabase.from("appdata").select("value").eq("key", "schedule_template").maybeSingle();
    if (tmplRes.data?.value) {
      scheduleTemplate = typeof tmplRes.data.value === "string"
        ? JSON.parse(tmplRes.data.value)
        : tmplRes.data.value;
    }
  } catch(e) { console.warn("schedule_template load error:", e); }
  return {
    members:          (mRes.data || []).map(fromSnakeMember),
    bookings:         (bRes.data || []).map(fromSnakeBooking),
    notices:          (nRes.data || []).map(fromSnakeNotice),
    specialSchedules: (sRes.data || []).map(fromSnakeSpecial),
    closures:         (cRes.data || []).map(fromSnakeClosure),
    sales:            slRes.error ? null : (slRes.data || []).map(fromSnakeSale),
    scheduleTemplate,
    onedayReady,
  };
}

export async function dbUpsertMember(m) {
  const { error } = await _supabase.from("members").upsert(toSnake(m));
  if (error) throw error;
}
export async function dbUpsertBooking(b) {
  const { data, error } = await _supabase.from("bookings").upsert(bookingToSnake(b)).select().single();
  if (error) throw error;
  return fromSnakeBooking(data); // 트리거가 연결한 매출 ID까지 수신
}
// 신규 booking INSERT — id를 DB sequence가 자동 생성, 생성된 row 반환
// INSERT 전 DB에서 중복 확인 — 다른 세션·기기에서 동시 예약 시에도 방지
export async function dbInsertBooking(b) {
  if (b.memberId) {
    const { data: existing, error: lookupError } = await _supabase.from("bookings")
      .select("*").eq("member_id", b.memberId).eq("date", b.date).eq("time_slot", b.timeSlot)
      .in("status", ["reserved","waiting","attended"]).limit(1);
    if (lookupError) throw lookupError; // 중복 확인 실패 시 INSERT로 진행하지 않음
    if (existing?.length > 0) {
      // 이전 요청의 응답만 유실됐거나 다른 기기에서 예약했으면 실제 예약으로 동기화
      return fromSnakeBooking(existing[0]);
    }
  }
  const snake = bookingToSnake(b);
  delete snake.id; // DB sequence가 할당
  const { data, error } = await _supabase.from("bookings").insert(snake).select().single();
  if (error) throw error;
  return fromSnakeBooking(data);
}
export async function dbUpsertNotice(n) {
  const { error } = await _supabase.from("notices").upsert(noticeToSnake(n));
  if (error) console.error("notice upsert:", error);
}
export async function dbUpsertSpecial(s) {
  const { error } = await _supabase.from("special_schedules").upsert(specialToSnake(s));
  if (error) console.error("special upsert:", error);
}
export async function dbUpsertClosure(c) {
  const { error } = await _supabase.from("closures").upsert(closureToSnake(c));
  if (error) console.error("closure upsert:", error);
}

export async function dbDeleteMember(id) {
  const { error } = await _supabase.from("members").delete().eq("id", id);
  if (error) throw error;
}
export async function dbDeleteBooking(id) {
  const { error } = await _supabase.from("bookings").delete().eq("id", id);
  if (error) throw error;
}
export async function dbDeleteNotice(id) {
  const { error } = await _supabase.from("notices").delete().eq("id", id);
  if (error) console.error("notice delete:", error);
}
export async function dbDeleteSpecial(id) {
  const { error } = await _supabase.from("special_schedules").delete().eq("id", id);
  if (error) console.error("special delete:", error);
}
export async function dbDeleteClosure(id) {
  const { error } = await _supabase.from("closures").delete().eq("id", id);
  if (error) console.error("closure delete:", error);
}

// 예약 트리거가 변경한 매출을 저장 직후 반영한다. 빈 목록도 정상 결과로 반환한다.
export async function dbLoadSales() {
  const { data, error } = await _supabase.from("sales").select("*").order("date").limit(5000);
  if (error) throw error;
  return (data || []).map(fromSnakeSale);
}

export async function dbUpsertSale(s, insertOnly=false) {
  // 신규 매출 ID 충돌은 다른 매출을 덮어쓰지 않고 실패로 알린다.
  const { error } = insertOnly
    ? await _supabase.from("sales").insert(saleToSnake(s))
    : await _supabase.from("sales").upsert(saleToSnake(s));
  if (error) throw error;
}
export async function dbDeleteSale(id) {
  const { error } = await _supabase.from("sales").delete().eq("id", id);
  if (error) throw error;
}

// 알림 로그 — 회원 예약/취소 시 DB에 누적 기록 (기기 무관하게 영구 보관)
export async function dbInsertNotifLog(data) {
  await _supabase.from("notif_log").insert({
    event_type:  data.event,
    member_id:   data.memberId   || null,
    member_name: data.memberName || null,
    booking_date: data.date      || null,
    time_slot:   data.slotKey    || null,
    slot_label:  data.slotLabel  || null,
    slot_time:   data.slotTime   || null,
  });
}
export async function dbLoadNotifLog(limit = 200) {
  const { data } = await _supabase.from("notif_log")
    .select("*").order("created_at", { ascending: false }).limit(limit);
  return data || [];
}
// 특정 시각 이후 notif_log 건수 — 미읽음 배지용 (더블카운트 없는 단일 source of truth)
export async function dbCountNotifLogSince(isoTimestamp) {
  const { count } = await _supabase.from("notif_log")
    .select("id", { count: "exact", head: true })
    .gt("created_at", isoTimestamp);
  return count || 0;
}

// 웹 푸시 구독 저장/삭제
export async function dbSavePushSubscription(memberId, sub) {
  const j = sub.toJSON();
  // 같은 endpoint의 다른 회원 구독 먼저 삭제 — 테스트 시 기기 공유로 중복 쌓이는 버그 방지
  await _supabase.from("push_subscriptions").delete().eq("endpoint", j.endpoint).neq("member_id", memberId);
  const { error } = await _supabase.from("push_subscriptions").upsert({
    id: memberId,
    member_id: memberId,
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    updated_at: new Date().toISOString(),
  });
  if (error) console.error("push sub save:", error);
}
export async function dbDeletePushSubscription(memberId) {
  await _supabase.from("push_subscriptions").delete().eq("member_id", memberId);
}

// 스케줄 템플릿 저장 (appdata 테이블)
export async function saveScheduleTemplate(template) {
  try {
    await _supabase.from("appdata").upsert({
      key: "schedule_template",
      value: JSON.stringify(template),
      updated_at: new Date().toISOString(),
    });
  } catch(e) { console.warn("schedule_template save:", e); }
}

// ─── 투표 (polls / poll_votes) ───────────────────────────────────────────────
export function fromSnakePoll(r) {
  return { id: r.id, question: r.question, options: r.options ?? [], status: r.status ?? "active", createdAt: r.created_at, closeComment: r.close_comment ?? "", hidden: r.hidden ?? false };
}
export function fromSnakePollVote(r) {
  return { id: r.id, pollId: r.poll_id, memberId: r.member_id, optionIndex: r.option_index, votedAt: r.voted_at };
}
export async function dbLoadPolls() {
  const { data } = await _supabase.from("polls").select("*").order("id", { ascending: false }).limit(100);
  return (data || []).map(fromSnakePoll);
}
export async function dbUpsertPoll(p) {
  const snake = { question: p.question, options: p.options ?? [], status: p.status ?? "active", close_comment: p.closeComment ?? "", hidden: p.hidden ?? false, updated_at: new Date().toISOString() };
  let res;
  if (p.id) {
    res = await _supabase.from("polls").update(snake).eq("id", p.id).select().single();
  } else {
    res = await _supabase.from("polls").insert(snake).select().single();
  }
  if (res.error) { console.error("poll save:", res.error); return null; }
  return fromSnakePoll(res.data);
}
export async function dbDeletePoll(id) {
  await _supabase.from("polls").delete().eq("id", id);
}
export async function dbLoadPollVotes(pollId) {
  const { data } = await _supabase.from("poll_votes").select("*").eq("poll_id", pollId);
  return (data || []).map(fromSnakePollVote);
}
export async function dbInsertPollVote(pollId, memberId, optionIndex) {
  const { error } = await _supabase.from("poll_votes").insert({ poll_id: pollId, member_id: memberId, option_index: optionIndex });
  if (error) { console.error("poll vote insert:", error); return false; }
  return true;
}
export async function dbGetMyPollVote(pollId, memberId) {
  const { data } = await _supabase.from("poll_votes").select("option_index").eq("poll_id", pollId).eq("member_id", memberId).maybeSingle();
  return data ? data.option_index : null;
}
export async function dbDeletePollVote(pollId, memberId) {
  await _supabase.from("poll_votes").delete().eq("poll_id", pollId).eq("member_id", memberId);
}
export async function dbLoadActivePoll() {
  const { data } = await _supabase.from("polls").select("*").eq("status", "active").eq("hidden", false).order("id", { ascending: false }).limit(1).maybeSingle();
  return data ? fromSnakePoll(data) : null;
}
// 회원용: 숨김 제외, 진행중 없으면 최근 마감 결과 표시
export async function dbLoadLatestPoll() {
  const active = await dbLoadActivePoll();
  if (active) return { poll: active, closed: false };
  const { data } = await _supabase.from("polls").select("*").eq("status", "closed").eq("hidden", false).order("id", { ascending: false }).limit(1).maybeSingle();
  return data ? { poll: fromSnakePoll(data), closed: true } : null;
}

// 자동로그인 — DB 공유 버그 수정: localStorage 사용 (기기별 독립 저장)
export async function saveAutoLogin(memberId) {
  try {
    if(memberId) localStorage.setItem("yogapian_autologin", JSON.stringify({ memberId }));
    else localStorage.removeItem("yogapian_autologin");
  } catch(e) { console.warn("autologin save:", e); }
}
export async function loadAutoLogin() {
  try {
    const v = localStorage.getItem("yogapian_autologin");
    return v ? JSON.parse(v) : null;
  } catch(e) { return null; }
}
