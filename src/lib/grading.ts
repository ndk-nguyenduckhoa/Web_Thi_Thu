import type {
  EssayQuestion,
  EssayUserAnswer,
  Exam,
  ExamAnswersMap,
  GradeExamResult,
  GradedEssayItem,
  GradedMcqItem,
  GradedObjectiveItem,
  GradedShortAnswerItem,
  GradedTrueFalseItem,
  GradedTrueFalseStatementDetail,
  McqQuestion,
  PassageContextInfo,
  ShortAnswerQuestion,
  SubQuestion,
  TrueFalseQuestion,
  TrueFalseUserAnswer,
  UserAnswerValue,
} from "@/types/exam";

const TRUE_FALSE_PROGRESSIVE_SCORES: Record<number, number> = {
  0: 0,
  1: 0.1,
  2: 0.25,
  3: 0.5,
  4: 1.0,
};

function roundScore(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Chuẩn hóa chuỗi câu trả lời ngắn:
 * - Xóa mọi khoảng trắng đầu, cuối và ở giữa.
 * - Đổi dấu chấm "." thành dấu phẩy ",".
 * - Chuyển về chữ thường để so khớp nhất quán.
 */
export function normalizeShortAnswer(raw: string): string {
  return raw.replace(/\s+/g, "").replace(/\./g, ",").toLowerCase();
}

/**
 * Thang điểm lũy tiến Đúng/Sai 4 ý chuẩn THPT GDPT 2018:
 * 0 ý -> 0 | 1 ý -> 0.1 | 2 ý -> 0.25 | 3 ý -> 0.5 | 4 ý -> 1.0
 */
export function scoreTrueFalseCount(correctCount: number): number {
  const clamped = Math.max(0, Math.min(4, Math.floor(correctCount)));
  return TRUE_FALSE_PROGRESSIVE_SCORES[clamped] ?? 0;
}

function gradeMcq(
  question: McqQuestion,
  rawAnswer: UserAnswerValue,
  sectionId: string,
  sectionTitle: string,
  passageContext?: PassageContextInfo
): GradedMcqItem {
  const userAnswer =
    typeof rawAnswer === "number" && Number.isInteger(rawAnswer) ? rawAnswer : null;
  const isAnswered = userAnswer !== null && userAnswer >= 0 && userAnswer < question.options.length;
  const isCorrect = isAnswered && userAnswer === question.answer;
  const pointsEarned = isCorrect ? question.points : 0;

  return {
    questionId: question.id,
    number: question.number,
    sectionId,
    sectionTitle,
    type: "mcq",
    content: question.content,
    imageUrl: question.imageUrl ?? null,
    options: [...question.options],
    userAnswer: isAnswered ? userAnswer : null,
    correctAnswer: question.answer,
    pointsEarned: roundScore(pointsEarned),
    maxPoints: roundScore(question.points),
    isCorrect,
    isAnswered,
    explanation: question.explanation,
    ...(passageContext ? { passageContext } : {}),
  };
}

function gradeTrueFalse(
  question: TrueFalseQuestion,
  rawAnswer: UserAnswerValue,
  sectionId: string,
  sectionTitle: string,
  passageContext?: PassageContextInfo
): GradedTrueFalseItem {
  const answerRecord: TrueFalseUserAnswer =
    rawAnswer && typeof rawAnswer === "object" && !Array.isArray(rawAnswer)
      ? (rawAnswer as TrueFalseUserAnswer)
      : {};

  let correctCount = 0;
  let answeredCount = 0;

  const statements: GradedTrueFalseStatementDetail[] = question.statements.map((st) => {
    const val = answerRecord[st.id];
    const userChoice = typeof val === "boolean" ? val : null;
    if (userChoice !== null) {
      answeredCount += 1;
    }
    const isCorrect = userChoice !== null && userChoice === st.answer;
    if (isCorrect) {
      correctCount += 1;
    }
    return {
      id: st.id,
      content: st.content,
      userAnswer: userChoice,
      correctAnswer: st.answer,
      isCorrect,
    };
  });

  const pointsEarned = scoreTrueFalseCount(correctCount);

  return {
    questionId: question.id,
    number: question.number,
    sectionId,
    sectionTitle,
    type: "true_false",
    content: question.content,
    imageUrl: question.imageUrl ?? null,
    statements,
    correctStatementCount: correctCount,
    pointsEarned: roundScore(pointsEarned),
    maxPoints: 1.0,
    isCorrect: correctCount === 4,
    isAnswered: answeredCount > 0,
    explanation: question.explanation,
    ...(passageContext ? { passageContext } : {}),
  };
}

function gradeShortAnswer(
  question: ShortAnswerQuestion,
  rawAnswer: UserAnswerValue,
  sectionId: string,
  sectionTitle: string,
  passageContext?: PassageContextInfo
): GradedShortAnswerItem {
  const userAnswer = typeof rawAnswer === "string" ? rawAnswer : "";
  const normalizedUserAnswer = normalizeShortAnswer(userAnswer);
  const isAnswered = normalizedUserAnswer.length > 0;

  const normalizedAccepted = question.acceptedAnswers.map((ans) =>
    normalizeShortAnswer(ans)
  );
  const isCorrect =
    isAnswered && normalizedAccepted.includes(normalizedUserAnswer);
  const pointsEarned = isCorrect ? question.points : 0;

  return {
    questionId: question.id,
    number: question.number,
    sectionId,
    sectionTitle,
    type: "short_answer",
    content: question.content,
    imageUrl: question.imageUrl ?? null,
    userAnswer,
    normalizedUserAnswer,
    acceptedAnswers: [...question.acceptedAnswers],
    pointsEarned: roundScore(pointsEarned),
    maxPoints: roundScore(question.points),
    isCorrect,
    isAnswered,
    explanation: question.explanation,
    ...(passageContext ? { passageContext } : {}),
  };
}

function gradeSubQuestion(
  question: SubQuestion,
  answers: ExamAnswersMap,
  sectionId: string,
  sectionTitle: string,
  passageContext?: PassageContextInfo
): GradedObjectiveItem {
  const rawAnswer = answers[question.id];
  switch (question.type) {
    case "mcq":
      return gradeMcq(question, rawAnswer, sectionId, sectionTitle, passageContext);
    case "true_false":
      return gradeTrueFalse(question, rawAnswer, sectionId, sectionTitle, passageContext);
    case "short_answer":
      return gradeShortAnswer(question, rawAnswer, sectionId, sectionTitle, passageContext);
  }
}

function extractEssayUserAnswer(rawAnswer: UserAnswerValue): EssayUserAnswer {
  if (typeof rawAnswer === "string") {
    return { text: rawAnswer, imageDataUrl: null, imageName: null, imageStoragePath: null };
  }
  if (rawAnswer && typeof rawAnswer === "object" && !Array.isArray(rawAnswer)) {
    const obj = rawAnswer as EssayUserAnswer;
    return {
      text: typeof obj.text === "string" ? obj.text : "",
      imageDataUrl: typeof obj.imageDataUrl === "string" ? obj.imageDataUrl : null,
      imageName: typeof obj.imageName === "string" ? obj.imageName : null,
      imageStoragePath:
        typeof obj.imageStoragePath === "string" ? obj.imageStoragePath : null,
    };
  }
  return { text: "", imageDataUrl: null, imageName: null, imageStoragePath: null };
}

function gradeEssay(
  question: EssayQuestion,
  rawAnswer: UserAnswerValue,
  sectionId: string,
  sectionTitle: string
): GradedEssayItem {
  return {
    questionId: question.id,
    number: question.number,
    sectionId,
    sectionTitle,
    type: "essay",
    content: question.content,
    imageUrl: question.imageUrl ?? null,
    maxPoints: roundScore(question.maxPoints),
    userAnswer: extractEssayUserAnswer(rawAnswer),
    rubric: question.rubric.map((item) => ({
      step: item.step,
      points: item.points,
    })),
    sampleAnswer: question.sampleAnswer,
  };
}

export function gradeExam(exam: Exam, answers: ExamAnswersMap = {}): GradeExamResult {
  const objectiveItems: GradedObjectiveItem[] = [];
  const essayItems: GradedEssayItem[] = [];

  for (const section of exam.sections) {
    for (const q of section.questions) {
      if (q.type === "passage_group") {
        const passageContext: PassageContextInfo = {
          groupId: q.id,
          title: q.title,
          passage: q.passage,
          imageUrl: q.imageUrl ?? null,
        };
        for (const sub of q.subQuestions) {
          objectiveItems.push(
            gradeSubQuestion(sub, answers, section.id, section.title, passageContext)
          );
        }
      } else if (q.type === "essay") {
        essayItems.push(gradeEssay(q, answers[q.id], section.id, section.title));
      } else {
        objectiveItems.push(
          gradeSubQuestion(q, answers, section.id, section.title)
        );
      }
    }
  }

  let objectiveScore = 0;
  let objectiveMaxScore = 0;
  let answeredObjectiveQuestions = 0;
  let correctObjectiveQuestions = 0;
  let partialObjectiveQuestions = 0;
  let incorrectObjectiveQuestions = 0;
  let unansweredObjectiveQuestions = 0;

  for (const item of objectiveItems) {
    objectiveScore += item.pointsEarned;
    objectiveMaxScore += item.maxPoints;

    if (!item.isAnswered) {
      unansweredObjectiveQuestions += 1;
    } else {
      answeredObjectiveQuestions += 1;
      if (item.isCorrect) {
        correctObjectiveQuestions += 1;
      } else if (item.pointsEarned > 0) {
        partialObjectiveQuestions += 1;
      } else {
        incorrectObjectiveQuestions += 1;
      }
    }
  }

  const essayMaxScore = essayItems.reduce((sum, item) => sum + item.maxPoints, 0);

  return {
    examId: exam.id,
    examTitle: exam.title,
    examType: exam.examType,
    subject: exam.subject,
    hasEssay: essayItems.length > 0,
    lockObjectiveOnEssay: Boolean(exam.lockObjectiveOnEssay),
    objectiveScore: roundScore(objectiveScore),
    objectiveMaxScore: roundScore(objectiveMaxScore),
    essayMaxScore: roundScore(essayMaxScore),
    objectiveItems,
    essayItems,
    summary: {
      totalObjectiveQuestions: objectiveItems.length,
      answeredObjectiveQuestions,
      correctObjectiveQuestions,
      partialObjectiveQuestions,
      incorrectObjectiveQuestions,
      unansweredObjectiveQuestions,
      totalEssayQuestions: essayItems.length,
    },
  };
}
