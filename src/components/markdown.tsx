"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

// Styled elements for AI replies: bold, lists, clickable links (new tab), small headings, tables.
// react-markdown renders no raw HTML and drops unsafe link protocols (javascript: etc.).
const components: Components = {
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold break-words text-primary-text underline underline-offset-2 hover:no-underline"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  ul: ({ children }) => <ul className="my-1.5 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  h1: ({ children }) => (
    <p className="mt-2.5 mb-1 font-heading text-[15px] font-bold first:mt-0">{children}</p>
  ),
  h2: ({ children }) => (
    <p className="mt-2.5 mb-1 font-heading text-[15px] font-bold first:mt-0">{children}</p>
  ),
  h3: ({ children }) => <p className="mt-2 mb-1 font-bold first:mt-0">{children}</p>,
  h4: ({ children }) => <p className="mt-2 mb-1 font-bold first:mt-0">{children}</p>,
  code: ({ children }) => (
    <code className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{children}</code>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-1.5 border-l-4 border-border pl-3 text-muted-foreground">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b-2 border-ink px-2 py-1 text-left font-bold">{children}</th>
  ),
  td: ({ children }) => <td className="border-b border-border px-2 py-1">{children}</td>,
  hr: () => <hr className="my-2 border-border" />,
};

/** Renders an AI reply written in Markdown. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("text-sm leading-relaxed break-words", className)}>
      {/* skipHtml: raw HTML in an AI reply is dropped, never rendered (XSS-safe); only Markdown is shown. */}
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
}
