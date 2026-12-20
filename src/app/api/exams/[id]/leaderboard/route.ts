import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import type { LeaderboardEntry } from "@/types/exam";

interface LeaderboardRow {
  id: string;
  student_name: string;
  objective_score: number | string;
  max_objective_score: number | string;
  duration_seconds: number;
  created_at: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json(
        { error: "Mã đề thi không hợp lệ." },
        { status: 400 }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { entries: [], configured: false },
        { status: 200 }
      );
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("attempts")
      .select(
        "id, student_name, objective_score, max_objective_score, duration_seconds, created_at"
      )
      .eq("exam_id", id)
      .order("objective_score", { ascending: false })
      .order("duration_seconds", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(10);

    if (error) {
      console.error("Leaderboard query error:", error);
      return NextResponse.json(
        { error: "Không thể tải bảng xếp hạng." },
        { status: 500 }
      );
    }

    const rows = (data ?? []) as LeaderboardRow[];
    // Chỉ trả tên hiển thị, điểm, thời gian và ngày thi — KHÔNG lộ email hay user_id
    const entries: LeaderboardEntry[] = rows.map((row, idx) => ({
      id: row.id,
      rank: idx + 1,
      studentName: row.student_name || "Học sinh",
      objectiveScore: Number(row.objective_score),
      maxObjectiveScore: Number(row.max_objective_score),
      durationSeconds: Number(row.duration_seconds),
      createdAt: row.created_at,
    }));

    return NextResponse.json(
      { entries, configured: true },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to fetch leaderboard:", error);
    return NextResponse.json(
      { error: "Có lỗi xảy ra khi tải bảng xếp hạng." },
      { status: 500 }
    );
  }
}
