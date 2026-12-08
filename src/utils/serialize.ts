const isTimestamp = (value: unknown): value is { toDate: () => Date } =>
  !!value && typeof (value as { toDate?: unknown }).toDate === 'function';

/**
 * Firestore hands back `Timestamp` objects, which JSON-serialise to
 * `{_seconds, _nanoseconds}` — but every frontend type declares `createdAt` and
 * friends as ISO strings and passes them straight to `new Date(...)`.
 *
 * The frontend normalises this at its own Firestore read boundary, so responses
 * from this API are the one path that bypasses it. Converting by shape rather
 * than by field name means a new timestamp field needs no change here.
 *
 * Shallow on purpose: timestamps in this app are always top-level fields.
 */
export const withIsoDates = (data: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(data).map(([key, value]) =>
      [key, isTimestamp(value) ? value.toDate().toISOString() : value]),
  );

export const toIso = (value: unknown): string | null =>
  isTimestamp(value) ? value.toDate().toISOString() : null;
