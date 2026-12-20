"use client";

import { useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { IconCheck, IconCopy } from "./icons";

function extractText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object" && "props" in (node as any)) {
    return extractText((node as any).props.children);
  }
  return "";
}

function CodePre({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const text = extractText(children);
  const langMatch = (() => {
    const codeEl = Array.isArray(children) ? children.find((c: any) => c?.props?.className) : null;
    const cls: string = codeEl?.props?.className ?? "";
    return /language-([\w+-]+)/.exec(cls)?.[1] ?? "";
  })();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative group">
      {langMatch && (
        <span className="absolute top-2 left-3 text-[10px] font-bold uppercase tracking-wider muted">
          {langMatch}
        </span>
      )}
      <button
        onClick={copy}
        className="absolute top-1.5 right-1.5 btn btn-ghost btn-sm opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
        aria-label="Copy code"
      >
        {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
      </button>
      <pre className="pt-6">{children}</pre>
    </div>
  );
}

export default function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: CodePre,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
