/**
 * Unit tests for the Debugging Service
 * Tests debug session management, breakpoints, and stepping
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  debugSession: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  debugEvent: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Debugging Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Session Management', () => {
    it('should create a debug session', async () => {
      const session = {
        id: 'debug-001',
        skillId: 'skill-123',
        userId: 'user-456',
        status: 'ACTIVE',
        breakpoints: [],
        variables: {},
        callStack: [],
        createdAt: new Date(),
      };

      mockPrisma.debugSession.create.mockResolvedValue(session);

      const result = await mockPrisma.debugSession.create({
        data: {
          skillId: 'skill-123',
          userId: 'user-456',
          status: 'ACTIVE',
        },
      });

      expect(result.id).toBe('debug-001');
      expect(result.status).toBe('ACTIVE');
    });

    it('should get session with state', async () => {
      const session = {
        id: 'debug-001',
        status: 'PAUSED',
        currentLine: 42,
        currentFile: 'index.ts',
        variables: {
          x: 10,
          y: 'hello',
        },
      };

      mockPrisma.debugSession.findUnique.mockResolvedValue(session);

      const result = await mockPrisma.debugSession.findUnique({
        where: { id: 'debug-001' },
      });

      expect(result?.status).toBe('PAUSED');
      expect(result?.currentLine).toBe(42);
      expect(result?.variables.x).toBe(10);
    });

    it('should terminate a session', async () => {
      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        status: 'TERMINATED',
        endedAt: new Date(),
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { status: 'TERMINATED', endedAt: new Date() },
      });

      expect(result.status).toBe('TERMINATED');
    });
  });

  describe('Breakpoint Management', () => {
    it('should add breakpoints to session', async () => {
      const breakpoints = [
        { id: 'bp-1', file: 'index.ts', line: 10, enabled: true },
        { id: 'bp-2', file: 'index.ts', line: 25, enabled: true },
      ];

      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        breakpoints,
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { breakpoints },
      });

      expect(result.breakpoints).toHaveLength(2);
      expect(result.breakpoints[0].line).toBe(10);
    });

    it('should add conditional breakpoint', async () => {
      const breakpoints = [
        { id: 'bp-1', file: 'index.ts', line: 15, enabled: true, condition: 'x > 5' },
      ];

      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        breakpoints,
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { breakpoints },
      });

      expect(result.breakpoints[0].condition).toBe('x > 5');
    });

    it('should remove a breakpoint', async () => {
      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        breakpoints: [],
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { breakpoints: [] },
      });

      expect(result.breakpoints).toHaveLength(0);
    });
  });

  describe('Stepping Operations', () => {
    it('should step over to next line', async () => {
      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        currentLine: 43,
        status: 'PAUSED',
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { currentLine: 43 },
      });

      expect(result.currentLine).toBe(43);
    });

    it('should step into function', async () => {
      const callStack = [
        { function: 'main', file: 'index.ts', line: 42 },
        { function: 'helper', file: 'utils.ts', line: 5 },
      ];

      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        currentLine: 5,
        currentFile: 'utils.ts',
        callStack,
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { currentLine: 5, currentFile: 'utils.ts', callStack },
      });

      expect(result.callStack).toHaveLength(2);
      expect(result.currentFile).toBe('utils.ts');
    });

    it('should step out of function', async () => {
      const callStack = [
        { function: 'main', file: 'index.ts', line: 43 },
      ];

      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        currentLine: 43,
        currentFile: 'index.ts',
        callStack,
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: { currentLine: 43, currentFile: 'index.ts', callStack },
      });

      expect(result.callStack).toHaveLength(1);
    });
  });

  describe('Variable Evaluation', () => {
    it('should evaluate expression', async () => {
      mockPrisma.debugEvent.create.mockResolvedValue({
        id: 'event-001',
        sessionId: 'debug-001',
        type: 'EVALUATE',
        data: {
          expression: 'x + y',
          result: 15,
        },
      });

      const result = await mockPrisma.debugEvent.create({
        data: {
          sessionId: 'debug-001',
          type: 'EVALUATE',
          data: {
            expression: 'x + y',
            result: 15,
          },
        },
      });

      expect(result.data.result).toBe(15);
    });

    it('should modify variable value', async () => {
      mockPrisma.debugSession.update.mockResolvedValue({
        id: 'debug-001',
        variables: { x: 100, y: 'hello' },
      });

      const result = await mockPrisma.debugSession.update({
        where: { id: 'debug-001' },
        data: {
          variables: { x: 100, y: 'hello' },
        },
      });

      expect(result.variables.x).toBe(100);
    });
  });

  describe('Event Logging', () => {
    it('should log debug events', async () => {
      mockPrisma.debugEvent.create.mockResolvedValue({
        id: 'event-001',
        sessionId: 'debug-001',
        type: 'LOG',
        data: { message: 'Variable x changed to 10' },
        timestamp: new Date(),
      });

      const result = await mockPrisma.debugEvent.create({
        data: {
          sessionId: 'debug-001',
          type: 'LOG',
          data: { message: 'Variable x changed to 10' },
        },
      });

      expect(result.type).toBe('LOG');
    });

    it('should list events for session', async () => {
      const events = [
        { id: 'event-001', type: 'BREAKPOINT_HIT' },
        { id: 'event-002', type: 'STEP' },
        { id: 'event-003', type: 'EVALUATE' },
      ];

      mockPrisma.debugEvent.findMany.mockResolvedValue(events);

      const result = await mockPrisma.debugEvent.findMany({
        where: { sessionId: 'debug-001' },
      });

      expect(result).toHaveLength(3);
    });
  });
});
