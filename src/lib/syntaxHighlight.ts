export type CodeTokenKind =
  | "plain"
  | "keyword"
  | "type"
  | "string"
  | "comment"
  | "number"
  | "function"
  | "operator"
  | "punctuation";

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

interface LanguageProfile {
  keywords: string[];
  types: string[];
  comments: RegExp[];
  supportsFunctions: boolean;
}

const javascriptKeywords = [
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
  "debugger", "default", "delete", "do", "else", "export", "extends", "false",
  "finally", "for", "from", "function", "if", "import", "in", "instanceof",
  "let", "new", "null", "of", "return", "static", "super", "switch", "this",
  "throw", "true", "try", "typeof", "undefined", "var", "void", "while", "yield",
  "interface", "type", "enum", "implements", "keyof", "namespace", "readonly",
  "satisfies", "declare", "public", "private", "protected", "abstract", "override",
];

const typescriptTypes = [
  "any", "bigint", "boolean", "never", "number", "object", "string", "symbol",
  "unknown", "void", "Promise", "Record", "Array", "Map", "Set", "Date", "Error",
];

const pythonKeywords = [
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def",
  "del", "elif", "else", "except", "False", "finally", "for", "from", "global",
  "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass",
  "raise", "return", "True", "try", "while", "with", "yield", "None",
];

const rustKeywords = [
  "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else",
  "enum", "extern", "false", "fn", "for", "if", "impl", "in", "let", "loop",
  "match", "mod", "move", "mut", "pub", "ref", "return", "self", "Self", "static",
  "struct", "super", "trait", "true", "type", "unsafe", "use", "where", "while",
];

const shellKeywords = [
  "case", "do", "done", "elif", "else", "esac", "fi", "for", "function", "if",
  "in", "select", "then", "time", "until", "while",
];

const sqlKeywords = [
  "add", "all", "alter", "and", "as", "asc", "between", "by", "case", "check",
  "column", "constraint", "create", "database", "default", "delete", "desc",
  "distinct", "drop", "else", "end", "exists", "foreign", "from", "full", "group",
  "having", "in", "index", "inner", "insert", "into", "is", "join", "key", "left",
  "like", "limit", "not", "null", "offset", "on", "or", "order", "outer", "primary",
  "references", "right", "select", "set", "table", "then", "union", "unique",
  "update", "using", "values", "when", "where",
];

const profiles: Record<string, LanguageProfile> = {
  javascript: {
    keywords: javascriptKeywords,
    types: [],
    comments: [/\/\/[^\n]*/y, /\/\*[\s\S]*?\*\//y],
    supportsFunctions: true,
  },
  typescript: {
    keywords: javascriptKeywords,
    types: typescriptTypes,
    comments: [/\/\/[^\n]*/y, /\/\*[\s\S]*?\*\//y],
    supportsFunctions: true,
  },
  python: {
    keywords: pythonKeywords,
    types: ["bool", "bytes", "complex", "dict", "float", "int", "list", "object", "set", "str", "tuple"],
    comments: [/\#[^\n]*/y],
    supportsFunctions: true,
  },
  rust: {
    keywords: rustKeywords,
    types: ["bool", "char", "f32", "f64", "i8", "i16", "i32", "i64", "isize", "str", "String", "u8", "u16", "u32", "u64", "usize", "Vec", "Option", "Result"],
    comments: [/\/\/[^\n]*/y, /\/\*[\s\S]*?\*\//y],
    supportsFunctions: true,
  },
  json: {
    keywords: ["false", "null", "true"],
    types: [],
    comments: [],
    supportsFunctions: false,
  },
  bash: {
    keywords: shellKeywords,
    types: [],
    comments: [/\#[^\n]*/y],
    supportsFunctions: true,
  },
  sql: {
    keywords: sqlKeywords,
    types: ["bigint", "bool", "boolean", "char", "date", "decimal", "float", "int", "integer", "numeric", "text", "time", "timestamp", "varchar"],
    comments: [/--[^\n]*/y, /\/\*[\s\S]*?\*\//y],
    supportsFunctions: true,
  },
  css: {
    keywords: ["important", "inherit", "initial", "none", "auto", "block", "flex", "grid", "absolute", "relative", "fixed"],
    types: [],
    comments: [/\/\*[\s\S]*?\*\//y],
    supportsFunctions: true,
  },
};

const aliases: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  rs: "rust",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
};

function makeWordPattern(words: string[]): RegExp | null {
  if (words.length === 0) return null;
  const escaped = words.map((word) => word.replace(/[|\\{}()[\]^$+*?.-]/g, "\\$&"));
  return new RegExp("\\b(?:" + escaped.join("|") + ")\\b", "y");
}

function appendToken(tokens: CodeToken[], kind: CodeTokenKind, text: string) {
  if (!text) return;
  const previous = tokens[tokens.length - 1];
  if (previous && previous.kind === kind) {
    previous.text += text;
    return;
  }
  tokens.push({ kind, text });
}

/**
 * Splits supported source code into safe React-renderable tokens.
 * Original token text is preserved exactly so Copy code remains lossless.
 * Unknown languages and very large snippets are returned as plain text.
 */
export function highlightCode(source: string, language: string): CodeToken[] {
  const normalized = aliases[language.trim().toLowerCase()] ?? language.trim().toLowerCase();
  const profile = profiles[normalized];
  if (!profile || source.length > 150_000) return [{ kind: "plain", text: source }];

  const patterns: Array<{ kind: CodeTokenKind; pattern: RegExp }> = [
    ...profile.comments.map((pattern) => ({ kind: "comment" as const, pattern })),
    {
      kind: "string",
      pattern: /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[\x60](?:\\.|[^\x60\\])*[\x60]/y,
    },
    { kind: "number", pattern: /\b(?:0[xX][\da-fA-F]+|0[bB][01]+|0[oO][0-7]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/y },
    { kind: "keyword", pattern: makeWordPattern(profile.keywords) ?? /$^/y },
    { kind: "type", pattern: makeWordPattern(profile.types) ?? /$^/y },
  ];

  if (profile.supportsFunctions) {
    patterns.push({ kind: "function", pattern: /\b[A-Za-z_$][\w$]*(?=\s*\()/y });
  }
  patterns.push(
    { kind: "operator", pattern: /(?:===?|!==?|=>|<=|>=|\+\+|--|\+=|-=|\*=|\/=|&&|\|\||\?\?|::|\*\*|[=+\-*\/<>!?:%&|^~])/y },
    { kind: "punctuation", pattern: /[{}[\]();,.]/y },
  );

  const tokens: CodeToken[] = [];
  let index = 0;
  while (index < source.length) {
    let matched = false;
    for (const entry of patterns) {
      entry.pattern.lastIndex = index;
      const match = entry.pattern.exec(source);
      if (!match || match.index !== index) continue;
      appendToken(tokens, entry.kind, match[0]);
      index += match[0].length;
      matched = true;
      break;
    }
    if (!matched) {
      appendToken(tokens, "plain", source[index]);
      index += 1;
    }
  }
  return tokens;
}
