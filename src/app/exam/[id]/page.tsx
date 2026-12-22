import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExamRoom } from "@/components/ExamRoom";
import { getCurrentUser } from "@/lib/auth";
import { fetchExamPayloadById, sanitizeExamForClient } from "@/lib/exams";
import { displayExamTitle, getExamTypeBadge } from "@/lib/exam-labels";
import { getSubjectName } from "@/lib/subjects";

export const dynamic = "force-dynamic";

interface ExamPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: ExamPageProps): Promise<Metadata> {
  const { id } = await params;
  try {
    const exam = await fetchExamPayloadById(id);
    if (!exam) return { title: "Không tìm thấy đề thi" };
    const title = displayExamTitle(exam.title);
    // Chỉ dùng thông tin công khai (tên, môn, thời gian) — không đụng tới đáp án
    const description = `Thi thử ${getSubjectName(exam.subject)} ${getExamTypeBadge(
      exam.examType
    )} trực tuyến miễn phí: ${exam.durationMinutes} phút, chấm điểm tự động, xem lời giải chi tiết sau khi nộp bài.`;
    return {
      title,
      description,
      openGraph: { title, description, type: "website", locale: "vi_VN", url: `/exam/${id}` },
      twitter: { title, description },
    };
  } catch {
    return { title: "Phòng thi" };
  }
}

export default async function ExamPage({ params }: ExamPageProps) {
  const { id } = await params;
  const [rawExam, user] = await Promise.all([
    fetchExamPayloadById(id),
    getCurrentUser(),
  ]);

  if (!rawExam) {
    notFound();
  }

  // Luôn làm sạch đề thi trước khi truyền xuống client để chống lộ đáp án
  const sanitizedExam = sanitizeExamForClient(rawExam);

  return <ExamRoom exam={sanitizedExam} isAuthenticated={Boolean(user)} />;
}
