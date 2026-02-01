import { z } from 'zod';

// Input/Output schema for skill tools
export const IOSchemaPropertySchema = z.object({
  type: z.enum(['string', 'number', 'boolean', 'object', 'array']),
  description: z.string().optional(),
  default: z.unknown().optional(),
});

export const IOSchemaSchema = z.object({
  type: z.literal('object'),
  properties: z.record(IOSchemaPropertySchema),
  required: z.array(z.string()).optional(),
});

// Input mapping defines how data flows between nodes
export const InputMappingSchema = z.object({
  sourceNodeId: z.string(),
  sourceOutput: z.string(),
  targetInput: z.string(),
  transform: z.string().optional(), // JSONPath or simple expression
});

// Output mapping defines what data a node produces
export const OutputMappingSchema = z.object({
  outputName: z.string(),
  sourcePath: z.string().optional(), // JSONPath to extract from result
  transform: z.string().optional(),
});

// Condition for conditional nodes
export const ConditionSchema = z.object({
  type: z.enum(['equals', 'notEquals', 'contains', 'greaterThan', 'lessThan', 'exists', 'expression']),
  left: z.string(), // Reference to node output or literal
  right: z.unknown().optional(),
  expression: z.string().optional(), // For 'expression' type
});

// Node configuration varies by type
export const SkillNodeConfigSchema = z.object({
  skillId: z.string(),
  skillVersion: z.string().optional(),
  toolName: z.string(),
  staticInputs: z.record(z.unknown()).optional(), // Static values for inputs
});

export const TransformNodeConfigSchema = z.object({
  transformType: z.enum(['map', 'filter', 'reduce', 'pick', 'omit', 'merge', 'custom']),
  expression: z.string().optional(), // For custom transforms
  fields: z.array(z.string()).optional(), // For pick/omit
});

export const LoopNodeConfigSchema = z.object({
  iterateOver: z.string(), // Reference to array input
  maxIterations: z.number().optional(),
  parallelExecution: z.boolean().optional(),
});

export const AggregateNodeConfigSchema = z.object({
  aggregationType: z.enum(['array', 'object', 'first', 'last', 'concat']),
  sourceNodes: z.array(z.string()),
});

// Base node schema
export const CompositionNodeSchema = z.object({
  nodeId: z.string(),
  nodeType: z.enum(['INPUT', 'OUTPUT', 'SKILL', 'TRANSFORM', 'CONDITIONAL', 'LOOP', 'AGGREGATE', 'PARALLEL']),
  positionX: z.number().optional().default(0),
  positionY: z.number().optional().default(0),
  inputMappings: z.array(InputMappingSchema).optional().default([]),
  outputMappings: z.array(OutputMappingSchema).optional().default([]),
  condition: ConditionSchema.optional(),
  config: z.record(z.unknown()).optional().default({}),
});

// Edge connecting two nodes
export const CompositionEdgeSchema = z.object({
  id: z.string(),
  sourceNodeId: z.string(),
  sourceHandle: z.string().optional(), // For nodes with multiple outputs
  targetNodeId: z.string(),
  targetHandle: z.string().optional(),
});

// Full composition definition
export const CompositionDefinitionSchema = z.object({
  version: z.literal('1.0'),
  nodes: z.array(CompositionNodeSchema),
  edges: z.array(CompositionEdgeSchema),
  inputSchema: IOSchemaSchema.optional(),
  outputSchema: IOSchemaSchema.optional(),
  metadata: z.object({
    name: z.string(),
    description: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }).optional(),
});

// Execution types
export const NodeExecutionResultSchema = z.object({
  nodeId: z.string(),
  status: z.enum(['pending', 'running', 'completed', 'failed', 'skipped']),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  durationMs: z.number().optional(),
  input: z.record(z.unknown()).optional(),
  output: z.record(z.unknown()).optional(),
  error: z.string().optional(),
});

export const CompositionExecutionResultSchema = z.object({
  status: z.enum(['pending', 'running', 'completed', 'failed', 'cancelled']),
  nodeExecutions: z.array(NodeExecutionResultSchema),
  output: z.record(z.unknown()).optional(),
  error: z.string().optional(),
  durationMs: z.number().optional(),
});

// Inferred types
export type IOSchemaProperty = z.infer<typeof IOSchemaPropertySchema>;
export type IOSchema = z.infer<typeof IOSchemaSchema>;
export type InputMapping = z.infer<typeof InputMappingSchema>;
export type OutputMapping = z.infer<typeof OutputMappingSchema>;
export type Condition = z.infer<typeof ConditionSchema>;
export type CompositionNode = z.infer<typeof CompositionNodeSchema>;
export type CompositionEdge = z.infer<typeof CompositionEdgeSchema>;
export type CompositionDefinition = z.infer<typeof CompositionDefinitionSchema>;
export type NodeExecutionResult = z.infer<typeof NodeExecutionResultSchema>;
export type CompositionExecutionResult = z.infer<typeof CompositionExecutionResultSchema>;

// Input type that accepts partial nodes (will be validated and defaulted via Zod)
export type CompositionDefinitionInput = z.input<typeof CompositionDefinitionSchema>;

// Service input types
export interface CreateComposedSkillInput {
  name: string;
  description: string;
  definition: CompositionDefinition;
  organizationId?: string;
}

export interface UpdateComposedSkillInput {
  name?: string;
  description?: string;
  definition?: CompositionDefinition;
}

export interface ExecuteCompositionInput {
  composedSkillId: string;
  input: Record<string, unknown>;
  dryRun?: boolean;
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  nodeId?: string;
  code: string;
  message: string;
}

export interface ValidationWarning {
  nodeId?: string;
  code: string;
  message: string;
}
