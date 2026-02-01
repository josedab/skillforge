import { spawn, ChildProcess, execSync } from 'child_process';
import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('sandbox-runtime');

// =============================================================================
// Sandbox Runtime Configuration
// =============================================================================

export interface SandboxRuntimeConfig {
  type: 'docker' | 'firecracker' | 'gvisor' | 'process';
  cpuLimit: number;          // CPU cores (0.5 = half a core)
  memoryLimitMb: number;     // Memory limit in MB
  timeoutMs: number;         // Execution timeout in ms
  networkEnabled: boolean;   // Allow network access
  tmpDir?: string;           // Temporary directory for sandbox files
}

export interface SandboxExecution {
  id: string;
  code: string;
  language: 'javascript' | 'typescript' | 'python';
  parameters: Record<string, unknown>;
  env?: Record<string, string>;
}

export interface SandboxResult {
  success: boolean;
  output: unknown;
  stdout: string;
  stderr: string;
  durationMs: number;
  memoryUsedMb?: number;
  exitCode: number;
  error?: string;
}

// =============================================================================
// Base Sandbox Runtime
// =============================================================================

export abstract class SandboxRuntime extends EventEmitter {
  protected config: SandboxRuntimeConfig;

  constructor(config: SandboxRuntimeConfig) {
    super();
    this.config = config;
  }

  abstract execute(execution: SandboxExecution): Promise<SandboxResult>;
  abstract isAvailable(): Promise<boolean>;
  abstract cleanup(): Promise<void>;

