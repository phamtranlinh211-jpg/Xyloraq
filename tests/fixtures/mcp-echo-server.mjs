import { createInterface } from "node:readline";

const tools = [
  {
    name: "echo",
    title: "Safe echo fixture",
    description: "Returns the supplied text without accessing files, network or other processes.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "A short string to return unchanged with a fixture prefix.",
        },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
];

function respond(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function fail(id, code, message) {
  process.stdout.write(JSON.stringify({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  }) + "\n");
}

function handleMessage(message) {
  if (!message || typeof message !== "object" || typeof message.method !== "string") {
    return;
  }

  // Notifications have no id and must not receive a response.
  if (!Object.hasOwn(message, "id")) return;

  const id = message.id;
  const params = message.params && typeof message.params === "object" ? message.params : {};

  switch (message.method) {
    case "initialize":
      respond(id, {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "xyloraq-e2e-mcp", version: "1.0.0" },
      });
      break;
    case "ping":
      respond(id, {});
      break;
    case "tools/list":
      respond(id, { tools });
      break;
    case "tools/call": {
      if (params.name !== "echo") {
        fail(id, -32602, "Only the local echo fixture tool is available.");
        break;
      }
      const value = params.arguments?.text;
      if (typeof value !== "string" || value.length > 256) {
        fail(id, -32602, "The echo fixture expects a string up to 256 characters.");
        break;
      }
      respond(id, {
        content: [{ type: "text", text: "xyloraq-e2e:" + value }],
        isError: false,
      });
      break;
    }
    default:
      fail(id, -32601, "Method not implemented by the local Xyloraq E2E fixture.");
  }
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", (line) => {
  try {
    handleMessage(JSON.parse(line));
  } catch {
    // Never write diagnostic text to stdout: stdio is reserved for JSON-RPC.
  }
});
