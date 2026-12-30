import { Fragment, type ReactNode } from "react";
import { highlightCode } from "../lib/syntaxHighlight";

interface MarkdownContentProps {
  content: string;
  onToast: (message: string) => void;
}

const inlineTokenPattern = /(\\[^\w\s]|\x60[^\x60\n]+\x60|\[[^\]\n]+\]\([^)]*\)|\[[^\]\n]+\]\[[^\]\n]*\]|\[[^\]\n]+\]|<https?:\/\/[^>\s]+>|<mailto:[^>\s]+>|<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>|https?:\/\/[^\s<]+|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|_[^_\n]+_)/g;

function safeLinkTarget(rawTarget: string): string | null {
  const target = rawTarget.trim();
  if (!target || /[\u0000-\u001f]/.test(target)) return null;
  if (/^(https?:|mailto:)/i.test(target)) return target;
  if (target.startsWith("#") || target.startsWith("./") || target.startsWith("../")) return target;
  if (target.startsWith("/") && !target.startsWith("//")) return target;
  return null;
}

function normalizeReferenceLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

interface MarkdownReference {
  target: string;
  title?: string;
}

function renderInline(
  source: string,
  keyPrefix: string,
  references: Map<string, MarkdownReference> = new Map(),
): ReactNode[] {
  const output: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;

  const renderSafeAnchor = (label: ReactNode, target: string, title?: string) => {
    const safeTarget = safeLinkTarget(target);
    if (!safeTarget) return null;
    const external = /^https?:/i.test(safeTarget);
    return (
      <a href={safeTarget} title={title} target={external ? "_blank" : undefined} rel={external ? "noreferrer noopener" : undefined}>
        {label}
      </a>
    );
  };

  for (const match of source.matchAll(inlineTokenPattern)) {
    const token = match[0];
    const startIndex = match.index ?? 0;
    if (startIndex > lastIndex) output.push(source.slice(lastIndex, startIndex));

    let rendered: ReactNode = token;
    let trailingText = "";

    if (token.startsWith("\\")) {
      rendered = token.slice(1);
    } else if (token.startsWith(String.fromCharCode(96))) {
      rendered = <code className="markdown-inline-code">{token.slice(1, -1)}</code>;
    } else if (token.startsWith("[")) {
      const inlineMatch = token.match(/^\[([^\]]+)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)$/);
      if (inlineMatch) {
        rendered = renderSafeAnchor(
          renderInline(inlineMatch[1], keyPrefix + "-link-" + tokenIndex, references),
          inlineMatch[2],
          inlineMatch[3],
        ) ?? token;
      } else {
        const fullReference = token.match(/^\[([^\]]+)\]\[([^\]]*)\]$/);
        const shortcutReference = token.match(/^\[([^\]]+)\]$/);
        const label = fullReference?.[1] ?? shortcutReference?.[1];
        const referenceLabel = fullReference
          ? (fullReference[2] || fullReference[1])
          : shortcutReference?.[1];
        const reference = referenceLabel ? references.get(normalizeReferenceLabel(referenceLabel)) : undefined;
        if (label && reference) {
          rendered = renderSafeAnchor(
            renderInline(label, keyPrefix + "-reference-" + tokenIndex, references),
            reference.target,
            reference.title,
          ) ?? token;
        }
      }
    } else if (token.startsWith("<")) {
      const autolinkTarget = token.slice(1, -1);
      const emailTarget = /^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(autolinkTarget)
        ? "mailto:" + autolinkTarget
        : autolinkTarget;
      rendered = renderSafeAnchor(autolinkTarget, emailTarget) ?? token;
    } else if (/^https?:\/\//i.test(token)) {
      let visibleUrl = token;
      while (/[.,!?;:]$/.test(visibleUrl)) {
        trailingText = visibleUrl.slice(-1) + trailingText;
        visibleUrl = visibleUrl.slice(0, -1);
      }
      while (
        visibleUrl.endsWith(")")
        && (visibleUrl.match(/\(/g)?.length ?? 0) < (visibleUrl.match(/\)/g)?.length ?? 0)
      ) {
        trailingText = ")" + trailingText;
        visibleUrl = visibleUrl.slice(0, -1);
      }
      rendered = renderSafeAnchor(visibleUrl, visibleUrl) ?? token;
    } else if (token.startsWith("**") || token.startsWith("__")) {
      rendered = <strong>{token.slice(2, -2)}</strong>;
    } else if (token.startsWith("~~")) {
      rendered = <del>{token.slice(2, -2)}</del>;
    } else if (token.startsWith("*") || token.startsWith("_")) {
      rendered = <em>{token.slice(1, -1)}</em>;
    }

    output.push(<Fragment key={keyPrefix + "-" + tokenIndex}>{rendered}{trailingText}</Fragment>);
    tokenIndex += 1;
    lastIndex = startIndex + token.length;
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

