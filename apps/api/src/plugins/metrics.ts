/**
 * Prometheus metrics for SkillForge API
 */

import { FastifyInstance, FastifyPluginCallback } from 'fastify';
import fp from 'fastify-plugin';

// Metrics storage (in production, use prom-client library)
interface MetricsData {
  httpRequestsTotal: Record<string, number>;
  httpRequestDuration: Record<string, number[]>;
  activeConnections: number;
  skillDownloads: number;
  skillExecutions: number;
  aiGenerations: number;
  errors: Record<string, number>;
}

const metrics: MetricsData = {
  httpRequestsTotal: {},
  httpRequestDuration: {},
  activeConnections: 0,
  skillDownloads: 0,
  skillExecutions: 0,
  aiGenerations: 0,
  errors: {},
};

// Helper to create metric key
function metricKey(method: string, path: string, status: number): string {
  return `${method}:${path}:${status}`;
}

// Calculate percentile
function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

// Format metrics in Prometheus exposition format
function formatMetrics(): string {
  const lines: string[] = [];

  // HTTP request totals
  lines.push('# HELP http_requests_total Total number of HTTP requests');
  lines.push('# TYPE http_requests_total counter');
  for (const [key, count] of Object.entries(metrics.httpRequestsTotal)) {
    const [method, path, status] = key.split(':');
    lines.push(`http_requests_total{method="${method}",path="${path}",status="${status}"} ${count}`);
  }

  // HTTP request duration
  lines.push('# HELP http_request_duration_seconds HTTP request duration in seconds');
  lines.push('# TYPE http_request_duration_seconds histogram');
  for (const [key, durations] of Object.entries(metrics.httpRequestDuration)) {
    const [method, path] = key.split(':');
    if (durations.length > 0) {
      const sum = durations.reduce((a, b) => a + b, 0);
      const count = durations.length;
      lines.push(`http_request_duration_seconds_sum{method="${method}",path="${path}"} ${sum / 1000}`);
      lines.push(`http_request_duration_seconds_count{method="${method}",path="${path}"} ${count}`);
      lines.push(`http_request_duration_seconds{method="${method}",path="${path}",quantile="0.5"} ${percentile(durations, 50) / 1000}`);
      lines.push(`http_request_duration_seconds{method="${method}",path="${path}",quantile="0.9"} ${percentile(durations, 90) / 1000}`);
      lines.push(`http_request_duration_seconds{method="${method}",path="${path}",quantile="0.99"} ${percentile(durations, 99) / 1000}`);
    }
  }

  // Active connections
  lines.push('# HELP http_active_connections Number of active HTTP connections');
  lines.push('# TYPE http_active_connections gauge');
  lines.push(`http_active_connections ${metrics.activeConnections}`);

  // Business metrics
  lines.push('# HELP skillforge_skill_downloads_total Total skill downloads');
  lines.push('# TYPE skillforge_skill_downloads_total counter');
  lines.push(`skillforge_skill_downloads_total ${metrics.skillDownloads}`);

  lines.push('# HELP skillforge_skill_executions_total Total skill executions');
  lines.push('# TYPE skillforge_skill_executions_total counter');
  lines.push(`skillforge_skill_executions_total ${metrics.skillExecutions}`);

  lines.push('# HELP skillforge_ai_generations_total Total AI skill generations');
  lines.push('# TYPE skillforge_ai_generations_total counter');
  lines.push(`skillforge_ai_generations_total ${metrics.aiGenerations}`);

  // Error counts
  lines.push('# HELP skillforge_errors_total Total errors by type');
  lines.push('# TYPE skillforge_errors_total counter');
  for (const [type, count] of Object.entries(metrics.errors)) {
    lines.push(`skillforge_errors_total{type="${type}"} ${count}`);
  }

  // Node.js process metrics
  const memUsage = process.memoryUsage();
  lines.push('# HELP nodejs_heap_size_bytes Node.js heap size');
  lines.push('# TYPE nodejs_heap_size_bytes gauge');
  lines.push(`nodejs_heap_size_bytes{type="total"} ${memUsage.heapTotal}`);
  lines.push(`nodejs_heap_size_bytes{type="used"} ${memUsage.heapUsed}`);

  lines.push('# HELP nodejs_external_memory_bytes Node.js external memory');
  lines.push('# TYPE nodejs_external_memory_bytes gauge');
  lines.push(`nodejs_external_memory_bytes ${memUsage.external}`);

  lines.push('# HELP process_uptime_seconds Process uptime');
  lines.push('# TYPE process_uptime_seconds gauge');
  lines.push(`process_uptime_seconds ${process.uptime()}`);

  return lines.join('\n');
}

// Metrics tracking functions
export const metricsTracker = {
  trackRequest(method: string, path: string, status: number, duration: number) {
    const key = metricKey(method, path, status);
    metrics.httpRequestsTotal[key] = (metrics.httpRequestsTotal[key] || 0) + 1;

    const durationKey = `${method}:${path}`;
    if (!metrics.httpRequestDuration[durationKey]) {
      metrics.httpRequestDuration[durationKey] = [];
    }
    // Keep last 1000 samples per endpoint
    if (metrics.httpRequestDuration[durationKey].length >= 1000) {
      metrics.httpRequestDuration[durationKey].shift();
    }
    metrics.httpRequestDuration[durationKey].push(duration);
  },

  incrementConnections() {
    metrics.activeConnections++;
  },

  decrementConnections() {
    metrics.activeConnections--;
  },

  trackSkillDownload() {
    metrics.skillDownloads++;
  },

  trackSkillExecution() {
    metrics.skillExecutions++;
  },

  trackAIGeneration() {
    metrics.aiGenerations++;
  },

  trackError(type: string) {
    metrics.errors[type] = (metrics.errors[type] || 0) + 1;
  },
};

// Fastify plugin for metrics
const metricsPlugin: FastifyPluginCallback = (fastify: FastifyInstance, _opts, done) => {
  // Track request metrics
  fastify.addHook('onRequest', async () => {
    metricsTracker.incrementConnections();
  });

  fastify.addHook('onResponse', async (request, reply) => {
    metricsTracker.decrementConnections();
    
    // Normalize path to avoid high cardinality
    let path = request.routerPath || request.url;
    path = path.split('?')[0]; // Remove query string
    
    metricsTracker.trackRequest(
      request.method,
      path,
      reply.statusCode,
      reply.elapsedTime
    );
  });

  // Metrics endpoint
  fastify.get('/metrics', async (_request, reply) => {
    reply.header('Content-Type', 'text/plain; version=0.0.4');
    return formatMetrics();
  });

  done();
};

export default fp(metricsPlugin, {
  name: 'metrics',
  fastify: '4.x',
});
