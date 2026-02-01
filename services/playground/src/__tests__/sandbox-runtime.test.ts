import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  SandboxRuntimeConfig,
  SandboxExecution,
  ProcessSandboxRuntime,
  DockerSandboxRuntime,
  SandboxRuntimeFactory,
} from '../sandbox-runtime';

// Mock child_process
vi.mock('child_process', () => ({
  spawn: vi.fn(),
  execSync: vi.fn(),
}));

// Mock fs
vi.mock('fs', () => ({
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  writeFileSync: vi.fn(),
  existsSync: vi.fn(),
}));

// Mock os
vi.mock('os', () => ({
  platform: vi.fn(() => 'darwin'),
  tmpdir: vi.fn(() => '/tmp'),
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

import { spawn, execSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';

describe('SandboxRuntimeConfig', () => {
  it('should accept valid configuration', () => {
    const config: SandboxRuntimeConfig = {
      type: 'docker',
      cpuLimit: 0.5,
      memoryLimitMb: 128,
      timeoutMs: 5000,
      networkEnabled: false,
    };

    expect(config.type).toBe('docker');
    expect(config.cpuLimit).toBe(0.5);
    expect(config.memoryLimitMb).toBe(128);
  });
});

describe('SandboxExecution', () => {
  it('should define execution structure', () => {
    const execution: SandboxExecution = {
      id: 'exec-1',
      code: 'return 42;',
      language: 'javascript',
      parameters: { input: 'test' },
      env: { NODE_ENV: 'test' },
    };

    expect(execution.id).toBe('exec-1');
    expect(execution.language).toBe('javascript');
    expect(execution.parameters.input).toBe('test');
  });
});

describe('ProcessSandboxRuntime', () => {
  let runtime: ProcessSandboxRuntime;
  const config: SandboxRuntimeConfig = {
    type: 'process',
    cpuLimit: 1,
    memoryLimitMb: 128,
    timeoutMs: 5000,
    networkEnabled: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    runtime = new ProcessSandboxRuntime(config);
  });

  describe('isAvailable', () => {
    it('should always return true', async () => {
      const available = await runtime.isAvailable();
      expect(available).toBe(true);
    });
  });

  describe('execute', () => {
    it('should execute JavaScript code', async () => {
      const mockProcess = {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      };

      vi.mocked(spawn).mockReturnValue(mockProcess as never);

      const execution: SandboxExecution = {
        id: 'exec-1',
        code: 'return params.value * 2;',
        language: 'javascript',
        parameters: { value: 21 },
      };

      // Simulate process completion
      setTimeout(() => {
        const stdoutCallback = mockProcess.stdout.on.mock.calls.find(
          (call: [string, () => void]) => call[0] === 'data'
        )?.[1];
        if (stdoutCallback) {
          stdoutCallback(Buffer.from('{"__result": 42}'));
        }

        const closeCallback = mockProcess.on.mock.calls.find(
          (call: [string, () => void]) => call[0] === 'close'
        )?.[1];
        if (closeCallback) {
          closeCallback(0);
        }
      }, 10);

      const result = await runtime.execute(execution);

      expect(spawn).toHaveBeenCalledWith('node', ['-e', expect.any(String)], expect.any(Object));
      expect(result.exitCode).toBe(0);
    });

    it('should handle execution timeout', async () => {
      const timeoutConfig = { ...config, timeoutMs: 100 };
      const timeoutRuntime = new ProcessSandboxRuntime(timeoutConfig);

      const mockProcess = {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      };

      vi.mocked(spawn).mockReturnValue(mockProcess as never);

      const execution: SandboxExecution = {
        id: 'exec-timeout',
        code: 'while(true) {}',
        language: 'javascript',
        parameters: {},
      };

      // Simulate timeout and kill
      setTimeout(() => {
        const closeCallback = mockProcess.on.mock.calls.find(
          (call: [string, () => void]) => call[0] === 'close'
        )?.[1];
        if (closeCallback) {
          closeCallback(null);
        }
      }, 150);

      const result = await timeoutRuntime.execute(execution);

      expect(result.success).toBe(false);
      expect(result.error).toContain('timed out');
    });
  });

  describe('cleanup', () => {
    it('should complete without error', async () => {
      await expect(runtime.cleanup()).resolves.not.toThrow();
    });
  });
});

describe('DockerSandboxRuntime', () => {
  let runtime: DockerSandboxRuntime;
  const config: SandboxRuntimeConfig = {
    type: 'docker',
    cpuLimit: 0.5,
    memoryLimitMb: 128,
    timeoutMs: 5000,
    networkEnabled: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    runtime = new DockerSandboxRuntime(config);
  });

  describe('isAvailable', () => {
    it('should return true when docker is available', async () => {
      vi.mocked(execSync).mockReturnValue(Buffer.from('Docker version 24.0.0'));

      const available = await runtime.isAvailable();

      expect(available).toBe(true);
      expect(execSync).toHaveBeenCalledWith('docker --version', expect.any(Object));
    });

    it('should return false when docker is not available', async () => {
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error('Command not found');
      });

      const available = await runtime.isAvailable();

      expect(available).toBe(false);
    });
  });

  describe('execute', () => {
    it('should create temp directory and run docker', async () => {
      vi.mocked(fs.mkdirSync).mockReturnValue(undefined);
      vi.mocked(fs.writeFileSync).mockReturnValue(undefined);
      vi.mocked(fs.rmSync).mockReturnValue(undefined);

      const mockProcess = {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn(),
        kill: vi.fn(),
      };

      vi.mocked(spawn).mockReturnValue(mockProcess as never);

      const execution: SandboxExecution = {
        id: 'docker-exec-1',
        code: 'return "hello";',
        language: 'javascript',
        parameters: {},
      };

      // Simulate successful completion
      setTimeout(() => {
        const stdoutCallback = mockProcess.stdout.on.mock.calls.find(
          (call: [string, () => void]) => call[0] === 'data'
        )?.[1];
        if (stdoutCallback) {
          stdoutCallback(Buffer.from('{"__result": "hello"}'));
        }

        const closeCallback = mockProcess.on.mock.calls.find(
          (call: [string, () => void]) => call[0] === 'close'
        )?.[1];
        if (closeCallback) {
          closeCallback(0);
        }
      }, 10);

      await runtime.execute(execution);

      expect(fs.mkdirSync).toHaveBeenCalled();
      expect(spawn).toHaveBeenCalledWith('docker', expect.any(Array));
      expect(fs.rmSync).toHaveBeenCalled(); // Cleanup
    });
  });
});

