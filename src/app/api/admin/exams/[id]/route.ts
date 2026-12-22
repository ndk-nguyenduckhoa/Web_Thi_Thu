import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { analyzeExamForPublish } from "@/lib/exam-publish-check";
import {
  deleteExamForAdmin,
  fetchExamWithMetaForAdmin,
  setExamPublishedForAdmin,
} from "@/lib/exams";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const record = await fetchExamWithMetaForAdmin(id);

    if (!record) {
      return NextResponse.json(
        { error: "Không tìm thấy đề thi." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { exam: record.exam, isPublished: record.isPublished },
      { status: 200 }
    );
  } catch (error) {
    console.error("Admin GET /api/admin/exams/[id] failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể tải nội dung đề.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as { isPublished?: unknown };

    if (typeof body?.isPublished !== "boolean") {
      return NextResponse.json(
        { error: "Thiếu trường isPublished (boolean)." },
        { status: 400 }
      );
    }

    if (body.isPublished) {
      const record = await fetchExamWithMetaForAdmin(id);
      if (!record) {
        return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
      }
      const report = analyzeExamForPublish(record.exam);
      if (report.errors.length > 0) {
        return NextResponse.json(
          {
            error: `Chưa thể xuất bản vì đề còn ${report.errors.length} lỗi: ${report.errors
              .slice(0, 5)
              .join(" ")}${report.errors.length > 5 ? " …" : ""}`,
            report,
          },
          { status: 422 }
        );
      }
    }

    const updated = await setExamPublishedForAdmin(id, body.isPublished);
    return NextResponse.json({ exam: updated }, { status: 200 });
  } catch (error) {
    console.error("Admin PATCH /api/admin/exams/[id] failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật trạng thái xuất bản.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return NextResponse.json(
        { error: "Mã đề thi không hợp lệ." },
        { status: 400 }
      );
    }

    await deleteExamForAdmin(id);
    return NextResponse.json({ deleted: true, id }, { status: 200 });
  } catch (error) {
    console.error("Admin DELETE /api/admin/exams/[id] failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Không thể xóa đề thi.",
      },
      { status: 500 }
    );
  }
}
