import {
  Conversation,
  ConversationState,
  Message,
  MessageRole,
} from './types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('conversation-manager');

export interface ConversationManagerConfig {
  maxMessagesInContext?: number;
  stateTransitionRules?: StateTransitionRule[];
}

export interface StateTransitionRule {
  from: ConversationState;
  to: ConversationState;
  trigger: (conversation: Conversation, message: Message) => boolean;
}

const DEFAULT_TRANSITION_RULES: StateTransitionRule[] = [
  {
    from: 'GATHERING_REQUIREMENTS',
    to: 'SUGGESTING_TOOLS',
    trigger: (conv) => {
      return !!(conv.context.skillName && conv.context.skillDescription);
    },
  },
  {
    from: 'SUGGESTING_TOOLS',
    to: 'GENERATING_CODE',
    trigger: (conv, msg) => {
      const content = msg.content.toLowerCase();
      return content.includes('generate') || content.includes('create code') || content.includes('write code');
    },
  },
  {
    from: 'GENERATING_CODE',
    to: 'REVIEWING_CODE',
    trigger: (conv) => {
      return !!conv.context.generatedCode;
    },
  },
  {
    from: 'REVIEWING_CODE',
    to: 'REFINING',
    trigger: (conv, msg) => {
      const content = msg.content.toLowerCase();
      return content.includes('change') || content.includes('modify') || content.includes('update') || content.includes('fix');
    },
  },
  {
    from: 'REFINING',
    to: 'REVIEWING_CODE',
    trigger: (conv) => {
      return !!conv.context.generatedCode;
    },
  },
  {
    from: 'REVIEWING_CODE',
    to: 'COMPLETED',
    trigger: (conv, msg) => {
      const content = msg.content.toLowerCase();
      return content.includes('done') || content.includes('looks good') || content.includes('publish') || content.includes('finish');
    },
  },
];

export class ConversationManager {
  private config: ConversationManagerConfig;
  private transitionRules: StateTransitionRule[];

  constructor(config: ConversationManagerConfig = {}) {
    this.config = {
      maxMessagesInContext: config.maxMessagesInContext || 20,
      ...config,
    };
    this.transitionRules = config.stateTransitionRules || DEFAULT_TRANSITION_RULES;
  }

  createConversation(userId: string, title?: string): Conversation {
    const now = new Date().toISOString();
    const id = this.generateId();

    return {
      id,
      userId,
      title: title || 'New Skill',
      state: 'GATHERING_REQUIREMENTS',
      messages: [],
      context: {},
      createdAt: now,
      updatedAt: now,
    };
  }

  addMessage(conversation: Conversation, role: MessageRole, content: string, metadata?: Message['metadata']): Message {
    const message: Message = {
      id: this.generateId(),
      role,
      content,
      timestamp: new Date().toISOString(),
      metadata,
    };

    conversation.messages.push(message);
    conversation.updatedAt = new Date().toISOString();

    // Extract context from user messages
    if (role === 'user') {
      this.extractContext(conversation, content);
    }

    // Check for state transitions
    this.checkStateTransition(conversation, message);

    return message;
  }

