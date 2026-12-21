"use client";

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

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
          table: ({ children }) => (
            <div className="math-table-wrap my-3.5 w-full overflow-x-auto">
              <table className="w-full min-w-max border-collapse border border-slate-300 bg-white text-sm text-slate-800">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-slate-100 text-slate-900">{children}</thead>
          ),
          tbody: ({ children }) => <tbody className="bg-white">{children}</tbody>,
          tr: ({ children }) => (
            <tr className="even:bg-slate-50/50">{children}</tr>
          ),
          th: ({ children, style }) => (
            <th
              style={style}
              className="border border-slate-300 bg-slate-100 px-3.5 py-2 text-center font-semibold text-slate-900 first:text-left whitespace-nowrap"
            >
              {children}
            </th>
          ),
          td: ({ children, style }) => (
            <td
              style={style}
              className="border border-slate-300 px-3.5 py-2 text-center text-slate-800 first:text-left"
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
