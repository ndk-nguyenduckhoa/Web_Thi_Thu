import { notFound } from "next/navigation";
import { ExamRoom } from "@/components/ExamRoom";
import { getExamById, sanitizeExamForClient } from "@/lib/exams";

interface ExamPageProps {
  params: Promise<{ id: string }>;
}

export default async function ExamPage({ params }: ExamPageProps) {
  const { id } = await params;
  const rawExam = getExamById(id);

  if (!rawExam) {
    notFound();
  }

  // Luôn làm sạch đề thi trước khi truyền xuống client để chống lộ đáp án
  const sanitizedExam = sanitizeExamForClient(rawExam);

  return <ExamRoom exam={sanitizedExam} />;
}
