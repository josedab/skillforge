import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { nanoid } from 'nanoid';

import { sandboxExecutor, SandboxContext } from './sandbox-executor';
import type {
  PlaygroundSessionData,
  CreateSessionInput,
  ExecuteToolInput,
  ToolExecutionResult,
  MockDataInput,
  SkillToolInfo,
  MockResponse,
} from './types';

const logger = createChildLogger('playground-service');

const DEFAULT_SESSION_TTL_MINUTES = 30;
const MAX_SESSION_TTL_MINUTES = 120;

export class PlaygroundService {
  async createSession(userId: string | undefined, input: CreateSessionInput): Promise<PlaygroundSessionData> {
    const ttlMinutes = Math.min(input.ttlMinutes || DEFAULT_SESSION_TTL_MINUTES, MAX_SESSION_TTL_MINUTES);
    const sessionToken = nanoid(32);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    // Validate skill exists if provided
    if (input.skillId) {
      const skill = await prisma.skill.findUnique({
        where: { id: input.skillId },
      });

      if (!skill) {
        throw Errors.notFound('Skill not found');
      }
    }

    const session = await prisma.playgroundSession.create({
      data: {
        sessionToken,
        userId,
        skillId: input.skillId,
        skillVersion: input.skillVersion,
        config: (input.config || {}) as Prisma.JsonObject,
        mockData: {},
        expiresAt,
      },
    });

    logger.info({ sessionId: session.id, userId }, 'Playground session created');

    return this.mapSessionToData(session);
  }

  async getSession(sessionToken: string): Promise<PlaygroundSessionData> {
    const session = await prisma.playgroundSession.findUnique({
      where: { sessionToken },
    });

    if (!session) {
      throw Errors.notFound('Session not found');
    }

    if (session.expiresAt < new Date()) {
      await this.deleteSession(sessionToken);
      throw Errors.validation('Session has expired');
    }

    // Update last active time
    await prisma.playgroundSession.update({
      where: { id: session.id },
      data: { lastActiveAt: new Date() },
    });

    return this.mapSessionToData(session);
  }

  async deleteSession(sessionToken: string): Promise<void> {
    try {
      await prisma.playgroundSession.delete({
        where: { sessionToken },
      });
      logger.info({ sessionToken: sessionToken.substring(0, 8) }, 'Session deleted');
    } catch {
      // Session might already be deleted
    }
  }

  async setMockData(sessionToken: string, mocks: MockDataInput[]): Promise<void> {
    const session = await this.getSession(sessionToken);

    const mockData: Record<string, MockResponse> = { ...(session.mockData || {}) };
    
    for (const mock of mocks) {
      mockData[mock.toolName] = {
        toolName: mock.toolName,
        response: mock.response,
        delay: mock.delay,
        shouldError: mock.shouldError,
        errorMessage: mock.errorMessage,
      };
    }

    await prisma.playgroundSession.update({
      where: { sessionToken },
      data: { mockData: mockData as unknown as Prisma.JsonObject },
    });

    logger.info({ sessionToken: sessionToken.substring(0, 8), mockCount: mocks.length }, 'Mock data updated');
  }

  async clearMockData(sessionToken: string, toolName?: string): Promise<void> {
    const session = await this.getSession(sessionToken);

    let mockData = session.mockData || {};
    
    if (toolName) {
      delete mockData[toolName];
    } else {
      mockData = {};
    }

    await prisma.playgroundSession.update({
      where: { sessionToken },
      data: { mockData: mockData as unknown as Prisma.JsonObject },
    });
  }

  async executeTool(input: ExecuteToolInput): Promise<ToolExecutionResult> {
    const session = await this.getSession(input.sessionToken);

    if (!session.skillId) {
      throw Errors.validation('No skill configured for this session');
    }

    // Get skill and tool info
    const skillVersion = await this.getSkillVersion(session.skillId, session.skillVersion);
    const toolInfo = this.findToolInfo(skillVersion.tools, input.toolName);

    if (!toolInfo) {
      throw Errors.notFound(`Tool "${input.toolName}" not found in skill`);
    }

    // Prepare sandbox context
    const sandboxContext: SandboxContext = {
      skillId: session.skillId,
      skillVersion: session.skillVersion || undefined,
      config: session.config,
      mockData: input.useMock ? session.mockData : {},
    };

    // Execute the tool
    const result = await sandboxExecutor.executeTool(
      toolInfo,
      input.parameters,
      sandboxContext,
      {
        cpuLimitMs: session.cpuLimitMs,
        memoryLimitMb: session.memoryLimitMb,
      }
    );

    // Record execution
    await prisma.playgroundExecution.create({
      data: {
        sessionId: session.id,
        toolName: input.toolName,
        parameters: input.parameters as Prisma.JsonObject,
        status: result.status === 'completed' ? 'COMPLETED' : 'FAILED',
        result: result.result ? (result.result as Prisma.InputJsonValue) : Prisma.JsonNull,
        errorMessage: result.error,
        durationMs: result.durationMs,
      },
    });

    return result;
  }

