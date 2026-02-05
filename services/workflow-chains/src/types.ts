import { z } from 'zod';

// ============================================================================
// Workflow Chain Node Types
// ============================================================================

export const ChainNodeTypeSchema = z.enum([
  'START',
  'END',
  'SKILL',
  'TRANSFORM',
  'CONDITION',
  'SWITCH',
  'PARALLEL',
  'MERGE',
  'LOOP',
  'DELAY',
  'HUMAN_APPROVAL',
  'WEBHOOK_TRIGGER',
  'WEBHOOK_CALL',
  'SUB_CHAIN',
  'ERROR_HANDLER',
  'VARIABLE_SET',
  'VARIABLE_GET',
]);

// ============================================================================
// Data Transformation Types
// ============================================================================

export const TransformOperationSchema = z.enum([
  'MAP',
  'FILTER',
  'REDUCE',
  'PICK',
  'OMIT',
  'MERGE',
  'FLATTEN',
  'GROUP_BY',
  'SORT',
  'UNIQUE',
  'TEMPLATE',
  'JSON_PATH',
  'EXPRESSION',
]);

export const TransformConfigSchema = z.object({
  operation: TransformOperationSchema,
  expression: z.string().optional(),
  fields: z.array(z.string()).optional(),
  template: z.string().optional(),
  jsonPath: z.string().optional(),
  sortKey: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  groupKey: z.string().optional(),
});

// ============================================================================
// Condition Types
// ============================================================================

export const ConditionOperatorSchema = z.enum([
  'EQUALS',
  'NOT_EQUALS',
  'GREATER_THAN',
  'GREATER_THAN_OR_EQUAL',
  'LESS_THAN',
  'LESS_THAN_OR_EQUAL',
  'CONTAINS',
  'NOT_CONTAINS',
  'STARTS_WITH',
  'ENDS_WITH',
  'MATCHES_REGEX',
  'IS_NULL',
  'IS_NOT_NULL',
  'IS_EMPTY',
  'IS_NOT_EMPTY',
  'IN_ARRAY',
  'NOT_IN_ARRAY',
]);

export const ConditionSchema = z.object({
  id: z.string(),
  leftOperand: z.string(),
  operator: ConditionOperatorSchema,
  rightOperand: z.unknown().optional(),
  logicalOperator: z.enum(['AND', 'OR']).optional(),
});

export const ConditionGroupSchema = z.object({
  conditions: z.array(ConditionSchema),
  defaultLogicalOperator: z.enum(['AND', 'OR']).default('AND'),
});

// ============================================================================
// Error Handling Types
// ============================================================================

export const ErrorStrategySchema = z.enum([
  'FAIL',
  'RETRY',
  'SKIP',
  'FALLBACK',
  'CONTINUE',
  'COMPENSATE',
]);

export const RetryConfigSchema = z.object({
  maxAttempts: z.number().min(1).max(10).default(3),
  initialDelayMs: z.number().min(100).max(60000).default(1000),
  maxDelayMs: z.number().min(1000).max(300000).default(30000),
  backoffMultiplier: z.number().min(1).max(5).default(2),
  retryOn: z.array(z.string()).default(['TIMEOUT', 'TRANSIENT_ERROR', 'RATE_LIMIT']),
});

export const ErrorHandlingSchema = z.object({
  strategy: ErrorStrategySchema.default('FAIL'),
  retryConfig: RetryConfigSchema.optional(),
  fallbackNodeId: z.string().optional(),
  compensationNodeId: z.string().optional(),
  continueOnError: z.boolean().default(false),
});

// ============================================================================
// Chain Node Configuration
// ============================================================================

export const SkillNodeConfigSchema = z.object({
  skillId: z.string(),
  skillVersion: z.string().optional(),
  toolName: z.string(),
  inputMappings: z.record(z.string()).default({}),
  staticInputs: z.record(z.unknown()).default({}),
  timeout: z.number().optional(),
});

