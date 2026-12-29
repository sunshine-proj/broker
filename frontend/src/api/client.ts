/** Requests to the REST API (PRD FR-006), as the signed-in user's browser session. */

export type Params = Record<string, string | number | boolean | string[] | null | undefined>;

export interface Page<T> {
  items: T[];
  limit: number;
  offset: number;
  has_more: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const PAGE_SIZE = 1000;

export function loginUrl(location: Pick<Location, "pathname" | "search">): string {
  return `/auth/login?next=${encodeURIComponent(location.pathname + location.search)}`;
}

export function queryString(params: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === "") continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, String(item));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export async function request<T>(
  path: string,
  params: Params = {},
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}${queryString(params)}`, {
      credentials: "same-origin",
      ...init,
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "unreachable", "The server cannot be reached.");
  }
  if (response.ok) return (await response.json()) as T;
  const body = await response.json().catch(() => null);
  const error = new ApiError(
    response.status,
    body?.error?.code ?? "http_error",
    body?.error?.message ?? `The server answered with status ${response.status}.`,
  );
  // The session ended or never began. (A refused administrator key is a 401 too.)
  if (error.code === "authentication_required") window.location.assign(loginUrl(window.location));
  throw error;
}

/** Every page of a list, up to `maxPages`: a guard against unbounded ranges. */
export async function requestAll<T>(
  path: string,
  params: Params = {},
  signal?: AbortSignal,
  maxPages = 10,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const result = await request<Page<T>>(
      path,
      { ...params, limit: PAGE_SIZE, offset: page * PAGE_SIZE },
      { signal },
    );
    items.push(...result.items);
    if (!result.has_more) return items;
  }
  throw new ApiError(0, "too_much_data", "This range holds too many values. Choose a shorter one.");
}