  async getSkillTools(skillId: string, version?: string): Promise<SkillToolInfo[]> {
    const skillVersion = await this.getSkillVersion(skillId, version);
    return this.extractToolInfos(skillVersion.tools);
  }

  async getExecutionHistory(
    sessionToken: string,
    options: { page?: number; limit?: number } = {}
  ): Promise<{
    executions: Array<{
      id: string;
      toolName: string;
      status: string;
      durationMs: number | null;
      executedAt: Date;
    }>;
    total: number;
  }> {
    const session = await this.getSession(sessionToken);
    const { page = 1, limit = 20 } = options;

    const [executions, total] = await Promise.all([
      prisma.playgroundExecution.findMany({
        where: { sessionId: session.id },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { executedAt: 'desc' },
        select: {
          id: true,
          toolName: true,
          status: true,
          durationMs: true,
          executedAt: true,
        },
      }),
      prisma.playgroundExecution.count({ where: { sessionId: session.id } }),
    ]);

    return {
      executions: executions.map(e => ({
        id: e.id,
        toolName: e.toolName,
        status: e.status,
        durationMs: e.durationMs,
        executedAt: e.executedAt,
      })),
      total,
    };
  }

  async getExecutionDetail(sessionToken: string, executionId: string): Promise<{
    id: string;
    toolName: string;
    parameters: Record<string, unknown>;
    status: string;
    result: unknown;
    errorMessage: string | null;
    durationMs: number | null;
    executedAt: Date;
  }> {
    const session = await this.getSession(sessionToken);

    const execution = await prisma.playgroundExecution.findFirst({
      where: {
        id: executionId,
        sessionId: session.id,
      },
    });

    if (!execution) {
      throw Errors.notFound('Execution not found');
    }

    return {
      id: execution.id,
      toolName: execution.toolName,
      parameters: execution.parameters as Record<string, unknown>,
      status: execution.status,
      result: execution.result,
      errorMessage: execution.errorMessage,
      durationMs: execution.durationMs,
      executedAt: execution.executedAt,
    };
  }

  async cleanupExpiredSessions(): Promise<number> {
    const result = await prisma.playgroundSession.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });

    if (result.count > 0) {
      logger.info({ count: result.count }, 'Cleaned up expired playground sessions');
    }

    return result.count;
  }

  private async getSkillVersion(skillId: string, version?: string): Promise<{
    version: string;
    tools: unknown[];
  }> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: {
          where: version ? { version } : undefined,
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.notFound('Skill version not found');
    }

    const skillVersion = skill.versions[0];
    return {
      version: skillVersion.version,
      tools: skillVersion.tools as unknown[],
    };
  }

  private findToolInfo(tools: unknown[], toolName: string): SkillToolInfo | null {
    const toolsArray = tools as Array<{
      name: string;
      description?: string;
      parameters?: unknown;
    }>;

    const tool = toolsArray.find(t => t.name === toolName);
    if (!tool) return null;

    return {
      name: tool.name,
      description: tool.description || '',
      parameters: (tool.parameters as SkillToolInfo['parameters']) || {
        type: 'object',
        properties: {},
      },
    };
  }

  private extractToolInfos(tools: unknown[]): SkillToolInfo[] {
    const toolsArray = tools as Array<{
      name: string;
      description?: string;
      parameters?: unknown;
    }>;

    return toolsArray.map(tool => ({
      name: tool.name,
      description: tool.description || '',
      parameters: (tool.parameters as SkillToolInfo['parameters']) || {
        type: 'object',
        properties: {},
      },
    }));
  }

  private mapSessionToData(session: {
    id: string;
    sessionToken: string;
    userId: string | null;
    skillId: string | null;
    skillVersion: string | null;
    config: Prisma.JsonValue;
    mockData: Prisma.JsonValue;
    cpuLimitMs: number;
    memoryLimitMb: number;
    createdAt: Date;
    expiresAt: Date;
    lastActiveAt: Date;
  }): PlaygroundSessionData {
    return {
      id: session.id,
      sessionToken: session.sessionToken,
      userId: session.userId || undefined,
      skillId: session.skillId || undefined,
      skillVersion: session.skillVersion || undefined,
      config: (session.config as Record<string, unknown>) || {},
      mockData: (session.mockData as Record<string, MockResponse>) || {},
      cpuLimitMs: session.cpuLimitMs,
      memoryLimitMb: session.memoryLimitMb,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      lastActiveAt: session.lastActiveAt,
    };
  }
}

export const playgroundService = new PlaygroundService();
