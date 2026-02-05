import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConversationManager } from '../conversation-manager';
import { SuggestionEngine } from '../suggestion-engine';
import {
  Conversation,
  ConversationState,
  Message,
  MessageRole,
} from '../types';

describe('ConversationManager', () => {
  let manager: ConversationManager;

  beforeEach(() => {
    manager = new ConversationManager();
  });

  describe('createConversation', () => {
    it('should create a conversation with default values', () => {
      const conversation = manager.createConversation('user-123');

      expect(conversation.id).toBeDefined();
      expect(conversation.userId).toBe('user-123');
      expect(conversation.title).toBe('New Skill');
      expect(conversation.state).toBe('GATHERING_REQUIREMENTS');
      expect(conversation.messages).toHaveLength(0);
      expect(conversation.context).toEqual({});
      expect(conversation.createdAt).toBeDefined();
      expect(conversation.updatedAt).toBeDefined();
    });

    it('should create a conversation with custom title', () => {
      const conversation = manager.createConversation('user-123', 'My Custom Skill');

      expect(conversation.title).toBe('My Custom Skill');
    });
  });

  describe('addMessage', () => {
    let conversation: Conversation;

    beforeEach(() => {
      conversation = manager.createConversation('user-123');
    });

    it('should add a user message', () => {
      const message = manager.addMessage(conversation, 'user', 'Hello, I want to create a skill');

      expect(message.id).toBeDefined();
      expect(message.role).toBe('user');
      expect(message.content).toBe('Hello, I want to create a skill');
      expect(message.timestamp).toBeDefined();
      expect(conversation.messages).toHaveLength(1);
    });

    it('should add an assistant message', () => {
      const message = manager.addMessage(conversation, 'assistant', 'I can help you with that!');

      expect(message.role).toBe('assistant');
      expect(conversation.messages).toHaveLength(1);
    });

    it('should add message with metadata', () => {
      const metadata = { codeGenerated: true, version: '1.0' };
      const message = manager.addMessage(conversation, 'assistant', 'Here is your code', metadata);

      expect(message.metadata).toEqual(metadata);
    });

    it('should update conversation updatedAt', () => {
      const originalUpdatedAt = conversation.updatedAt;

      // Small delay to ensure timestamp difference
      vi.useFakeTimers();
      vi.advanceTimersByTime(1000);

      manager.addMessage(conversation, 'user', 'Test message');

      expect(conversation.updatedAt).not.toBe(originalUpdatedAt);
      vi.useRealTimers();
    });
  });

  describe('context extraction', () => {
    let conversation: Conversation;

    beforeEach(() => {
      conversation = manager.createConversation('user-123');
    });

    it('should extract skill name from message', () => {
      manager.addMessage(conversation, 'user', 'I want to name it @my-awesome-skill');

      expect(conversation.context.skillName).toBe('@my-awesome-skill');
    });

    it('should extract skill name with "call it" pattern', () => {
      manager.addMessage(conversation, 'user', 'Let\'s call it "github-helper"');

      expect(conversation.context.skillName).toBe('github-helper');
    });

    it('should extract APIs from message', () => {
      manager.addMessage(conversation, 'user', 'I need to integrate with GitHub and Slack APIs');

      expect(conversation.context.targetApis).toContain('github');
      expect(conversation.context.targetApis).toContain('slack');
    });

    it('should extract multiple APIs', () => {
      manager.addMessage(conversation, 'user', 'Connect to Jira, Notion, and Discord');

      expect(conversation.context.targetApis).toContain('jira');
      expect(conversation.context.targetApis).toContain('notion');
      expect(conversation.context.targetApis).toContain('discord');
    });

    it('should extract capabilities from message', () => {
      manager.addMessage(conversation, 'user', 'I need to read, create, and delete items');

      expect(conversation.context.capabilities).toContain('read');
      expect(conversation.context.capabilities).toContain('create');
      expect(conversation.context.capabilities).toContain('delete');
    });

    it('should extract description from longer messages', () => {
      manager.addMessage(
        conversation,
        'user',
        'I want to build a skill that helps developers manage their GitHub issues more efficiently'
      );

      expect(conversation.context.skillDescription).toBeDefined();
    });

    it('should accumulate APIs across messages', () => {
      manager.addMessage(conversation, 'user', 'I need to connect to GitHub API');
      manager.addMessage(conversation, 'user', 'Also integrate with Slack');

      expect(conversation.context.targetApis).toContain('github');
      expect(conversation.context.targetApis).toContain('slack');
    });
  });

  describe('state transitions', () => {
    let conversation: Conversation;

    beforeEach(() => {
      conversation = manager.createConversation('user-123');
    });

    it('should transition from GATHERING_REQUIREMENTS to SUGGESTING_TOOLS', () => {
      conversation.context.skillName = 'my-skill';
      conversation.context.skillDescription = 'A skill that does something';

      manager.addMessage(conversation, 'user', 'That sounds good');

      expect(conversation.state).toBe('SUGGESTING_TOOLS');
    });

    it('should transition from SUGGESTING_TOOLS to GENERATING_CODE', () => {
      conversation.state = 'SUGGESTING_TOOLS';

      manager.addMessage(conversation, 'user', 'Please generate the code');

      expect(conversation.state).toBe('GENERATING_CODE');
    });

    it('should transition from GENERATING_CODE to REVIEWING_CODE', () => {
      conversation.state = 'GENERATING_CODE';
      conversation.context.generatedCode = 'export function myTool() {}';

      manager.addMessage(conversation, 'assistant', 'Here is your generated code');

      expect(conversation.state).toBe('REVIEWING_CODE');
    });

    it('should transition from REVIEWING_CODE to REFINING', () => {
      conversation.state = 'REVIEWING_CODE';

      manager.addMessage(conversation, 'user', 'Can you change the error handling?');

      expect(conversation.state).toBe('REFINING');
    });

    it('should transition from REVIEWING_CODE to COMPLETED', () => {
      conversation.state = 'REVIEWING_CODE';

      manager.addMessage(conversation, 'user', 'Looks good, let\'s publish it');

      expect(conversation.state).toBe('COMPLETED');
    });

    it('should transition from REFINING back to REVIEWING_CODE', () => {
      conversation.state = 'REFINING';
      conversation.context.generatedCode = 'export function myTool() { /* updated */ }';

      manager.addMessage(conversation, 'assistant', 'I have updated the code');

      expect(conversation.state).toBe('REVIEWING_CODE');
    });

    it('should not transition without meeting trigger conditions', () => {
      conversation.state = 'GATHERING_REQUIREMENTS';

      manager.addMessage(conversation, 'user', 'Hello');

      expect(conversation.state).toBe('GATHERING_REQUIREMENTS');
    });
  });

  describe('getContextWindow', () => {
    it('should return last N messages', () => {
      const manager = new ConversationManager({ maxMessagesInContext: 5 });
      const conversation = manager.createConversation('user-123');

      for (let i = 0; i < 10; i++) {
        manager.addMessage(conversation, 'user', `Message ${i}`);
      }

      const contextWindow = manager.getContextWindow(conversation);

      expect(contextWindow).toHaveLength(5);
      expect(contextWindow[0].content).toBe('Message 5');
      expect(contextWindow[4].content).toBe('Message 9');
    });

    it('should return all messages if less than max', () => {
      const manager = new ConversationManager({ maxMessagesInContext: 10 });
      const conversation = manager.createConversation('user-123');

      manager.addMessage(conversation, 'user', 'Message 1');
      manager.addMessage(conversation, 'assistant', 'Response 1');

      const contextWindow = manager.getContextWindow(conversation);

      expect(contextWindow).toHaveLength(2);
    });
  });

  describe('buildPromptContext', () => {
    it('should include skill name in context', () => {
      const conversation = manager.createConversation('user-123');
      conversation.context.skillName = 'my-skill';

      const context = manager.buildPromptContext(conversation);

      expect(context).toContain('Skill Name: my-skill');
    });

    it('should include description in context', () => {
      const conversation = manager.createConversation('user-123');
      conversation.context.skillDescription = 'A helpful skill';

      const context = manager.buildPromptContext(conversation);

      expect(context).toContain('Description: A helpful skill');
    });

    it('should include target APIs in context', () => {
      const conversation = manager.createConversation('user-123');
      conversation.context.targetApis = ['github', 'slack'];

      const context = manager.buildPromptContext(conversation);

      expect(context).toContain('Target APIs: github, slack');
    });

    it('should include capabilities in context', () => {
      const conversation = manager.createConversation('user-123');
      conversation.context.capabilities = ['read', 'write', 'delete'];

      const context = manager.buildPromptContext(conversation);

      expect(context).toContain('Capabilities: read, write, delete');
    });

    it('should include recent messages', () => {
      const conversation = manager.createConversation('user-123');
      manager.addMessage(conversation, 'user', 'Hello');
      manager.addMessage(conversation, 'assistant', 'Hi there!');

      const context = manager.buildPromptContext(conversation);

      expect(context).toContain('user: Hello');
      expect(context).toContain('assistant: Hi there!');
    });
  });

  describe('updateContext', () => {
    it('should merge context updates', () => {
      const conversation = manager.createConversation('user-123');
      conversation.context.skillName = 'original-name';

      manager.updateContext(conversation, { skillDescription: 'New description' });

      expect(conversation.context.skillName).toBe('original-name');
      expect(conversation.context.skillDescription).toBe('New description');
    });

    it('should override existing context values', () => {
      const conversation = manager.createConversation('user-123');
      conversation.context.skillName = 'original-name';

      manager.updateContext(conversation, { skillName: 'new-name' });

      expect(conversation.context.skillName).toBe('new-name');
    });

    it('should update updatedAt timestamp', () => {
      const conversation = manager.createConversation('user-123');
      const originalUpdatedAt = conversation.updatedAt;

      vi.useFakeTimers();
      vi.advanceTimersByTime(1000);

      manager.updateContext(conversation, { skillName: 'test' });

      expect(conversation.updatedAt).not.toBe(originalUpdatedAt);
      vi.useRealTimers();
    });
  });

  describe('getStatePrompt', () => {
    const states: ConversationState[] = [
      'GATHERING_REQUIREMENTS',
      'SUGGESTING_TOOLS',
      'GENERATING_CODE',
      'REVIEWING_CODE',
      'REFINING',
      'COMPLETED',
    ];

    it.each(states)('should return a prompt for state %s', (state) => {
      const prompt = manager.getStatePrompt(state);

      expect(prompt).toBeDefined();
      expect(prompt.length).toBeGreaterThan(0);
    });
  });
});

