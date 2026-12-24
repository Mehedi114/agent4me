import type { ReactNode } from "react";

/**
 * Tiny, safe markdown-ish renderer for chat answers.
 * Builds React text nodes only — model output can never inject HTML.
 * Handles: ```code fences```, # headings, - / 1. lists, **bold**,
 * *italic*, `inline code`, [links](https://…).
 */

function inline(text: string, key: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0;
  let n = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("`")) {
      nodes.push(
        <code key={`${key}-c${n++}`} className="md-code">
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("**")) {
      nodes.push(<strong key={`${key}-b${n++}`}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("[")) {
      const mm = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (mm) {
        nodes.push(
          <a key={`${key}-a${n++}`} href={mm[2]} target="_blank" rel="noopener noreferrer" className="md-a">
            {mm[1]}
          </a>
        );
      } else {
        nodes.push(tok);
      }
    } else {
      nodes.push(<em key={`${key}-i${n++}`}>{tok.slice(1, -1)}</em>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function formatMessage(text: string): ReactNode[] {
  if (!text) return [];
  const out: ReactNode[] = [];
  const parts = text.split("```");

  parts.forEach((part, i) => {
    // odd index = inside a code fence
    if (i % 2 === 1) {
      const nl = part.indexOf("\n");
      const body = nl >= 0 && /^[a-zA-Z0-9+#.-]{1,20}\n/.test(part) ? part.slice(nl + 1) : part;
      out.push(
        <pre key={`pre${i}`} className="md-pre">
          {body.replace(/\n$/, "")}
        </pre>
      );
      return;
    }

    const lines = part.split("\n");
    let items: ReactNode[] = [];
    let listN = 0;
    const flush = () => {
      if (items.length) {
        out.push(
          <ul key={`ul${i}-${listN++}`} className="md-ul">
            {items}
          </ul>
        );
        items = [];
      }
    };

    lines.forEach((line, li) => {
      const key = `${i}-${li}`;
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        flush();
        const lvl = Math.min(h[1].length, 4);
        const Tag = (`h${lvl}` as "h1" | "h2" | "h3" | "h4");
        out.push(<Tag key={key}>{inline(h[2], key)}</Tag>);
      } else if (/^\s*[-*+]\s+/.test(line)) {
        items.push(<li key={key}>{inline(line.replace(/^\s*[-*+]\s+/, ""), key)}</li>);
      } else if (/^\s*\d+[.)]\s+/.test(line)) {
        items.push(<li key={key}>{inline(line.replace(/^\s*\d+[.)]\s+/, ""), key)}</li>);
      } else if (line.trim() === "") {
        flush();
      } else {
        flush();
        out.push(
          <p key={key} className="md-p">
            {inline(line, key)}
          </p>
        );
      }
    });
    flush();
  });

  return out;
}
