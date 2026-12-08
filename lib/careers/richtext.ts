import { createElement, type ReactNode } from "react";

/**
 * "Light text" for job descriptions: a blank line separates paragraphs and
 * lines starting with "- " form a bullet list. Nothing else is interpreted,
 * so no HTML from the database ever reaches the page.
 */

type Block = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

export function parseLightText(input: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of input.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    let para: string[] = [];
    let list: string[] = [];
    const flushPara = () => {
      if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
      para = [];
    };
    const flushList = () => {
      if (list.length) blocks.push({ kind: "ul", items: list });
      list = [];
    };
    for (const line of lines) {
      if (/^[-*•]\s+/.test(line)) {
        flushPara();
        list.push(line.replace(/^[-*•]\s+/, ""));
      } else {
        flushList();
        para.push(line);
      }
    }
    flushPara();
    flushList();
  }
  return blocks;
}

export function lightTextToReact(input: string, className?: { p?: string; ul?: string }): ReactNode[] {
  return parseLightText(input).map((b, i) =>
    b.kind === "p"
      ? createElement("p", { key: i, className: className?.p }, b.text)
      : createElement(
          "ul",
          { key: i, className: className?.ul },
          b.items.map((item, j) => createElement("li", { key: j }, item)),
        ),
  );
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function lightTextToHtml(input: string): string {
  return parseLightText(input)
    .map((b) =>
      b.kind === "p" ? `<p>${escapeHtml(b.text)}</p>` : `<ul>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`,
    )
    .join("");
}

export function listToHtml(title: string, items: string[]): string {
  if (!items.length) return "";
  return `<h3>${escapeHtml(title)}</h3><ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`;
}
