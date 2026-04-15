"use client";

import React, { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "experiment-scheduler-v1";

const STATUS_OPTIONS = [
  { value: "uncontacted", label: "未連絡" },
  { value: "contacted", label: "連絡済み" },
  { value: "confirmed", label: "日程確定" },
  { value: "completed", label: "実験完了" },
  { value: "cancelled", label: "キャンセル" },
];

const AVAILABILITY_ORDER = ["yes", "maybe", "no"];

const AVAILABILITY_META = {
  yes: {
    label: "○",
    text: "参加希望",
    className: "bg-emerald-100 text-emerald-700 border-emerald-200",
  },
  maybe: {
    label: "△",
    text: "調整可",
    className: "bg-amber-100 text-amber-700 border-amber-200",
  },
  no: {
    label: "×",
    text: "不可",
    className: "bg-rose-100 text-rose-700 border-rose-200",
  },
  empty: {
    label: "-",
    text: "未入力",
    className: "bg-slate-100 text-slate-500 border-slate-200",
  },
};

const SAMPLE_DATA = {
  slots: [
    {
      id: crypto.randomUUID(),
      date: "2026-04-21",
      start: "10:00",
      end: "10:30",
      capacity: 1,
      location: "情報理工学部 実験室A",
      note: "VR装着あり",
    },
    {
      id: crypto.randomUUID(),
      date: "2026-04-21",
      start: "14:00",
      end: "14:30",
      capacity: 1,
      location: "情報理工学部 実験室A",
      note: "予備枠",
    },
    {
      id: crypto.randomUUID(),
      date: "2026-04-22",
      start: "16:00",
      end: "16:30",
      capacity: 2,
      location: "情報理工学部 実験室B",
      note: "友人同士でも可",
    },
  ],
  participants: [],
};

function formatSlot(slot) {
  return `${slot.date} ${slot.start}-${slot.end}`;
}

function sortSlots(slots) {
  return [...slots].sort((a, b) => {
    const aa = `${a.date}T${a.start}`;
    const bb = `${b.date}T${b.start}`;
    return aa.localeCompare(bb);
  });
}

function downloadText(filename, text, mimeType = "application/json") {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildAutoAssignment(participants, slots) {
  const slotUsage = Object.fromEntries(slots.map((slot) => [slot.id, 0]));
  const result = {};

  const sortedParticipants = [...participants].sort((a, b) => {
    const aYes = Object.values(a.availability || {}).filter((v) => v === "yes").length;
    const bYes = Object.values(b.availability || {}).filter((v) => v === "yes").length;
    if (aYes !== bYes) return aYes - bYes;

    const aMaybe = Object.values(a.availability || {}).filter((v) => v === "maybe").length;
    const bMaybe = Object.values(b.availability || {}).filter((v) => v === "maybe").length;
    return aMaybe - bMaybe;
  });

  for (const participant of sortedParticipants) {
    const availability = participant.availability || {};
    const preferred = sortSlots(slots).filter((slot) => availability[slot.id] === "yes");
    const maybe = sortSlots(slots).filter((slot) => availability[slot.id] === "maybe");
    const choices = [...preferred, ...maybe];

    for (const slot of choices) {
      if ((slotUsage[slot.id] || 0) < Number(slot.capacity || 1)) {
        result[participant.id] = slot.id;
        slotUsage[slot.id] = (slotUsage[slot.id] || 0) + 1;
        break;
      }
    }
  }

  return result;
}

function StatCard({ label, value, hint }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-2 text-3xl font-semibold text-slate-900">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{hint}</div>
    </div>
  );
}

function SectionTitle({ title, subtitle, right }) {
  return (
    <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}

function TabButton({ active, children, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
        active
          ? "bg-slate-900 text-white"
          : "bg-white text-slate-600 hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}

export default function ExperimentParticipantScheduler() {
  const [slots, setSlots] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [activeTab, setActiveTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [slotForm, setSlotForm] = useState({
    date: "",
    start: "",
    end: "",
    capacity: 1,
    location: "",
    note: "",
  });
  const [participantForm, setParticipantForm] = useState({
    name: "",
    email: "",
    affiliation: "",
    note: "",
    status: "uncontacted",
  });

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setSlots(parsed.slots || []);
        setParticipants(parsed.participants || []);
        return;
      } catch (error) {
        console.error(error);
      }
    }
    setSlots(SAMPLE_DATA.slots);
    setParticipants(
      [
        {
          id: crypto.randomUUID(),
          name: "山田 太郎",
          email: "taro@example.com",
          affiliation: "情報理工学部3回生",
          note: "VR経験あり",
          status: "contacted",
          assignedSlotId: "",
          availability: {},
        },
        {
          id: crypto.randomUUID(),
          name: "佐藤 花子",
          email: "hanako@example.com",
          affiliation: "B4",
          note: "酔いやすいので短時間希望",
          status: "uncontacted",
          assignedSlotId: "",
          availability: {},
        },
      ].map((participant, index) => {
        const availability = {};
        SAMPLE_DATA.slots.forEach((slot, slotIndex) => {
          if (index === 0 && slotIndex < 2) availability[slot.id] = slotIndex === 0 ? "yes" : "maybe";
          if (index === 1 && slotIndex === 2) availability[slot.id] = "yes";
        });
        return { ...participant, availability };
      })
    );
  }, []);

  useEffect(() => {
    if (slots.length === 0 && participants.length === 0) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        slots,
        participants,
      })
    );
  }, [slots, participants]);

  const sortedSlots = useMemo(() => sortSlots(slots), [slots]);

  const slotAssignmentMap = useMemo(() => {
    return sortedSlots.reduce((acc, slot) => {
      acc[slot.id] = participants.filter((participant) => participant.assignedSlotId === slot.id);
      return acc;
    }, {});
  }, [participants, sortedSlots]);

  const filteredParticipants = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return participants;
    return participants.filter((participant) => {
      const text = [participant.name, participant.email, participant.affiliation, participant.note]
        .join(" ")
        .toLowerCase();
      return text.includes(keyword);
    });
  }, [participants, search]);

  const stats = useMemo(() => {
    const confirmed = participants.filter((p) => p.assignedSlotId).length;
    const completed = participants.filter((p) => p.status === "completed").length;
    const uncontacted = participants.filter((p) => p.status === "uncontacted").length;
    const remainingCapacity = sortedSlots.reduce((sum, slot) => {
      const used = slotAssignmentMap[slot.id]?.length || 0;
      return sum + Math.max(Number(slot.capacity || 1) - used, 0);
    }, 0);

    return {
      totalParticipants: participants.length,
      totalSlots: sortedSlots.length,
      confirmed,
      completed,
      uncontacted,
      remainingCapacity,
    };
  }, [participants, sortedSlots, slotAssignmentMap]);

  function addSlot(e) {
    e.preventDefault();
    if (!slotForm.date || !slotForm.start || !slotForm.end) return;

    const newSlot = {
      id: crypto.randomUUID(),
      ...slotForm,
      capacity: Number(slotForm.capacity || 1),
    };

    setSlots((prev) => sortSlots([...prev, newSlot]));
    setSlotForm({ date: "", start: "", end: "", capacity: 1, location: "", note: "" });
  }

  function deleteSlot(slotId) {
    setSlots((prev) => prev.filter((slot) => slot.id !== slotId));
    setParticipants((prev) =>
      prev.map((participant) => {
        const nextAvailability = { ...(participant.availability || {}) };
        delete nextAvailability[slotId];
        return participant.assignedSlotId === slotId
          ? { ...participant, assignedSlotId: "", availability: nextAvailability }
          : { ...participant, availability: nextAvailability };
      })
    );
  }

  function addParticipant(e) {
    e.preventDefault();
    if (!participantForm.name.trim()) return;

    setParticipants((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        ...participantForm,
        assignedSlotId: "",
        availability: {},
      },
    ]);

    setParticipantForm({
      name: "",
      email: "",
      affiliation: "",
      note: "",
      status: "uncontacted",
    });
  }

  function deleteParticipant(id) {
    setParticipants((prev) => prev.filter((participant) => participant.id !== id));
  }

  function updateParticipant(id, patch) {
    setParticipants((prev) =>
      prev.map((participant) =>
        participant.id === id ? { ...participant, ...patch } : participant
      )
    );
  }

  function cycleAvailability(participantId, slotId) {
    setParticipants((prev) =>
      prev.map((participant) => {
        if (participant.id !== participantId) return participant;
        const current = participant.availability?.[slotId];
        const currentIndex = AVAILABILITY_ORDER.indexOf(current);
        const next = AVAILABILITY_ORDER[(currentIndex + 1) % (AVAILABILITY_ORDER.length + 1)];
        const availability = { ...(participant.availability || {}) };

        if (!next) delete availability[slotId];
        else availability[slotId] = next;

        const assignedSlotId = participant.assignedSlotId === slotId && next === "no" ? "" : participant.assignedSlotId;
        return { ...participant, availability, assignedSlotId };
      })
    );
  }

  function assignParticipant(participantId, slotId) {
    const slot = sortedSlots.find((item) => item.id === slotId);
    if (!slot) return;

    const used = slotAssignmentMap[slotId]?.filter((p) => p.id !== participantId).length || 0;
    if (used >= Number(slot.capacity || 1)) return;

    setParticipants((prev) =>
      prev.map((participant) =>
        participant.id === participantId
          ? {
              ...participant,
              assignedSlotId: slotId,
              status: participant.status === "uncontacted" ? "contacted" : participant.status,
            }
          : participant
      )
    );
  }

  function clearAssignment(participantId) {
    setParticipants((prev) =>
      prev.map((participant) =>
        participant.id === participantId ? { ...participant, assignedSlotId: "" } : participant
      )
    );
  }

  function runAutoAssignment() {
    const mapping = buildAutoAssignment(participants, sortedSlots);
    setParticipants((prev) =>
      prev.map((participant) => ({
        ...participant,
        assignedSlotId: mapping[participant.id] || participant.assignedSlotId || "",
      }))
    );
  }

  function applySampleAvailability() {
    if (sortedSlots.length === 0 || participants.length === 0) return;
    setParticipants((prev) =>
      prev.map((participant, index) => {
        const availability = {};
        sortedSlots.forEach((slot, slotIndex) => {
          if ((index + slotIndex) % 3 === 0) availability[slot.id] = "yes";
          else if ((index + slotIndex) % 3 === 1) availability[slot.id] = "maybe";
        });
        return { ...participant, availability };
      })
    );
  }

  function exportJson() {
    downloadText(
      `experiment-schedule-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ slots, participants }, null, 2)
    );
  }

  function exportCsv() {
    const header = ["氏名", "メール", "所属", "状態", "確定日程", ...sortedSlots.map((slot) => formatSlot(slot))];
    const rows = participants.map((participant) => {
      const assigned = sortedSlots.find((slot) => slot.id === participant.assignedSlotId);
      return [
        participant.name,
        participant.email,
        participant.affiliation,
        STATUS_OPTIONS.find((s) => s.value === participant.status)?.label || "",
        assigned ? formatSlot(assigned) : "",
        ...sortedSlots.map((slot) => participant.availability?.[slot.id] || ""),
      ];
    });

    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell || "").replaceAll('"', '""')}"`).join(","))
      .join("\n");

    downloadText(`experiment-schedule-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8;");
  }

  function importJson(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        setSlots(sortSlots(parsed.slots || []));
        setParticipants(parsed.participants || []);
      } catch (error) {
        alert("JSONの読み込みに失敗しました。");
        console.error(error);
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  function resetAll() {
    if (!window.confirm("入力したデータをすべて消去します。よろしいですか？")) return;
    localStorage.removeItem(STORAGE_KEY);
    setSlots([]);
    setParticipants([]);
  }

  const groupedSlots = useMemo(() => {
    return sortedSlots.reduce((acc, slot) => {
      if (!acc[slot.date]) acc[slot.date] = [];
      acc[slot.date].push(slot);
      return acc;
    }, {});
  }, [sortedSlots]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 grid gap-4 rounded-3xl bg-white p-6 shadow-sm lg:grid-cols-[1.5fr,1fr]">
          <div>
            <div className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              実験被験者 日程管理サイト
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight">被験者の日程調整を一目で管理</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
              候補日程の登録、被験者リスト管理、参加可否マトリクス、確定枠の割り当てまでを1つにまとめた研究用の管理画面です。
              データはブラウザに自動保存されます。
            </p>
          </div>
          <div className="grid gap-3 rounded-2xl bg-slate-900 p-4 text-white sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div>
              <div className="text-xs text-slate-300">おすすめの流れ</div>
              <div className="mt-2 text-sm leading-6 text-slate-100">
                1. 候補日程を追加<br />
                2. 被験者を登録<br />
                3. 可否を○△×で入力<br />
                4. 自動割り当て or 手動確定
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-300">便利機能</div>
              <div className="mt-2 text-sm leading-6 text-slate-100">
                CSV出力、JSONバックアップ、枠の残数表示、未連絡人数の把握に対応
              </div>
            </div>
          </div>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-2">
          <TabButton active={activeTab === "overview"} onClick={() => setActiveTab("overview")}>概要</TabButton>
          <TabButton active={activeTab === "slots"} onClick={() => setActiveTab("slots")}>候補日程</TabButton>
          <TabButton active={activeTab === "participants"} onClick={() => setActiveTab("participants")}>被験者</TabButton>
          <TabButton active={activeTab === "matrix"} onClick={() => setActiveTab("matrix")}>可否マトリクス</TabButton>
          <div className="ml-auto flex flex-wrap gap-2">
            <button onClick={exportCsv} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100">CSV出力</button>
            <button onClick={exportJson} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100">JSON保存</button>
            <label className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100">
              JSON読込
              <input type="file" accept="application/json" className="hidden" onChange={importJson} />
            </label>
            <button onClick={resetAll} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100">全消去</button>
          </div>
        </div>

        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
              <StatCard label="被験者数" value={stats.totalParticipants} hint="登録済み人数" />
              <StatCard label="候補枠数" value={stats.totalSlots} hint="日程候補の総数" />
              <StatCard label="日程確定" value={stats.confirmed} hint="割り当て済み人数" />
              <StatCard label="実験完了" value={stats.completed} hint="完了ステータス人数" />
              <StatCard label="未連絡" value={stats.uncontacted} hint="まだ声掛けしていない人数" />
              <StatCard label="残り空き" value={stats.remainingCapacity} hint="すべての枠の残席合計" />
            </div>

            <div className="grid gap-6 lg:grid-cols-[1.2fr,0.8fr]">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <SectionTitle
                  title="割り当て状況"
                  subtitle="各枠の定員・希望者数・確定者をまとめて確認できます。"
                  right={
                    <button onClick={runAutoAssignment} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
                      自動割り当て
                    </button>
                  }
                />

                <div className="space-y-5">
                  {sortedSlots.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                      まずは候補日程を追加してください。
                    </div>
                  ) : (
                    sortedSlots.map((slot) => {
                      const assigned = slotAssignmentMap[slot.id] || [];
                      const interested = participants.filter(
                        (participant) => participant.availability?.[slot.id] === "yes" || participant.availability?.[slot.id] === "maybe"
                      );
                      const remaining = Math.max(Number(slot.capacity || 1) - assigned.length, 0);

                      return (
                        <div key={slot.id} className="rounded-2xl border border-slate-200 p-4">
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div>
                              <div className="text-base font-semibold">{formatSlot(slot)}</div>
                              <div className="mt-1 text-sm text-slate-500">
                                {slot.location || "場所未設定"}
                                {slot.note ? ` / ${slot.note}` : ""}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2 text-sm">
                              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">定員 {slot.capacity}</span>
                              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">希望 {interested.length}</span>
                              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">残り {remaining}</span>
                            </div>
                          </div>

                          <div className="mt-4 grid gap-4 lg:grid-cols-2">
                            <div>
                              <div className="mb-2 text-sm font-medium text-slate-700">確定者</div>
                              <div className="space-y-2">
                                {assigned.length === 0 ? (
                                  <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">まだ確定者はいません。</div>
                                ) : (
                                  assigned.map((participant) => (
                                    <div key={participant.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                                      <div>
                                        <div className="font-medium">{participant.name}</div>
                                        <div className="text-slate-500">{participant.affiliation || participant.email || "-"}</div>
                                      </div>
                                      <button
                                        onClick={() => clearAssignment(participant.id)}
                                        className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs hover:bg-slate-100"
                                      >
                                        解除
                                      </button>
                                    </div>
                                  ))
                                )}
                              </div>
                            </div>

                            <div>
                              <div className="mb-2 text-sm font-medium text-slate-700">候補者</div>
                              <div className="space-y-2 max-h-56 overflow-auto pr-1">
                                {interested.length === 0 ? (
                                  <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">この枠を希望する人はいません。</div>
                                ) : (
                                  interested.map((participant) => {
                                    const availability = participant.availability?.[slot.id] || "empty";
                                    const chip = AVAILABILITY_META[availability];
                                    const isAssigned = participant.assignedSlotId === slot.id;
                                    return (
                                      <div key={participant.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm">
                                        <div>
                                          <div className="font-medium">{participant.name}</div>
                                          <div className="mt-1 flex items-center gap-2">
                                            <span className={`rounded-full border px-2 py-0.5 text-xs ${chip.className}`}>{chip.text}</span>
                                            <span className="text-xs text-slate-500">{participant.note || participant.affiliation || ""}</span>
                                          </div>
                                        </div>
                                        <button
                                          onClick={() => assignParticipant(participant.id, slot.id)}
                                          disabled={isAssigned || remaining === 0}
                                          className={`rounded-lg px-3 py-1 text-xs font-medium ${
                                            isAssigned
                                              ? "bg-slate-900 text-white"
                                              : remaining === 0
                                              ? "cursor-not-allowed bg-slate-100 text-slate-400"
                                              : "border border-slate-200 bg-white hover:bg-slate-100"
                                          }`}
                                        >
                                          {isAssigned ? "確定済み" : "この枠に割り当て"}
                                        </button>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                  <SectionTitle title="未確定の被験者" subtitle="まだ日程が決まっていない人を優先的に確認できます。" />
                  <div className="space-y-3">
                    {participants.filter((p) => !p.assignedSlotId).length === 0 ? (
                      <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">全員に日程が割り当てられています。</div>
                    ) : (
                      participants
                        .filter((p) => !p.assignedSlotId)
                        .map((participant) => {
                          const availableCount = Object.values(participant.availability || {}).filter(
                            (v) => v === "yes" || v === "maybe"
                          ).length;
                          return (
                            <div key={participant.id} className="rounded-2xl border border-slate-200 p-4">
                              <div className="font-medium">{participant.name}</div>
                              <div className="mt-1 text-sm text-slate-500">{participant.affiliation || participant.email || "-"}</div>
                              <div className="mt-2 text-xs text-slate-500">参加可能候補: {availableCount}件</div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                  <SectionTitle title="クイック操作" subtitle="試作データの準備や一括入力に使えます。" />
                  <div className="grid gap-3">
                    <button onClick={applySampleAvailability} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium hover:bg-slate-100">
                      可否データを自動生成する
                      <div className="mt-1 text-xs font-normal text-slate-500">デモ表示や初期確認用</div>
                    </button>
                    <button onClick={runAutoAssignment} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-medium hover:bg-slate-100">
                      可否に基づいて自動割り当て
                      <div className="mt-1 text-xs font-normal text-slate-500">○を優先し、空きがなければ△も考慮</div>
                    </button>
                    <div className="rounded-2xl bg-slate-50 p-4 text-xs leading-6 text-slate-600">
                      このアプリはブラウザ保存型です。複数端末で共有する場合は、次の段階で Firebase や Supabase を追加すると本番運用しやすくなります。
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "slots" && (
          <div className="grid gap-6 lg:grid-cols-[0.9fr,1.1fr]">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <SectionTitle title="候補日程を追加" subtitle="日時・定員・場所を登録します。" />
              <form onSubmit={addSlot} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm">
                    <div className="mb-1 text-slate-600">日付</div>
                    <input type="date" value={slotForm.date} onChange={(e) => setSlotForm((p) => ({ ...p, date: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none ring-0 focus:border-slate-400" />
                  </label>
                  <label className="text-sm">
                    <div className="mb-1 text-slate-600">定員</div>
                    <input type="number" min="1" value={slotForm.capacity} onChange={(e) => setSlotForm((p) => ({ ...p, capacity: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" />
                  </label>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm">
                    <div className="mb-1 text-slate-600">開始時刻</div>
                    <input type="time" value={slotForm.start} onChange={(e) => setSlotForm((p) => ({ ...p, start: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" />
                  </label>
                  <label className="text-sm">
                    <div className="mb-1 text-slate-600">終了時刻</div>
                    <input type="time" value={slotForm.end} onChange={(e) => setSlotForm((p) => ({ ...p, end: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" />
                  </label>
                </div>
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">場所</div>
                  <input value={slotForm.location} onChange={(e) => setSlotForm((p) => ({ ...p, location: e.target.value }))} placeholder="例: 実験室A" className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" />
                </label>
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">メモ</div>
                  <textarea value={slotForm.note} onChange={(e) => setSlotForm((p) => ({ ...p, note: e.target.value }))} placeholder="例: VR酔いしやすい人は避ける" className="min-h-24 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" />
                </label>
                <button className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white hover:bg-slate-800">候補日程を追加</button>
              </form>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <SectionTitle title="登録済みの日程" subtitle="日ごとにまとまって表示されます。" />
              {sortedSlots.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                  候補日程はまだありません。
                </div>
              ) : (
                <div className="space-y-6">
                  {Object.entries(groupedSlots).map(([date, daySlots]) => (
                    <div key={date}>
                      <div className="mb-3 text-sm font-semibold text-slate-700">{date}</div>
                      <div className="space-y-3">
                        {daySlots.map((slot) => {
                          const assignedCount = slotAssignmentMap[slot.id]?.length || 0;
                          return (
                            <div key={slot.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <div className="font-medium">{slot.start} - {slot.end}</div>
                                <div className="mt-1 text-sm text-slate-500">
                                  {slot.location || "場所未設定"} / 定員 {slot.capacity} / 現在 {assignedCount} 名
                                </div>
                                {slot.note ? <div className="mt-1 text-xs text-slate-500">{slot.note}</div> : null}
                              </div>
                              <button onClick={() => deleteSlot(slot.id)} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100">
                                削除
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "participants" && (
          <div className="grid gap-6 lg:grid-cols-[0.9fr,1.1fr]">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <SectionTitle title="被験者を追加" subtitle="名前、連絡先、所属などを管理できます。" />
              <form onSubmit={addParticipant} className="space-y-4">
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">氏名</div>
                  <input value={participantForm.name} onChange={(e) => setParticipantForm((p) => ({ ...p, name: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" placeholder="例: 山田 太郎" />
                </label>
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">メールアドレス</div>
                  <input value={participantForm.email} onChange={(e) => setParticipantForm((p) => ({ ...p, email: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" placeholder="example@xxx.com" />
                </label>
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">所属・属性</div>
                  <input value={participantForm.affiliation} onChange={(e) => setParticipantForm((p) => ({ ...p, affiliation: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" placeholder="例: B4 / 友人 / 学部生" />
                </label>
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">進捗ステータス</div>
                  <select value={participantForm.status} onChange={(e) => setParticipantForm((p) => ({ ...p, status: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400">
                    {STATUS_OPTIONS.map((status) => (
                      <option key={status.value} value={status.value}>{status.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <div className="mb-1 text-slate-600">メモ</div>
                  <textarea value={participantForm.note} onChange={(e) => setParticipantForm((p) => ({ ...p, note: e.target.value }))} className="min-h-24 w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-slate-400" placeholder="例: VR酔いしやすい、夕方のみ参加可能" />
                </label>
                <button className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white hover:bg-slate-800">被験者を追加</button>
              </form>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <SectionTitle
                title="被験者一覧"
                subtitle="検索しながら、状態や割り当てを確認できます。"
                right={
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="名前・メール・所属で検索"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 md:w-64"
                  />
                }
              />

              <div className="space-y-3">
                {filteredParticipants.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                    条件に一致する被験者はいません。
                  </div>
                ) : (
                  filteredParticipants.map((participant) => {
                    const assignedSlot = sortedSlots.find((slot) => slot.id === participant.assignedSlotId);
                    return (
                      <div key={participant.id} className="rounded-2xl border border-slate-200 p-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div>
                            <div className="text-base font-semibold">{participant.name}</div>
                            <div className="mt-1 text-sm text-slate-500">{participant.email || "メール未登録"}</div>
                            <div className="mt-1 text-sm text-slate-500">{participant.affiliation || "所属未登録"}</div>
                            {participant.note ? <div className="mt-2 text-xs text-slate-500">メモ: {participant.note}</div> : null}
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2 lg:w-[340px]">
                            <select
                              value={participant.status}
                              onChange={(e) => updateParticipant(participant.id, { status: e.target.value })}
                              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
                            >
                              {STATUS_OPTIONS.map((status) => (
                                <option key={status.value} value={status.value}>{status.label}</option>
                              ))}
                            </select>
                            <select
                              value={participant.assignedSlotId || ""}
                              onChange={(e) => updateParticipant(participant.id, { assignedSlotId: e.target.value })}
                              className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
                            >
                              <option value="">日程未確定</option>
                              {sortedSlots.map((slot) => {
                                const usedCount = slotAssignmentMap[slot.id]?.length || 0;
                                const usedWithoutSelf = participant.assignedSlotId === slot.id ? usedCount - 1 : usedCount;
                                const full = usedWithoutSelf >= Number(slot.capacity || 1);
                                return (
                                  <option key={slot.id} value={slot.id} disabled={full}>
                                    {formatSlot(slot)}{full ? "（満席）" : ""}
                                  </option>
                                );
                              })}
                            </select>
                            <div className="sm:col-span-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
                              {assignedSlot ? `確定: ${formatSlot(assignedSlot)}` : "まだ日程は確定していません。"}
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 flex justify-end">
                          <button onClick={() => deleteParticipant(participant.id)} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100">
                            削除
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "matrix" && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <SectionTitle
              title="参加可否マトリクス"
              subtitle="セルをクリックすると、未入力 → ○ → △ → × → 未入力 の順で切り替わります。"
              right={
                <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                  <span className="rounded-full border border-emerald-200 bg-emerald-100 px-3 py-1 text-emerald-700">○ 参加希望</span>
                  <span className="rounded-full border border-amber-200 bg-amber-100 px-3 py-1 text-amber-700">△ 調整可</span>
                  <span className="rounded-full border border-rose-200 bg-rose-100 px-3 py-1 text-rose-700">× 不可</span>
                </div>
              }
            />

            {sortedSlots.length === 0 || participants.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                候補日程と被験者の両方を登録すると、ここに可否表が表示されます。
              </div>
            ) : (
              <div className="overflow-auto rounded-2xl border border-slate-200">
                <table className="min-w-full border-collapse text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="sticky left-0 z-10 min-w-52 border-b border-r border-slate-200 bg-slate-50 px-4 py-3 text-left font-semibold">被験者</th>
                      {sortedSlots.map((slot) => (
                        <th key={slot.id} className="min-w-40 border-b border-slate-200 px-4 py-3 text-left font-semibold align-top">
                          <div>{slot.date}</div>
                          <div className="text-xs font-normal text-slate-500">{slot.start} - {slot.end}</div>
                          <div className="mt-1 text-xs font-normal text-slate-500">定員 {slot.capacity}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {participants.map((participant) => (
                      <tr key={participant.id} className="odd:bg-white even:bg-slate-50/40">
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-inherit px-4 py-3 align-top">
                          <div className="font-medium">{participant.name}</div>
                          <div className="mt-1 text-xs text-slate-500">{participant.affiliation || participant.email || "-"}</div>
                          <div className="mt-2 text-xs text-slate-500">
                            {participant.assignedSlotId
                              ? `確定: ${formatSlot(sortedSlots.find((slot) => slot.id === participant.assignedSlotId) || { date: "", start: "", end: "" })}`
                              : "未確定"}
                          </div>
                        </td>
                        {sortedSlots.map((slot) => {
                          const state = participant.availability?.[slot.id] || "empty";
                          const meta = AVAILABILITY_META[state];
                          const isAssigned = participant.assignedSlotId === slot.id;
                          return (
                            <td key={slot.id} className="border-t border-slate-200 px-3 py-3">
                              <div className="flex flex-col items-start gap-2">
                                <button
                                  onClick={() => cycleAvailability(participant.id, slot.id)}
                                  className={`flex h-10 w-10 items-center justify-center rounded-xl border text-sm font-semibold transition hover:scale-[1.02] ${meta.className}`}
                                  title={meta.text}
                                >
                                  {meta.label}
                                </button>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    onClick={() => assignParticipant(participant.id, slot.id)}
                                    className={`rounded-lg px-3 py-1 text-xs font-medium ${
                                      isAssigned
                                        ? "bg-slate-900 text-white"
                                        : "border border-slate-200 bg-white hover:bg-slate-100"
                                    }`}
                                  >
                                    {isAssigned ? "確定済み" : "確定"}
                                  </button>
                                  {isAssigned ? (
                                    <button onClick={() => clearAssignment(participant.id)} className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs hover:bg-slate-100">
                                      解除
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