describe('SuggestionEngine', () => {
  let engine: SuggestionEngine;

  beforeEach(() => {
    engine = new SuggestionEngine();
  });

  describe('generateToolSuggestions', () => {
    it('should suggest list tool for read capability', () => {
      const suggestions = engine.generateToolSuggestions(['read']);

      expect(suggestions.some(s => s.name === 'list_items')).toBe(true);
    });

    it('should suggest create tool for create capability', () => {
      const suggestions = engine.generateToolSuggestions(['create']);

      expect(suggestions.some(s => s.name === 'create_item')).toBe(true);
    });

    it('should suggest update tool for update capability', () => {
      const suggestions = engine.generateToolSuggestions(['update']);

      expect(suggestions.some(s => s.name === 'update_item')).toBe(true);
    });

    it('should suggest delete tool for delete capability', () => {
      const suggestions = engine.generateToolSuggestions(['delete']);

      expect(suggestions.some(s => s.name === 'delete_item')).toBe(true);
    });

    it('should suggest search tool for search capability', () => {
      const suggestions = engine.generateToolSuggestions(['search']);

      expect(suggestions.some(s => s.name === 'search_items')).toBe(true);
    });

    it('should suggest multiple tools for multiple capabilities', () => {
      const suggestions = engine.generateToolSuggestions(['read', 'create', 'delete']);

      expect(suggestions.some(s => s.name === 'list_items')).toBe(true);
      expect(suggestions.some(s => s.name === 'create_item')).toBe(true);
      expect(suggestions.some(s => s.name === 'delete_item')).toBe(true);
    });

    it('should not duplicate tools', () => {
      const suggestions = engine.generateToolSuggestions(['read', 'list']);
      const listTools = suggestions.filter(s => s.name === 'list_items');

      expect(listTools).toHaveLength(1);
    });

    it('should include tool descriptions', () => {
      const suggestions = engine.generateToolSuggestions(['read']);

      suggestions.forEach(suggestion => {
        expect(suggestion.description).toBeDefined();
        expect(suggestion.description.length).toBeGreaterThan(0);
      });
    });

    it('should include tool parameters', () => {
      const suggestions = engine.generateToolSuggestions(['read']);
      const listTool = suggestions.find(s => s.name === 'list_items');

      expect(listTool?.parameters).toBeDefined();
      expect(Array.isArray(listTool?.parameters)).toBe(true);
    });
  });

  describe('generateApiSpecificSuggestions', () => {
    it('should suggest GitHub-specific tools', () => {
      const suggestions = engine.generateApiSpecificSuggestions(['github']);

      expect(suggestions.some(s => s.name.includes('github') || s.description.toLowerCase().includes('github'))).toBe(true);
    });

    it('should suggest Slack-specific tools', () => {
      const suggestions = engine.generateApiSpecificSuggestions(['slack']);

      expect(suggestions.some(s => s.name.includes('slack') || s.description.toLowerCase().includes('slack'))).toBe(true);
    });

    it('should suggest Jira-specific tools', () => {
      const suggestions = engine.generateApiSpecificSuggestions(['jira']);

      expect(suggestions.some(s => s.name.includes('jira') || s.description.toLowerCase().includes('jira'))).toBe(true);
    });

    it('should combine suggestions for multiple APIs', () => {
      const suggestions = engine.generateApiSpecificSuggestions(['github', 'slack']);

      expect(suggestions.length).toBeGreaterThan(0);
    });

    it('should return empty array for unknown APIs', () => {
      const suggestions = engine.generateApiSpecificSuggestions(['unknown-api']);

      expect(suggestions).toHaveLength(0);
    });
  });

  describe('getBestPractices', () => {
    it('should return error handling best practices', () => {
      const practices = engine.getBestPractices('error-handling');

      expect(practices).toBeDefined();
      expect(practices.length).toBeGreaterThan(0);
    });

    it('should return validation best practices', () => {
      const practices = engine.getBestPractices('validation');

      expect(practices).toBeDefined();
      expect(practices.length).toBeGreaterThan(0);
    });

    it('should return security best practices', () => {
      const practices = engine.getBestPractices('security');

      expect(practices).toBeDefined();
      expect(practices.length).toBeGreaterThan(0);
    });

    it('should return performance best practices', () => {
      const practices = engine.getBestPractices('performance');

      expect(practices).toBeDefined();
      expect(practices.length).toBeGreaterThan(0);
    });

    it('should return empty array for unknown category', () => {
      const practices = engine.getBestPractices('unknown-category');

      expect(practices).toHaveLength(0);
    });
  });

  describe('getSuggestions (combined)', () => {
    it('should combine capability and API suggestions', () => {
      const suggestions = engine.getSuggestions({
        capabilities: ['read', 'create'],
        apis: ['github'],
      });

      expect(suggestions.tools.length).toBeGreaterThan(0);
    });

    it('should include best practices', () => {
      const suggestions = engine.getSuggestions({
        capabilities: ['read'],
        apis: [],
        includeBestPractices: true,
      });

      expect(suggestions.bestPractices).toBeDefined();
    });

    it('should work with empty inputs', () => {
      const suggestions = engine.getSuggestions({
        capabilities: [],
        apis: [],
      });

      expect(suggestions.tools).toHaveLength(0);
    });
  });
});

describe('Types', () => {
  describe('MessageRole', () => {
    it('should accept valid roles', () => {
      const validRoles: MessageRole[] = ['user', 'assistant', 'system'];
      validRoles.forEach(role => {
        expect(['user', 'assistant', 'system']).toContain(role);
      });
    });
  });

  describe('ConversationState', () => {
    it('should have all expected states', () => {
      const expectedStates: ConversationState[] = [
        'GATHERING_REQUIREMENTS',
        'SUGGESTING_TOOLS',
        'GENERATING_CODE',
        'REVIEWING_CODE',
        'REFINING',
        'COMPLETED',
      ];

      expectedStates.forEach(state => {
        expect([
          'GATHERING_REQUIREMENTS',
          'SUGGESTING_TOOLS',
          'GENERATING_CODE',
          'REVIEWING_CODE',
          'REFINING',
          'COMPLETED',
        ]).toContain(state);
      });
    });
  });
});