export const LoopConfigSchema = z.object({
  iterateOver: z.string(),
  itemVariable: z.string().default('item'),
  indexVariable: z.string().default('index'),
  maxIterations: z.number().max(1000).optional(),
  parallelExecution: z.boolean().default(false),
  maxParallel: z.number().min(1).max(50).default(5),
  breakCondition: ConditionGroupSchema.optional(),
});

export const ParallelConfigSchema = z.object({
  branches: z.array(z.object({
    id: z.string(),
    name: z.string(),
    nodeIds: z.array(z.string()),
  })),
  waitForAll: z.boolean().default(true),
  failFast: z.boolean().default(false),
  timeout: z.number().optional(),
});

export const SwitchCaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  condition: ConditionGroupSchema,
  targetNodeId: z.string(),
});

export const SwitchConfigSchema = z.object({
  cases: z.array(SwitchCaseSchema),
  defaultTargetNodeId: z.string().optional(),
});

export const DelayConfigSchema = z.object({
  delayMs: z.number().optional(),
  delayUntil: z.string().optional(),
  delayExpression: z.string().optional(),
});

export const HumanApprovalConfigSchema = z.object({
  prompt: z.string(),
  approvers: z.array(z.string()).optional(),
  approverRoles: z.array(z.string()).optional(),
  requiredApprovals: z.number().default(1),
  timeoutMs: z.number().optional(),
  escalationEmail: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

export const WebhookTriggerConfigSchema = z.object({
  path: z.string(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).default('POST'),
  authentication: z.enum(['NONE', 'API_KEY', 'HMAC', 'BEARER']).default('HMAC'),
  headers: z.record(z.string()).optional(),
  validationSchema: z.record(z.unknown()).optional(),
});

export const WebhookCallConfigSchema = z.object({
  url: z.string(),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('POST'),
  headers: z.record(z.string()).optional(),
  bodyTemplate: z.string().optional(),
  timeout: z.number().default(30000),
  retryConfig: RetryConfigSchema.optional(),
});

export const SubChainConfigSchema = z.object({
  chainId: z.string(),
  chainVersion: z.string().optional(),
  inputMappings: z.record(z.string()).default({}),
  outputMappings: z.record(z.string()).default({}),
});

export const VariableSetConfigSchema = z.object({
  variableName: z.string(),
  value: z.unknown().optional(),
  valueExpression: z.string().optional(),
  scope: z.enum(['local', 'chain', 'execution']).default('chain'),
});

export const VariableGetConfigSchema = z.object({
  variableName: z.string(),
  scope: z.enum(['local', 'chain', 'execution']).default('chain'),
  defaultValue: z.unknown().optional(),
});

// ============================================================================
// Chain Node Definition
// ============================================================================

export const ChainNodeSchema = z.object({
  id: z.string(),
  type: ChainNodeTypeSchema,
  name: z.string(),
  description: z.string().optional(),

  // Position for visual editor
  position: z.object({
    x: z.number(),
    y: z.number(),
  }).default({ x: 0, y: 0 }),

  // Node-specific configuration
  skillConfig: SkillNodeConfigSchema.optional(),
  transformConfig: TransformConfigSchema.optional(),
  conditionConfig: ConditionGroupSchema.optional(),
  switchConfig: SwitchConfigSchema.optional(),
  loopConfig: LoopConfigSchema.optional(),
  parallelConfig: ParallelConfigSchema.optional(),
  delayConfig: DelayConfigSchema.optional(),
  humanApprovalConfig: HumanApprovalConfigSchema.optional(),
  webhookTriggerConfig: WebhookTriggerConfigSchema.optional(),
  webhookCallConfig: WebhookCallConfigSchema.optional(),
  subChainConfig: SubChainConfigSchema.optional(),
  variableSetConfig: VariableSetConfigSchema.optional(),
  variableGetConfig: VariableGetConfigSchema.optional(),

  // Error handling
  errorHandling: ErrorHandlingSchema.optional(),

  // Metadata
  metadata: z.record(z.unknown()).optional(),
  tags: z.array(z.string()).default([]),
});

// ============================================================================
// Chain Connection Definition
// ============================================================================

export const ChainConnectionSchema = z.object({
  id: z.string(),
  sourceNodeId: z.string(),
  sourceHandle: z.string().optional(),
  targetNodeId: z.string(),
  targetHandle: z.string().optional(),
  condition: ConditionGroupSchema.optional(),
  label: z.string().optional(),
});

// ============================================================================
// Workflow Chain Definition
// ============================================================================

export const WorkflowChainDefinitionSchema = z.object({
  version: z.literal('2.0'),
  nodes: z.array(ChainNodeSchema),
  connections: z.array(ChainConnectionSchema),

  // Input/output schemas
  inputSchema: z.record(z.object({
    type: z.string(),
    description: z.string().optional(),
    required: z.boolean().default(false),
    default: z.unknown().optional(),
  })).optional(),
  outputSchema: z.record(z.object({
    type: z.string(),
    description: z.string().optional(),
    sourceNodeId: z.string().optional(),
    sourcePath: z.string().optional(),
  })).optional(),

  // Variables
  variables: z.record(z.object({
    type: z.string(),
    defaultValue: z.unknown().optional(),
    description: z.string().optional(),
  })).default({}),

  // Global settings
  timeout: z.number().default(300000),
  errorHandling: ErrorHandlingSchema.optional(),

  // Metadata
  metadata: z.object({
    name: z.string(),
    description: z.string().optional(),
    category: z.string().optional(),
    tags: z.array(z.string()).default([]),
    icon: z.string().optional(),
    color: z.string().optional(),
  }),
});

// ============================================================================
// Execution Types
// ============================================================================

export const NodeExecutionStatusSchema = z.enum([
  'PENDING',
  'QUEUED',
  'RUNNING',
  'WAITING_FOR_INPUT',
  'WAITING_FOR_APPROVAL',
  'COMPLETED',
  'FAILED',
  'SKIPPED',
  'CANCELLED',
  'TIMED_OUT',
]);

export const ChainExecutionStatusSchema = z.enum([
  'PENDING',
  'RUNNING',
  'PAUSED',
  'WAITING_FOR_INPUT',
  'WAITING_FOR_APPROVAL',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
]);

export const NodeExecutionResultSchema = z.object({
  nodeId: z.string(),
  nodeName: z.string(),
  nodeType: ChainNodeTypeSchema,
  status: NodeExecutionStatusSchema,
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  durationMs: z.number().optional(),
  input: z.record(z.unknown()).optional(),
  output: z.record(z.unknown()).optional(),
  error: z.object({
    code: z.string(),
    message: z.string(),
    stack: z.string().optional(),
  }).optional(),
  retryCount: z.number().default(0),
  metadata: z.record(z.unknown()).optional(),
});

export const ChainExecutionResultSchema = z.object({
  executionId: z.string(),
  chainId: z.string(),
  status: ChainExecutionStatusSchema,
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  durationMs: z.number().optional(),
  input: z.record(z.unknown()).optional(),
  output: z.record(z.unknown()).optional(),
  nodeExecutions: z.array(NodeExecutionResultSchema),
  variables: z.record(z.unknown()).optional(),
  error: z.object({
    nodeId: z.string().optional(),
    code: z.string(),
    message: z.string(),
  }).optional(),
  metrics: z.object({
    totalNodes: z.number(),
    completedNodes: z.number(),
    failedNodes: z.number(),
    skippedNodes: z.number(),
  }).optional(),
});

// ============================================================================
// Workflow Chain Template Types
// ============================================================================

export const ChainTemplateCategorySchema = z.enum([
  'AUTOMATION',
  'DATA_PROCESSING',
  'CI_CD',
  'NOTIFICATIONS',
  'INTEGRATIONS',
  'APPROVAL_FLOWS',
  'DATA_SYNC',
  'MONITORING',
  'CUSTOM',
]);

export const ChainTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: ChainTemplateCategorySchema,
  definition: WorkflowChainDefinitionSchema,
  thumbnail: z.string().optional(),
  tags: z.array(z.string()).default([]),
  requiredSkills: z.array(z.string()).default([]),
  estimatedDuration: z.string().optional(),
  complexity: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('INTERMEDIATE'),
  usageCount: z.number().default(0),
  rating: z.number().optional(),
});

