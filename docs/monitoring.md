# Monitoring & Observability

SkillForge includes comprehensive monitoring and observability features using Prometheus for metrics collection and Grafana for visualization.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   SkillForge    │────▶│    Prometheus   │────▶│     Grafana     │
│   API Server    │     │   (Scraping)    │     │  (Dashboards)   │
│   /metrics      │     │   :9090         │     │   :3001         │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

## Quick Start

### Start Monitoring Services

```bash
cd docker
docker-compose up -d prometheus grafana
```

Access:
- **Prometheus**: http://localhost:9090
- **Grafana**: http://localhost:3001 (admin/skillforge_dev)

### Metrics Endpoint

The API exposes metrics at `/metrics` in Prometheus exposition format:

```bash
curl http://localhost:4000/metrics
```

## Available Metrics

### HTTP Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `http_requests_total` | Counter | Total HTTP requests by method, path, status |
| `http_request_duration_seconds` | Histogram | Request duration with p50, p90, p99 |
| `http_active_connections` | Gauge | Currently active connections |

### Business Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `skillforge_skill_downloads_total` | Counter | Total skill package downloads |
| `skillforge_skill_executions_total` | Counter | Total skill executions (playground) |
| `skillforge_ai_generations_total` | Counter | AI-generated skills count |
| `skillforge_errors_total` | Counter | Errors by type (database, ai_generation, timeout) |

### Node.js Metrics

| Metric | Type | Description |
|--------|------|-------------|
| `nodejs_heap_size_bytes` | Gauge | Heap memory (total/used) |
| `nodejs_external_memory_bytes` | Gauge | External memory usage |
| `process_uptime_seconds` | Gauge | Process uptime |

## Grafana Dashboards

### SkillForge API Dashboard

Pre-configured dashboard with:

1. **Overview Panel**
   - Request rate
   - Error rate
   - P95 latency
   - Active connections

2. **HTTP Metrics**
   - Request rate by method
   - Response time distribution (p50, p90, p99)

3. **Business Metrics**
   - Skill downloads per minute
   - Skill executions per minute
   - AI generations per minute

4. **System Metrics**
   - Memory usage (heap)
   - Errors by type

## Alerting

Pre-configured alerts in `monitoring/prometheus/alerts/skillforge.yml`:

| Alert | Severity | Condition |
|-------|----------|-----------|
| HighErrorRate | Critical | Error rate > 5% for 5 min |
| HighLatency | Warning | P95 latency > 1s for 5 min |
| APIDown | Critical | API unreachable for 1 min |
| HighMemoryUsage | Warning | Heap usage > 90% |
| DatabaseConnectionErrors | Critical | DB errors > 0.1/s |
| AIGenerationFailures | Warning | AI errors > 0.1/s |
| SkillExecutionTimeouts | Warning | Timeouts > 0.05/s |

### Configure Alertmanager

To receive alerts, configure Alertmanager in `prometheus.yml`:

```yaml
alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - alertmanager:9093
```

## Custom Metrics

### Tracking Business Events

Use the `metricsTracker` in your code:

```typescript
import { metricsTracker } from '../plugins/metrics';

// Track skill download
metricsTracker.trackSkillDownload();

// Track skill execution
metricsTracker.trackSkillExecution();

// Track AI generation
metricsTracker.trackAIGeneration();

// Track errors
metricsTracker.trackError('database');
metricsTracker.trackError('ai_generation');
metricsTracker.trackError('timeout');
```

### Adding New Metrics

Extend `apps/api/src/plugins/metrics.ts`:

```typescript
// Add to MetricsData interface
interface MetricsData {
  // ... existing metrics
  customCounter: number;
}

// Initialize in metrics object
const metrics: MetricsData = {
  // ... existing
  customCounter: 0,
};

// Add tracker method
export const metricsTracker = {
  // ... existing methods
  trackCustomEvent() {
    metrics.customCounter++;
  },
};

// Add to formatMetrics()
lines.push('# HELP custom_counter_total Custom counter');
lines.push('# TYPE custom_counter_total counter');
lines.push(`custom_counter_total ${metrics.customCounter}`);
```

## Kubernetes Deployment

### Prometheus Configuration

For Kubernetes, Prometheus uses service discovery:

```yaml
scrape_configs:
  - job_name: 'skillforge-api'
    kubernetes_sd_configs:
      - role: pod
        namespaces:
          names:
            - skillforge
    relabel_configs:
      - source_labels: [__meta_kubernetes_pod_label_app]
        action: keep
        regex: skillforge-api
```

### Pod Annotations

Ensure pods have metrics annotations:

```yaml
metadata:
  annotations:
    prometheus.io/scrape: "true"
    prometheus.io/port: "4000"
    prometheus.io/path: "/metrics"
```

### ServiceMonitor (Prometheus Operator)

If using Prometheus Operator:

```yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: skillforge-api
  namespace: skillforge
spec:
  selector:
    matchLabels:
      app: skillforge-api
  endpoints:
    - port: http
      path: /metrics
      interval: 15s
```

## Health Checks

### Basic Health

```bash
curl http://localhost:4000/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

### Detailed Health (with dependencies)

```bash
curl http://localhost:4000/health/detailed
```

Response:
```json
{
  "status": "healthy",
  "checks": {
    "database": { "status": "healthy", "latency": 5 },
    "redis": { "status": "healthy", "latency": 2 },
    "search": { "status": "healthy", "latency": 10 }
  },
  "timestamp": "2024-01-15T10:30:00Z"
}
```

## Best Practices

### 1. Set Appropriate Retention

```yaml
# prometheus.yml
global:
  scrape_interval: 15s  # Adjust based on needs
```

### 2. Use Recording Rules

For expensive queries, create recording rules:

```yaml
groups:
  - name: skillforge-recordings
    rules:
      - record: skillforge:request_rate:5m
        expr: sum(rate(http_requests_total[5m]))
```

### 3. Dashboard Variables

Use Grafana variables for flexible dashboards:
- `$namespace` - Filter by Kubernetes namespace
- `$pod` - Filter by specific pod
- `$interval` - Dynamic time intervals

### 4. Alert Tuning

Adjust alert thresholds based on your SLOs:

```yaml
# Adjust based on your error budget
- alert: HighErrorRate
  expr: ... > 0.01  # 1% instead of 5%
  for: 10m          # Longer evaluation period
```

## Troubleshooting

### Metrics Not Showing

1. Check API is running: `curl http://localhost:4000/health`
2. Check metrics endpoint: `curl http://localhost:4000/metrics`
3. Check Prometheus targets: http://localhost:9090/targets

### High Cardinality

If metrics grow too large:

1. Reduce path cardinality in metrics plugin
2. Increase sampling period
3. Use recording rules for aggregation

### Grafana Dashboard Issues

1. Verify Prometheus datasource: Settings → Data Sources
2. Check dashboard UID matches
3. Verify queries in Explore mode
