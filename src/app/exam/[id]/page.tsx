import { notFound } from "next/navigation";
import { ExamRoom } from "@/components/ExamRoom";
import { getCurrentUser } from "@/lib/auth";
import { fetchExamPayloadById, sanitizeExamForClient } from "@/lib/exams";

export const dynamic = "force-dynamic";

interface ExamPageProps {
  params: Promise<{ id: string }>;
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
