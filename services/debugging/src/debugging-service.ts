import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';

import {
  Breakpoint,
  WatchExpression,
  StackFrame,
  ConsoleEntry,
  DebugSessionStatus,
  DebugEventType,
  StepAction,
  CreateDebugSessionInput,
  SetBreakpointInput,
  AddWatchExpressionInput,
  ExecuteToolInput,
  EvaluateExpressionInput,
  DebugSessionState,
  DebugEvent,
  ToolExecutionResult,
} from './types';

const logger = createChildLogger('debugging-service');

const DEFAULT_TTL_MINUTES = 60;
const MAX_TTL_MINUTES = 240;
const MAX_CONSOLE_BUFFER = 1000;
const MAX_BREAKPOINTS = 50;
const MAX_WATCH_EXPRESSIONS = 20;

export class DebuggingService {
  // ============================================================================
  // Session Management
  // ============================================================================

  async createSession(userId: string, input: CreateDebugSessionInput): Promise<DebugSessionState> {
    const ttlMinutes = Math.min(input.ttlMinutes || DEFAULT_TTL_MINUTES, MAX_TTL_MINUTES);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
    const sessionToken = uuidv4();

    // Verify skill exists
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
      select: { id: true, name: true },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    const session = await prisma.debugSession.create({
      data: {
        sessionToken,
        userId,
        skillId: input.skillId,
        skillVersion: input.skillVersion,
        status: 'INITIALIZING',
        breakpoints: [],
        watchExpressions: [],
        callStack: [],
        variables: {},
        consoleBuffer: [],
        expiresAt,
      },
    });

    // Record session started event
    await this.recordEvent(session.id, 'SESSION_STARTED', {});

    // Transition to ready
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'READY' },
    });

    logger.info({ sessionId: session.id, skillId: input.skillId, userId }, 'Debug session created');

    return this.mapSessionState(session);
  }

  async getSession(sessionToken: string, userId: string): Promise<DebugSessionState> {
    const session = await prisma.debugSession.findUnique({
      where: { sessionToken },
    });

    if (!session) {
      throw Errors.notFound('Debug session not found');
    }

    if (session.userId !== userId) {
      throw Errors.forbidden('You do not have access to this debug session');
    }

    if (session.expiresAt < new Date()) {
      await this.terminateSession(sessionToken, userId);
      throw Errors.validation('Debug session has expired');
    }

    // Update last activity
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { lastActivityAt: new Date() },
    });

    return this.mapSessionState(session);
  }

  async terminateSession(sessionToken: string, userId: string): Promise<void> {
    const session = await prisma.debugSession.findUnique({
      where: { sessionToken },
    });

    if (!session) {
      throw Errors.notFound('Debug session not found');
    }

    if (session.userId !== userId) {
      throw Errors.forbidden('You do not have access to this debug session');
    }

    await this.recordEvent(session.id, 'SESSION_ENDED', {});

    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'TERMINATED' },
    });

    logger.info({ sessionId: session.id }, 'Debug session terminated');
  }

  async listSessions(userId: string, options: {
    page?: number;
    limit?: number;
    includeExpired?: boolean;
  } = {}): Promise<{ sessions: DebugSessionState[]; total: number }> {
    const { page = 1, limit = 20, includeExpired = false } = options;

    const where: Prisma.DebugSessionWhereInput = { userId };
    if (!includeExpired) {
      where.expiresAt = { gt: new Date() };
      where.status = { not: 'TERMINATED' };
    }

    const [sessions, total] = await Promise.all([
      prisma.debugSession.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.debugSession.count({ where }),
    ]);

    return {
      sessions: sessions.map(s => this.mapSessionState(s)),
      total,
    };
  }

  // ============================================================================
  // Breakpoint Management
  // ============================================================================

  async setBreakpoint(userId: string, input: SetBreakpointInput): Promise<Breakpoint> {
    const session = await this.getSessionById(input.sessionId, userId);
    const breakpoints = session.breakpoints as unknown as Breakpoint[];

    if (breakpoints.length >= MAX_BREAKPOINTS) {
      throw Errors.validation(`Maximum breakpoints (${MAX_BREAKPOINTS}) reached`);
    }

    // Check if breakpoint already exists at this location
    const existing = breakpoints.find(
      bp => bp.file === input.file && bp.line === input.line
    );

    if (existing) {
      // Update existing breakpoint
      existing.condition = input.condition;
      existing.logMessage = input.logMessage;
      existing.column = input.column;
    } else {
      const newBreakpoint: Breakpoint = {
        id: uuidv4(),
        file: input.file,
        line: input.line,
        column: input.column,
        condition: input.condition,
        logMessage: input.logMessage,
        enabled: true,
        hitCount: 0,
      };
      breakpoints.push(newBreakpoint);
    }

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        breakpoints: breakpoints as unknown as Prisma.JsonArray,
        lastActivityAt: new Date(),
      },
    });

    const bp = existing || breakpoints[breakpoints.length - 1];
    logger.debug({ sessionId: session.id, breakpoint: bp }, 'Breakpoint set');

    return bp;
  }

  async removeBreakpoint(sessionId: string, userId: string, breakpointId: string): Promise<void> {
    const session = await this.getSessionById(sessionId, userId);
    const breakpoints = session.breakpoints as unknown as Breakpoint[];

    const index = breakpoints.findIndex(bp => bp.id === breakpointId);
    if (index === -1) {
      throw Errors.notFound('Breakpoint not found');
    }

    breakpoints.splice(index, 1);

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        breakpoints: breakpoints as unknown as Prisma.JsonArray,
        lastActivityAt: new Date(),
      },
    });

    logger.debug({ sessionId, breakpointId }, 'Breakpoint removed');
  }

  async toggleBreakpoint(sessionId: string, userId: string, breakpointId: string): Promise<Breakpoint> {
    const session = await this.getSessionById(sessionId, userId);
    const breakpoints = session.breakpoints as unknown as Breakpoint[];

    const bp = breakpoints.find(b => b.id === breakpointId);
    if (!bp) {
      throw Errors.notFound('Breakpoint not found');
    }

    bp.enabled = !bp.enabled;

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        breakpoints: breakpoints as unknown as Prisma.JsonArray,
        lastActivityAt: new Date(),
      },
    });

    return bp;
  }

  async clearAllBreakpoints(sessionId: string, userId: string): Promise<void> {
    const session = await this.getSessionById(sessionId, userId);

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        breakpoints: [],
        lastActivityAt: new Date(),
      },
    });

    logger.debug({ sessionId }, 'All breakpoints cleared');
  }

  // ============================================================================
  // Watch Expressions
  // ============================================================================

  async addWatchExpression(userId: string, input: AddWatchExpressionInput): Promise<WatchExpression> {
    const session = await this.getSessionById(input.sessionId, userId);
    const watchExpressions = session.watchExpressions as unknown as WatchExpression[];

    if (watchExpressions.length >= MAX_WATCH_EXPRESSIONS) {
      throw Errors.validation(`Maximum watch expressions (${MAX_WATCH_EXPRESSIONS}) reached`);
    }

    const newWatch: WatchExpression = {
      id: uuidv4(),
      expression: input.expression,
    };

    // Evaluate the expression if session is paused
    if (session.status === 'PAUSED') {
      try {
        newWatch.currentValue = await this.evaluateExpression(session, input.expression);
      } catch (err) {
        newWatch.error = err instanceof Error ? err.message : 'Evaluation failed';
      }
    }

    watchExpressions.push(newWatch);

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        watchExpressions: watchExpressions as unknown as Prisma.JsonArray,
        lastActivityAt: new Date(),
      },
    });

    return newWatch;
  }

  async removeWatchExpression(sessionId: string, userId: string, watchId: string): Promise<void> {
    const session = await this.getSessionById(sessionId, userId);
    const watchExpressions = session.watchExpressions as unknown as WatchExpression[];

    const index = watchExpressions.findIndex(w => w.id === watchId);
    if (index === -1) {
      throw Errors.notFound('Watch expression not found');
    }

    watchExpressions.splice(index, 1);

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        watchExpressions: watchExpressions as unknown as Prisma.JsonArray,
        lastActivityAt: new Date(),
      },
    });
  }

  // ============================================================================
  // Execution Control
  // ============================================================================

  async executeTool(userId: string, input: ExecuteToolInput): Promise<ToolExecutionResult> {
    const session = await this.getSessionById(input.sessionId, userId);

    if (session.status !== 'READY' && session.status !== 'PAUSED') {
      throw Errors.validation(`Cannot execute tool when session is ${session.status}`);
    }

    const startTime = Date.now();
    const consoleOutput: ConsoleEntry[] = [];

    // Update status to running
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'RUNNING' },
    });

    await this.recordEvent(session.id, 'TOOL_INVOKED', {
      toolName: input.toolName,
    });

    try {
      // Simulate tool execution with breakpoint checking
      const result = await this.executeToolWithDebugging(
        session,
        input.toolName,
        input.parameters,
        consoleOutput
      );

      const durationMs = Date.now() - startTime;

      await this.recordEvent(session.id, 'TOOL_COMPLETED', {
        toolName: input.toolName,
        toolResult: result,
      });

      // Update console buffer
      await this.appendToConsole(session.id, consoleOutput);

      // Update status back to ready/paused
      await prisma.debugSession.update({
        where: { id: session.id },
        data: { status: 'READY' },
      });

      logger.info({ sessionId: session.id, toolName: input.toolName, durationMs }, 'Tool executed');

      return {
        success: true,
        result,
        durationMs,
        consoleOutput,
      };
    } catch (err) {
      const durationMs = Date.now() - startTime;
      const error = err instanceof Error ? err.message : 'Unknown error';

      await this.recordEvent(session.id, 'EXCEPTION_THROWN', {
        message: error,
      });

      await prisma.debugSession.update({
        where: { id: session.id },
        data: { status: 'ERROR' },
      });

      return {
        success: false,
        error,
        durationMs,
        consoleOutput,
      };
    }
  }

  async step(sessionId: string, userId: string, action: StepAction): Promise<DebugSessionState> {
    const session = await this.getSessionById(sessionId, userId);

    switch (action) {
      case 'CONTINUE':
        await this.continueExecution(session);
        break;
      case 'STEP_OVER':
        await this.stepOver(session);
        break;
      case 'STEP_INTO':
        await this.stepInto(session);
        break;
      case 'STEP_OUT':
        await this.stepOut(session);
        break;
      case 'PAUSE':
        await this.pauseExecution(session);
        break;
      case 'STOP':
        await this.terminateSession(session.sessionToken, userId);
        break;
    }

    return this.getSession(session.sessionToken, userId);
  }

  async evaluateExpression(sessionOrId: string | { id: string; variables: unknown }, expression: string): Promise<unknown> {
    const session = typeof sessionOrId === 'string' 
      ? await prisma.debugSession.findUnique({ where: { id: sessionOrId } })
      : sessionOrId;

    if (!session) {
      throw Errors.notFound('Session not found');
    }

    const variables = session.variables as Record<string, unknown>;

    // Safe expression evaluation (simplified)
    // In production, use a proper sandbox like vm2 or isolated-vm
    try {
      // Only allow simple property access for safety
      if (/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(expression)) {
        const parts = expression.split('.');
        let value: unknown = variables;
        for (const part of parts) {
          if (value && typeof value === 'object') {
            value = (value as Record<string, unknown>)[part];
          } else {
            return undefined;
          }
        }
        return value;
      }
      
      // For safety, reject complex expressions
      throw new Error('Complex expressions are not supported for safety reasons');
    } catch (err) {
      throw new Error(`Failed to evaluate expression: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  // ============================================================================
  // Console
  // ============================================================================

  async getConsoleOutput(sessionId: string, userId: string, options: {
    limit?: number;
    since?: Date;
  } = {}): Promise<ConsoleEntry[]> {
    const session = await this.getSessionById(sessionId, userId);
    const consoleBuffer = session.consoleBuffer as unknown as ConsoleEntry[];

    let entries = consoleBuffer;

    if (options.since) {
      entries = entries.filter(e => new Date(e.timestamp) > options.since!);
    }

    if (options.limit) {
      entries = entries.slice(-options.limit);
    }

    return entries;
  }

  async clearConsole(sessionId: string, userId: string): Promise<void> {
    const session = await this.getSessionById(sessionId, userId);

    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        consoleBuffer: [],
        lastActivityAt: new Date(),
      },
    });
  }

  // ============================================================================
  // Events
  // ============================================================================

  async getEvents(sessionId: string, userId: string, options: {
    limit?: number;
    since?: Date;
    eventType?: DebugEventType;
  } = {}): Promise<DebugEvent[]> {
    await this.getSessionById(sessionId, userId); // Validate access

    const where: Prisma.DebugEventWhereInput = { sessionId };
    
    if (options.since) {
      where.timestamp = { gt: options.since };
    }
    
    if (options.eventType) {
      where.eventType = options.eventType;
    }

    const events = await prisma.debugEvent.findMany({
      where,
      take: options.limit || 100,
      orderBy: { timestamp: 'desc' },
    });

    return events.map(e => ({
      id: e.id,
      sessionId: e.sessionId,
      eventType: e.eventType as DebugEventType,
      timestamp: e.timestamp,
      data: e.eventData as DebugEvent['data'],
    }));
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private async getSessionById(sessionId: string, userId: string) {
    const session = await prisma.debugSession.findFirst({
      where: {
        OR: [{ id: sessionId }, { sessionToken: sessionId }],
      },
    });

    if (!session) {
      throw Errors.notFound('Debug session not found');
    }

    if (session.userId !== userId) {
      throw Errors.forbidden('You do not have access to this debug session');
    }

    if (session.expiresAt < new Date()) {
      throw Errors.validation('Debug session has expired');
    }

    return session;
  }

  private mapSessionState(session: {
    id: string;
    sessionToken: string;
    skillId: string;
    skillVersion: string | null;
    status: string;
    breakpoints: unknown;
    watchExpressions: unknown;
    callStack: unknown;
    variables: unknown;
    consoleBuffer: unknown;
    currentFile: string | null;
    currentLine: number | null;
    expiresAt: Date;
  }): DebugSessionState {
    return {
      id: session.id,
      sessionToken: session.sessionToken,
      skillId: session.skillId,
      skillVersion: session.skillVersion,
      status: session.status as DebugSessionStatus,
      breakpoints: (session.breakpoints || []) as Breakpoint[],
      watchExpressions: (session.watchExpressions || []) as WatchExpression[],
      callStack: (session.callStack || []) as StackFrame[],
      variables: (session.variables || {}) as Record<string, any>,
      consoleBuffer: (session.consoleBuffer || []) as ConsoleEntry[],
      currentFile: session.currentFile,
      currentLine: session.currentLine,
      expiresAt: session.expiresAt,
    };
  }

  private async recordEvent(sessionId: string, eventType: DebugEventType, data: DebugEvent['data']): Promise<void> {
    await prisma.debugEvent.create({
      data: {
        sessionId,
        eventType,
        eventData: data as Prisma.JsonObject,
        file: data.file,
        line: data.line,
        column: data.column,
      },
    });
  }

  private async appendToConsole(sessionId: string, entries: ConsoleEntry[]): Promise<void> {
    if (entries.length === 0) return;

    const session = await prisma.debugSession.findUnique({
      where: { id: sessionId },
      select: { consoleBuffer: true },
    });

    if (!session) return;

    const buffer = (session.consoleBuffer || []) as unknown as ConsoleEntry[];
    buffer.push(...entries);

    // Trim to max size
    while (buffer.length > MAX_CONSOLE_BUFFER) {
      buffer.shift();
    }

    await prisma.debugSession.update({
      where: { id: sessionId },
      data: { consoleBuffer: buffer as unknown as Prisma.JsonArray },
    });
  }

  private async executeToolWithDebugging(
    session: { id: string; breakpoints: unknown },
    toolName: string,
    parameters: Record<string, unknown>,
    consoleOutput: ConsoleEntry[]
  ): Promise<unknown> {
    const breakpoints = (session.breakpoints || []) as Breakpoint[];

    // Add console entry for tool execution
    consoleOutput.push({
      id: uuidv4(),
      level: 'info',
      message: `Executing tool: ${toolName}`,
      timestamp: new Date().toISOString(),
    });

    // Simulate tool execution
    // In a real implementation, this would:
    // 1. Load the skill code
    // 2. Instrument it for debugging
    // 3. Execute with breakpoint checking
    // 4. Handle step-by-step execution

    await new Promise(resolve => setTimeout(resolve, 100));

    consoleOutput.push({
      id: uuidv4(),
      level: 'log',
      message: `Tool ${toolName} completed successfully`,
      timestamp: new Date().toISOString(),
    });

    return {
      _debugged: true,
      toolName,
      parameters,
      result: 'Simulated result',
    };
  }

  private async continueExecution(session: { id: string }): Promise<void> {
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'RUNNING' },
    });
  }

  private async stepOver(session: { id: string; currentLine: number | null }): Promise<void> {
    await prisma.debugSession.update({
      where: { id: session.id },
      data: {
        status: 'STEPPING',
        currentLine: (session.currentLine || 0) + 1,
      },
    });

    await this.recordEvent(session.id, 'STEP_COMPLETED', {
      line: (session.currentLine || 0) + 1,
    });

    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'PAUSED' },
    });
  }

  private async stepInto(session: { id: string }): Promise<void> {
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'STEPPING' },
    });

    await this.recordEvent(session.id, 'STEP_COMPLETED', {});

    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'PAUSED' },
    });
  }

  private async stepOut(session: { id: string }): Promise<void> {
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'STEPPING' },
    });

    await this.recordEvent(session.id, 'STEP_COMPLETED', {});

    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'PAUSED' },
    });
  }

  private async pauseExecution(session: { id: string }): Promise<void> {
    await prisma.debugSession.update({
      where: { id: session.id },
      data: { status: 'PAUSED' },
    });
  }
}

export const debuggingService = new DebuggingService();
