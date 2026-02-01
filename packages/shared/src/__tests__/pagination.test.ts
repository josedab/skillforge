import { describe, it, expect } from 'vitest';
import {
  parsePagination,
  createPaginationMeta,
  paginateResults,
} from '../pagination';

describe('pagination', () => {
  describe('parsePagination', () => {
    it('uses defaults when no options provided', () => {
      const result = parsePagination({});
      
      expect(result).toEqual({
        page: 1,
        limit: 20,
        skip: 0,
        take: 20,
      });
    });

    it('calculates correct skip for page 1', () => {
      const result = parsePagination({ page: 1, limit: 10 });
      
      expect(result.skip).toBe(0);
      expect(result.take).toBe(10);
    });

    it('calculates correct skip for page 3', () => {
      const result = parsePagination({ page: 3, limit: 10 });
      
      expect(result.skip).toBe(20);
      expect(result.take).toBe(10);
    });

    it('enforces minimum page of 1', () => {
      const result = parsePagination({ page: 0, limit: 10 });
      
      expect(result.page).toBe(1);
      expect(result.skip).toBe(0);
    });

    it('enforces minimum limit of 1', () => {
      const result = parsePagination({ page: 1, limit: 0 });
      
      expect(result.limit).toBe(1);
    });

    it('enforces maximum limit of 100', () => {
      const result = parsePagination({ page: 1, limit: 200 });
      
      expect(result.limit).toBe(100);
    });
  });

  describe('createPaginationMeta', () => {
    it('creates correct meta for first page', () => {
      const meta = createPaginationMeta(1, 10, 50);
      
      expect(meta).toEqual({
        page: 1,
        limit: 10,
        total: 50,
        totalPages: 5,
        hasNext: true,
        hasPrevious: false,
      });
    });

    it('creates correct meta for middle page', () => {
      const meta = createPaginationMeta(3, 10, 50);
      
      expect(meta).toEqual({
        page: 3,
        limit: 10,
        total: 50,
        totalPages: 5,
        hasNext: true,
        hasPrevious: true,
      });
    });

    it('creates correct meta for last page', () => {
      const meta = createPaginationMeta(5, 10, 50);
      
      expect(meta).toEqual({
        page: 5,
        limit: 10,
        total: 50,
        totalPages: 5,
        hasNext: false,
        hasPrevious: true,
      });
    });

    it('handles empty results', () => {
      const meta = createPaginationMeta(1, 10, 0);
      
      expect(meta.totalPages).toBe(0);
      expect(meta.hasNext).toBe(false);
      expect(meta.hasPrevious).toBe(false);
    });

    it('handles single page of results', () => {
      const meta = createPaginationMeta(1, 10, 5);
      
      expect(meta.totalPages).toBe(1);
      expect(meta.hasNext).toBe(false);
      expect(meta.hasPrevious).toBe(false);
    });
  });

  describe('paginateResults', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    it('returns first page correctly', () => {
      const result = paginateResults(items.slice(0, 3), 10, { page: 1, limit: 3 });
      
      expect(result.items).toEqual([1, 2, 3]);
      expect(result.pagination.page).toBe(1);
      expect(result.pagination.total).toBe(10);
      expect(result.pagination.totalPages).toBe(4);
    });

    it('returns middle page correctly', () => {
      const result = paginateResults(items.slice(3, 6), 10, { page: 2, limit: 3 });
      
      expect(result.items).toEqual([4, 5, 6]);
    });

    it('returns last page correctly', () => {
      const result = paginateResults(items.slice(9), 10, { page: 4, limit: 3 });
      
      expect(result.items).toEqual([10]);
    });

    it('returns empty for out of range page', () => {
      const result = paginateResults([], 10, { page: 10, limit: 3 });
      
      expect(result.items).toEqual([]);
    });
  });
});
