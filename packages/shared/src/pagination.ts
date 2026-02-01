/**
 * Pagination utilities for consistent pagination across services
 */

export interface PaginationOptions {
  page?: number;
  limit?: number;
}

export interface PaginationParams {
  skip: number;
  take: number;
  page: number;
  limit: number;
}

export interface PaginationResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Parse and validate pagination options into database query parameters
 */
export function parsePagination(options: PaginationOptions = {}): PaginationParams {
  const page = Math.max(1, options.page ?? DEFAULT_PAGE);
  const limit = Math.min(MAX_LIMIT, Math.max(1, options.limit ?? DEFAULT_LIMIT));
  const skip = (page - 1) * limit;

  return { skip, take: limit, page, limit };
}

/**
 * Create pagination metadata from query results
 */
export function createPaginationMeta(
  page: number,
  limit: number,
  total: number
): PaginationMeta {
  const totalPages = Math.ceil(total / limit);

  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1,
  };
}

/**
 * Create a complete paginated result
 */
export function paginateResults<T>(
  items: T[],
  total: number,
  options: PaginationOptions = {}
): PaginationResult<T> {
  const { page, limit } = parsePagination(options);
  
  return {
    items,
    pagination: createPaginationMeta(page, limit, total),
  };
}

/**
 * Calculate offset for cursor-based pagination
 */
export function calculateOffset(page: number, limit: number): number {
  return (Math.max(1, page) - 1) * limit;
}
