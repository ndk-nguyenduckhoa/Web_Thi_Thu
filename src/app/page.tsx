import { ExamCatalog } from "@/components/ExamCatalog";
import { fetchPublishedExamSummaries } from "@/lib/exams";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { exams, notice } = await fetchPublishedExamSummaries();
  return <ExamCatalog exams={exams} notice={notice} />;
}
