import { describe, it, expect, vi, beforeEach } from 'vitest';
import { output } from '../utils/output';

// Mock chalk to return plain strings for testing
vi.mock('chalk', () => ({
  default: {
    green: (s: string) => s,
    red: (s: string) => s,
    yellow: (s: string) => s,
    blue: (s: string) => s,
    cyan: (s: string) => s,
    gray: (s: string) => s,
    bold: Object.assign(
      (s: string) => s,
      { blue: (s: string) => s }
    ),
  },
}));

describe('Output Utils', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('success', () => {
    it('should log success message with checkmark', () => {
      output.success('Operation completed');
      expect(consoleSpy).toHaveBeenCalledWith('✓', 'Operation completed');
    });
  });

  describe('error', () => {
    it('should log error message with X', () => {
      output.error('Something went wrong');
      expect(consoleErrorSpy).toHaveBeenCalledWith('✗', 'Something went wrong');
    });
  });

  describe('warn', () => {
    it('should log warning message with warning symbol', () => {
      output.warn('Deprecation notice');
      expect(consoleSpy).toHaveBeenCalledWith('⚠', 'Deprecation notice');
    });
  });

  describe('info', () => {
    it('should log info message with info symbol', () => {
      output.info('For your information');
      expect(consoleSpy).toHaveBeenCalledWith('ℹ', 'For your information');
    });
  });

  describe('heading', () => {
    it('should log heading with newlines', () => {
      output.heading('Section Title');
      expect(consoleSpy).toHaveBeenCalledWith('\nSection Title\n');
    });
  });

  describe('skill', () => {
    it('should log skill name, version and description', () => {
      output.skill('@acme/my-skill', '1.0.0', 'A great skill');
      expect(consoleSpy).toHaveBeenCalledTimes(2);
      expect(consoleSpy).toHaveBeenNthCalledWith(1, '  @acme/my-skill@1.0.0');
      expect(consoleSpy).toHaveBeenNthCalledWith(2, '    A great skill');
    });
  });

  describe('table', () => {
    it('should format table with headers and rows', () => {
      output.table([
        ['Name', 'Version', 'Downloads'],
        ['@acme/skill', '1.0.0', '1234'],
        ['@other/skill', '2.0.0', '5678'],
      ]);

      expect(consoleSpy).toHaveBeenCalledTimes(4);
    });

    it('should handle empty cells', () => {
      output.table([
        ['Name', 'Version'],
        ['@acme/skill', ''],
      ]);

      expect(consoleSpy).toHaveBeenCalled();
    });
  });

  describe('formatters', () => {
    it('formatInfo should return formatted text', () => {
      expect(output.formatInfo('test')).toBe('test');
    });

    it('formatSuccess should return formatted text', () => {
      expect(output.formatSuccess('test')).toBe('test');
    });

    it('formatError should return formatted text', () => {
      expect(output.formatError('test')).toBe('test');
    });

    it('formatWarn should return formatted text', () => {
      expect(output.formatWarn('test')).toBe('test');
    });
  });
});
