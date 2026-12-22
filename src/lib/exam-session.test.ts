import { describe, expect, it } from "vitest";
import {
  computeElapsedSeconds,
  computeRemainingSeconds,
  createSessionToken,
  verifySessionToken,
} from "./exam-session";

describe("exam-session (đồng hồ do máy chủ kiểm soát)", () => {
  const secret = "test-secret";

  it("token hợp lệ được xác thực và trả lại thời điểm bắt đầu", () => {
    const t = createSessionToken("de-1", 1_700_000_000_000, secret);
    expect(verifySessionToken("de-1", t, secret)).toBe(1_700_000_000_000);
  });

  it("từ chối token bị sửa giờ, sai đề hoặc sai khóa", () => {
    const t = createSessionToken("de-1", 1_700_000_000_000, secret);
    const forged = t.replace("1700000000000", "1800000000000");
    expect(verifySessionToken("de-1", forged, secret)).toBeNull();
    expect(verifySessionToken("de-2", t, secret)).toBeNull();
    expect(verifySessionToken("de-1", t, "other")).toBeNull();
    expect(verifySessionToken("de-1", "rac", secret)).toBeNull();
    expect(verifySessionToken("de-1", undefined, secret)).toBeNull();
  });

  it("tính thời gian còn lại / đã dùng theo giờ máy chủ", () => {
    const start = 1_000_000;
    expect(computeRemainingSeconds(start, 600, start + 100_000)).toBe(500);
    expect(computeRemainingSeconds(start, 600, start + 999_000_000)).toBe(0);
    expect(computeElapsedSeconds(start, 600, start + 100_000)).toBe(100);
    expect(computeElapsedSeconds(start, 600, start + 999_000_000)).toBe(600);
  });
});
