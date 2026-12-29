import http from "node:http";

const API_KEY = "xyloraq-e2e-local-provider-key";
const MODEL_ID = "xyloraq-e2e-local-model";

export async function createProviderMockServer() {
  let modelMode = "success";
  let authorizedRequests = 0;
  let modelRequests = 0;
  let chatRequests = 0;
  const pendingTimers = new Set();

  const server = http.createServer(async (request, response) => {
    const authorization = request.headers.authorization;
    if (authorization === `Bearer ${API_KEY}`) authorizedRequests += 1;
    else {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: "Missing local test credential." } }));
      return;
    }

    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/v1/models") {
      modelRequests += 1;
      if (modelMode === "timeout") {
        const timer = setTimeout(() => {
          pendingTimers.delete(timer);
          if (!response.destroyed) {
            response.writeHead(200, { "content-type": "application/json" });
            response.end(JSON.stringify({
              object: "list",
              data: [{ id: MODEL_ID, object: "model", owned_by: "xyloraq-e2e" }],
            }));
          }
        }, 45_000);
        pendingTimers.add(timer);
        response.once("close", () => {
          clearTimeout(timer);
          pendingTimers.delete(timer);
        });
        return;
      }

      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        object: "list",
        data: [{ id: MODEL_ID, object: "model", owned_by: "xyloraq-e2e" }],
      }));
      return;
    }

    if (request.method === "POST" && url.pathname === "/v1/chat/completions") {
      chatRequests += 1;
      let body = "";
      for await (const chunk of request) {
        body += chunk.toString("utf8");
        if (body.length > 64 * 1024) {
          response.writeHead(413);
          response.end();
          return;
        }
      }
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: { message: "Invalid local fixture JSON." } }));
        return;
      }
      if (parsed.model !== MODEL_ID || parsed.stream !== true) {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: { message: "Unexpected local fixture model request." } }));
        return;
      }

      response.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      response.write(`data: ${JSON.stringify({
        id: "xyloraq-e2e-response",
        choices: [{ delta: { content: "XYLORAQ_PROVIDER_STREAM_FIRST_" }, finish_reason: null }],
      })}\n\n`);

      const timer = setTimeout(() => {
        pendingTimers.delete(timer);
        if (response.destroyed) return;
        response.write(`data: ${JSON.stringify({
          id: "xyloraq-e2e-response",
          choices: [{ delta: { content: "SECOND" }, finish_reason: null }],
        })}\n\n`);
        response.end("data: [DONE]\n\n");
      }, 1_200);
      pendingTimers.add(timer);
      response.once("close", () => {
        clearTimeout(timer);
        pendingTimers.delete(timer);
      });
      return;
    }

    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message: "Unknown local fixture route." } }));
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("The local provider fixture did not receive a TCP port.");
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    setModelMode(mode) {
      if (mode !== "success" && mode !== "timeout") throw new Error("Unsupported provider fixture mode.");
      modelMode = mode;
    },
    getStats() {
      return { authorizedRequests, modelRequests, chatRequests };
    },
    async close() {
      for (const timer of pendingTimers) clearTimeout(timer);
      pendingTimers.clear();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
