import { describe, expect, it } from "vitest";
import { formatDuration, formatScore, wrapLines } from "./result-image";

describe("result-image helpers", () => {
  const measure = (t: string) => t.length * 10;

  it("ngắt dòng và cắt bớt bằng dấu … khi quá số dòng", () => {
    expect(wrapLines(measure, "aa bb cc", 1000, 3)).toEqual(["aa bb cc"]);
    expect(wrapLines(measure, "aaaa bbbb cccc dddd", 50, 2)).toEqual(["aaaa", "bbbb…"]);
  });

  it("định dạng điểm và thời gian", () => {
    expect(formatScore(7.25)).toBe("7,25");
    expect(formatScore(8)).toBe("8");
    expect(formatDuration(95)).toBe("1 phút 35 giây");
    expect(formatDuration(5400)).toBe("1 giờ 30 phút");
  });
});
