"use client";

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { ZoomableImage } from "@/components/ImageLightbox";

interface MathTextProps {
  content: string;
  inline?: boolean;
  className?: string;
}

export function MathText({ content, inline = false, className = "" }: MathTextProps) {
  if (!content) {
    return null;
  }

  return (
    <div
      className={`math-content leading-relaxed ${inline ? "inline [&>p]:inline" : "block"} ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) => (inline ? <span>{children}</span> : <p>{children}</p>),
          img: ({ src, alt }) => {
            if (typeof src !== "string" || !src.trim()) return null;
            return (
              <ZoomableImage
                src={src}
                alt={alt || "Hình minh họa đề thi"}
                className="my-2 max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
              />
            );
          },
          table: ({ children }) => (
            <div className="math-table-wrap scrollbar-subtle my-4 w-full overflow-x-auto rounded-lg border border-slate-300 bg-white">
              <table className="w-full min-w-max border-collapse border-slate-300 bg-white text-sm text-ink">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-subtle text-ink">{children}</thead>
          ),
          tbody: ({ children }) => <tbody className="bg-white">{children}</tbody>,
          tr: ({ children }) => (
            <tr className="even:bg-slate-50/60">{children}</tr>
          ),
          th: ({ children, style }) => (
            <th
              style={style}
              className="whitespace-nowrap border border-slate-300 bg-subtle px-3.5 py-2.5 text-center font-semibold text-ink first:text-left"
            >
              {children}
            </th>
          ),
          td: ({ children, style }) => (
            <td
              style={style}
              className="border border-slate-300 px-3.5 py-2.5 text-center text-ink tabular-nums first:text-left"
            >
              {children}
            </td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