  private extractContext(conversation: Conversation, content: string): void {
    const contentLower = content.toLowerCase();

    // Extract skill name
    const namePatterns = [
      /(?:name|call)\s+(?:it|the skill)\s+["']?(@?[\w/-]+)["']?/i,
      /skill\s+(?:name|named)\s+["']?(@?[\w/-]+)["']?/i,
      /create\s+(?:a\s+)?["']?(@?[\w/-]+)["']?\s+skill/i,
    ];

    for (const pattern of namePatterns) {
      const match = content.match(pattern);
      if (match) {
        conversation.context.skillName = match[1];
        break;
      }
    }

    // Extract APIs mentioned
    if (contentLower.includes('api') || contentLower.includes('integrate') || contentLower.includes('connect')) {
      const apiPatterns = [
        /(?:github|jira|slack|notion|trello|asana|linear|discord|zendesk|salesforce|stripe|twilio)/gi,
      ];

      for (const pattern of apiPatterns) {
        const matches = content.match(pattern);
        if (matches) {
          const existingApis = conversation.context.targetApis || [];
          conversation.context.targetApis = [...new Set([...existingApis, ...matches.map(m => m.toLowerCase())])];
        }
      }
    }

    // Extract description from longer messages
    if (content.length > 50 && !conversation.context.skillDescription) {
      // If this looks like a description (mentions what the skill does)
      if (contentLower.includes('that') || contentLower.includes('which') || contentLower.includes('to ')) {
        conversation.context.skillDescription = content;
      }
    }

    // Extract capabilities
    const capabilityKeywords = ['read', 'write', 'create', 'update', 'delete', 'search', 'list', 'manage', 'sync'];
    const mentionedCapabilities = capabilityKeywords.filter(kw => contentLower.includes(kw));
    if (mentionedCapabilities.length > 0) {
      const existingCapabilities = conversation.context.capabilities || [];
      conversation.context.capabilities = [...new Set([...existingCapabilities, ...mentionedCapabilities])];
    }
  }

  private checkStateTransition(conversation: Conversation, message: Message): void {
    for (const rule of this.transitionRules) {
      if (conversation.state === rule.from && rule.trigger(conversation, message)) {
        const previousState = conversation.state;
        conversation.state = rule.to;
        logger.info(
          { conversationId: conversation.id, from: previousState, to: rule.to },
          'Conversation state transition'
        );
        break;
      }
    }
  }

  getContextWindow(conversation: Conversation): Message[] {
    const maxMessages = this.config.maxMessagesInContext || 20;
    return conversation.messages.slice(-maxMessages);
  }

  buildPromptContext(conversation: Conversation): string {
    const parts: string[] = [];

    // Add conversation context
    if (conversation.context.skillName) {
      parts.push(`Skill Name: ${conversation.context.skillName}`);
    }
    if (conversation.context.skillDescription) {
      parts.push(`Description: ${conversation.context.skillDescription}`);
    }
    if (conversation.context.targetApis && conversation.context.targetApis.length > 0) {
      parts.push(`Target APIs: ${conversation.context.targetApis.join(', ')}`);
    }
    if (conversation.context.capabilities && conversation.context.capabilities.length > 0) {
      parts.push(`Capabilities: ${conversation.context.capabilities.join(', ')}`);
    }

    // Add recent messages
    const recentMessages = this.getContextWindow(conversation);
    if (recentMessages.length > 0) {
      parts.push('\n--- Recent Conversation ---');
      for (const msg of recentMessages.slice(-5)) {
        parts.push(`${msg.role}: ${msg.content}`);
      }
    }

    return parts.join('\n');
  }

  updateContext(conversation: Conversation, updates: Partial<Conversation['context']>): void {
    conversation.context = {
      ...conversation.context,
      ...updates,
    };
    conversation.updatedAt = new Date().toISOString();
  }

  getStatePrompt(state: ConversationState): string {
    const prompts: Record<ConversationState, string> = {
      GATHERING_REQUIREMENTS: `You are helping the user define their skill requirements. Ask clarifying questions about:
- What the skill should do
- What APIs it needs to integrate with
- What tools it should provide
Be conversational and helpful.`,

      SUGGESTING_TOOLS: `Based on the requirements, suggest relevant tools the skill should include.
For each tool, briefly describe what it does and what parameters it needs.
Ask if the user wants to add, modify, or remove any tools.`,

      GENERATING_CODE: `You are now generating the skill code. Create:
1. A complete skillforge.yaml manifest
2. TypeScript source code implementing all tools
3. Follow SkillForge SDK best practices
Include proper error handling and input validation.`,

      REVIEWING_CODE: `Present the generated code to the user for review.
Explain what each part does and ask for feedback.
Be ready to make changes based on their input.`,

      REFINING: `The user wants to refine the generated code.
Make the requested changes while maintaining code quality.
Explain what changes you made.`,

      COMPLETED: `The skill is complete! Summarize what was created and explain:
- How to test it
- How to publish it
- Next steps for using the skill`,
    };

    return prompts[state];
  }

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}

export const conversationManager = new ConversationManager();
