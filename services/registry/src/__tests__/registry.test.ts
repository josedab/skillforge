import { describe, it, expect } from 'vitest';
import * as semver from 'semver';
import { validateManifest, parseSkillName, formatSkillName } from '../manifest';
import { compareVersions, isVersionNewer, satisfiesVersionRange } from '../version-resolver';

describe('Manifest utilities', () => {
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
      expect(() => parseSkillName('acme/my-skill')).toThrow();
    });

    it('should throw for invalid skill name without /', () => {
      expect(() => parseSkillName('@acme-my-skill')).toThrow();
    });

    it('should throw for empty string', () => {
      expect(() => parseSkillName('')).toThrow();
    });
  });

  describe('formatSkillName', () => {
    it('should format namespace and package name', () => {
      const result = formatSkillName('acme', 'my-skill');
      expect(result).toBe('@acme/my-skill');
    });
  });

  describe('validateManifest', () => {
    const validManifest = {
      name: '@test/my-skill',
      version: '1.0.0',
      description: 'A test skill for validation that is at least 10 chars',
      author: { name: 'Test Author' },
      license: 'MIT',
      copilot: { sdkVersion: '1.0.0' },
      capabilities: ['test:read'],
      tools: [
        { name: 'test_tool', description: 'A test tool description that is valid' },
      ],
    };

    it('should pass validation for valid manifest', () => {
      const result = validateManifest(validManifest);
      expect(result.name).toBe('@test/my-skill');
    });

    it('should throw for missing name', () => {
      const manifest = { ...validManifest, name: undefined };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should throw for invalid name format', () => {
      const manifest = { ...validManifest, name: 'invalid-name' };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should throw for invalid version format', () => {
      const manifest = { ...validManifest, version: 'not-semver' };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should throw for short description', () => {
      const manifest = { ...validManifest, description: 'short' };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should throw for missing author', () => {
      const manifest = { ...validManifest, author: undefined };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should throw for empty tools array', () => {
      const manifest = { ...validManifest, tools: [] };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should throw for tool without name', () => {
      const manifest = { 
        ...validManifest, 
        tools: [{ description: 'Missing name tool description' }] 
      };
      expect(() => validateManifest(manifest)).toThrow();
    });

    it('should validate tool name format', () => {
      const manifest = { 
        ...validManifest, 
        tools: [{ name: 'Invalid Tool Name!', description: 'test description here' }] 
      };
      expect(() => validateManifest(manifest)).toThrow();
    });
  });
});

describe('Version utilities', () => {
  describe('compareVersions', () => {
    it('should correctly compare major versions', () => {
      expect(compareVersions('2.0.0', '1.0.0')).toBe(1);
      expect(compareVersions('1.0.0', '2.0.0')).toBe(-1);
      expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    });

    it('should correctly compare minor versions', () => {
      expect(compareVersions('1.2.0', '1.1.0')).toBe(1);
      expect(compareVersions('1.1.0', '1.2.0')).toBe(-1);
    });

    it('should correctly compare patch versions', () => {
      expect(compareVersions('1.0.2', '1.0.1')).toBe(1);
      expect(compareVersions('1.0.1', '1.0.2')).toBe(-1);
    });

    it('should handle pre-release versions', () => {
      expect(compareVersions('1.0.0', '1.0.0-alpha')).toBe(1);
      expect(compareVersions('1.0.0-beta', '1.0.0-alpha')).toBe(1);
    });
  });

  describe('isVersionNewer', () => {
    it('should return true when candidate is newer', () => {
      expect(isVersionNewer('1.0.0', '2.0.0')).toBe(true);
      expect(isVersionNewer('1.0.0', '1.1.0')).toBe(true);
      expect(isVersionNewer('1.0.0', '1.0.1')).toBe(true);
    });

    it('should return false when candidate is older or equal', () => {
      expect(isVersionNewer('2.0.0', '1.0.0')).toBe(false);
      expect(isVersionNewer('1.0.0', '1.0.0')).toBe(false);
    });
  });

  describe('satisfiesVersionRange', () => {
    it('should match exact version', () => {
      expect(satisfiesVersionRange('1.0.0', '1.0.0')).toBe(true);
      expect(satisfiesVersionRange('1.0.1', '1.0.0')).toBe(false);
    });

    it('should match caret range', () => {
      expect(satisfiesVersionRange('1.1.0', '^1.0.0')).toBe(true);
      expect(satisfiesVersionRange('1.9.9', '^1.0.0')).toBe(true);
      expect(satisfiesVersionRange('2.0.0', '^1.0.0')).toBe(false);
    });

    it('should match tilde range', () => {
      expect(satisfiesVersionRange('1.0.5', '~1.0.0')).toBe(true);
      expect(satisfiesVersionRange('1.1.0', '~1.0.0')).toBe(false);
    });

    it('should match >= range', () => {
      expect(satisfiesVersionRange('1.0.0', '>=1.0.0')).toBe(true);
      expect(satisfiesVersionRange('2.0.0', '>=1.0.0')).toBe(true);
      expect(satisfiesVersionRange('0.9.0', '>=1.0.0')).toBe(false);
    });
  });

  describe('semver sorting', () => {
    it('should sort versions correctly', () => {
      const versions = ['1.0.0', '2.0.0', '1.5.0', '1.0.1'];
      const sorted = versions.sort((a, b) => semver.rcompare(a, b));
      
      expect(sorted[0]).toBe('2.0.0');
      expect(sorted[sorted.length - 1]).toBe('1.0.0');
    });

    it('should find max satisfying version', () => {
      const versions = ['1.0.0', '1.0.1', '1.1.0', '2.0.0', '2.0.1'];
      
      expect(semver.maxSatisfying(versions, '^1.0.0')).toBe('1.1.0');
      expect(semver.maxSatisfying(versions, '~1.0.0')).toBe('1.0.1');
      expect(semver.maxSatisfying(versions, '*')).toBe('2.0.1');
    });
  });
});
