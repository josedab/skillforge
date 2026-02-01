# Deployment Guide

This guide covers deploying SkillForge to production environments.

## Prerequisites

- Node.js >= 20.0.0
- PostgreSQL 15+
- Redis 7+
- Meilisearch 1.6+
- S3-compatible storage (AWS S3, MinIO, etc.)
- Docker (recommended)
- Kubernetes (for production)

## Quick Start with Docker

### Using Docker Compose

```bash
# Clone the repository
git clone https://github.com/skillforge/skillforge.git
cd skillforge

# Copy environment file
cp .env.example .env
# Edit .env with your configuration

# Start all services
docker compose -f docker/docker-compose.yml up -d

# Run database migrations
docker compose exec api npm run db:migrate

# Seed initial data (optional)
docker compose exec api npm run db:seed
```

### Docker Compose Services

The `docker-compose.yml` includes:

| Service | Port | Description |
|---------|------|-------------|
| api | 3001 | REST API server |
| web | 3000 | Next.js frontend |
| postgres | 5432 | PostgreSQL database |
| redis | 6379 | Redis cache |
| meilisearch | 7700 | Search engine |
| minio | 9000 | S3-compatible storage |

## Kubernetes Deployment

### Prerequisites

- Kubernetes cluster (1.28+)
- kubectl configured
- Helm 3.x

### Deploy with Helm

```bash
cd k8s

# Add required Helm repos
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update

# Install dependencies
helm install postgres bitnami/postgresql -f values/postgres.yaml
helm install redis bitnami/redis -f values/redis.yaml

# Create secrets
kubectl create secret generic skillforge-secrets \
  --from-literal=database-url='postgresql://...' \
  --from-literal=jwt-secret='your-jwt-secret' \
  --from-literal=s3-access-key='...' \
  --from-literal=s3-secret-key='...'

# Deploy SkillForge
kubectl apply -f manifests/
```

### Kubernetes Resources

```
k8s/
├── manifests/
│   ├── api-deployment.yaml
│   ├── api-service.yaml
│   ├── web-deployment.yaml
│   ├── web-service.yaml
│   ├── ingress.yaml
│   ├── configmap.yaml
│   └── hpa.yaml
└── values/
    ├── postgres.yaml
    └── redis.yaml
```

### Horizontal Pod Autoscaler

The API service auto-scales based on CPU usage:

```yaml
# k8s/manifests/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: skillforge-api
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: skillforge-api
  minReplicas: 3
  maxReplicas: 20
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

## Environment Configuration

### Required Variables

```env
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/skillforge

# Authentication
JWT_SECRET=your-very-long-secret-key
JWT_EXPIRES_IN=7d

# Search
MEILISEARCH_URL=http://meilisearch:7700
MEILISEARCH_API_KEY=your-meilisearch-key

# Storage
S3_ENDPOINT=https://s3.amazonaws.com
S3_BUCKET=skillforge-packages
S3_ACCESS_KEY=AKIA...
S3_SECRET_KEY=...
S3_REGION=us-east-1

# Redis
REDIS_URL=redis://localhost:6379

# OAuth (optional)
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...

# AI Providers (optional)
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...

# Payments (optional)
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

### Production Recommendations

```env
# Enable production mode
NODE_ENV=production

# Logging
LOG_LEVEL=info
LOG_FORMAT=json

# Security
CORS_ORIGIN=https://skillforge.dev
RATE_LIMIT_MAX=100

# Performance
MAX_POOL_SIZE=20
QUERY_TIMEOUT_MS=30000
```

## Database Setup

### Run Migrations

```bash
# Generate Prisma client
npm run db:generate

# Run migrations
npm run db:migrate

# (Production) Deploy migrations
npm run db:deploy
```

### Backup Strategy

```bash
# Daily backup
pg_dump -Fc skillforge > backup_$(date +%Y%m%d).dump

# Restore
pg_restore -d skillforge backup_20260131.dump
```

## Search Index Setup

