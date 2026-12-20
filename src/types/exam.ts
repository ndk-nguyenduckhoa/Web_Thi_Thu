export type ExamType = "THPT" | "SPT";

export type SubjectCode =
  | "TOAN"
  | "VAN"
  | "ANH"
  | "LY"
  | "HOA"
  | "SINH"
  | "SU"
  | "DIA"
  | "GDKTPL"
  | "TIN"
  | "CONG_NGHE_CN"
  | "CONG_NGHE_NN";

export type SourceType = "SO_TRUONG" | "BO_GD" | "DHSP_HN" | "AI_WEEKLY";

export type SectionPhase = "OBJECTIVE" | "ESSAY";

export type TrueFalseStatementId = "a" | "b" | "c" | "d";

export interface McqQuestion {
  id: string;
  number: number;
  type: "mcq";
  content: string;
  imageUrl?: string | null;
  options: [string, string, string, string] | string[];
  answer: number;
  points: number;
  explanation?: string;
}

export interface TrueFalseStatement {
  id: TrueFalseStatementId;
  content: string;
  answer: boolean;
}

export interface TrueFalseQuestion {
  id: string;
  number: number;
  type: "true_false";
  content: string;
  imageUrl?: string | null;
  statements: TrueFalseStatement[];
  explanation?: string;
}

export interface ShortAnswerQuestion {
  id: string;
  number: number;
  type: "short_answer";
  content: string;
  imageUrl?: string | null;
  maxLength?: number;
  acceptedAnswers: string[];
  points: number;
  explanation?: string;
}

export type SubQuestion =
  | McqQuestion
  | TrueFalseQuestion
  | ShortAnswerQuestion;

export interface PassageGroupQuestion {
  id: string;
  type: "passage_group";
  title?: string;
  passage: string;
  imageUrl?: string | null;
  subQuestions: SubQuestion[];
}

export interface EssayRubricItem {
  step: string;
  points: number;
}

export interface EssayQuestion {
  id: string;
  number: number;
  type: "essay";
  content: string;
  imageUrl?: string | null;
  allowTextInput?: boolean;
  allowImageUpload?: boolean;
  maxPoints: number;
  rubric: EssayRubricItem[];
  sampleAnswer: string;
}

export type ExamQuestion =
  | McqQuestion
  | TrueFalseQuestion
  | ShortAnswerQuestion
  | PassageGroupQuestion
  | EssayQuestion;

export interface ExamSection {
  id: string;
  title: string;
  description?: string;
  phase: SectionPhase;
  questions: ExamQuestion[];
}

export interface Exam {
  id: string;
  title: string;
  examType: ExamType;
  subject: SubjectCode;
  sourceType?: SourceType;
  sourceLabel?: string;
  durationMinutes: number;
  lockObjectiveOnEssay?: boolean;
  sections: ExamSection[];
}

// ============================================================
// Client-safe (sanitized) types — strictly NO answer/explanation/rubric/sampleAnswer
// ============================================================

export interface ClientMcqQuestion {
  id: string;
  number: number;
  type: "mcq";
  content: string;
  imageUrl?: string | null;
  options: string[];
  points: number;
}

export interface ClientTrueFalseStatement {
  id: TrueFalseStatementId;
  content: string;
}

export interface ClientTrueFalseQuestion {
  id: string;
  number: number;
  type: "true_false";
  content: string;
  imageUrl?: string | null;
  statements: ClientTrueFalseStatement[];
}

export interface ClientShortAnswerQuestion {
  id: string;
  number: number;
  type: "short_answer";
  content: string;
  imageUrl?: string | null;
  maxLength: number;
  points: number;
}

export type ClientSubQuestion =
  | ClientMcqQuestion
  | ClientTrueFalseQuestion
  | ClientShortAnswerQuestion;

export interface ClientPassageGroupQuestion {
  id: string;
  type: "passage_group";
  title?: string;
  passage: string;
  imageUrl?: string | null;
  subQuestions: ClientSubQuestion[];
}

export interface ClientEssayQuestion {
  id: string;
  number: number;
  type: "essay";
  content: string;
  imageUrl?: string | null;
  allowTextInput: boolean;
  allowImageUpload: boolean;
  maxPoints: number;
}

export type ClientExamQuestion =
  | ClientMcqQuestion
  | ClientTrueFalseQuestion
  | ClientShortAnswerQuestion
  | ClientPassageGroupQuestion
  | ClientEssayQuestion;

export interface ClientExamSection {
  id: string;
  title: string;
  description?: string;
  phase: SectionPhase;
  questions: ClientExamQuestion[];
}

export interface ClientExam {
  id: string;
  title: string;
  examType: ExamType;
  subject: SubjectCode;
  sourceType?: SourceType;
  sourceLabel?: string;
  durationMinutes: number;
  lockObjectiveOnEssay: boolean;
  sections: ClientExamSection[];
}

export interface ExamSummary {
  id: string;
  title: string;
  examType: ExamType;
  subject: SubjectCode;
  sourceType?: SourceType;
  sourceLabel?: string;
  durationMinutes: number;
  lockObjectiveOnEssay: boolean;
  questionCount: number;
  objectiveCount: number;
  essayCount: number;
  hasEssay: boolean;
  sectionCount: number;
}

