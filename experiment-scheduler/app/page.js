"use client";

import React, { useEffect, useMemo, useState } from "react";
import { initializeApp, getApp, getApps } from "firebase/app";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";

const PERIODS = [
  { key: "p1", label: "1時限", start: "09:00", end: "10:35" },
  { key: "p2", label: "2時限", start: "10:45", end: "12:20" },
  { key: "p3", label: "3時限", start: "13:10", end: "14:45" },
  { key: "p4", label: "4時限", start: "14:55", end: "16:30" },
  { key: "p5", label: "5時限", start: "16:40", end: "18:15" },
  { key: "p6", label: "6時限", start: "18:25", end: "20:00" },
  { key: "p7", label: "7時限", start: "20:10", end: "21:45" },
];

const PERIOD_MAP = Object.fromEntries(PERIODS.map((period) => [period.key, period]));
const DAYS_JP = ["日", "月", "火", "水", "木", "金", "土"];

const ADMIN_EMAILS = (process.env.NEXT_PUBLIC_ADMIN_EMAILS || "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const firebaseReady = Object.values(firebaseConfig).every(Boolean);

let app;
let db;
let auth;

if (firebaseReady) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  db = getFirestore(app);
  auth = getAuth(app);
}

function formatDateLabel(dateString) {
  if (!dateString) return "";
  const date = new Date(`${dateString}T00:00:00`);
  return date.toLocaleDateString("ja-JP", {
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

function formatMonthLabel(date) {
  return date.toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
  });
}

function getMonthDays(baseDate) {
  const first = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const days = [];
  for (let i = 0; i < 42; i += 1) {
    const current = new Date(start);
    current.setDate(start.getDate() + i);
    days.push(current);
  }
  return days;
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sortSlots(slots) {
  const periodOrder = Object.fromEntries(PERIODS.map((period, index) => [period.key, index]));
  return [...slots].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (periodOrder[a.periodKey] ?? 999) - (periodOrder[b.periodKey] ?? 999);
  });
}

function getSlotMetrics(slot, requests) {
  const related = requests.filter((request) =>
    request.assignedSlotId === slot.id || (request.preferredSlotIds || []).includes(slot.id)
  );

  const confirmed = related.filter((request) => request.assignedSlotId === slot.id).length;
  const pending = related.filter(
    (request) => request.assignedSlotId !== slot.id && (request.preferredSlotIds || []).includes(slot.id)
  ).length;
  const remaining = Math.max(Number(slot.capacity || 1) - confirmed, 0);

  return {
    confirmed,
    pending,
    remaining,
    isFull: remaining <= 0,
  };
}

function getDaySummary(dateKey, slots, requests) {
  const targetSlots = slots.filter((slot) => slot.date === dateKey);
  const totalRemaining = targetSlots.reduce((sum, slot) => sum + getSlotMetrics(slot, requests).remaining, 0);
  const fullCount = targetSlots.filter((slot) => getSlotMetrics(slot, requests).isFull).length;
  return {
    slotCount: targetSlots.length,
    totalRemaining,
    fullCount,
  };
}

function classNames(...values) {
  return values.filter(Boolean).join(" ");
}