### Initialize Meilisearch

```bash
# Create skills index
curl -X POST 'http://meilisearch:7700/indexes' \
  -H 'Authorization: Bearer $MEILISEARCH_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"uid": "skills", "primaryKey": "id"}'

# Configure searchable attributes
curl -X PATCH 'http://meilisearch:7700/indexes/skills/settings' \
  -H 'Authorization: Bearer $MEILISEARCH_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{
    "searchableAttributes": ["name", "description", "keywords", "author.displayName"],
    "filterableAttributes": ["category", "isFree", "isVerified"],
    "sortableAttributes": ["downloads", "rating", "createdAt"]
  }'
```

## Monitoring

### Health Checks

```bash
# API health
curl http://localhost:3001/health

# Readiness
curl http://localhost:3001/ready
```

### Prometheus Metrics

Metrics are exposed at `/metrics`:

```
# HELP skillforge_api_requests_total Total API requests
# TYPE skillforge_api_requests_total counter
skillforge_api_requests_total{method="GET",status="200"} 12345

# HELP skillforge_skill_downloads_total Total skill downloads
# TYPE skillforge_skill_downloads_total counter
skillforge_skill_downloads_total 67890
```

### Grafana Dashboard

Import the dashboard from `monitoring/grafana/dashboards/skillforge.json`.

## SSL/TLS Configuration

### Using cert-manager (Kubernetes)

```yaml
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: skillforge-tls
spec:
  secretName: skillforge-tls-secret
  issuerRef:
    name: letsencrypt-prod
    kind: ClusterIssuer
  dnsNames:
    - skillforge.dev
    - api.skillforge.dev
```

### Manual Certificate

```nginx
server {
    listen 443 ssl http2;
    server_name skillforge.dev;
    
    ssl_certificate /etc/ssl/skillforge.dev.crt;
    ssl_certificate_key /etc/ssl/skillforge.dev.key;
    
    location / {
        proxy_pass http://localhost:3000;
    }
    
    location /api {
        proxy_pass http://localhost:3001;
    }
}
```

## Scaling Considerations

### Database

- Use read replicas for search queries
- Connection pooling with PgBouncer
- Partition large tables (downloads, analytics)

### Caching

- Redis for session storage
- Cache skill metadata (TTL: 5 minutes)
- CDN for static assets and packages

### Storage

- Use S3 Transfer Acceleration
- Multi-region replication for packages
- Lifecycle policies for old versions

## Disaster Recovery

### Backup Checklist

- [ ] Daily PostgreSQL backups (retain 30 days)
- [ ] S3 versioning enabled
- [ ] Meilisearch index snapshots
- [ ] Secrets backup in secure vault

### Recovery Procedure

1. Provision new infrastructure
2. Restore PostgreSQL from backup
3. Restore S3 bucket
4. Rebuild Meilisearch index
5. Deploy application
6. Verify health checks
7. Update DNS

## Troubleshooting

### Common Issues

**Database connection errors:**
```bash
# Check connection
psql $DATABASE_URL -c "SELECT 1"

# Check pool status
psql $DATABASE_URL -c "SELECT * FROM pg_stat_activity"
```

**Search not returning results:**
```bash
# Check index status
curl http://meilisearch:7700/indexes/skills/stats

# Reindex if needed
npm run search:reindex
```

**High memory usage:**
```bash
# Check Node.js heap
node --expose-gc -e "console.log(process.memoryUsage())"

# Increase heap size
NODE_OPTIONS="--max-old-space-size=4096" npm start
```

## Security Checklist

- [ ] All secrets in environment variables or vault
- [ ] Database connections use SSL
- [ ] API rate limiting enabled
- [ ] CORS configured properly
- [ ] Security headers set (Helmet.js)
- [ ] Input validation on all endpoints
- [ ] SQL injection prevention (Prisma)
- [ ] XSS prevention (Next.js)
- [ ] CSRF protection enabled
- [ ] Regular dependency updates
