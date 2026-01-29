import { describe, it, expect } from 'vitest';
import {
  validatePackage,
  parseSkillName,
  calculateChecksum,
} from '../package-extractor';
import type { PackageContents } from '../types';

describe('parseSkillName', () => {
  it('should parse valid skill name', () => {
    const result = parseSkillName('@acme/my-skill');
    expect(result).toEqual({
      namespace: 'acme',
      packageName: 'my-skill',
    });
  });

  it('should parse skill name with numbers', () => {
    const result = parseSkillName('@org123/skill-v2');
    expect(result).toEqual({
      namespace: 'org123',
      packageName: 'skill-v2',
    });
  });

  it('should throw for invalid skill name without @', () => {
    expect(() => parseSkillName('acme/my-skill')).toThrow('Invalid skill name format');
  });

  it('should throw for invalid skill name without /', () => {
    expect(() => parseSkillName('@acme-my-skill')).toThrow('Invalid skill name format');
  });

  it('should throw for empty string', () => {
    expect(() => parseSkillName('')).toThrow('Invalid skill name format');
  });
});

describe('calculateChecksum', () => {
  it('should calculate sha256 checksum', () => {
    const buffer = Buffer.from('test content');
    const checksum = calculateChecksum(buffer);
    
    expect(checksum).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('should return consistent checksum for same content', () => {
    const buffer1 = Buffer.from('same content');
    const buffer2 = Buffer.from('same content');
    
    expect(calculateChecksum(buffer1)).toBe(calculateChecksum(buffer2));
  });

  it('should return different checksum for different content', () => {
    const buffer1 = Buffer.from('content 1');
    const buffer2 = Buffer.from('content 2');
    
    expect(calculateChecksum(buffer1)).not.toBe(calculateChecksum(buffer2));
  });
});

describe('validatePackage', () => {
  const validManifest = {
    name: '@test/my-skill',
    version: '1.0.0',
    description: 'A test skill for validation',
    author: { name: 'Test Author' },
    license: 'MIT',
    copilot: { sdkVersion: '>=1.0.0' },
    capabilities: ['test:read'],
    tools: [
      { name: 'test_tool', description: 'A test tool' },
    ],
  };

  it('should pass validation for valid package', () => {
    const contents: PackageContents = {
      manifest: validManifest,
      files: new Map([
        ['skillforge.yaml', 'manifest content'],
        ['dist/index.js', 'module.exports = {}'],
      ]),
      readme: '# Test Skill',
    };

    const result = validatePackage(contents);
    
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should fail if skillforge.yaml is missing', () => {
    const contents: PackageContents = {
      manifest: validManifest,
      files: new Map([
        ['dist/index.js', 'module.exports = {}'],
      ]),
    };

    const result = validatePackage(contents);
    
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === 'MISSING_REQUIRED_FILE')).toBe(true);
  });

  it('should warn if README is missing', () => {
    const contents: PackageContents = {
      manifest: validManifest,
      files: new Map([
        ['skillforge.yaml', 'manifest content'],
        ['dist/index.js', 'module.exports = {}'],
      ]),
    };

    const result = validatePackage(contents);
    
    expect(result.warnings.some(w => w.code === 'MISSING_README')).toBe(true);
  });

  it('should warn if no entry point is found', () => {
    const contents: PackageContents = {
      manifest: validManifest,
      files: new Map([
        ['skillforge.yaml', 'manifest content'],
        ['some-file.ts', 'export const x = 1'],
      ]),
      readme: '# Test',
    };

    const result = validatePackage(contents);
    
    expect(result.warnings.some(w => w.code === 'MISSING_ENTRY_POINT')).toBe(true);
  });

  it('should warn about short tool descriptions', () => {
    const contents: PackageContents = {
      manifest: {
        ...validManifest,
        tools: [{ name: 'test_tool', description: 'Short' }],
      },
      files: new Map([
        ['skillforge.yaml', 'manifest content'],
        ['dist/index.js', 'module.exports = {}'],
      ]),
      readme: '# Test',
    };

    const result = validatePackage(contents);
    
    expect(result.warnings.some(w => w.code === 'SHORT_TOOL_DESCRIPTION')).toBe(true);
  });

  it('should warn if no keywords are provided', () => {
    const contents: PackageContents = {
      manifest: {
        ...validManifest,
        keywords: [],
      },
      files: new Map([
        ['skillforge.yaml', 'manifest content'],
        ['dist/index.js', 'module.exports = {}'],
      ]),
      readme: '# Test',
    };

    const result = validatePackage(contents);
    
    expect(result.warnings.some(w => w.code === 'NO_KEYWORDS')).toBe(true);
  });
});
