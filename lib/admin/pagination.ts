export const USER_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
export type UserPageSize = (typeof USER_PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_USER_PAGE_SIZE: UserPageSize = 10;

export type PageToken = number | "ellipsis";

export type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  offset: number;
  from: number;
  to: number;
};

export function parsePositiveInt(
  raw: string | null | undefined,
  fallback: number,
  min = 1,
  max = 100_000,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function parseUserPageSize(
  raw: string | null | undefined,
  fallback: UserPageSize = DEFAULT_USER_PAGE_SIZE,
): number {
  return parsePositiveInt(raw, fallback, 1, 100);
}

export function computePagination(
  totalItems: number,
  requestedPage: number,
  pageSize: number,
): PaginationMeta {
  const safePageSize = Math.max(1, Math.min(100, Math.floor(pageSize) || DEFAULT_USER_PAGE_SIZE));
  const total = Math.max(0, Math.floor(totalItems) || 0);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(requestedPage) || 1));
  const offset = (page - 1) * safePageSize;
  const from = total === 0 ? 0 : offset + 1;
  const to = total === 0 ? 0 : Math.min(offset + safePageSize, total);

  return { page, pageSize: safePageSize, total, totalPages, offset, from, to };
}

export function buildPageTokens(currentPage: number, totalPages: number): PageToken[] {
  const total = Math.max(1, Math.floor(totalPages) || 1);
  const current = Math.min(total, Math.max(1, Math.floor(currentPage) || 1));

  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", total];
  }

  if (current >= total - 3) {
    return [1, "ellipsis", total - 4, total - 3, total - 2, total - 1, total];
  }

  return [1, "ellipsis", current - 1, current, current + 1, "ellipsis", total];
}

export function foldVietnamese(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

export function matchesUserSearch(
  user: { id: string; name: string; email: string },
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  const haystack = `${user.name} ${user.email} ${user.id}`.toLowerCase();
  if (haystack.includes(needle)) return true;

  const foldedNeedle = foldVietnamese(needle);
  if (foldedNeedle === needle) {
    return foldVietnamese(haystack).includes(foldedNeedle);
  }

  return false;
}
