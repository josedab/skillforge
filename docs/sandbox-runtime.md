# Sandbox Runtime

SkillForge provides multiple sandbox runtime options for securely executing skills in isolated environments.

## Runtime Types

### Firecracker (Most Secure)

MicroVM-based isolation for maximum security. Recommended for production with untrusted code.

```typescript
import { SandboxRuntimeFactory } from '@skillforge/playground-service';

const runtime = await SandboxRuntimeFactory.getRuntime({
  type: 'firecracker',
  cpuLimit: 1,
  memoryLimitMb: 128,
  timeoutMs: 5000,
  networkEnabled: false,
});
```

**Requirements:**
- Linux host with KVM support
- Firecracker binary installed
- Root or CAP_NET_ADMIN privileges

### gVisor (High Security)

User-space kernel providing strong isolation without full virtualization.

```typescript
const runtime = await SandboxRuntimeFactory.getRuntime({
  type: 'gvisor',
  cpuLimit: 1,
  memoryLimitMb: 256,
  timeoutMs: 10000,
  networkEnabled: true,
});
```

**Requirements:**
- Linux host
- gVisor (runsc) installed

### Docker (Standard)

Container-based isolation, good balance of security and performance.

```typescript
const runtime = await SandboxRuntimeFactory.getRuntime({
  type: 'docker',
  cpuLimit: 0.5,
  memoryLimitMb: 512,
  timeoutMs: 30000,
  networkEnabled: true,
});
```

**Requirements:**
- Docker installed and running

### Process (Development Only)

Direct Node.js process execution. **Not secure** - use only for development.

```typescript
const runtime = await SandboxRuntimeFactory.getRuntime({
  type: 'process',
  cpuLimit: 1,
  memoryLimitMb: 256,
  timeoutMs: 5000,
  networkEnabled: true,
});
```

## Runtime Factory

The factory automatically selects the best available runtime:

```typescript
import { SandboxRuntimeFactory } from '@skillforge/playground-service';

// Get the most secure available runtime
const runtime = await SandboxRuntimeFactory.getBestAvailableRuntime({
  cpuLimit: 1,
  memoryLimitMb: 128,
  timeoutMs: 5000,
  networkEnabled: false,
});

// List all runtimes with availability
const runtimes = await SandboxRuntimeFactory.listAvailableRuntimes();
// Returns:
// [
//   { type: 'firecracker', available: false, secure: true },
//   { type: 'gvisor', available: false, secure: true },
//   { type: 'docker', available: true, secure: true },
//   { type: 'process', available: true, secure: false }
// ]
```

## Execution

Execute code in the sandbox:

```typescript
const result = await runtime.execute({
  code: 'console.log("Hello")',
  language: 'javascript',
  input: { data: 'test' },
});

// Result structure:
{
  stdout: 'Hello\n',
  stderr: '',
  exitCode: 0,
  durationMs: 42,
  memoryUsedMb: 12,
}
```

## Sandbox Executor

For skill execution, use the `SandboxExecutor`:

```typescript
import { SandboxExecutor } from '@skillforge/playground-service';

const executor = new SandboxExecutor();

const result = await executor.executeTool(
  toolInfo,
  { query: 'test' },
  {
    skillId: 'skill-123',
    config: {},
    mockData: {},
    skillCode: '...skill code...',
  },
  {
    cpuLimitMs: 5000,
    memoryLimitMb: 128,
    networkEnabled: false,
    runtimeType: 'auto', // or 'docker', 'firecracker', etc.
  }
);
```

### Mock Data Support

Provide mock responses for testing:

```typescript
const result = await executor.executeTool(
  toolInfo,
  { query: 'weather' },
  {
    skillId: 'skill-123',
    config: {},
    mockData: {
      'get_weather': {
        response: { temperature: 72, condition: 'sunny' },
        delay: 100,
      },
    },
  }
);

// result.usedMock === true
```

## Configuration

### Runtime Configuration

```typescript
interface SandboxRuntimeConfig {
  type: 'firecracker' | 'gvisor' | 'docker' | 'process';
  cpuLimit: number;       // CPU cores (0.5 = half core)
  memoryLimitMb: number;  // Memory in megabytes
  timeoutMs: number;      // Execution timeout
  networkEnabled: boolean; // Allow network access
}
```

### Resource Limits

| Runtime | Max CPU | Max Memory | Max Timeout |
|---------|---------|------------|-------------|
| Firecracker | 2 cores | 1024 MB | 60s |
| gVisor | 2 cores | 2048 MB | 120s |
| Docker | 4 cores | 4096 MB | 300s |
| Process | 1 core | 512 MB | 30s |

## Security Considerations

### Firecracker/gVisor (Recommended)
- Complete process and filesystem isolation
- No access to host resources
- Network namespace isolation
- Seccomp filtering

### Docker
- Container isolation
- Resource cgroups enforcement
- No privileged containers
- Read-only root filesystem

### Process (Development Only)
- **No isolation** - runs in same process
- Only timeout enforcement
- Use only with trusted code

## Best Practices

1. **Use the most secure available runtime**:
   ```typescript
   const runtime = await SandboxRuntimeFactory.getBestAvailableRuntime(config);
   ```

2. **Always set resource limits**:
   ```typescript
   {
     cpuLimit: 0.5,
     memoryLimitMb: 128,
     timeoutMs: 5000,
   }
   ```

3. **Disable network for untrusted skills**:
   ```typescript
   { networkEnabled: false }
   ```

4. **Use mock data for testing**:
   ```typescript
   mockData: { 'tool_name': { response: mockResponse } }
   ```

## Monitoring

Track sandbox executions:

```typescript
const result = await runtime.execute(execution);

console.log({
  duration: result.durationMs,
  memory: result.memoryUsedMb,
  exitCode: result.exitCode,
});
```

## Troubleshooting

### Firecracker Not Available
- Ensure KVM is enabled: `ls /dev/kvm`
- Check firecracker binary: `which firecracker`
- Verify permissions: user must be in `kvm` group

### Docker Container Fails
- Check Docker daemon: `docker ps`
- Verify image pulled: `docker images node:20-slim`
- Check disk space: `docker system df`

### Timeout Errors
- Increase timeout for complex operations
- Check for infinite loops in skill code
- Monitor memory usage