function StatusPill({ children, tone = "slate" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    emerald: "bg-emerald-100 text-emerald-700 border-emerald-200",
    amber: "bg-amber-100 text-amber-700 border-amber-200",
    rose: "bg-rose-100 text-rose-700 border-rose-200",
    sky: "bg-sky-100 text-sky-700 border-sky-200",
    violet: "bg-violet-100 text-violet-700 border-violet-200",
  };

  return (
    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${tones[tone] || tones.slate}`}>
      {children}
    </span>
  );
}

function Card({ children, className = "" }) {
  return (
    <div className={`rounded-[28px] border border-white/60 bg-white/85 p-6 shadow-[0_10px_40px_rgba(15,23,42,0.08)] backdrop-blur ${className}`}>
      {children}
    </div>
  );
}

function SectionTitle({ eyebrow, title, description, action }) {
  return (
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        {eyebrow ? <div className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">{eyebrow}</div> : null}
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{title}</h2>
        {description ? <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

function SetupNotice() {
  return (
    <Card className="border-amber-200 bg-amber-50/90">
      <SectionTitle
        eyebrow="SETUP"
        title="Firebase の設定がまだです"
        description="この版は Firestore で被験者の希望日時を共有し、管理者だけが申込一覧を見られる前提です。まずは環境変数を設定してください。"
      />
      <div className="space-y-3 text-sm text-slate-700">
        <p>1. プロジェクト直下で Firebase をインストール</p>
        <pre className="overflow-auto rounded-2xl bg-slate-900 p-4 text-slate-100">npm install firebase</pre>
        <p>2. <code>.env.local</code> に以下を追加</p>
        <pre className="overflow-auto rounded-2xl bg-slate-900 p-4 text-slate-100">NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_ADMIN_EMAILS=your.name@ed.ritsumei.ac.jp</pre>
        <p>3. Vercel の Project Settings → Environment Variables に同じ値を登録して再デプロイ</p>
      </div>
    </Card>
  );
}

export default function ExperimentSchedulerApp() {
  const [mode, setMode] = useState("portal");
  const [displayMonth, setDisplayMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [slots, setSlots] = useState([]);
  const [requests, setRequests] = useState([]);
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [slotForm, setSlotForm] = useState({
    date: toDateKey(new Date()),
    periodKey: "p3",
    capacity: 1,
    location: "OIC 実験室",
    note: "",
    isPublished: true,
  });
  const [participantForm, setParticipantForm] = useState({
    name: "",
    email: "",
    affiliation: "",
    note: "",
    preferredSlotIds: [],
  });
  const [submitting, setSubmitting] = useState(false);
  const [savingSlot, setSavingSlot] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  const adminAllowed = authUser?.email && ADMIN_EMAILS.includes(authUser.email.toLowerCase());

  useEffect(() => {
    if (!firebaseReady) return undefined;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!firebaseReady) return undefined;

    if (mode === "admin" && adminAllowed) {
      const unsubscribeSlots = onSnapshot(collection(db, "slots"), (snapshot) => {
        const next = snapshot.docs.map((docItem) => ({ id: docItem.id, ...docItem.data() }));
        setSlots(sortSlots(next));
      });

      const unsubscribeRequests = onSnapshot(collection(db, "requests"), (snapshot) => {
        const next = snapshot.docs.map((docItem) => ({ id: docItem.id, ...docItem.data() }));
        next.sort((a, b) => {
          const aa = a.createdAt?.seconds || 0;
          const bb = b.createdAt?.seconds || 0;
          return bb - aa;
        });
        setRequests(next);
      });

      return () => {
        unsubscribeSlots();
        unsubscribeRequests();
      };
    }

    const publicSlotsQuery = query(collection(db, "slots"), where("isPublished", "==", true));
    const unsubscribeSlots = onSnapshot(publicSlotsQuery, (snapshot) => {
      const next = snapshot.docs.map((docItem) => ({ id: docItem.id, ...docItem.data() }));
      setSlots(sortSlots(next));
    });

    setRequests([]);

    return () => unsubscribeSlots();
  }, [mode, adminAllowed]);

  useEffect(() => {
    setFeedbackMessage("");
  }, [mode]);

  const sortedSlots = useMemo(() => sortSlots(slots), [slots]);
  const days = useMemo(() => getMonthDays(displayMonth), [displayMonth]);
  const selectedDaySlots = useMemo(
    () => sortedSlots.filter((slot) => slot.date === selectedDate),
    [sortedSlots, selectedDate]
  );

  const dashboardStats = useMemo(() => {
    const published = sortedSlots.filter((slot) => slot.isPublished).length;
    const pendingRequests = requests.filter((request) => !request.assignedSlotId).length;
    const confirmedRequests = requests.filter((request) => !!request.assignedSlotId).length;
    const openSeats = sortedSlots.reduce((sum, slot) => sum + getSlotMetrics(slot, requests).remaining, 0);

    return {
      published,
      pendingRequests,
      confirmedRequests,
      openSeats,
    };
  }, [sortedSlots, requests]);

  async function handleGoogleLogin() {
    if (!firebaseReady) return;
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  }

  async function handleAddSlot(event) {
    event.preventDefault();
    if (!firebaseReady || !adminAllowed) return;
    try {
      setSavingSlot(true);
      const period = PERIOD_MAP[slotForm.periodKey];
      await addDoc(collection(db, "slots"), {
        date: slotForm.date,
        periodKey: slotForm.periodKey,
        label: period.label,
        start: period.start,
        end: period.end,
        capacity: Number(slotForm.capacity || 1),
        location: slotForm.location.trim(),
        note: slotForm.note.trim(),
        isPublished: Boolean(slotForm.isPublished),
        createdAt: serverTimestamp(),
      });
      setSlotForm((prev) => ({ ...prev, note: "" }));
    } finally {
      setSavingSlot(false);
    }
  }

  async function handleDeleteSlot(slotId) {
    if (!firebaseReady || !adminAllowed) return;
    const ok = window.confirm("この日程枠を削除しますか？");
    if (!ok) return;
    await deleteDoc(doc(db, "slots", slotId));
  }

  async function handleTogglePublish(slot) {
    if (!firebaseReady || !adminAllowed) return;
    await updateDoc(doc(db, "slots", slot.id), {
      isPublished: !slot.isPublished,
    });
  }

  function togglePreferredSlot(slotId) {
    setParticipantForm((prev) => {
      const exists = prev.preferredSlotIds.includes(slotId);
      if (exists) {
        return {
          ...prev,
          preferredSlotIds: prev.preferredSlotIds.filter((id) => id !== slotId),
        };
      }
      if (prev.preferredSlotIds.length >= 3) {
        return prev;
      }
      return {
        ...prev,
        preferredSlotIds: [...prev.preferredSlotIds, slotId],
      };
    });
  }

  async function handleSubmitRequest(event) {
    event.preventDefault();
    if (!firebaseReady) return;
    if (!participantForm.name.trim() || !participantForm.email.trim() || participantForm.preferredSlotIds.length === 0) {
      setFeedbackMessage("氏名・メールアドレス・希望枠を入力してください。");
      return;
    }

    try {
      setSubmitting(true);
      await addDoc(collection(db, "requests"), {
        name: participantForm.name.trim(),
        email: participantForm.email.trim(),
        affiliation: participantForm.affiliation.trim(),
        note: participantForm.note.trim(),
        preferredSlotIds: participantForm.preferredSlotIds,
        assignedSlotId: "",
        status: "requested",
        createdAt: serverTimestamp(),
      });
      setParticipantForm({
        name: "",
        email: "",
        affiliation: "",
        note: "",
        preferredSlotIds: [],
      });
      setFeedbackMessage("希望日時を送信しました。管理者が確認後、連絡します。");
    } catch (error) {
      console.error(error);
      setFeedbackMessage("送信に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignRequest(requestId, slotId) {
    if (!firebaseReady || !adminAllowed) return;
    await updateDoc(doc(db, "requests", requestId), {
      assignedSlotId: slotId,
      status: slotId ? "confirmed" : "requested",
    });
  }

  async function handleDeleteRequest(requestId) {
    if (!firebaseReady || !adminAllowed) return;
    const ok = window.confirm("この申込を削除しますか？");
    if (!ok) return;
    await deleteDoc(doc(db, "requests", requestId));
  }

  const monthSummary = useMemo(() => {
    const map = {};
    days.forEach((day) => {
      const key = toDateKey(day);
      map[key] = getDaySummary(key, sortedSlots, requests);
    });
    return map;
  }, [days, sortedSlots, requests]);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#e0f2fe,_#f8fafc_42%,_#eef2ff_100%)] text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 rounded-[32px] border border-white/60 bg-white/70 p-6 shadow-[0_15px_60px_rgba(15,23,42,0.08)] backdrop-blur lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold tracking-[0.16em] text-sky-700">
              EXPERIMENT SCHEDULER
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              被験者は見やすく予約、管理者は安全に一括管理
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 sm:text-base">
              被験者側は公開中の日程枠だけをカレンダーで確認し、希望日時を送信できます。管理者側は申込一覧、空き枠、確定状況をまとめて確認できます。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setMode("portal")}
              className={classNames(
                "rounded-2xl px-4 py-2 text-sm font-medium transition",
                mode === "portal" ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-100"
              )}
            >
              トップ
            </button>
            <button
              onClick={() => setMode("participant")}
              className={classNames(
                "rounded-2xl px-4 py-2 text-sm font-medium transition",
                mode === "participant" ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-100"
              )}
            >
              被験者ページ
            </button>
            <button
              onClick={() => setMode("admin")}
              className={classNames(
                "rounded-2xl px-4 py-2 text-sm font-medium transition",
                mode === "admin" ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-100"
              )}
            >
              管理者ページ
            </button>
          </div>
        </div>

        {!firebaseReady ? <SetupNotice /> : null}

        {mode === "portal" && firebaseReady && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="overflow-hidden bg-[linear-gradient(135deg,rgba(14,165,233,0.10),rgba(255,255,255,0.95),rgba(129,140,248,0.08))]">
              <SectionTitle
                eyebrow="FOR PARTICIPANTS"
                title="被験者は空き枠だけを見て希望日時を送信"
                description="他の参加者の名前や個人情報は表示されません。月カレンダーから日付を選ぶと、その日の詳細な時限ごとの枠を確認できます。"
                action={<StatusPill tone="sky">公開中の枠のみ表示</StatusPill>}
              />
              <div className="grid gap-3 text-sm text-slate-600">
                <div className="rounded-2xl bg-white/80 p-4">月表示で空き具合をざっくり確認</div>
                <div className="rounded-2xl bg-white/80 p-4">日付クリックで詳細な時間帯を表示</div>
                <div className="rounded-2xl bg-white/80 p-4">最大3つまで希望枠を選んで送信</div>
              </div>
              <button
                onClick={() => setMode("participant")}
                className="mt-6 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800"
              >
                被験者ページへ
              </button>
            </Card>

            <Card className="overflow-hidden bg-[linear-gradient(135deg,rgba(15,23,42,0.96),rgba(51,65,85,0.92))] text-white">
              <SectionTitle
                eyebrow="FOR ADMIN"
                title="管理者だけが申込者情報・確定状況を確認"
                description="Google ログイン後、許可されたメールアドレスだけが申込一覧を見られます。日程追加や公開・非公開の切り替えもここで行います。"
                action={<StatusPill tone="violet">Google認証</StatusPill>}
              />
              <div className="grid gap-3 text-sm text-slate-200">
                <div className="rounded-2xl bg-white/10 p-4">被験者の氏名・連絡先・希望枠を一覧化</div>
                <div className="rounded-2xl bg-white/10 p-4">公開中の日程だけを被験者に見せる</div>
                <div className="rounded-2xl bg-white/10 p-4">申込から確定まで一元管理</div>
              </div>
              <button
                onClick={() => setMode("admin")}
                className="mt-6 rounded-2xl bg-white px-5 py-3 text-sm font-medium text-slate-900 transition hover:bg-slate-100"
              >
                管理者ページへ
              </button>
            </Card>
          </div>
        )}

        {mode === "participant" && firebaseReady && (
          <div className="grid gap-6 xl:grid-cols-[1.35fr,0.95fr]">
            <Card>
              <SectionTitle
                eyebrow="PARTICIPANT"
                title="カレンダーから希望日を選ぶ"
                description="色の濃さで空き具合を確認できます。日付を押すと、その日の詳細な時限ごとの枠が右側に表示されます。"
                action={
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setDisplayMonth(new Date(displayMonth.getFullYear(), displayMonth.getMonth() - 1, 1))}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50"
                    >
                      ←
                    </button>
                    <div className="min-w-36 text-center text-sm font-semibold text-slate-700">{formatMonthLabel(displayMonth)}</div>
                    <button
                      onClick={() => setDisplayMonth(new Date(displayMonth.getFullYear(), displayMonth.getMonth() + 1, 1))}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50"
                    >
                      →
                    </button>
                  </div>
                }
              />

              <div className="mb-4 grid grid-cols-7 gap-2 text-center text-xs font-semibold text-slate-400">
                {DAYS_JP.map((day) => (
                  <div key={day} className="py-2">{day}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {days.map((day) => {
                  const dayKey = toDateKey(day);
                  const summary = monthSummary[dayKey];
                  const inCurrentMonth = day.getMonth() === displayMonth.getMonth();
                  const isSelected = dayKey === selectedDate;
                  const hasSlots = summary?.slotCount > 0;
                  const allFull = hasSlots && summary.fullCount === summary.slotCount;

                  return (
                    <button
                      key={dayKey}
                      onClick={() => setSelectedDate(dayKey)}
                      className={classNames(
                        "min-h-[110px] rounded-2xl border p-3 text-left transition",
                        inCurrentMonth ? "bg-white" : "bg-slate-50 text-slate-400",
                        isSelected ? "border-slate-900 shadow-md" : "border-slate-200 hover:border-slate-300",
                        hasSlots && !allFull ? "ring-1 ring-sky-100" : ""
                      )}
                    >
                      <div className="flex items-start justify-between">
                        <div className="text-sm font-semibold">{day.getDate()}</div>
                        {hasSlots ? (
                          allFull ? <StatusPill tone="rose">満枠</StatusPill> : <StatusPill tone="emerald">空きあり</StatusPill>
                        ) : null}
                      </div>
                      <div className="mt-4 space-y-1 text-xs text-slate-500">
                        <div>{summary?.slotCount || 0} 枠</div>
                        {hasSlots ? <div>残り {summary.totalRemaining} 席</div> : <div>公開枠なし</div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>

            <div className="space-y-6">
              <Card>
                <SectionTitle
                  eyebrow="DETAIL"
                  title={selectedDate ? `${formatDateLabel(selectedDate)} の詳細` : "日付を選択してください"}
                  description="立命館大学の時限に合わせて表示しています。希望する枠を選んでください。"
                />
                <div className="space-y-3">
                  {selectedDaySlots.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-sm text-slate-500">
                      この日は公開中の実験枠がありません。
                    </div>
                  ) : (
                    selectedDaySlots.map((slot) => {
                      const metrics = getSlotMetrics(slot, requests);
                      const selected = participantForm.preferredSlotIds.includes(slot.id);
                      return (
                        <div key={slot.id} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <div className="text-base font-semibold text-slate-900">{slot.label}</div>
                                <StatusPill tone={metrics.isFull ? "rose" : metrics.remaining <= 1 ? "amber" : "emerald"}>
                                  {metrics.isFull ? "満枠" : `残り ${metrics.remaining} 席`}
                                </StatusPill>
                              </div>
                              <div className="mt-2 text-sm text-slate-500">{slot.start} - {slot.end}</div>
                              <div className="mt-1 text-sm text-slate-500">{slot.location || "場所未設定"}</div>
                              {slot.note ? <div className="mt-2 text-xs text-slate-500">{slot.note}</div> : null}
                            </div>
                            <button
                              onClick={() => togglePreferredSlot(slot.id)}
                              disabled={metrics.isFull && !selected}
                              className={classNames(
                                "rounded-2xl px-4 py-2 text-sm font-medium transition",
                                selected
                                  ? "bg-slate-900 text-white"
                                  : metrics.isFull
                                  ? "cursor-not-allowed bg-slate-100 text-slate-400"
                                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                              )}
                            >
                              {selected ? "選択中" : "希望枠に追加"}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </Card>

              <Card>
                <SectionTitle
                  eyebrow="REQUEST"
                  title="希望日時を送信"
                  description="ここで送信した内容は管理者だけが確認できます。他の被験者には表示されません。"
                  action={<StatusPill tone="violet">最大3枠まで</StatusPill>}
                />

                <form onSubmit={handleSubmitRequest} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm">
                      <div className="mb-1.5 text-slate-600">氏名</div>
                      <input
                        value={participantForm.name}
                        onChange={(event) => setParticipantForm((prev) => ({ ...prev, name: event.target.value }))}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                        placeholder="例: 山田 太郎"
                      />
                    </label>
                    <label className="text-sm">
                      <div className="mb-1.5 text-slate-600">メールアドレス</div>
                      <input
                        value={participantForm.email}
                        onChange={(event) => setParticipantForm((prev) => ({ ...prev, email: event.target.value }))}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                        placeholder="example@xxx.com"
                      />
                    </label>
                  </div>

                  <label className="block text-sm">
                    <div className="mb-1.5 text-slate-600">所属・学年</div>
                    <input
                      value={participantForm.affiliation}
                      onChange={(event) => setParticipantForm((prev) => ({ ...prev, affiliation: event.target.value }))}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                      placeholder="例: 情報理工学部B4"
                    />
                  </label>

                  <label className="block text-sm">
                    <div className="mb-1.5 text-slate-600">補足</div>
                    <textarea
                      value={participantForm.note}
                      onChange={(event) => setParticipantForm((prev) => ({ ...prev, note: event.target.value }))}
                      className="min-h-24 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                      placeholder="例: 夕方以降は難しい、VR酔いしやすい など"
                    />
                  </label>

                  <div className="rounded-2xl bg-slate-50 p-4">
                    <div className="text-sm font-medium text-slate-700">選択中の希望枠</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {participantForm.preferredSlotIds.length === 0 ? (
                        <div className="text-sm text-slate-500">まだ選択されていません。</div>
                      ) : (
                        participantForm.preferredSlotIds.map((slotId) => {
                          const slot = sortedSlots.find((item) => item.id === slotId);
                          if (!slot) return null;
                          return (
                            <button
                              key={slotId}
                              type="button"
                              onClick={() => togglePreferredSlot(slotId)}
                              className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700"
                            >
                              {formatDateLabel(slot.date)} / {slot.label} ×
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {feedbackMessage ? (
                    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                      {feedbackMessage}
                    </div>
                  ) : null}

                  <button
                    disabled={submitting}
                    className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    {submitting ? "送信中..." : "希望日時を送信する"}
                  </button>
                </form>
              </Card>
            </div>
          </div>
        )}

        {mode === "admin" && firebaseReady && (
          <div className="space-y-6">
            {!authReady ? (
              <Card>
                <div className="text-sm text-slate-500">認証状態を確認しています...</div>
              </Card>
            ) : !authUser ? (
              <Card className="max-w-2xl bg-[linear-gradient(135deg,rgba(15,23,42,0.96),rgba(51,65,85,0.92))] text-white">
                <SectionTitle
                  eyebrow="ADMIN LOGIN"
                  title="管理者ログイン"
                  description="申込者一覧や個人情報を表示する画面なので、Google ログイン後に管理者メールアドレスを確認します。"
                />
                <button
                  onClick={handleGoogleLogin}
                  className="rounded-2xl bg-white px-5 py-3 text-sm font-medium text-slate-900 transition hover:bg-slate-100"
                >
                  Googleでログイン
                </button>
              </Card>
            ) : !adminAllowed ? (
              <Card className="border-rose-200 bg-rose-50/90">
                <SectionTitle
                  eyebrow="ACCESS DENIED"
                  title="このアカウントでは管理画面に入れません"
                  description="現在ログインしているメールアドレスは管理者許可リストに含まれていません。`.env.local` の `NEXT_PUBLIC_ADMIN_EMAILS` と Firestore ルールを確認してください。"
                />
                <div className="mb-4 text-sm text-slate-600">ログイン中: {authUser.email}</div>
                <button
                  onClick={() => signOut(auth)}
                  className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  ログアウト
                </button>
              </Card>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Card className="p-5"><div className="text-sm text-slate-500">公開中の枠</div><div className="mt-2 text-3xl font-semibold">{dashboardStats.published}</div></Card>
                  <Card className="p-5"><div className="text-sm text-slate-500">残り席数</div><div className="mt-2 text-3xl font-semibold">{dashboardStats.openSeats}</div></Card>
                  <Card className="p-5"><div className="text-sm text-slate-500">未確定申込</div><div className="mt-2 text-3xl font-semibold">{dashboardStats.pendingRequests}</div></Card>
                  <Card className="p-5"><div className="text-sm text-slate-500">確定済み</div><div className="mt-2 text-3xl font-semibold">{dashboardStats.confirmedRequests}</div></Card>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] border border-white/60 bg-white/80 px-6 py-4 shadow-[0_10px_40px_rgba(15,23,42,0.08)] backdrop-blur">
                  <div>
                    <div className="text-sm font-medium text-slate-900">ログイン中</div>
                    <div className="text-sm text-slate-500">{authUser.email}</div>
                  </div>
                  <button
                    onClick={() => signOut(auth)}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    ログアウト
                  </button>
                </div>

                <div className="grid gap-6 xl:grid-cols-[0.95fr,1.05fr]">
                  <Card>
                    <SectionTitle
                      eyebrow="SLOT MANAGEMENT"
                      title="実験枠を追加する"
                      description="公開設定をオンにした枠だけが被験者ページに表示されます。"
                    />
                    <form onSubmit={handleAddSlot} className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="text-sm">
                          <div className="mb-1.5 text-slate-600">日付</div>
                          <input
                            type="date"
                            value={slotForm.date}
                            onChange={(event) => setSlotForm((prev) => ({ ...prev, date: event.target.value }))}
                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                          />
                        </label>
                        <label className="text-sm">
                          <div className="mb-1.5 text-slate-600">時限</div>
                          <select
                            value={slotForm.periodKey}
                            onChange={(event) => setSlotForm((prev) => ({ ...prev, periodKey: event.target.value }))}
                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                          >
                            {PERIODS.map((period) => (
                              <option key={period.key} value={period.key}>
                                {period.label} ({period.start} - {period.end})
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="text-sm">
                          <div className="mb-1.5 text-slate-600">定員</div>
                          <input
                            type="number"
                            min="1"
                            value={slotForm.capacity}
                            onChange={(event) => setSlotForm((prev) => ({ ...prev, capacity: event.target.value }))}
                            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                          />
                        </label>
                        <label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={slotForm.isPublished}
                            onChange={(event) => setSlotForm((prev) => ({ ...prev, isPublished: event.target.checked }))}
                          />
                          被験者ページに公開する
                        </label>
                      </div>

                      <label className="block text-sm">
                        <div className="mb-1.5 text-slate-600">場所</div>
                        <input
                          value={slotForm.location}
                          onChange={(event) => setSlotForm((prev) => ({ ...prev, location: event.target.value }))}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                        />
                      </label>

                      <label className="block text-sm">
                        <div className="mb-1.5 text-slate-600">メモ</div>
                        <textarea
                          value={slotForm.note}
                          onChange={(event) => setSlotForm((prev) => ({ ...prev, note: event.target.value }))}
                          className="min-h-24 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-slate-400"
                          placeholder="例: VR酔いしやすい人は事前に相談"
                        />
                      </label>

                      <button
                        disabled={savingSlot}
                        className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {savingSlot ? "追加中..." : "枠を追加する"}
                      </button>
                    </form>
                  </Card>

                  <Card>
                    <SectionTitle
                      eyebrow="SLOT LIST"
                      title="登録済みの実験枠"
                      description="公開・非公開の切り替え、残席確認、削除ができます。"
                    />
                    <div className="space-y-3 max-h-[720px] overflow-auto pr-1">
                      {sortedSlots.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-sm text-slate-500">
                          まだ枠がありません。
                        </div>
                      ) : (
                        sortedSlots.map((slot) => {
                          const metrics = getSlotMetrics(slot, requests);
                          return (
                            <div key={slot.id} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <div className="text-base font-semibold">{formatDateLabel(slot.date)} / {slot.label}</div>
                                    <StatusPill tone={slot.isPublished ? "emerald" : "slate"}>{slot.isPublished ? "公開中" : "非公開"}</StatusPill>
                                  </div>
                                  <div className="mt-2 text-sm text-slate-500">{slot.start} - {slot.end} / {slot.location || "場所未設定"}</div>
                                  {slot.note ? <div className="mt-1 text-xs text-slate-500">{slot.note}</div> : null}
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <StatusPill tone="sky">定員 {slot.capacity}</StatusPill>
                                    <StatusPill tone={metrics.isFull ? "rose" : "emerald"}>残り {metrics.remaining}</StatusPill>
                                    <StatusPill tone="amber">希望 {metrics.pending}</StatusPill>
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    onClick={() => handleTogglePublish(slot)}
                                    className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    {slot.isPublished ? "非公開にする" : "公開する"}
                                  </button>
                                  <button
                                    onClick={() => handleDeleteSlot(slot.id)}
                                    className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
                                  >
                                    削除
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </Card>
                </div>

                <Card>
                  <SectionTitle
                    eyebrow="REQUESTS"
                    title="被験者からの申込一覧"
                    description="この一覧は管理者だけに表示されます。希望枠を見ながら、確定枠を割り当ててください。"
                  />
                  <div className="space-y-4">
                    {requests.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-sm text-slate-500">
                        まだ申込はありません。
                      </div>
                    ) : (
                      requests.map((request) => {
                        const assignedSlot = sortedSlots.find((slot) => slot.id === request.assignedSlotId);
                        const preferredSlots = sortSlots(
                          sortedSlots.filter((slot) => (request.preferredSlotIds || []).includes(slot.id))
                        );
                        return (
                          <div key={request.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="text-lg font-semibold text-slate-900">{request.name}</div>
                                  <StatusPill tone={request.assignedSlotId ? "emerald" : "amber"}>
                                    {request.assignedSlotId ? "日程確定" : "未確定"}
                                  </StatusPill>
                                </div>
                                <div className="mt-2 text-sm text-slate-500">{request.email}</div>
                                {request.affiliation ? <div className="mt-1 text-sm text-slate-500">{request.affiliation}</div> : null}
                                {request.note ? <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">{request.note}</div> : null}

                                <div className="mt-4">
                                  <div className="mb-2 text-sm font-medium text-slate-700">希望枠</div>
                                  <div className="flex flex-wrap gap-2">
                                    {preferredSlots.length === 0 ? (
                                      <div className="text-sm text-slate-500">希望枠の記録がありません。</div>
                                    ) : (
                                      preferredSlots.map((slot) => {
                                        const metrics = getSlotMetrics(slot, requests);
                                        return (
                                          <div key={slot.id} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
                                            {formatDateLabel(slot.date)} / {slot.label} / 残り {metrics.remaining}
                                          </div>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="w-full xl:w-[320px]">
                                <div className="mb-2 text-sm font-medium text-slate-700">確定枠</div>
                                <select
                                  value={request.assignedSlotId || ""}
                                  onChange={(event) => handleAssignRequest(request.id, event.target.value)}
                                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-slate-400"
                                >
                                  <option value="">まだ確定しない</option>
                                  {preferredSlots.map((slot) => {
                                    const metrics = getSlotMetrics(slot, requests);
                                    const usedByThisRequest = request.assignedSlotId === slot.id;
                                    const disabled = metrics.remaining <= 0 && !usedByThisRequest;
                                    return (
                                      <option key={slot.id} value={slot.id} disabled={disabled}>
                                        {formatDateLabel(slot.date)} / {slot.label} ({slot.start}-{slot.end})
                                      </option>
                                    );
                                  })}
                                  {preferredSlots.length === 0 ? null : <option disabled>────────────</option>}
                                  {sortedSlots
                                    .filter((slot) => !(request.preferredSlotIds || []).includes(slot.id))
                                    .map((slot) => {
                                      const metrics = getSlotMetrics(slot, requests);
                                      const usedByThisRequest = request.assignedSlotId === slot.id;
                                      const disabled = metrics.remaining <= 0 && !usedByThisRequest;
                                      return (
                                        <option key={slot.id} value={slot.id} disabled={disabled}>
                                          {formatDateLabel(slot.date)} / {slot.label} ({slot.start}-{slot.end})
                                        </option>
                                      );
                                    })}
                                </select>
                                <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                                  {assignedSlot ? `確定: ${formatDateLabel(assignedSlot.date)} / ${assignedSlot.label} (${assignedSlot.start}-${assignedSlot.end})` : "まだ日程は確定していません。"}
                                </div>
                                <button
                                  onClick={() => handleDeleteRequest(request.id)}
                                  className="mt-3 w-full rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  申込を削除
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </Card>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
