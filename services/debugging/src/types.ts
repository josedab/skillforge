import { z } from 'zod';

// ============================================================================
// Debug Session Types
// ============================================================================

export const BreakpointSchema = z.object({
  id: z.string(),
  file: z.string(),
  line: z.number().min(1),
  column: z.number().optional(),
  condition: z.string().optional(),
  hitCount: z.number().optional(),
  logMessage: z.string().optional(),
  enabled: z.boolean().default(true),
});

export const WatchExpressionSchema = z.object({
  id: z.string(),
  expression: z.string(),
  currentValue: z.unknown().optional(),
  error: z.string().optional(),
});

export const StackFrameSchema = z.object({
  id: z.string(),
  name: z.string(),
  file: z.string(),
  line: z.number(),
  column: z.number().optional(),
  scopes: z.array(z.object({
    name: z.string(),
    variables: z.record(z.unknown()),
  })).default([]),
});

export const VariableSchema = z.object({
  name: z.string(),
  value: z.unknown(),
  type: z.string(),
  expandable: z.boolean().default(false),
  children: z.array(z.lazy(() => VariableSchema)).optional(),
});

export const ConsoleEntrySchema = z.object({
  id: z.string(),
  level: z.enum(['log', 'info', 'warn', 'error', 'debug']),
  message: z.string(),
  timestamp: z.string().datetime(),
  source: z.string().optional(),
  line: z.number().optional(),
});

export const DebugSessionStatusSchema = z.enum([
  'INITIALIZING',
  'READY',
  'RUNNING',
  'PAUSED',
  'STEPPING',
  'TERMINATED',
  'ERROR',
]);

export const DebugEventTypeSchema = z.enum([
  'BREAKPOINT_HIT',
  'STEP_COMPLETED',
  'VARIABLE_CHANGED',
  'CONSOLE_OUTPUT',
  'EXCEPTION_THROWN',
  'TOOL_INVOKED',
  'TOOL_COMPLETED',
  'SESSION_STARTED',
  'SESSION_ENDED',
]);

export const StepActionSchema = z.enum([
  'CONTINUE',
  'STEP_OVER',
  'STEP_INTO',
  'STEP_OUT',
  'PAUSE',
  'STOP',
]);

// ============================================================================
// Inferred Types
// ============================================================================

export type Breakpoint = z.infer<typeof BreakpointSchema>;
export type WatchExpression = z.infer<typeof WatchExpressionSchema>;
export type StackFrame = z.infer<typeof StackFrameSchema>;
export type Variable = z.infer<typeof VariableSchema>;
export type ConsoleEntry = z.infer<typeof ConsoleEntrySchema>;
export type DebugSessionStatus = z.infer<typeof DebugSessionStatusSchema>;
export type DebugEventType = z.infer<typeof DebugEventTypeSchema>;
export type StepAction = z.infer<typeof StepActionSchema>;

// ============================================================================
// Service Input Types
// ============================================================================

export interface CreateDebugSessionInput {
  skillId: string;
  skillVersion?: string;
  ttlMinutes?: number;
}

export interface SetBreakpointInput {
  sessionId: string;
  file: string;
  line: number;
  column?: number;
  condition?: string;
  logMessage?: string;
}

export interface AddWatchExpressionInput {
  sessionId: string;
  expression: string;
}

export interface ExecuteToolInput {
  sessionId: string;
  toolName: string;
  parameters: Record<string, unknown>;
}

export interface EvaluateExpressionInput {
  sessionId: string;
  expression: string;
  frameId?: string;
}

export interface DebugSessionState {
  id: string;
  sessionToken: string;
  skillId: string;
  skillVersion: string | null;
  status: DebugSessionStatus;
  breakpoints: Breakpoint[];
  watchExpressions: WatchExpression[];
  callStack: StackFrame[];
  variables: Record<string, Variable>;
  consoleBuffer: ConsoleEntry[];
  currentFile: string | null;
  currentLine: number | null;
  expiresAt: Date;
}

export interface DebugEvent {
  id: string;
  sessionId: string;
  eventType: DebugEventType;
  timestamp: Date;
  data: {
    file?: string;
    line?: number;
    column?: number;
    message?: string;
    variables?: Record<string, unknown>;
    callStack?: StackFrame[];
    toolName?: string;
    toolResult?: unknown;
    exception?: {
      type: string;
      message: string;
      stack?: string;
    };
  };
}

export interface ToolExecutionResult {
  success: boolean;
  result?: unknown;
  error?: string;
  durationMs: number;
  consoleOutput: ConsoleEntry[];
}
