import { z } from 'zod';

export const GenerationComplexitySchema = z.enum(['SIMPLE', 'STANDARD', 'ADVANCED']);
export const GenerationStatusSchema = z.enum(['PENDING', 'GENERATING', 'COMPLETED', 'FAILED']);
export const GenerationFeedbackSchema = z.enum(['HELPFUL', 'PARTIALLY_HELPFUL', 'NOT_HELPFUL']);

export type GenerationComplexity = z.infer<typeof GenerationComplexitySchema>;
export type GenerationStatus = z.infer<typeof GenerationStatusSchema>;
export type GenerationFeedback = z.infer<typeof GenerationFeedbackSchema>;

export interface GenerationContext {
  // API documentation or examples
  apiDocumentation?: string;
  // Existing code examples
  codeExamples?: string[];
  // Target API endpoints
  targetApis?: Array<{
    method: string;
    endpoint: string;
    description?: string;
  }>;
  // Additional context
  additionalNotes?: string;
}

export interface GenerationRequest {
  userId: string;
  prompt: string;
  context?: GenerationContext;
  targetFramework?: string;
  complexity?: GenerationComplexity;
}

export interface GeneratedSkill {
  manifest: SkillManifest;
  sourceCode: string;
  tests?: string;
  documentation?: string;
}

export interface SkillManifest {
  name: string;
  version: string;
  description: string;
  author: {
    name: string;
    email?: string;
  };
  license: string;
  copilot: {
    sdkVersion: string;
    mcpVersion?: string;
  };
  capabilities: string[];
  tools: ToolDefinition[];
  keywords: string[];
  dependencies?: Record<string, string>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ParameterDefinition>;
    required?: string[];
  };
}

export interface ParameterDefinition {
  type: string;
  description?: string;
  default?: unknown;
  enum?: string[];
}

export interface GenerationResult {
  id: string;
  status: GenerationStatus;
  generatedSkill?: GeneratedSkill;
  error?: string;
  tokensUsed?: number;
  modelUsed?: string;
  createdAt: Date;
  completedAt?: Date;
}

export interface PromptTemplate {
  name: string;
  description: string;
  template: string;
  variables: string[];
  complexity: GenerationComplexity;
}
