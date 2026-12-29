import { Fragment, type ReactNode } from "react";

interface MarkdownContentProps {
  content: string;
  onToast: (message: string) => void;
}

const inlineTokenPattern = /(`[^`\n]+`|\[[^\]\n]+\]\([^)]*\)|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|_[^_\n]+_)/g;

function safeLinkTarget(rawTarget: string): string | null {
  const target = rawTarget.trim();
  if (!target || /[\u0000-\u001f]/.test(target)) return null;
  if (/^(https?:|mailto:)/i.test(target)) return target;
  if (target.startsWith("#") || target.startsWith("./") || target.startsWith("../")) return target;
  if (target.startsWith("/") && !target.startsWith("//")) return target;
  return null;
}

function renderInline(source: string, keyPrefix: string): ReactNode[] {
  const output: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;

  for (const match of source.matchAll(inlineTokenPattern)) {
    const token = match[0];
    const start = match.index ?? 0;
    if (start > lastIndex) output.push(source.slice(lastIndex, start));

    let rendered: ReactNode = token;
    if (token.startsWith("`")) {
      rendered = <code className="markdown-inline-code">{token.slice(1, -1)}</code>;
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)$/);
      const safeTarget = linkMatch ? safeLinkTarget(linkMatch[2]) : null;
      if (linkMatch && safeTarget) {
        const external = /^https?:/i.test(safeTarget);
        rendered = (
          <a
            href={safeTarget}
            title={linkMatch[3]}
            target={external ? "_blank" : undefined}
            rel={external ? "noreferrer noopener" : undefined}
          >
            {renderInline(linkMatch[1], `${keyPrefix}-link-${tokenIndex}`)}
          </a>
        );
      }
    } else if (token.startsWith("**") || token.startsWith("__")) {
      rendered = <strong>{token.slice(2, -2)}</strong>;
    } else if (token.startsWith("~~")) {
      rendered = <del>{token.slice(2, -2)}</del>;
    } else if (token.startsWith("*") || token.startsWith("_")) {
      rendered = <em>{token.slice(1, -1)}</em>;
    }

    output.push(<Fragment key={`${keyPrefix}-${tokenIndex}`}>{rendered}</Fragment>);
    tokenIndex += 1;
    lastIndex = start + token.length;
  }

  if (lastIndex < source.length) output.push(source.slice(lastIndex));
  return output;
}

