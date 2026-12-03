/** Preserve i64 attribution values before JSON.parse rounds them. Match whole
 * JSON string tokens so escaped content cannot be mistaken for a field. */
export function parseFolderAttributionResponse(data: unknown): unknown {
  if (typeof data !== 'string' || !data.trim()) return data;
  return JSON.parse(data.replace(/"(?:\\.|[^"\\])*"(?:\s*:\s*-?\d+)?/g, (token) => {
    const field = /^("(?:created_by|last_edited_by)"\s*:\s*)(\d{16,})$/.exec(token);
    return field ? field[1] + '"' + field[2] + '"' : token;
  }));
}
