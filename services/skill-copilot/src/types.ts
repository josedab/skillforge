import { z } from 'zod';

// ============================================================================
// Conversation Types
// ============================================================================

export const MessageRoleSchema = z.enum(['user', 'assistant', 'system']);
export const ConversationStateSchema = z.enum([
  'GATHERING_REQUIREMENTS',
  'SUGGESTING_TOOLS',
  'GENERATING_CODE',
  'REVIEWING_CODE',
  'REFINING',
  'COMPLETED',
]);

export const MessageSchema = z.object({
  id: z.string(),
  role: MessageRoleSchema,
  content: z.string(),
  timestamp: z.string().datetime(),
  metadata: z.object({
    suggestionType: z.enum(['TOOL', 'CODE', 'MANIFEST', 'TEST', 'DOCS', 'GENERAL']).optional(),
    codeSnippets: z.array(z.object({
      language: z.string(),
      code: z.string(),
      filename: z.string().optional(),
    })).optional(),
    suggestedTools: z.array(z.object({
      name: z.string(),
      description: z.string(),
      parameters: z.record(z.unknown()).optional(),
    })).optional(),
    relatedSkills: z.array(z.object({
      id: z.string(),
      name: z.string(),
      relevance: z.number(),
    })).optional(),
  }).optional(),
});

export const ConversationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  state: ConversationStateSchema,
  messages: z.array(MessageSchema),
  context: z.object({
    skillName: z.string().optional(),
    skillDescription: z.string().optional(),
    targetApis: z.array(z.string()).optional(),
    capabilities: z.array(z.string()).optional(),
    generatedManifest: z.record(z.unknown()).optional(),
    generatedCode: z.string().optional(),
    generatedTests: z.string().optional(),
  }),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

// ============================================================================
// Suggestion Types
// ============================================================================

export const SuggestionCategorySchema = z.enum([
  'TOOL_SUGGESTION',
  'PARAMETER_SUGGESTION',
  'ERROR_HANDLING',
  'BEST_PRACTICE',
  'INTEGRATION_TIP',
  'SECURITY_TIP',
  'PERFORMANCE_TIP',
  'DOCUMENTATION_TIP',
]);

export const SuggestionSchema = z.object({
  id: z.string(),
  category: SuggestionCategorySchema,
  title: z.string(),
  description: z.string(),
  codeExample: z.string().optional(),
  confidence: z.number().min(0).max(1),
  relatedDocs: z.array(z.string()).optional(),
});

export const ToolSuggestionSchema = z.object({
  name: z.string(),
  description: z.string(),
  parameters: z.array(z.object({
    name: z.string(),
    type: z.string(),
    description: z.string(),
    required: z.boolean(),
    defaultValue: z.unknown().optional(),
  })),
  codeTemplate: z.string(),
  useCases: z.array(z.string()),
});

// ============================================================================
// Code Generation Types
// ============================================================================

export const CodeGenerationRequestSchema = z.object({
  type: z.enum(['FULL_SKILL', 'TOOL', 'MANIFEST', 'TESTS', 'DOCUMENTATION']),
  context: z.record(z.unknown()),
  userInstructions: z.string().optional(),
  existingCode: z.string().optional(),
});

export const CodeGenerationResultSchema = z.object({
  type: z.string(),
  code: z.string(),
  filename: z.string(),
  language: z.string(),
  explanation: z.string().optional(),
  warnings: z.array(z.string()).optional(),
});

// ============================================================================
// Session Types
// ============================================================================

export const CopilotSessionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  conversationId: z.string(),

  // Current skill being built
  skillDraft: z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    manifest: z.record(z.unknown()).optional(),
    files: z.array(z.object({
      path: z.string(),
      content: z.string(),
      language: z.string(),
    })).optional(),
  }),

  // User preferences
  preferences: z.object({
    codeStyle: z.enum(['minimal', 'verbose', 'documented']).default('documented'),
    testingLevel: z.enum(['none', 'basic', 'comprehensive']).default('basic'),
    autoSuggest: z.boolean().default(true),
    preferredAIModel: z.string().optional(),
  }),

  // Progress tracking
  progress: z.object({
    requirementsGathered: z.boolean().default(false),
    toolsDefined: z.boolean().default(false),
    codeGenerated: z.boolean().default(false),
    testsGenerated: z.boolean().default(false),
    readyToPublish: z.boolean().default(false),
  }),

  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

// ============================================================================
// Template Types
// ============================================================================

export const SkillTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  manifest: z.record(z.unknown()),
  sourceCode: z.string(),
  tags: z.array(z.string()),
  complexity: z.enum(['beginner', 'intermediate', 'advanced']),
  usageCount: z.number(),
});

// ============================================================================
// Inferred Types
// ============================================================================

export type MessageRole = z.infer<typeof MessageRoleSchema>;
export type ConversationState = z.infer<typeof ConversationStateSchema>;
export type Message = z.infer<typeof MessageSchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
export type SuggestionCategory = z.infer<typeof SuggestionCategorySchema>;
export type Suggestion = z.infer<typeof SuggestionSchema>;
export type ToolSuggestion = z.infer<typeof ToolSuggestionSchema>;
export type CodeGenerationRequest = z.infer<typeof CodeGenerationRequestSchema>;
export type CodeGenerationResult = z.infer<typeof CodeGenerationResultSchema>;
export type CopilotSession = z.infer<typeof CopilotSessionSchema>;
export type SkillTemplate = z.infer<typeof SkillTemplateSchema>;

// ============================================================================
// Service Input Types
// ============================================================================

export interface StartConversationInput {
  userId: string;
  initialMessage?: string;
  title?: string;
}

export interface SendMessageInput {
  conversationId: string;
  userId: string;
  message: string;
}

export interface GetSuggestionsInput {
  conversationId: string;
  userId: string;
  context?: string;
}

export interface GenerateCodeInput {
  conversationId: string;
  userId: string;
  type: 'FULL_SKILL' | 'TOOL' | 'MANIFEST' | 'TESTS' | 'DOCUMENTATION';
  instructions?: string;
}

export interface RefineCodeInput {
  conversationId: string;
  userId: string;
  currentCode: string;
  feedback: string;
}

export interface ApplySuggestionInput {
  conversationId: string;
  userId: string;
  suggestionId: string;
}

export interface CreateFromTemplateInput {
  userId: string;
  templateId: string;
  customizations?: {
    name?: string;
    description?: string;
    variables?: Record<string, unknown>;
  };
}
