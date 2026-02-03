import { z } from 'zod';

// ============================================================================
// Workflow Definition Types
// ============================================================================

export const StepTypeSchema = z.enum([
  'SKILL',
  'TRANSFORM',
  'CONDITION',
  'PARALLEL',
  'LOOP',
  'WAIT',
  'HUMAN_INPUT',
  'WEBHOOK',
  'AGGREGATE',
]);

export const RetryPolicySchema = z.object({
  maxRetries: z.number().min(0).max(10).default(3),
  backoffMs: z.number().min(100).max(60000).default(1000),
  backoffMultiplier: z.number().min(1).max(10).default(2),
  retryOn: z.array(z.string()).default(['TIMEOUT', 'TRANSIENT_ERROR']),
});

export const CircuitBreakerSchema = z.object({
  failureThreshold: z.number().min(1).max(100).default(5),
  resetTimeoutMs: z.number().min(1000).max(300000).default(30000),
  halfOpenRequests: z.number().min(1).max(10).default(3),
});

export const StepConditionSchema = z.object({
  type: z.enum(['equals', 'notEquals', 'contains', 'greaterThan', 'lessThan', 'exists', 'matches', 'expression']),
  left: z.string(),
  right: z.unknown().optional(),
  expression: z.string().optional(),
});

export const DataMappingSchema = z.object({
  source: z.string(), // JSONPath or step reference
  target: z.string(), // Target field name
  transform: z.string().optional(), // Optional transform expression
  default: z.unknown().optional(),
});

export const WorkflowStepSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: StepTypeSchema,
  
  // Skill execution (for SKILL type)
  skillId: z.string().optional(),
  skillVersion: z.string().optional(),
  toolName: z.string().optional(),
  
  // Input configuration
  inputMappings: z.array(DataMappingSchema).default([]),
  staticInputs: z.record(z.unknown()).default({}),
  
  // Output configuration
  outputMappings: z.array(DataMappingSchema).default([]),
  
  // Flow control
  condition: StepConditionSchema.optional(),
  onSuccess: z.string().optional(), // Next step ID
  onFailure: z.string().optional(), // Fallback step ID
  
  // For PARALLEL type
  branches: z.array(z.string()).optional(), // Step IDs to run in parallel
  
  // For LOOP type
  iterateOver: z.string().optional(), // JSONPath to array
  maxIterations: z.number().optional(),
  loopVariable: z.string().optional(),
  
  // For WAIT type
  waitDurationMs: z.number().optional(),
  waitUntil: z.string().optional(), // ISO date or expression
  
  // For HUMAN_INPUT type
  inputPrompt: z.string().optional(),
  inputSchema: z.record(z.unknown()).optional(),
  timeoutMs: z.number().optional(),
  
  // For WEBHOOK type
  webhookUrl: z.string().optional(),
  webhookMethod: z.enum(['GET', 'POST', 'PUT', 'DELETE']).optional(),
  webhookHeaders: z.record(z.string()).optional(),
  
  // Error handling
  retryPolicy: RetryPolicySchema.optional(),
  continueOnError: z.boolean().default(false),
  
  // Visual editor position
  positionX: z.number().default(0),
  positionY: z.number().default(0),
});

export const WorkflowDefinitionSchema = z.object({
  version: z.literal('1.0'),
  name: z.string(),
  description: z.string().optional(),
  
  // Entry and exit
  entryStepId: z.string(),
  exitStepIds: z.array(z.string()).default([]),
  
  // Steps
  steps: z.array(WorkflowStepSchema),
  
  // Global settings
  timeoutMs: z.number().default(300000),
  retryPolicy: RetryPolicySchema.optional(),
  circuitBreaker: CircuitBreakerSchema.optional(),
  
  // Input/output schemas
  inputSchema: z.record(z.unknown()).optional(),
  outputSchema: z.record(z.unknown()).optional(),
  
  // Variables and secrets
  variables: z.record(z.unknown()).default({}),
  requiredSecrets: z.array(z.string()).default([]),
  
  // Metadata
  tags: z.array(z.string()).default([]),
});

// ============================================================================
// Execution Types
// ============================================================================

export const StepExecutionStatusSchema = z.enum([
  'PENDING',
  'QUEUED',
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'SKIPPED',
  'CANCELLED',
]);

export const StepExecutionResultSchema = z.object({
  stepId: z.string(),
  status: StepExecutionStatusSchema,
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  durationMs: z.number().optional(),
  input: z.record(z.unknown()).optional(),
  output: z.record(z.unknown()).optional(),
  error: z.string().optional(),
  retryCount: z.number().default(0),
  
  // For loop steps
  iterations: z.array(z.object({
    index: z.number(),
    input: z.record(z.unknown()).optional(),
    output: z.record(z.unknown()).optional(),
    status: StepExecutionStatusSchema,
  })).optional(),
  
  // For parallel steps
  branchResults: z.record(z.object({
    status: StepExecutionStatusSchema,
    output: z.record(z.unknown()).optional(),
    error: z.string().optional(),
  })).optional(),
});

export const WorkflowExecutionResultSchema = z.object({
  status: z.enum(['PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT']),
  stepExecutions: z.array(StepExecutionResultSchema),
  currentStepId: z.string().optional(),
  output: z.record(z.unknown()).optional(),
  error: z.string().optional(),
  errorStepId: z.string().optional(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  durationMs: z.number().optional(),
});

// ============================================================================
// Inferred Types
// ============================================================================

export type StepType = z.infer<typeof StepTypeSchema>;
export type RetryPolicy = z.infer<typeof RetryPolicySchema>;
export type CircuitBreaker = z.infer<typeof CircuitBreakerSchema>;
export type StepCondition = z.infer<typeof StepConditionSchema>;
export type DataMapping = z.infer<typeof DataMappingSchema>;
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;
export type StepExecutionStatus = z.infer<typeof StepExecutionStatusSchema>;
export type StepExecutionResult = z.infer<typeof StepExecutionResultSchema>;
export type WorkflowExecutionResult = z.infer<typeof WorkflowExecutionResultSchema>;

// ============================================================================
// Service Input Types
// ============================================================================

export interface CreateWorkflowInput {
  name: string;
  description?: string;
  definition: WorkflowDefinition;
  organizationId?: string;
}

export interface UpdateWorkflowInput {
  name?: string;
  description?: string;
  definition?: WorkflowDefinition;
  retryPolicy?: RetryPolicy;
  timeoutMs?: number;
  circuitBreaker?: CircuitBreaker;
}

export interface ExecuteWorkflowInput {
  workflowId: string;
  input: Record<string, unknown>;
  triggeredBy?: 'MANUAL' | 'SCHEDULE' | 'WEBHOOK' | 'EVENT' | 'API';
  triggerData?: Record<string, unknown>;
  dryRun?: boolean;
}

export interface CreateScheduleInput {
  workflowId: string;
  name: string;
  cronExpression: string;
  timezone?: string;
  defaultInput?: Record<string, unknown>;
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  stepId?: string;
  code: string;
  message: string;
}

export interface ValidationWarning {
  stepId?: string;
  code: string;
  message: string;
}

export interface WorkflowStats {
  totalExecutions: number;
  successRate: number;
  avgDurationMs: number;
  failureReasons: Array<{ reason: string; count: number }>;
}
