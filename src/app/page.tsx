import { ExamCatalog } from "@/components/ExamCatalog";
import { getAllExamSummaries } from "@/lib/exams";

export default function HomePage() {
  const exams = getAllExamSummaries();
  return <ExamCatalog exams={exams} />;
}
