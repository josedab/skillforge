import { describe, it, expect } from 'vitest';
import { githubSkill } from '../index';

describe('GitHub Skill', () => {
  describe('skill definition', () => {
    it('should be defined', () => {
      expect(githubSkill).toBeDefined();
    });

    it('should be a function that accepts config', () => {
      const skill = githubSkill({ token: 'test-token' });
      expect(skill).toBeDefined();
    });

    it('should have name and version', () => {
      const skill = githubSkill({ token: 'test-token' });
      expect(skill.name).toBe('@skillforge/github');
      expect(skill.version).toBeDefined();
    });

    it('should have tools defined', () => {
      const skill = githubSkill({ token: 'test-token' });
      expect(skill.tools).toBeDefined();
      expect(Array.isArray(skill.tools)).toBe(true);
      expect(skill.tools.length).toBeGreaterThan(0);
    });

    it('should include expected tools', () => {
      const skill = githubSkill({ token: 'test-token' });
      const toolNames = skill.tools.map(t => t.name);

      expect(toolNames).toContain('github_get_repo');
      expect(toolNames).toContain('github_list_issues');
      expect(toolNames).toContain('github_create_issue');
      expect(toolNames).toContain('github_list_prs');
    });

    it('should store token in config', () => {
      const testToken = 'ghp_testtoken123';
      const skill = githubSkill({ token: testToken });
      
      expect(skill.config.token).toBe(testToken);
    });
  });

  describe('tool definitions', () => {
    it('should have descriptions for all tools', () => {
      const skill = githubSkill({ token: 'test-token' });

      for (const tool of skill.tools) {
        expect(tool.description).toBeDefined();
        expect(tool.description.length).toBeGreaterThan(10);
      }
    });

    it('should have parameters for all tools', () => {
      const skill = githubSkill({ token: 'test-token' });

      for (const tool of skill.tools) {
        expect(tool.parameters).toBeDefined();
        expect(tool.parameters?.type).toBe('object');
      }
    });

    it('should have execute function for all tools', () => {
      const skill = githubSkill({ token: 'test-token' });

      for (const tool of skill.tools) {
        expect(tool.execute).toBeDefined();
        expect(typeof tool.execute).toBe('function');
      }
    });
  });

  describe('github_get_repo tool', () => {
    it('should have required owner and repo parameters', () => {
      const skill = githubSkill({ token: 'test-token' });
      const tool = skill.tools.find(t => t.name === 'github_get_repo');

      expect(tool).toBeDefined();
      expect(tool?.parameters?.required).toContain('owner');
      expect(tool?.parameters?.required).toContain('repo');
    });
  });

  describe('github_list_issues tool', () => {
    it('should have optional filters', () => {
      const skill = githubSkill({ token: 'test-token' });
      const tool = skill.tools.find(t => t.name === 'github_list_issues');

      expect(tool).toBeDefined();
      expect(tool?.parameters?.properties).toHaveProperty('state');
      expect(tool?.parameters?.properties).toHaveProperty('labels');
      expect(tool?.parameters?.properties).toHaveProperty('per_page');
    });
  });

  describe('github_create_issue tool', () => {
    it('should require title', () => {
      const skill = githubSkill({ token: 'test-token' });
      const tool = skill.tools.find(t => t.name === 'github_create_issue');

      expect(tool).toBeDefined();
      expect(tool?.parameters?.required).toContain('title');
    });

    it('should have optional body and labels', () => {
      const skill = githubSkill({ token: 'test-token' });
      const tool = skill.tools.find(t => t.name === 'github_create_issue');

      expect(tool?.parameters?.properties).toHaveProperty('body');
      expect(tool?.parameters?.properties).toHaveProperty('labels');
    });
  });
});