// ============================================================================
// Inferred Types
// ============================================================================

export type ChainNodeType = z.infer<typeof ChainNodeTypeSchema>;
export type TransformOperation = z.infer<typeof TransformOperationSchema>;
export type TransformConfig = z.infer<typeof TransformConfigSchema>;
export type ConditionOperator = z.infer<typeof ConditionOperatorSchema>;
export type Condition = z.infer<typeof ConditionSchema>;
export type ConditionGroup = z.infer<typeof ConditionGroupSchema>;
export type ErrorStrategy = z.infer<typeof ErrorStrategySchema>;
export type RetryConfig = z.infer<typeof RetryConfigSchema>;
export type ErrorHandling = z.infer<typeof ErrorHandlingSchema>;
export type SkillNodeConfig = z.infer<typeof SkillNodeConfigSchema>;
export type LoopConfig = z.infer<typeof LoopConfigSchema>;
export type ParallelConfig = z.infer<typeof ParallelConfigSchema>;
export type SwitchConfig = z.infer<typeof SwitchConfigSchema>;
export type DelayConfig = z.infer<typeof DelayConfigSchema>;
export type HumanApprovalConfig = z.infer<typeof HumanApprovalConfigSchema>;
export type WebhookTriggerConfig = z.infer<typeof WebhookTriggerConfigSchema>;
export type WebhookCallConfig = z.infer<typeof WebhookCallConfigSchema>;
export type SubChainConfig = z.infer<typeof SubChainConfigSchema>;
export type ChainNode = z.infer<typeof ChainNodeSchema>;
export type ChainConnection = z.infer<typeof ChainConnectionSchema>;
export type WorkflowChainDefinition = z.infer<typeof WorkflowChainDefinitionSchema>;
export type NodeExecutionStatus = z.infer<typeof NodeExecutionStatusSchema>;
export type ChainExecutionStatus = z.infer<typeof ChainExecutionStatusSchema>;
export type NodeExecutionResult = z.infer<typeof NodeExecutionResultSchema>;
export type ChainExecutionResult = z.infer<typeof ChainExecutionResultSchema>;
export type ChainTemplateCategory = z.infer<typeof ChainTemplateCategorySchema>;
export type ChainTemplate = z.infer<typeof ChainTemplateSchema>;

