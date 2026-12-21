import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MathText } from "./MathText";

describe("MathText — GFM tables & KaTeX rendering", () => {
  it("renders statistical Markdown tables (Q9/Q14/Q19 format) with borders, alignment, and horizontal scroll wrapper", () => {
    const markdown = [
      "Thời gian tự học ở nhà mỗi ngày của 40 học sinh lớp 12 được thống kê trong bảng sau:",
      "",
      "| Thời gian (phút) | [20; 40) | [40; 60) | [60; 80) | [80; 100) | [100; 120) |",
      "| :--- | :---: | :---: | :---: | :---: | :---: |",
      "| **Số học sinh** | 4 | 9 | 14 | 9 | 4 |",
      "",
      "Khoảng biến thiên của mẫu số liệu ghép nhóm trên bằng",
    ].join("\n");

    const html = renderToStaticMarkup(React.createElement(MathText, { content: markdown }));

    expect(html).toContain("<table");
    expect(html).toContain("<thead");
    expect(html).toContain("<tbody");
    expect(html).toContain("<th");
    expect(html).toContain("<td");
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("border-collapse");
    expect(html).toContain("border-slate-300");
    expect(html).toContain("text-align:center");
    expect(html).toContain("text-align:left");
    expect(html).toContain("[20; 40)");
    expect(html).not.toContain("| :--- |");
  });

  it("renders KaTeX formulas alongside and inside Markdown table cells", () => {
    const markdown = [
      "Xét bảng giá trị của hàm số $y = f(x)$:",
      "",
      "| $x$ | $-1$ | $0$ | $1$ |",
      "| :--- | :---: | :---: | :---: |",
      "| $f(x)$ | $3$ | $1$ | $-1$ |",
    ].join("\n");

    const html = renderToStaticMarkup(React.createElement(MathText, { content: markdown }));

    expect(html).toContain("<table");
    expect(html).toContain("katex");
    expect(html).not.toContain("| :--- |");
  });
});
