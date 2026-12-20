import type { ExamType, SourceType, SubjectCode } from "@/types/exam";

export interface SubjectMeta {
  code: SubjectCode;
  name: string;
  shortName: string;
  supportedExams: ExamType[];
}

export const SUBJECTS: SubjectMeta[] = [
  { code: "TOAN", name: "Toán học", shortName: "Toán", supportedExams: ["THPT", "SPT"] },
  { code: "VAN", name: "Ngữ văn", shortName: "Ngữ văn", supportedExams: ["THPT", "SPT"] },
  { code: "ANH", name: "Tiếng Anh", shortName: "Tiếng Anh", supportedExams: ["THPT", "SPT"] },
  { code: "LY", name: "Vật lí", shortName: "Vật lí", supportedExams: ["THPT", "SPT"] },
  { code: "HOA", name: "Hóa học", shortName: "Hóa học", supportedExams: ["THPT", "SPT"] },
  { code: "SINH", name: "Sinh học", shortName: "Sinh học", supportedExams: ["THPT", "SPT"] },
  { code: "SU", name: "Lịch sử", shortName: "Lịch sử", supportedExams: ["THPT", "SPT"] },
  { code: "DIA", name: "Địa lí", shortName: "Địa lí", supportedExams: ["THPT", "SPT"] },
  {
    code: "GDKTPL",
    name: "Giáo dục Kinh tế & Pháp luật",
    shortName: "GDKTPL",
    supportedExams: ["THPT", "SPT"],
  },
  { code: "TIN", name: "Tin học", shortName: "Tin học", supportedExams: ["THPT"] },
  {
    code: "CONG_NGHE_CN",
    name: "Công nghệ (Công nghiệp)",
    shortName: "CN Công nghiệp",
    supportedExams: ["THPT"],
  },
  {
    code: "CONG_NGHE_NN",
    name: "Công nghệ (Nông nghiệp)",
    shortName: "CN Nông nghiệp",
    supportedExams: ["THPT"],
  },
];

export const SUBJECT_MAP: Record<SubjectCode, SubjectMeta> = SUBJECTS.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<SubjectCode, SubjectMeta>
);

export function getSubjectName(code: SubjectCode): string {
  return SUBJECT_MAP[code]?.name ?? code;
}

export function getExamTypeLabel(examType: ExamType): string {
  return examType === "SPT" ? "SPT 2027 (ĐHSP HN)" : "Tốt nghiệp THPT (GDPT 2018)";
}

export function getSourceLabel(sourceType?: SourceType, sourceLabel?: string): string {
  if (sourceLabel && sourceLabel.trim().length > 0) {
    return sourceLabel;
  }
  switch (sourceType) {
    case "BO_GD":
      return "Đề tham khảo Bộ GD&ĐT";
    case "DHSP_HN":
      return "Đề phát triển SPT (ĐHSP HN)";
    case "SO_TRUONG":
      return "Đề Trường / Sở GD&ĐT";
    case "AI_WEEKLY":
      return "Đề luyện tập hàng tuần";
    default:
      return "Đề thi mẫu";
  }
}
