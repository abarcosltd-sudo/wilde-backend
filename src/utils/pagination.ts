export const parsePaginationQuery = (query: Record<string, unknown>) => ({
  page:   Math.max(1, Number(query.page)  || 1),
  limit:  Math.min(50, Number(query.limit) || 20),
  cursor: query.cursor as string | undefined,
});

export const buildCursorQuery = (cursor?: string) => cursor ? Buffer.from(cursor, 'base64').toString() : null;
