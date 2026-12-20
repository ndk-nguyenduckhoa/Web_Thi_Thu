import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { fetchAllExamsForAdmin, upsertExamForAdmin } from "@/lib/exams";
import { validateExamPayload } from "@/lib/exam-validator";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const exams = await fetchAllExamsForAdmin();
    return NextResponse.json({ exams }, { status: 200 });
  } catch (error) {
    console.error("Admin GET /api/admin/exams failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách đề thi quản trị.",
      },
      { status: 500 }
    );
  }
}

interface UpsertExamBody {
  exam?: unknown;
  isPublished?: boolean;
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as UpsertExamBody;
    const validation = validateExamPayload(body?.exam);

    if (!validation.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu JSON đề thi không hợp lệ theo EXAM_SCHEMA.json.",
          validationErrors: validation.errors,
        },
        { status: 400 }
      );
    }

    const isPublished =
      typeof body?.isPublished === "boolean" ? body.isPublished : true;

    const record = await upsertExamForAdmin(validation.data, {
      isPublished,
      createdBy: auth.user.id,
    });

    return NextResponse.json({ exam: record }, { status: 200 });
  } catch (error) {
    console.error("Admin POST /api/admin/exams failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu đề thi lên Supabase.",
      },
      { status: 500 }
    );
  }
}
