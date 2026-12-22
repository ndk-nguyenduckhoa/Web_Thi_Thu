import { describe, expect, it } from "vitest";
import {
  displayExamTitle,
  getExamTypeBadge,
  getExamTypeLabel,
  normalizeExamLabel,
} from "./exam-labels";
import { matchesSearch, normalizeSearchText } from "./search";

describe("normalizeExamLabel", () => {
  it("bỏ năm khỏi nhãn THPT / SPT", () => {
    expect(normalizeExamLabel("THPT 2018")).toBe("THPT");
    expect(normalizeExamLabel("THPT GDPT 2018")).toBe("THPT");
    expect(normalizeExamLabel("SPT 2027")).toBe("SPT");
    expect(normalizeExamLabel("Tốt nghiệp THPT (GDPT 2018)")).toBe("Tốt nghiệp THPT");
    expect(normalizeExamLabel("THPT (GDPT 2018) & SPT 2027")).toBe("THPT & SPT");
  });

  it("không đụng tới năm của đề (2026) hay chuỗi rỗng", () => {
    expect(displayExamTitle("Đề thi thử Tốt nghiệp THPT 2026 — Toán")).toBe(
      "Đề thi thử Tốt nghiệp THPT 2026 — Toán"
    );
    expect(displayExamTitle("Đề (SPT 2027) Toán")).toBe("Đề (SPT) Toán");
    expect(normalizeExamLabel(undefined)).toBe("");
  });

  it("nhãn loại đề không có năm", () => {
    expect(getExamTypeBadge("THPT")).toBe("THPT");
    expect(getExamTypeBadge("SPT")).toBe("SPT");
    expect(getExamTypeLabel("THPT")).toBe("Tốt nghiệp THPT");
    expect(getExamTypeLabel("SPT")).not.toMatch(/\d{4}/);
  });
});

describe("tìm kiếm tiếng Việt không dấu", () => {
  it("chuẩn hóa dấu và chữ đ", () => {
    expect(normalizeSearchText("Địa lí — Đề số 1")).toBe("dia li — de so 1");
  });

  it("khớp theo mọi từ khóa, không phân biệt dấu/hoa thường", () => {
    const hay = "Đề kiểm tra cuối HK1 Toán 12 — Sở GD&ĐT Hà Nội";
    expect(matchesSearch(hay, "toan ha noi")).toBe(true);
    expect(matchesSearch(hay, "TOÁN hà nội")).toBe(true);
    expect(matchesSearch(hay, "quang ninh")).toBe(false);
    expect(matchesSearch(hay, "   ")).toBe(true);
  });
});