// ============================================================================
// Service Input Types
// ============================================================================

export interface CreateWorkflowChainInput {
  name: string;
  description?: string;
  definition: WorkflowChainDefinition;
  organizationId?: string;
  isTemplate?: boolean;
  templateCategory?: ChainTemplateCategory;
}

export interface UpdateWorkflowChainInput {
  name?: string;
  description?: string;
  definition?: WorkflowChainDefinition;
}

export interface ExecuteChainInput {
  chainId: string;
  input: Record<string, unknown>;
  dryRun?: boolean;
  triggeredBy?: 'MANUAL' | 'SCHEDULE' | 'WEBHOOK' | 'EVENT' | 'API' | 'SUB_CHAIN';
  parentExecutionId?: string;
}

export interface ForkChainInput {
  sourceChainId: string;
  name: string;
  description?: string;
}

export interface CreateFromTemplateInput {
  templateId: string;
  name: string;
  description?: string;
  customizations?: {
    variables?: Record<string, unknown>;
    skillMappings?: Record<string, string>;
  };
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  nodeId?: string;
  connectionId?: string;
  code: string;
  message: string;
  severity: 'error';
}

export interface ValidationWarning {
  nodeId?: string;
  connectionId?: string;
  code: string;
  message: string;
  severity: 'warning';
}

export interface ChainAnalytics {
  chainId: string;
  totalExecutions: number;
  successRate: number;
  avgDurationMs: number;
  p50DurationMs: number;
  p90DurationMs: number;
  p99DurationMs: number;
  failureReasons: Array<{ reason: string; count: number }>;
  nodeStats: Array<{
    nodeId: string;
    nodeName: string;
    avgDurationMs: number;
    failureRate: number;
  }>;
  executionTrend: Array<{
    date: string;
    executions: number;
    successRate: number;
  }>;
}
