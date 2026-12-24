"use client";

import React, { useEffect, useState } from "react";
import { Award, Clock, Trophy } from "lucide-react";
import type { LeaderboardEntry } from "@/types/exam";

interface LeaderboardCardProps {
  examId: string;
  highlightAttemptId?: string | null;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function formatPoints(value: number): string {
  return Number.isInteger(value)
    ? value.toString()
    : value.toFixed(2).replace(/\.?0+$/, "");
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function LeaderboardCard({
  examId,
  highlightAttemptId,
}: LeaderboardCardProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetch(`/api/exams/${encodeURIComponent(examId)}/leaderboard`)
      .then(async (res) => {
        const data = (await res.json()) as {
          entries?: LeaderboardEntry[];
          configured?: boolean;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Không thể tải bảng xếp hạng.");
        }
        if (active) {
          setEntries(data.entries ?? []);
          setConfigured(data.configured ?? true);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Lỗi tải bảng xếp hạng."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [examId]);

  return (
    <section
      aria-label="Bảng xếp hạng đề thi"
      className="rounded-xl border border-slate-200 bg-surface p-5 shadow-card"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-spt" aria-hidden="true" />
          <h2 className="text-base font-bold text-ink">Bảng xếp hạng Top 10</h2>
        </div>
        <span className="text-xs text-ink-muted">
          Xếp theo điểm trắc nghiệm cao nhất, ưu tiên thời gian làm nhanh hơn
        </span>
      </div>

      {loading ? (
        <div className="py-6 text-center text-sm text-ink-muted">
          Đang tải bảng xếp hạng...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      ) : !configured ? (
        <div className="rounded-lg border border-slate-200 bg-canvas px-4 py-4 text-sm text-ink-secondary">
          Bảng xếp hạng sẽ tự động kích hoạt khi kết nối cơ sở dữ liệu Supabase.
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-canvas px-4 py-6 text-center text-sm text-ink-secondary">
          Chưa có thí sinh nào được ghi nhận trên bảng xếp hạng đề này. Hãy đăng nhập và nộp bài để
          trở thành người đầu tiên!
        </div>
      ) : (
        <div className="scrollbar-subtle overflow-x-auto">
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 bg-subtle text-left text-xs font-semibold text-ink-secondary">
                <th className="w-14 px-3 py-2.5 text-center">Hạng</th>
                <th className="px-3 py-2.5">Thí sinh</th>
                <th className="px-3 py-2.5 text-right">Điểm TN</th>
                <th className="px-3 py-2.5 text-right">Thời gian</th>
                <th className="hidden px-3 py-2.5 text-right sm:table-cell">
                  Ngày thi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => {
                const isHighlighted =
                  Boolean(highlightAttemptId) && entry.id === highlightAttemptId;

                return (
                  <tr
                    key={entry.id}
                    className={
                      isHighlighted
                        ? "bg-brand-tint/70 font-medium"
                        : "hover:bg-canvas"
                    }
                  >
                    <td className="px-3 py-2.5 text-center">
                      {entry.rank <= 3 ? (
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                            entry.rank === 1
                              ? "bg-spt-tint text-spt ring-1 ring-spt-border"
                              : entry.rank === 2
                              ? "bg-slate-200 text-ink"
                              : "bg-orange-100 text-orange-800"
                          }`}
                        >
                          {entry.rank}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-ink-muted">
                          {entry.rank}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-ink">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {entry.rank === 1 && (
                          <Award
                            className="h-4 w-4 text-spt"
                            aria-hidden="true"
                          />
                        )}
                        <span>{entry.studentName}</span>
                        {isHighlighted && (
                          <span className="rounded-md bg-brand-tint px-1.5 py-0.5 text-xs font-semibold text-brand">
                            Lượt thi của bạn
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-brand">
                      {formatPoints(entry.objectiveScore)}
                      <span className="font-normal text-ink-muted">
                        /{formatPoints(entry.maxObjectiveScore)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Clock
                          className="h-3.5 w-3.5 text-ink-muted"
                          aria-hidden="true"
                        />
                        {formatDuration(entry.durationSeconds)}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2.5 text-right text-xs text-ink-muted sm:table-cell">
                      {formatDate(entry.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
