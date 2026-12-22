"use client";

import React, { useState } from "react";
import { Flag, Loader2, Send } from "lucide-react";

interface ReportQuestionButtonProps {
  examId: string;
  questionId: string;
  questionNumber: number;
}

export function ReportQuestionButton({
  examId,
  questionId,
  questionNumber,
}: ReportQuestionButtonProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    if (message.trim().length < 5) {
      setError("Vui lòng mô tả lỗi ít nhất 5 ký tự.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/question-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId, questionId, questionNumber, message }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Không thể gửi báo lỗi. Vui lòng thử lại.");
        return;
      }
      setSent(true);
    } catch {
      setError("Mất kết nối mạng nên chưa gửi được. Vui lòng thử lại khi có mạng.");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <span className="text-xs font-medium text-emerald-700">
        Đã gửi báo lỗi câu {questionNumber}. Cảm ơn bạn!
      </span>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-700"
      >
        <Flag className="h-3.5 w-3.5" />
        Báo lỗi câu hỏi
      </button>
    );
  }

  return (
    <div className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 p-3">
      <label className="mb-1 block text-xs font-semibold text-slate-700">
        Câu {questionNumber} có vấn đề gì? (đề sai, đáp án sai, lỗi hiển thị…)
      </label>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={1000}
        rows={3}
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
      {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Hủy
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={() => void submit()}
          className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
        >
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Gửi báo lỗi
        </button>
      </div>
    </div>
  );
}