  protected createTempDir(): string {
    const tmpDir = this.config.tmpDir || os.tmpdir();
    const sandboxDir = path.join(tmpDir, `sandbox-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(sandboxDir, { recursive: true });
    return sandboxDir;
  }

  protected removeTempDir(dir: string): void {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      logger.warn({ dir, error }, 'Failed to remove temp directory');
    }
  }
}

// =============================================================================
// Docker Sandbox Runtime
// =============================================================================

export class DockerSandboxRuntime extends SandboxRuntime {
  private containerImage = 'node:20-alpine';

  async isAvailable(): Promise<boolean> {
    try {
      execSync('docker --version', { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }

  async execute(execution: SandboxExecution): Promise<SandboxResult> {
    const startTime = Date.now();
    const workDir = this.createTempDir();

    try {
      // Write code to temp file
      const codeFile = path.join(workDir, 'code.js');
      const wrapperCode = this.wrapCode(execution);
      fs.writeFileSync(codeFile, wrapperCode);

      // Write parameters
      const paramsFile = path.join(workDir, 'params.json');
      fs.writeFileSync(paramsFile, JSON.stringify(execution.parameters));

      // Build Docker command
      const dockerArgs = [
        'run',
        '--rm',
        '--network', this.config.networkEnabled ? 'bridge' : 'none',
        '--memory', `${this.config.memoryLimitMb}m`,
        '--cpus', `${this.config.cpuLimit}`,
        '--pids-limit', '50',
        '--read-only',
        '--tmpfs', '/tmp:rw,noexec,nosuid,size=50m',
        '-v', `${workDir}:/sandbox:ro`,
        '-w', '/sandbox',
        this.containerImage,
        'node', 'code.js',
      ];

      return await this.runWithTimeout(dockerArgs, execution, startTime);
    } finally {
      this.removeTempDir(workDir);
    }
  }

  private wrapCode(execution: SandboxExecution): string {
    return `
const fs = require('fs');
const params = JSON.parse(fs.readFileSync('/sandbox/params.json', 'utf8'));

async function main() {
  ${execution.code}
}

main()
  .then(result => {
    console.log(JSON.stringify({ __result: result }));
    process.exit(0);
  })
  .catch(error => {
    console.error(JSON.stringify({ __error: error.message }));
    process.exit(1);
  });
`;
  }

  private async runWithTimeout(
    args: string[],
    _execution: SandboxExecution,
    startTime: number
  ): Promise<SandboxResult> {
    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      const proc = spawn('docker', args);

      const timeout = setTimeout(() => {
        killed = true;
        proc.kill('SIGKILL');
      }, this.config.timeoutMs);

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        clearTimeout(timeout);
        const durationMs = Date.now() - startTime;

        if (killed) {
          resolve({
            success: false,
            output: null,
            stdout,
            stderr,
            durationMs,
            exitCode: -1,
            error: 'Execution timed out',
          });
          return;
        }

        // Parse output
        let output: unknown = null;
        try {
          const lines = stdout.trim().split('\n');
          const lastLine = lines[lines.length - 1];
          const parsed = JSON.parse(lastLine);
          if (parsed.__result !== undefined) {
            output = parsed.__result;
          } else if (parsed.__error) {
            resolve({
              success: false,
              output: null,
              stdout,
              stderr,
              durationMs,
              exitCode: code || 1,
              error: parsed.__error,
            });
            return;
          }
        } catch {
          // Output wasn't JSON, use as-is
          output = stdout;
        }

        resolve({
          success: code === 0,
          output,
          stdout,
          stderr,
          durationMs,
          exitCode: code || 0,
        });
      });
    });
  }

  async cleanup(): Promise<void> {
    // Docker containers are auto-removed with --rm
  }
}

// =============================================================================
// Firecracker MicroVM Sandbox Runtime (Linux only)
// =============================================================================

export class FirecrackerSandboxRuntime extends SandboxRuntime {
  private firecrackerBinary = '/usr/bin/firecracker';
  private kernelPath = '/var/lib/firecracker/vmlinux';
  private rootfsPath = '/var/lib/firecracker/rootfs.ext4';

  async isAvailable(): Promise<boolean> {
    // Firecracker only works on Linux with KVM
    if (os.platform() !== 'linux') {
      return false;
    }

    try {
      // Check for firecracker binary
      if (!fs.existsSync(this.firecrackerBinary)) {
        return false;
      }

      // Check for KVM
      if (!fs.existsSync('/dev/kvm')) {
        return false;
      }

      return true;
    } catch {
      return false;
    }
  }

  async execute(execution: SandboxExecution): Promise<SandboxResult> {
    const startTime = Date.now();
    const workDir = this.createTempDir();
    const socketPath = path.join(workDir, 'firecracker.sock');

    try {
      // Create VM configuration
      const vmConfig = this.createVMConfig(execution, workDir);
      const configPath = path.join(workDir, 'vm_config.json');
      fs.writeFileSync(configPath, JSON.stringify(vmConfig, null, 2));

      // Start Firecracker
      const proc = spawn(this.firecrackerBinary, [
        '--api-sock', socketPath,
        '--config-file', configPath,
      ]);

      return await this.waitForExecution(proc, execution, startTime);
    } finally {
      this.removeTempDir(workDir);
    }
  }

  private createVMConfig(_execution: SandboxExecution, _workDir: string): object {
    return {
      'boot-source': {
        kernel_image_path: this.kernelPath,
        boot_args: 'console=ttyS0 reboot=k panic=1 pci=off',
      },
      'drives': [
        {
          drive_id: 'rootfs',
          path_on_host: this.rootfsPath,
          is_root_device: true,
          is_read_only: true,
        },
      ],
      'machine-config': {
        vcpu_count: Math.max(1, Math.floor(this.config.cpuLimit)),
        mem_size_mib: this.config.memoryLimitMb,
      },
      'network-interfaces': this.config.networkEnabled ? [
        {
          iface_id: 'eth0',
          guest_mac: 'AA:FC:00:00:00:01',
          host_dev_name: 'tap0',
        },
      ] : [],
      // Boot action will execute the code
      'actions': {
        action_type: 'InstanceStart',
      },
    };
  }

  private async waitForExecution(
    proc: ChildProcess,
    _execution: SandboxExecution,
    startTime: number
  ): Promise<SandboxResult> {
    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      const timeout = setTimeout(() => {
        killed = true;
        proc.kill('SIGKILL');
      }, this.config.timeoutMs);

      proc.stdout?.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        clearTimeout(timeout);
        const durationMs = Date.now() - startTime;

        resolve({
          success: !killed && code === 0,
          output: stdout,
          stdout,
          stderr,
          durationMs,
          exitCode: code || 0,
          error: killed ? 'VM execution timed out' : undefined,
        });
      });
    });
  }

  async cleanup(): Promise<void> {
    // VMs are automatically cleaned up when process exits
  }
}

// =============================================================================
// gVisor (runsc) Sandbox Runtime
// =============================================================================

export class GVisorSandboxRuntime extends SandboxRuntime {
  private runscBinary = '/usr/bin/runsc';

  async isAvailable(): Promise<boolean> {
    try {
      execSync(`${this.runscBinary} --version`, { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }

  async execute(execution: SandboxExecution): Promise<SandboxResult> {
    const startTime = Date.now();
    const workDir = this.createTempDir();
    const containerId = `sandbox-${Date.now()}`;

    try {
      // Create OCI bundle
      const bundlePath = path.join(workDir, 'bundle');
      const rootfsPath = path.join(bundlePath, 'rootfs');
      fs.mkdirSync(rootfsPath, { recursive: true });

      // Write code file
      const codeFile = path.join(rootfsPath, 'code.js');
      fs.writeFileSync(codeFile, this.wrapCode(execution));

      // Write parameters
      const paramsFile = path.join(rootfsPath, 'params.json');
      fs.writeFileSync(paramsFile, JSON.stringify(execution.parameters));

      // Create OCI config
      const configPath = path.join(bundlePath, 'config.json');
      fs.writeFileSync(configPath, JSON.stringify(this.createOCIConfig(), null, 2));

      // Run with gVisor
      const args = [
        'run',
        '--network', this.config.networkEnabled ? 'host' : 'none',
        '--bundle', bundlePath,
        containerId,
      ];

      return await this.runWithTimeout(args, startTime);
    } finally {
      // Cleanup container
      try {
        execSync(`${this.runscBinary} delete -f ${containerId}`, { stdio: 'ignore' });
      } catch {
        // Ignore cleanup errors
      }
      this.removeTempDir(workDir);
    }
  }

  private wrapCode(execution: SandboxExecution): string {
    return `
const fs = require('fs');
const params = JSON.parse(fs.readFileSync('/params.json', 'utf8'));

async function main() {
  ${execution.code}
}

main()
  .then(result => {
    console.log(JSON.stringify({ __result: result }));
    process.exit(0);
  })
  .catch(error => {
    console.error(JSON.stringify({ __error: error.message }));
    process.exit(1);
  });
`;
  }

  private createOCIConfig(): object {
    return {
      ociVersion: '1.0.2',
      process: {
        terminal: false,
        user: { uid: 1000, gid: 1000 },
        args: ['node', '/code.js'],
        env: ['PATH=/usr/local/bin:/usr/bin:/bin'],
        cwd: '/',
      },
      root: { path: 'rootfs', readonly: true },
      mounts: [
        { destination: '/tmp', type: 'tmpfs', source: 'tmpfs', options: ['nosuid', 'noexec', 'size=50m'] },
      ],
      linux: {
        resources: {
          memory: { limit: this.config.memoryLimitMb * 1024 * 1024 },
          cpu: { quota: Math.floor(this.config.cpuLimit * 100000), period: 100000 },
        },
        namespaces: [
          { type: 'pid' },
          { type: 'ipc' },
          { type: 'uts' },
          { type: 'mount' },
          { type: 'network' },
        ],
      },
    };
  }

  private async runWithTimeout(args: string[], startTime: number): Promise<SandboxResult> {
    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      const proc = spawn(this.runscBinary, args);

      const timeout = setTimeout(() => {
        killed = true;
        proc.kill('SIGKILL');
      }, this.config.timeoutMs);

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        clearTimeout(timeout);
        const durationMs = Date.now() - startTime;

        let output: unknown = null;
        try {
          const parsed = JSON.parse(stdout.trim());
          output = parsed.__result ?? parsed.__error ?? stdout;
        } catch {
          output = stdout;
        }

        resolve({
          success: !killed && code === 0,
          output,
          stdout,
          stderr,
          durationMs,
          exitCode: code || 0,
          error: killed ? 'Execution timed out' : undefined,
        });
      });
    });
  }

  async cleanup(): Promise<void> {
    // Containers are cleaned up in execute()
  }
}

// =============================================================================
// Process Sandbox (fallback, less secure)
// =============================================================================

export class ProcessSandboxRuntime extends SandboxRuntime {
  async isAvailable(): Promise<boolean> {
    return true; // Always available as fallback
  }

  async execute(execution: SandboxExecution): Promise<SandboxResult> {
    const startTime = Date.now();

    logger.warn('Using process sandbox - this is less secure than container isolation');

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let killed = false;

      // Create a wrapper that runs the code
      const wrappedCode = `
        const params = ${JSON.stringify(execution.parameters)};
        (async () => {
          ${execution.code}
        })()
          .then(result => {
            console.log(JSON.stringify({ __result: result }));
            process.exit(0);
          })
          .catch(error => {
            console.error(JSON.stringify({ __error: error.message }));
            process.exit(1);
          });
      `;

      const proc = spawn('node', ['-e', wrappedCode], {
        env: {
          ...execution.env,
          NODE_OPTIONS: '--max-old-space-size=' + this.config.memoryLimitMb,
        },
      });

      const timeout = setTimeout(() => {
        killed = true;
        proc.kill('SIGKILL');
      }, this.config.timeoutMs);

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        clearTimeout(timeout);
        const durationMs = Date.now() - startTime;

        let output: unknown = null;
        try {
          const parsed = JSON.parse(stdout.trim());
          output = parsed.__result ?? stdout;
        } catch {
          output = stdout;
        }

        resolve({
          success: !killed && code === 0,
          output,
          stdout,
          stderr,
          durationMs,
          exitCode: code || 0,
          error: killed ? 'Execution timed out' : undefined,
        });
      });
    });
  }

  async cleanup(): Promise<void> {
    // Nothing to clean up
  }
}

// =============================================================================
// Sandbox Runtime Factory
// =============================================================================

export class SandboxRuntimeFactory {
  private static runtimes = new Map<string, SandboxRuntime>();

  static async getRuntime(config: SandboxRuntimeConfig): Promise<SandboxRuntime> {
    const key = `${config.type}-${config.cpuLimit}-${config.memoryLimitMb}`;

    if (this.runtimes.has(key)) {
      return this.runtimes.get(key)!;
    }

    let runtime: SandboxRuntime;

    switch (config.type) {
      case 'firecracker':
        runtime = new FirecrackerSandboxRuntime(config);
        break;
      case 'gvisor':
        runtime = new GVisorSandboxRuntime(config);
        break;
      case 'docker':
        runtime = new DockerSandboxRuntime(config);
        break;
      case 'process':
      default:
        runtime = new ProcessSandboxRuntime(config);
        break;
    }

    // Check availability
    const available = await runtime.isAvailable();
    if (!available) {
      logger.warn({ type: config.type }, 'Requested sandbox runtime not available, falling back');
      runtime = new ProcessSandboxRuntime(config);
    }

    this.runtimes.set(key, runtime);
    return runtime;
  }

  static async getBestAvailableRuntime(config: Omit<SandboxRuntimeConfig, 'type'>): Promise<SandboxRuntime> {
    // Try runtimes in order of security
    const priorities: SandboxRuntimeConfig['type'][] = ['firecracker', 'gvisor', 'docker', 'process'];

    for (const type of priorities) {
      const runtime = await this.getRuntime({ ...config, type });
      if (await runtime.isAvailable()) {
        logger.info({ type }, 'Selected sandbox runtime');
        return runtime;
      }
    }

    // Fallback to process (always available)
    return new ProcessSandboxRuntime({ ...config, type: 'process' });
  }

  static async listAvailableRuntimes(): Promise<Array<{ type: string; available: boolean; secure: boolean }>> {
    const defaultConfig = { cpuLimit: 1, memoryLimitMb: 128, timeoutMs: 5000, networkEnabled: false };

    const results = [];
    for (const type of ['firecracker', 'gvisor', 'docker', 'process'] as const) {
      const runtime = await this.getRuntime({ ...defaultConfig, type });
      results.push({
        type,
        available: await runtime.isAvailable(),
        secure: type !== 'process',
      });
    }

    return results;
  }
}