describe('SandboxRuntimeFactory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getRuntime', () => {
    it('should return ProcessSandboxRuntime for process type', async () => {
      const runtime = await SandboxRuntimeFactory.getRuntime({
        type: 'process',
        cpuLimit: 1,
        memoryLimitMb: 128,
        timeoutMs: 5000,
        networkEnabled: false,
      });

      expect(runtime).toBeInstanceOf(ProcessSandboxRuntime);
    });

    it('should return a runtime for docker type', async () => {
      vi.mocked(execSync).mockReturnValue(Buffer.from('Docker version'));

      const runtime = await SandboxRuntimeFactory.getRuntime({
        type: 'docker',
        cpuLimit: 0.5,
        memoryLimitMb: 256,
        timeoutMs: 10000,
        networkEnabled: true,
      });

      // Will be DockerSandboxRuntime if docker is available
      expect(runtime).toBeDefined();
    });
  });

  describe('getBestAvailableRuntime', () => {
    it('should return a runtime', async () => {
      vi.mocked(os.platform).mockReturnValue('darwin');

      const runtime = await SandboxRuntimeFactory.getBestAvailableRuntime({
        cpuLimit: 1,
        memoryLimitMb: 128,
        timeoutMs: 5000,
        networkEnabled: false,
      });

      // Should always return some runtime
      expect(runtime).toBeDefined();
      expect(typeof runtime.execute).toBe('function');
    });
  });

  describe('listAvailableRuntimes', () => {
    it('should list all runtime types with availability', async () => {
      const runtimes = await SandboxRuntimeFactory.listAvailableRuntimes();

      expect(runtimes.length).toBe(4);
      expect(runtimes.map(r => r.type)).toContain('firecracker');
      expect(runtimes.map(r => r.type)).toContain('gvisor');
      expect(runtimes.map(r => r.type)).toContain('docker');
      expect(runtimes.map(r => r.type)).toContain('process');
      
      // Process should always be available
      const processRuntime = runtimes.find(r => r.type === 'process');
      expect(processRuntime?.available).toBe(true);
    });

    it('should mark secure runtimes correctly', async () => {
      const runtimes = await SandboxRuntimeFactory.listAvailableRuntimes();

      const processRuntime = runtimes.find(r => r.type === 'process');
      const dockerRuntime = runtimes.find(r => r.type === 'docker');

      expect(processRuntime?.secure).toBe(false);
      expect(dockerRuntime?.secure).toBe(true);
    });
  });
});