async function copyCode(code: string, onToast: (message: string) => void) {
  try {
    await window.navigator.clipboard.writeText(code);
    onToast("Code copied to clipboard.");
  } catch {
    onToast("Could not access the clipboard. Check Xyloraq's clipboard permission and try again.");
  }
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function isTableDelimiter(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 1 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isFence(line: string): boolean {
  return /^ {0,3}(`{3,}|~{3,})/.test(line);
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  const nextLine = lines[index + 1] ?? "";
  return (
    /^ {0,3}#{1,6}\s+/.test(line)
    || isFence(line)
    || /^ {0,3}(?:[-*_]\s*){3,}$/.test(line)
    || /^ {0,3}>/.test(line)
    || /^ {0,3}[-+*]\s+/.test(line)
    || /^ {0,3}\d+[.)]\s+/.test(line)
    || /^ {0,3}:::xyloraq-attachment\s+/.test(line)
    || (line.includes("|") && isTableDelimiter(nextLine))
  );
}

interface ParsedMarkdownList {
  element: ReactNode;
  nextIndex: number;
}

interface ParsedMarkdownListItem {
  content: string;
  taskState: "complete" | "open" | null;
  children: ReactNode[];
}

function parseListMarker(line: string) {
  const normalized = line.replace(/\t/g, "  ");
  const match = normalized.match(/^( *)([-+*]|\d+[.)])\s+(.+)$/);
  if (!match) return null;
  return {
    indent: match[1].length,
    marker: match[2],
    ordered: /^\d/.test(match[2]),
    content: match[3],
  };
}

function renderMarkdownList(
  lines: string[],
  startIndex: number,
  keyPrefix: string,
): ParsedMarkdownList | null {
  const firstMarker = parseListMarker(lines[startIndex] ?? "");
  if (!firstMarker) return null;

  const baseIndent = firstMarker.indent;
  const ordered = firstMarker.ordered;
  const orderedStart = ordered ? Number.parseInt(firstMarker.marker, 10) : 1;
  const items: ParsedMarkdownListItem[] = [];
  let index = startIndex;

  while (index < lines.length) {
    const marker = parseListMarker(lines[index]);
    if (!marker || marker.indent < baseIndent) break;

    if (marker.indent > baseIndent) {
      const previousItem = items.at(-1);
      if (!previousItem) break;
      const nested = renderMarkdownList(lines, index, `${keyPrefix}-nested-${items.length}`);
      if (!nested || nested.nextIndex <= index) break;
      previousItem.children.push(nested.element);
      index = nested.nextIndex;
      continue;
    }

    if (marker.ordered !== ordered) break;
    items.push({
      content: marker.content.replace(/^\[([ xX])\]\s+/, ""),
      taskState: /^\[([ xX])\]\s+/.test(marker.content)
        ? (marker.content.match(/^\[([ xX])\]/)?.[1].toLowerCase() === "x" ? "complete" : "open")
        : null,
      children: [],
    });
    index += 1;
  }

  if (items.length === 0) return null;

  const renderedItems = items.map((item, itemIndex) => (
    <li className={item.taskState ? "markdown-task-list-item" : undefined} key={`${keyPrefix}-item-${itemIndex}`}>
      {item.taskState && (
        <span
          className={`markdown-task-checkbox ${item.taskState === "complete" ? "is-complete" : "is-open"}`}
          role="img"
          aria-label={item.taskState === "complete" ? "Completed" : "Not completed"}
        >
          {item.taskState === "complete" ? "✓" : ""}
        </span>
      )}
      {renderInline(item.content, `${keyPrefix}-inline-${itemIndex}`)}
      {item.children}
    </li>
  ));

  return {
    element: ordered
      ? <ol start={orderedStart === 1 ? undefined : orderedStart}>{renderedItems}</ol>
      : <ul>{renderedItems}</ul>,
    nextIndex: index,
  };
}

function renderBlocks(source: string, keyPrefix: string, onToast: (message: string) => void): ReactNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockIndex = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const attachmentMatch = line.match(/^ {0,3}:::xyloraq-attachment ([A-Za-z0-9_-]{1,128}) (\S+) ([A-Za-z0-9]+)\s*$/);
    if (attachmentMatch) {
      const attachmentId = attachmentMatch[1];
      const endMarker = ":::xyloraq-end " + attachmentId;
      const endIndex = lines.findIndex((candidate, candidateIndex) =>
        candidateIndex > index && candidate.trim() === endMarker,
      );
      if (endIndex > index) {
        let fileName = attachmentMatch[2];
        try { fileName = decodeURIComponent(fileName); } catch { /* keep encoded name */ }
        const extension = attachmentMatch[3].toUpperCase();
        const fileContent = lines.slice(index + 1, endIndex).join("\n");
        blocks.push(
          <details className="markdown-attachment-block" key={keyPrefix + "-attachment-" + blockIndex}>
            <summary>
              <span className="markdown-attachment-mark" aria-hidden="true">FILE</span>
              <span className="markdown-attachment-summary">
                <strong>{fileName}</strong>
                <small>{extension} · attached local reference</small>
              </span>
            </summary>
            <pre><code>{fileContent}</code></pre>
          </details>,
        );
        index = endIndex + 1;
        blockIndex += 1;
        continue;
      }
    }

    const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})\s*([^\s`~]*)?.*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const language = (fenceMatch[2] ?? "").replace(/[^a-zA-Z0-9_+-]/g, "");
      const closingPattern = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
      index += 1;
      const codeLines: string[] = [];
      while (index < lines.length && !closingPattern.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const code = codeLines.join("\n");
      blocks.push(
        <section className="markdown-code-card" key={`${keyPrefix}-block-${blockIndex}`}>
          <div className="markdown-code-toolbar">
            <span>{language || "Code"}</span>
            <button type="button" onClick={() => void copyCode(code, onToast)} aria-label="Copy code block">
              Copy code
            </button>
          </div>
          <pre className="markdown-code-block">
            <code className={language ? `language-${language}` : undefined}>{code}</code>
          </pre>
        </section>,
      );
      blockIndex += 1;
      continue;
    }

    const headingMatch = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `${keyPrefix}-heading-${blockIndex}`);
      const heading = level === 1
        ? <h1>{content}</h1>
        : level === 2
          ? <h2>{content}</h2>
          : level === 3
            ? <h3>{content}</h3>
            : level === 4
              ? <h4>{content}</h4>
              : level === 5
                ? <h5>{content}</h5>
                : <h6>{content}</h6>;
      blocks.push(<Fragment key={`${keyPrefix}-block-${blockIndex}`}>{heading}</Fragment>);
      index += 1;
      blockIndex += 1;
      continue;
    }

    if (/^ {0,3}(?:[-*_]\s*){3,}$/.test(line)) {
      blocks.push(<hr key={`${keyPrefix}-block-${blockIndex}`} />);
      index += 1;
      blockIndex += 1;
      continue;
    }

    if (index + 1 < lines.length && line.includes("|") && isTableDelimiter(lines[index + 1])) {
      const headers = splitTableRow(line);
      const alignments = splitTableRow(lines[index + 1]).map((cell): "left" | "center" | "right" => {
        if (cell.startsWith(":") && cell.endsWith(":")) return "center";
        if (cell.endsWith(":")) return "right";
        return "left";
      });
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim() && lines[index].includes("|")) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      blocks.push(
        <div className="markdown-table-scroll" key={`${keyPrefix}-block-${blockIndex}`}>
          <table>
            <thead>
              <tr>{headers.map((cell, cellIndex) => <th key={cellIndex} style={{ textAlign: alignments[cellIndex] ?? "left" }}>{renderInline(cell, `${keyPrefix}-th-${blockIndex}-${cellIndex}`)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {headers.map((_, cellIndex) => <td key={cellIndex} style={{ textAlign: alignments[cellIndex] ?? "left" }}>{renderInline(row[cellIndex] ?? "", `${keyPrefix}-td-${blockIndex}-${rowIndex}-${cellIndex}`)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      blockIndex += 1;
      continue;
    }

    const parsedList = renderMarkdownList(lines, index, `${keyPrefix}-list-${blockIndex}`);
    if (parsedList) {
      blocks.push(parsedList.element);
      index = parsedList.nextIndex;
      blockIndex += 1;
      continue;
    }

    if (/^ {0,3}>/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^ {0,3}>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote key={`${keyPrefix}-block-${blockIndex}`}>
          {renderBlocks(quoteLines.join("\n"), `${keyPrefix}-quote-${blockIndex}`, onToast)}
        </blockquote>,
      );
      blockIndex += 1;
      continue;
    }

    const paragraphLines = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines, index)) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    blocks.push(
      <p key={`${keyPrefix}-block-${blockIndex}`}>
        {paragraphLines.map((paragraphLine, lineIndex) => (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && <br />}
            {renderInline(paragraphLine, `${keyPrefix}-paragraph-${blockIndex}-${lineIndex}`)}
          </Fragment>
        ))}
      </p>,
    );
    blockIndex += 1;
  }

  return blocks;
}

export default function MarkdownContent({ content, onToast }: MarkdownContentProps) {
  return <div className="markdown-content">{renderBlocks(content, "markdown", onToast)}</div>;
}
