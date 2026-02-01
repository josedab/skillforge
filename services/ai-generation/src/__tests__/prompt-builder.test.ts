import { describe, it, expect } from 'vitest';
import { PromptBuilder } from '../prompt-builder';
import type { GenerationContext } from '../types';

describe('PromptBuilder', () => {
  const builder = new PromptBuilder();

  describe('buildPrompt', () => {
    it('should build prompt from basic specification', () => {
      const prompt = builder.buildPrompt(
        'Create a weather lookup skill that can get current weather for a city',
        'SIMPLE'
      );

      expect(prompt).toContain('weather');
      expect(prompt).toContain('SIMPLE');
    });

    it('should include context when provided', () => {
      const context: GenerationContext = {
        apiDocumentation: 'Weather API docs here',
      };

      const prompt = builder.buildPrompt(
        'Create a weather skill',
        'STANDARD',
        context
      );

      expect(prompt).toContain('Weather API docs here');
    });

    it('should handle SIMPLE complexity', () => {
      const prompt = builder.buildPrompt(
        'Create a calculator',
        'SIMPLE'
      );

      expect(prompt).toContain('SIMPLE');
      expect(prompt).toContain('1-2 tools');
    });

    it('should handle STANDARD complexity', () => {
      const prompt = builder.buildPrompt(
        'Create a file manager',
        'STANDARD'
      );

      expect(prompt).toContain('STANDARD');
      expect(prompt).toContain('3-5 tools');
    });

    it('should handle ADVANCED complexity', () => {
      const prompt = builder.buildPrompt(
        'Create an enterprise integration',
        'ADVANCED'
      );

      expect(prompt).toContain('ADVANCED');
      expect(prompt).toContain('production-ready');
    });

    it('should include target APIs when specified', () => {
      const context: GenerationContext = {
        targetApis: [
          { method: 'GET', endpoint: '/weather', description: 'Get weather' },
          { method: 'POST', endpoint: '/location', description: 'Add location' },
        ],
      };

      const prompt = builder.buildPrompt(
        'Create an API skill',
        'STANDARD',
        context
      );

      expect(prompt).toContain('GET');
      expect(prompt).toContain('/weather');
    });

    it('should include additional notes when specified', () => {
      const context: GenerationContext = {
        additionalNotes: 'Must support rate limiting',
      };

      const prompt = builder.buildPrompt(
        'Create an API skill',
        'ADVANCED',
        context
      );

      expect(prompt).toContain('rate limiting');
    });
  });

  describe('getTemplate', () => {
    it('should return template for known complexity', () => {
      const template = builder.getTemplate('SIMPLE');
      expect(template).toBeDefined();
      expect(template?.complexity).toBe('SIMPLE');
    });

    it('should return undefined for unknown complexity', () => {
      const template = builder.getTemplate('UNKNOWN' as any);
      expect(template).toBeUndefined();
    });
  });
});