// ============================================================
// User answers & Grading results
// ============================================================

export type TrueFalseUserAnswer = Partial<Record<TrueFalseStatementId, boolean>>;

export interface EssayUserAnswer {
  text?: string;
  imageDataUrl?: string | null;
  imageName?: string | null;
  imageStoragePath?: string | null;
}

export type UserAnswerValue =
  | number
  | TrueFalseUserAnswer
  | string
  | EssayUserAnswer
  | null
  | undefined;

export type ExamAnswersMap = Record<string, UserAnswerValue>;

export interface PassageContextInfo {
  groupId: string;
  title?: string;
  passage: string;
  imageUrl?: string | null;
}

export interface GradedMcqItem {
  questionId: string;
  number: number;
  sectionId: string;
  sectionTitle: string;
  type: "mcq";
  content: string;
  imageUrl?: string | null;
  options: string[];
  userAnswer: number | null;
  correctAnswer: number;
  pointsEarned: number;
  maxPoints: number;
  isCorrect: boolean;
  isAnswered: boolean;
  explanation?: string;
  passageContext?: PassageContextInfo;
}

export interface GradedTrueFalseStatementDetail {
  id: TrueFalseStatementId;
  content: string;
  userAnswer: boolean | null;
  correctAnswer: boolean;
  isCorrect: boolean;
}

export interface GradedTrueFalseItem {
  questionId: string;
  number: number;
  sectionId: string;
  sectionTitle: string;
  type: "true_false";
  content: string;
  imageUrl?: string | null;
  statements: GradedTrueFalseStatementDetail[];
  correctStatementCount: number;
  pointsEarned: number;
  maxPoints: number;
  isCorrect: boolean;
  isAnswered: boolean;
  explanation?: string;
  passageContext?: PassageContextInfo;
}

export interface GradedShortAnswerItem {
  questionId: string;
  number: number;
  sectionId: string;
  sectionTitle: string;
  type: "short_answer";
  content: string;
  imageUrl?: string | null;
  userAnswer: string;
  normalizedUserAnswer: string;
  acceptedAnswers: string[];
  pointsEarned: number;
  maxPoints: number;
  isCorrect: boolean;
  isAnswered: boolean;
  explanation?: string;
  passageContext?: PassageContextInfo;
}

export type GradedObjectiveItem =
  | GradedMcqItem
  | GradedTrueFalseItem
  | GradedShortAnswerItem;

export interface GradedEssayItem {
  questionId: string;
  number: number;
  sectionId: string;
  sectionTitle: string;
  type: "essay";
  content: string;
  imageUrl?: string | null;
  maxPoints: number;
  userAnswer: EssayUserAnswer;
  rubric: EssayRubricItem[];
  sampleAnswer: string;
}

export interface GradeSummaryCounts {
  totalObjectiveQuestions: number;
  answeredObjectiveQuestions: number;
  correctObjectiveQuestions: number;
  partialObjectiveQuestions: number;
  incorrectObjectiveQuestions: number;
  unansweredObjectiveQuestions: number;
  totalEssayQuestions: number;
}

export interface GradeExamResult {
  examId: string;
  examTitle: string;
  examType: ExamType;
  subject: SubjectCode;
  hasEssay: boolean;
  lockObjectiveOnEssay: boolean;
  objectiveScore: number;
  objectiveMaxScore: number;
  essayMaxScore: number;
  objectiveItems: GradedObjectiveItem[];
  essayItems: GradedEssayItem[];
  summary: GradeSummaryCounts;
}

// ============================================================
// Phase 2: History, Leaderboard & Admin types
// ============================================================

export interface AttemptSummary {
  id: string;
  examId: string;
  examTitle: string;
  examType: ExamType;
  subject: SubjectCode;
  objectiveScore: number;
  maxObjectiveScore: number;
  durationSeconds: number;
  createdAt: string;
  hasEssay: boolean;
}

export interface LeaderboardEntry {
  id: string;
  rank: number;
  studentName: string;
  objectiveScore: number;
  maxObjectiveScore: number;
  durationSeconds: number;
  createdAt: string;
}

export interface AdminExamRecord extends ExamSummary {
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// Phase 3: AI Essay Grading (ONLY for type === "essay")
// ============================================================

export type EssayRubricStatus = "DAT" | "MOT_PHAN" | "CHUA_DAT";

export interface EssayRubricBreakdownItem {
  step: string;
  maxPoints: number;
  awardedPoints: number;
  status: EssayRubricStatus;
  comment: string;
}

export interface EssayQuestionAiGrade {
  questionId: string;
  number: number;
  estimatedScore: number;
  maxPoints: number;
  rubricBreakdown: EssayRubricBreakdownItem[];
  strengths: string[];
  missingOrErrors: string[];
  overallFeedback: string;
  skippedNoSubmission?: boolean;
}

export interface AttemptEssayGradingResult {
  examId: string;
  totalEstimatedScore: number;
  totalMaxScore: number;
  gradedAt: string;
  model: string;
  disclaimer: string;
  questions: EssayQuestionAiGrade[];
}

export interface AiEssayQuotaInfo {
  limit: number;
  usedToday: number;
  remaining: number;
  isAdmin: boolean;
}


