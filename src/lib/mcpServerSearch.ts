export interface McpServerSearchRecord {
  name: string;
  command: string;
  transport: string;
}

export function filterMcpServers<T extends McpServerSearchRecord>(
  servers: readonly T[],
  query: string,
): T[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [...servers];

  return servers.filter((server) =>
    [server.name, server.command, server.transport]
      .join(" ")
      .toLocaleLowerCase()
      .includes(normalized),
  );
}
