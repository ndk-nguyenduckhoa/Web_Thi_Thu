import { NextResponse } from "next/server";
import { getAllExamSummaries } from "@/lib/exams";

export async function GET() {
  try {
    const exams = getAllExamSummaries();
    return NextResponse.json({ exams }, { status: 200 });
  } catch (error) {
    console.error("Failed to list exams:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách đề thi." },
      { status: 500 }
    );
  }
}