function isEscapedPipe(value: string, index: number): boolean {
  let backslashCount = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor -= 1) {
    backslashCount += 1;
  }
  return backslashCount % 2 === 1;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const start = trimmed.startsWith("|") ? 1 : 0;
  const end = trimmed.endsWith("|") && !isEscapedPipe(trimmed, trimmed.length - 1)
    ? trimmed.length - 1
    : trimmed.length;
  const cells: string[] = [];
  let cellStart = start;

  for (let index = start; index < end; index += 1) {
    if (trimmed[index] === "|" && !isEscapedPipe(trimmed, index)) {
      cells.push(trimmed.slice(cellStart, index).trim());
      cellStart = index + 1;
    }
  }

  cells.push(trimmed.slice(cellStart, end).trim());
  return cells;
}

function isTableStart(lines: string[], index: number): boolean {
  const headerLine = lines[index] ?? "";
  const delimiterLine = lines[index + 1] ?? "";
  if (!headerLine.includes("|")) return false;

  const headers = splitTableRow(headerLine);
  const delimiters = splitTableRow(delimiterLine);
  return headers.length > 1
    && headers.length === delimiters.length
    && delimiters.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isFence(line: string): boolean {
  return /^ {0,3}(`{3,}|~{3,})/.test(line);
}

function isThematicBreak(line: string): boolean {
  return /^ {0,3}(\*|_|-)(?:[ \t]*\1){2,}[ \t]*$/.test(line);
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  return (
    /^ {0,3}#{1,6}\s+/.test(line)
    || isFence(line)
    || isThematicBreak(line)
    || /^ {0,3}>/.test(line)
    || /^ {0,3}[-+*]\s+/.test(line)
    || /^ {0,3}\d+[.)]\s+/.test(line)
    || /^ {0,3}:::xyloraq-attachment\s+/.test(line)
    || isTableStart(lines, index)
  );
}

function extractReferenceDefinitions(source: string): { lines: string[]; references: Map<string, MarkdownReference> } {
  const references = new Map<string, MarkdownReference>();
  let fenceCharacter: string | null = null;
  let fenceLength = 0;
  const lines = source.replace(/\r\n?/g, "\n").split("\n").filter((line) => {
    const fenceMatch = line.match(/^ {0,3}([\x60]{3,}|~{3,})/);
    if (fenceCharacter) {
      const closingPattern = new RegExp(
        "^ {0,3}" + fenceCharacter + "{" + fenceLength + ",}[ \\t]*$",
      );
      if (closingPattern.test(line)) {
        fenceCharacter = null;
        fenceLength = 0;
      }
      return true;
    }
    if (fenceMatch) {
      const marker = fenceMatch[1];
      fenceCharacter = marker[0];
      fenceLength = marker.length;
      return true;
    }

    const match = line.match(/^ {0,3}\[([^\]]+)\]:\s*(?:<([^>\s]+)>|(\S+))(?:\s+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?\s*$/);
    if (!match) return true;

    const label = normalizeReferenceLabel(match[1]);
    const target = match[2] ?? match[3];
    const title = match[4] ?? match[5] ?? match[6];
    if (label && target && safeLinkTarget(target) && !references.has(label)) {
      references.set(label, { target, title });
    }
    return false;
  });
  return { lines, references };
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

function getMarkdownIndent(line: string): number {
  const normalized = line.replace(/\t/g, "  ");
  return normalized.length - normalized.trimStart().length;
}

function renderMarkdownList(
  lines: string[],
  startIndex: number,
  keyPrefix: string,
  references: Map<string, MarkdownReference>,
  onToast: (message: string) => void,
): ParsedMarkdownList | null {
  const firstMarker = parseListMarker(lines[startIndex] ?? "");
  if (!firstMarker) return null;

  const baseIndent = firstMarker.indent;
  const ordered = firstMarker.ordered;
  const orderedStart = ordered ? Number.parseInt(firstMarker.marker, 10) : 1;
  const items: ParsedMarkdownListItem[] = [];
  let index = startIndex;

  while (index < lines.length) {
    let currentLine = lines[index] ?? "";

    if (!currentLine.trim()) {
      let nextIndex = index;
      while (nextIndex < lines.length && !lines[nextIndex].trim()) nextIndex += 1;
      if (nextIndex >= lines.length) break;

      const nextMarker = parseListMarker(lines[nextIndex]);
      if (nextMarker && nextMarker.indent === baseIndent && nextMarker.ordered === ordered) {
        index = nextIndex;
        continue;
      }
      if (nextMarker && nextMarker.indent > baseIndent) {
        index = nextIndex;
        continue;
      }
      if (getMarkdownIndent(lines[nextIndex]) >= baseIndent + 2) {
        index = nextIndex;
        currentLine = lines[index];
      } else {
        break;
      }
    }

    const marker = parseListMarker(currentLine);
    if (marker && marker.indent < baseIndent) break;

    if (marker && marker.indent > baseIndent) {
      const previousItem = items.at(-1);
      if (!previousItem) break;
      const nested = renderMarkdownList(
        lines,
        index,
        keyPrefix + "-nested-" + items.length,
        references,
        onToast,
      );
      if (!nested || nested.nextIndex <= index) break;
      previousItem.children.push(nested.element);
      index = nested.nextIndex;
      continue;
    }

    if (marker && marker.indent === baseIndent) {
      if (marker.ordered !== ordered) break;
      items.push({
        content: marker.content.replace(/^\[([ xX])\]\s+/, ""),
        taskState: /^\[([ xX])\]\s+/.test(marker.content)
          ? (marker.content.match(/^\[([ xX])\]/)?.[1].toLowerCase() === "x" ? "complete" : "open")
          : null,
        children: [],
      });
      index += 1;
      continue;
    }

    const previousItem = items.at(-1);
    if (!previousItem || getMarkdownIndent(currentLine) < baseIndent + 2) break;

    const continuationLines: string[] = [];
    let cursor = index;
    while (cursor < lines.length) {
      const candidate = lines[cursor] ?? "";
      if (!candidate.trim()) {
        let nextIndex = cursor;
        while (nextIndex < lines.length && !lines[nextIndex].trim()) nextIndex += 1;
        if (nextIndex >= lines.length) break;
        const nextMarker = parseListMarker(lines[nextIndex]);
        if (nextMarker && nextMarker.indent <= baseIndent) break;
        if (getMarkdownIndent(lines[nextIndex]) < baseIndent + 2) break;
        continuationLines.push("");
        cursor = nextIndex;
        continue;
      }

      const candidateMarker = parseListMarker(candidate);
      if (candidateMarker && candidateMarker.indent <= baseIndent) break;
      if (getMarkdownIndent(candidate) < baseIndent + 2) break;

      const normalized = candidate.replace(/\t/g, "  ");
      continuationLines.push(normalized.slice(baseIndent + 2));
      cursor += 1;
    }

    while (continuationLines.at(-1) === "") continuationLines.pop();
    if (!continuationLines.some((line) => line.trim())) break;

    previousItem.children.push(
      ...renderBlocks(
        continuationLines.join("\n"),
        keyPrefix + "-continuation-" + items.length,
        onToast,
        references,
      ),
    );
    index = cursor;
  }

  if (items.length === 0) return null;

  const renderedItems = items.map((item, itemIndex) => (
    <li className={item.taskState ? "markdown-task-list-item" : undefined} key={keyPrefix + "-item-" + itemIndex}>
      {item.taskState && (
        <span
          className={"markdown-task-checkbox " + (item.taskState === "complete" ? "is-complete" : "is-open")}
          role="img"
          aria-label={item.taskState === "complete" ? "Completed" : "Not completed"}
        >
          {item.taskState === "complete" ? "✓" : ""}
        </span>
      )}
      {renderInline(item.content, keyPrefix + "-inline-" + itemIndex, references)}
      {item.children}
    </li>
  ));

  return {
    element: ordered
      ? <ol key={keyPrefix + "-list"} start={orderedStart === 1 ? undefined : orderedStart}>{renderedItems}</ol>
      : <ul key={keyPrefix + "-list"}>{renderedItems}</ul>,
    nextIndex: index,
  };
}


function renderBlocks(
  source: string,
  keyPrefix: string,
  onToast: (message: string) => void,
  inheritedReferences: Map<string, MarkdownReference> = new Map(),
): ReactNode[] {
  const { lines, references: parsedReferences } = extractReferenceDefinitions(source);
  const references = new Map(inheritedReferences);
  for (const [label, definition] of parsedReferences) {
    if (!references.has(label)) references.set(label, definition);
  }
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
      const highlightedTokens = highlightCode(code, language);
      const highlightedCode = highlightedTokens.map((token, tokenIndex) =>
        token.kind === "plain"
          ? token.text
          : <span className={"code-token code-token-" + token.kind} key={keyPrefix + "-code-" + blockIndex + "-" + tokenIndex}>{token.text}</span>,
      );
      blocks.push(
        <section className="markdown-code-card" key={keyPrefix + "-block-" + blockIndex}>
          <div className="markdown-code-toolbar">
            <span>{language || "Code"}</span>
            <button type="button" onClick={() => void copyCode(code, onToast)} aria-label="Copy code block">
              Copy code
            </button>
          </div>
          <pre className="markdown-code-block">
            <code className={language ? "language-" + language : undefined}>{highlightedCode}</code>
          </pre>
        </section>,
      );
      blockIndex += 1;
      continue;
    }

    const isIndentedCodeLine = (candidate: string) => candidate.startsWith("    ") || candidate.startsWith("\t");
    if (isIndentedCodeLine(line)) {
      const indentedCodeLines: string[] = [];
      let cursor = index;
      while (cursor < lines.length) {
        const candidate = lines[cursor];
        if (isIndentedCodeLine(candidate)) {
          indentedCodeLines.push(candidate.replace(/\t/g, "    ").slice(4));
          cursor += 1;
          continue;
        }
        if (!candidate.trim()) {
          let nextIndex = cursor + 1;
          while (nextIndex < lines.length && !lines[nextIndex].trim()) nextIndex += 1;
          if (nextIndex < lines.length && isIndentedCodeLine(lines[nextIndex])) {
            indentedCodeLines.push("");
            cursor = nextIndex;
            continue;
          }
        }
        break;
      }
      while (indentedCodeLines.at(-1) === "") indentedCodeLines.pop();
      blocks.push(
        <pre className="markdown-code-block markdown-indented-code" key={keyPrefix + "-block-" + blockIndex}>
          <code>{indentedCodeLines.join("\n")}</code>
        </pre>,
      );
      index = cursor;
      blockIndex += 1;
      continue;
    }

    const setextMatch = (lines[index + 1] ?? "").match(/^ {0,3}(=+|-+)\s*$/);
    if (setextMatch && line.trim()) {
      const headingContent = renderInline(line.trim(), keyPrefix + "-setext-" + blockIndex, references);
      blocks.push(
        setextMatch[1][0] === "="
          ? <h1 key={keyPrefix + "-block-" + blockIndex}>{headingContent}</h1>
          : <h2 key={keyPrefix + "-block-" + blockIndex}>{headingContent}</h2>,
      );
      index += 2;
      blockIndex += 1;
      continue;
    }

    const headingMatch = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `${keyPrefix}-heading-${blockIndex}`, references);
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

    if (isThematicBreak(line)) {
      blocks.push(<hr key={`${keyPrefix}-block-${blockIndex}`} />);
      index += 1;
      blockIndex += 1;
      continue;
    }

    if (isTableStart(lines, index)) {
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
              <tr>{headers.map((cell, cellIndex) => <th key={cellIndex} style={{ textAlign: alignments[cellIndex] ?? "left" }}>{renderInline(cell, `${keyPrefix}-th-${blockIndex}-${cellIndex}`, references)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {headers.map((_, cellIndex) => <td key={cellIndex} style={{ textAlign: alignments[cellIndex] ?? "left" }}>{renderInline(row[cellIndex] ?? "", `${keyPrefix}-td-${blockIndex}-${rowIndex}-${cellIndex}`, references)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      blockIndex += 1;
      continue;
    }

    const parsedList = renderMarkdownList(lines, index, `${keyPrefix}-list-${blockIndex}`, references, onToast);
    if (parsedList) {
      blocks.push(parsedList.element);
      index = parsedList.nextIndex;
      blockIndex += 1;
      continue;
    }

    if (/^ {0,3}>/.test(line)) {
      const quoteLines: string[] = [];
      let canLazyContinue = false;
      let activeFence: { character: string; length: number } | null = null;

      while (index < lines.length) {
        const currentLine = lines[index] ?? "";
        const quoteMatch = currentLine.match(/^ {0,3}>(?: ?)(.*)$/);
        if (quoteMatch) {
          const quotedContent = quoteMatch[1] ?? "";
          quoteLines.push(quotedContent);
          index += 1;

          const fenceMatch = quotedContent.match(/^ {0,3}(\x60{3,}|~{3,})/);
          if (activeFence) {
            const closingFence = new RegExp(
              "^ {0,3}" + activeFence.character + "{" + activeFence.length + ",}\\s*$",
            );
            if (closingFence.test(quotedContent)) activeFence = null;
            canLazyContinue = false;
          } else if (fenceMatch) {
            activeFence = { character: fenceMatch[1][0], length: fenceMatch[1].length };
            canLazyContinue = false;
          } else {
            const previousQuotedLine = quoteLines.at(-2) ?? "";
            const startsBlock = (
              isBlockStart([quotedContent, ""], 0)
              || isBlockStart([previousQuotedLine, quotedContent], 0)
              || quotedContent.startsWith("    ")
              || quotedContent.startsWith("\t")
              || (/^ {0,3}=+\s*$/.test(quotedContent) && Boolean(previousQuotedLine.trim()))
            );
            canLazyContinue = Boolean(quotedContent.trim()) && !startsBlock;
          }
          continue;
        }

        if (!currentLine.trim()) {
          let nextQuoteIndex = index + 1;
          while (nextQuoteIndex < lines.length && !lines[nextQuoteIndex].trim()) nextQuoteIndex += 1;
          if (nextQuoteIndex < lines.length && /^ {0,3}>/.test(lines[nextQuoteIndex])) {
            quoteLines.push("");
            canLazyContinue = false;
            index = nextQuoteIndex;
            continue;
          }
          break;
        }

        // Lazy continuation is valid only while a quoted paragraph remains open.
        if (canLazyContinue && !activeFence && !isBlockStart(lines, index)
          && !currentLine.startsWith("    ") && !currentLine.startsWith("\t")) {
          quoteLines.push(currentLine);
          index += 1;
          continue;
        }
        break;
      }

      blocks.push(
        <blockquote key={keyPrefix + "-block-" + blockIndex}>
          {renderBlocks(quoteLines.join("\n"), keyPrefix + "-quote-" + blockIndex, onToast, references)}
        </blockquote>,
      );
      blockIndex += 1;
      continue;
    }

    const readParagraphLine = (rawLine: string) => {
      const hardBreakSpaces = / {2,}$/.test(rawLine);
      const trailingBackslashes = rawLine.match(/\\+$/)?.[0] ?? "";
      const hardBreakBackslash = trailingBackslashes.length % 2 === 1;
      const content = hardBreakSpaces
        ? rawLine.replace(/ {2,}$/, "").trim()
        : hardBreakBackslash
          ? rawLine.slice(0, -1).trim()
          : rawLine.trim();
      return { content, hardBreak: hardBreakSpaces || hardBreakBackslash };
    };
    const paragraphLines = [readParagraphLine(line)];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines, index)) {
      paragraphLines.push(readParagraphLine(lines[index]));
      index += 1;
    }
    blocks.push(
      <p key={`${keyPrefix}-block-${blockIndex}`}>
        {paragraphLines.map((paragraphLine, lineIndex) => (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && (paragraphLines[lineIndex - 1].hardBreak ? <br /> : " ")}
            {renderInline(paragraphLine.content, `${keyPrefix}-paragraph-${blockIndex}-${lineIndex}`, references)}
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
