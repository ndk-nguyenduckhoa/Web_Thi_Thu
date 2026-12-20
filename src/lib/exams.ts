import fs from "fs";
import path from "path";
import type {
  ClientEssayQuestion,
  ClientExam,
  ClientExamQuestion,
  ClientExamSection,
  ClientMcqQuestion,
  ClientPassageGroupQuestion,
  ClientShortAnswerQuestion,
  ClientSubQuestion,
  ClientTrueFalseQuestion,
  Exam,
  ExamQuestion,
  ExamSummary,
  SubQuestion,
} from "@/types/exam";

const SAMPLES_DIR = path.join(process.cwd(), "data", "samples");

function sanitizeSubQuestion(q: SubQuestion): ClientSubQuestion {
  switch (q.type) {
    case "mcq": {
      const sanitized: ClientMcqQuestion = {
        id: q.id,
        number: q.number,
        type: "mcq",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        options: [...q.options],
        points: q.points,
      };
      return sanitized;
    }
    case "true_false": {
      const sanitized: ClientTrueFalseQuestion = {
        id: q.id,
        number: q.number,
        type: "true_false",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        statements: q.statements.map((st) => ({
          id: st.id,
          content: st.content,
        })),
      };
      return sanitized;
    }
    case "short_answer": {
      const sanitized: ClientShortAnswerQuestion = {
        id: q.id,
        number: q.number,
        type: "short_answer",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        maxLength: q.maxLength ?? 4,
        points: q.points,
      };
      return sanitized;
    }
  }
}

function sanitizeQuestion(q: ExamQuestion): ClientExamQuestion {
  switch (q.type) {
    case "mcq":
    case "true_false":
    case "short_answer":
      return sanitizeSubQuestion(q);
    case "passage_group": {
      const sanitized: ClientPassageGroupQuestion = {
        id: q.id,
        type: "passage_group",
        ...(q.title !== undefined ? { title: q.title } : {}),
        passage: q.passage,
        imageUrl: q.imageUrl ?? null,
        subQuestions: q.subQuestions.map((sub) => sanitizeSubQuestion(sub)),
      };
      return sanitized;
    }
    case "essay": {
      const sanitized: ClientEssayQuestion = {
        id: q.id,
        number: q.number,
        type: "essay",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        allowTextInput: q.allowTextInput ?? true,
        allowImageUpload: q.allowImageUpload ?? true,
        maxPoints: q.maxPoints,
      };
      return sanitized;
    }
  }
}

/**
 * Loại bỏ tuyệt đối mọi trường nhạy cảm (answer, acceptedAnswers, explanation, rubric, sampleAnswer)
 * ở mọi cấp lồng nhau trước khi gửi đề thi về phía client.
 */
export function sanitizeExamForClient(exam: Exam): ClientExam {
  const sections: ClientExamSection[] = exam.sections.map((section) => ({
    id: section.id,
    title: section.title,
    ...(section.description !== undefined ? { description: section.description } : {}),
    phase: section.phase,
    questions: section.questions.map((q) => sanitizeQuestion(q)),
  }));

  return {
    id: exam.id,
    title: exam.title,
    examType: exam.examType,
    subject: exam.subject,
    ...(exam.sourceType !== undefined ? { sourceType: exam.sourceType } : {}),
    ...(exam.sourceLabel !== undefined ? { sourceLabel: exam.sourceLabel } : {}),
    durationMinutes: exam.durationMinutes,
    lockObjectiveOnEssay: Boolean(exam.lockObjectiveOnEssay),
    sections,
  };
}

export function countExamQuestions(exam: Exam): {
  questionCount: number;
  objectiveCount: number;
  essayCount: number;
} {
  let objectiveCount = 0;
  let essayCount = 0;

  for (const section of exam.sections) {
    for (const q of section.questions) {
      if (q.type === "passage_group") {
        objectiveCount += q.subQuestions.length;
      } else if (q.type === "essay") {
        essayCount += 1;
      } else {
        objectiveCount += 1;
      }
    }
  }

  return {
    questionCount: objectiveCount + essayCount,
    objectiveCount,
    essayCount,
  };
}

export function toExamSummary(exam: Exam): ExamSummary {
  const counts = countExamQuestions(exam);
  return {
    id: exam.id,
    title: exam.title,
    examType: exam.examType,
    subject: exam.subject,
    sourceType: exam.sourceType,
    sourceLabel: exam.sourceLabel,
    durationMinutes: exam.durationMinutes,
    lockObjectiveOnEssay: Boolean(exam.lockObjectiveOnEssay),
    questionCount: counts.questionCount,
    objectiveCount: counts.objectiveCount,
    essayCount: counts.essayCount,
    hasEssay: counts.essayCount > 0,
    sectionCount: exam.sections.length,
  };
}

function loadAllRawExams(): Exam[] {
  if (!fs.existsSync(SAMPLES_DIR)) {
    return [];
  }

  const files = fs
    .readdirSync(SAMPLES_DIR)
    .filter((file) => file.endsWith(".json"))
    .sort();

  const exams: Exam[] = [];
  for (const file of files) {
    const filePath = path.join(SAMPLES_DIR, file);
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Exam;
    exams.push(parsed);
  }

  return exams;
}

export function getAllExamSummaries(): ExamSummary[] {
  return loadAllRawExams().map(toExamSummary);
}

export function getExamById(id: string): Exam | null {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return null;
  }

  // Try direct filename lookup first
  const directPath = path.join(SAMPLES_DIR, `${id}.json`);
  if (fs.existsSync(directPath)) {
    const raw = fs.readFileSync(directPath, "utf-8");
    const parsed = JSON.parse(raw) as Exam;
    if (parsed.id === id) {
      return parsed;
    }
  }

  // Fallback scan by exam.id
  const all = loadAllRawExams();
  return all.find((exam) => exam.id === id) ?? null;
}
