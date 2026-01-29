import { describe, it, expect } from 'vitest';
import { manifestSchema, mapCategoryFromKeywords } from '../types';
import { SkillCategory } from '@prisma/client';

describe('manifestSchema', () => {
  const validManifest = {
    name: '@test/my-skill',
    version: '1.0.0',
    description: 'A test skill with a proper description',
    author: { name: 'Test Author', email: 'test@example.com' },
    license: 'MIT',
    copilot: { sdkVersion: '>=1.0.0' },
    capabilities: ['read', 'write'],
    tools: [
      { name: 'my_tool', description: 'A tool that does something' },
    ],
  };

  it('should validate a correct manifest', () => {
    const result = manifestSchema.safeParse(validManifest);
    expect(result.success).toBe(true);
  });

  it('should reject invalid skill name format', () => {
    const invalid = { ...validManifest, name: 'invalid-name' };
    const result = manifestSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('should reject invalid version format', () => {
    const invalid = { ...validManifest, version: 'not-semver' };
    const result = manifestSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('should reject description shorter than 10 chars', () => {
    const invalid = { ...validManifest, description: 'Too short' };
    const result = manifestSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('should reject if no tools are provided', () => {
    const invalid = { ...validManifest, tools: [] };
    const result = manifestSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('should reject invalid tool name (not lowercase)', () => {
    const invalid = {
      ...validManifest,
      tools: [{ name: 'MyTool', description: 'A tool' }],
    };
    const result = manifestSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('should allow optional fields', () => {
    const minimal = {
      name: '@test/minimal',
      version: '0.0.1',
      description: 'A minimal skill manifest',
      author: { name: 'Author' },
      copilot: { sdkVersion: '1.0.0' },
      tools: [{ name: 'tool', description: 'Does something' }],
    };
    const result = manifestSchema.safeParse(minimal);
    expect(result.success).toBe(true);
  });

  it('should validate pricing configuration', () => {
    const withPricing = {
      ...validManifest,
      pricing: {
        type: 'SUBSCRIPTION',
        price: 9.99,
        currency: 'USD',
        billing: 'MONTHLY',
      },
    };
    const result = manifestSchema.safeParse(withPricing);
    expect(result.success).toBe(true);
  });
});

describe('mapCategoryFromKeywords', () => {
  it('should map integration keywords to INTEGRATIONS', () => {
    expect(mapCategoryFromKeywords(['integration', 'api'])).toBe(SkillCategory.INTEGRATIONS);
    expect(mapCategoryFromKeywords(['API'])).toBe(SkillCategory.INTEGRATIONS);
  });

  it('should map analysis keywords to ANALYSIS', () => {
    expect(mapCategoryFromKeywords(['analysis'])).toBe(SkillCategory.ANALYSIS);
    expect(mapCategoryFromKeywords(['analytics'])).toBe(SkillCategory.ANALYSIS);
  });

  it('should map testing keywords to TESTING', () => {
    expect(mapCategoryFromKeywords(['testing'])).toBe(SkillCategory.TESTING);
    expect(mapCategoryFromKeywords(['test'])).toBe(SkillCategory.TESTING);
  });

  it('should map devops keywords to DEVOPS', () => {
    expect(mapCategoryFromKeywords(['devops'])).toBe(SkillCategory.DEVOPS);
    expect(mapCategoryFromKeywords(['ci', 'cd'])).toBe(SkillCategory.DEVOPS);
  });

  it('should map security keywords to SECURITY', () => {
    expect(mapCategoryFromKeywords(['security'])).toBe(SkillCategory.SECURITY);
    expect(mapCategoryFromKeywords(['auth'])).toBe(SkillCategory.SECURITY);
  });

  it('should return OTHER for unknown keywords', () => {
    expect(mapCategoryFromKeywords(['unknown', 'random'])).toBe(SkillCategory.OTHER);
    expect(mapCategoryFromKeywords([])).toBe(SkillCategory.OTHER);
  });

  it('should use first matching category', () => {
    // integration comes before testing in check order
    expect(mapCategoryFromKeywords(['testing', 'integration'])).toBe(SkillCategory.TESTING);
  });
});
