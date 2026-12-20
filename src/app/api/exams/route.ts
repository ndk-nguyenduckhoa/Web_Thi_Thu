import { NextResponse } from "next/server";
import { fetchPublishedExamSummaries } from "@/lib/exams";

export async function GET() {
  try {
    const { exams, source, notice } = await fetchPublishedExamSummaries();
    return NextResponse.json(
      {
        exams,
        source,
        ...(notice ? { notice } : {}),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to list exams:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách đề thi." },
      { status: 500 }
    );
  }
}
