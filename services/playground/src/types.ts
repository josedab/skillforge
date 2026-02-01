import { z } from 'zod';

export const PlaygroundConfigSchema = z.object({
  skillId: z.string().optional(),
  skillVersion: z.string().optional(),
  mockResponses: z.record(z.unknown()).optional(),
  environmentVariables: z.record(z.string()).optional(),
});

export const ToolInvocationSchema = z.object({
  toolName: z.string(),
  parameters: z.record(z.unknown()),
  useMock: z.boolean().optional(),
});

export const MockResponseSchema = z.object({
  toolName: z.string(),
  response: z.unknown(),
  delay: z.number().optional(), // Simulated delay in ms
  shouldError: z.boolean().optional(),
  errorMessage: z.string().optional(),
});

export type PlaygroundConfig = z.infer<typeof PlaygroundConfigSchema>;
export type ToolInvocation = z.infer<typeof ToolInvocationSchema>;
export type MockResponse = z.infer<typeof MockResponseSchema>;

export interface PlaygroundSessionData {
  id: string;
  sessionToken: string;
  userId?: string;
  skillId?: string;
  skillVersion?: string;
  config: PlaygroundConfig;
  mockData: Record<string, MockResponse>;
  cpuLimitMs: number;
  memoryLimitMb: number;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
}

export interface CreateSessionInput {
  skillId?: string;
  skillVersion?: string;
  config?: PlaygroundConfig;
  ttlMinutes?: number;
}

export interface ExecuteToolInput {
  sessionToken: string;
  toolName: string;
  parameters: Record<string, unknown>;
  useMock?: boolean;
}

export interface ToolExecutionResult {
  id: string;
  toolName: string;
  parameters: Record<string, unknown>;
  status: 'completed' | 'failed' | 'timeout';
  result?: unknown;
  error?: string;
  durationMs: number;
  usedMock: boolean;
}

export interface MockDataInput {
  toolName: string;
  response: unknown;
  delay?: number;
  shouldError?: boolean;
  errorMessage?: string;
}

export interface SkillToolInfo {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, {
      type: string;
      description?: string;
      required?: boolean;
      default?: unknown;
    }>;
    required?: string[];
  };
}
