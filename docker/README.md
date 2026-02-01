# SkillForge Docker Setup

This directory contains Docker configurations for running SkillForge in development and production environments.

## Quick Start

### Development (Recommended)

Start just the infrastructure services (database, cache, search, storage):

```bash
./docker/dev.sh infra
```

Then run the applications locally:

```bash
# In separate terminals
npm run dev --workspace=apps/api
npm run dev --workspace=apps/web
```

### Full Docker Development

Start everything in Docker (slower, but isolated):

```bash
./docker/dev.sh dev
```

### Commands

| Command | Description |
|---------|-------------|
| `./docker/dev.sh infra` | Start infrastructure only (Postgres, Redis, Meilisearch, MinIO) |
| `./docker/dev.sh dev` | Start full development environment |
| `./docker/dev.sh stop` | Stop all services |
| `./docker/dev.sh logs` | Show logs from all services |
| `./docker/dev.sh logs api-dev` | Show logs from specific service |
| `./docker/dev.sh migrate` | Run database migrations |
| `./docker/dev.sh seed` | Seed the database |
| `./docker/dev.sh reset` | Reset database (destructive!) |

## Services

### Infrastructure

| Service | Port | Description |
|---------|------|-------------|
| PostgreSQL | 5432 | Primary database |
| Redis | 6379 | Caching and sessions |
| Meilisearch | 7700 | Full-text search |
| MinIO | 9000, 9001 | S3-compatible storage |
| ClickHouse | 8123 | Analytics (optional) |

### Applications (Docker Development Mode)

| Service | Port | Description |
|---------|------|-------------|
| Web | 3000 | Next.js frontend |
| API | 4000 | Fastify REST API |

## Configuration

Copy the environment file and configure as needed:

```bash
cp .env.example .env
```

Key variables to configure:

- `DATABASE_URL` - PostgreSQL connection string
- `MEILISEARCH_API_KEY` - Search service key
- `JWT_SECRET` - Authentication secret (change in production!)
- `GITHUB_CLIENT_ID/SECRET` - For GitHub OAuth
- `STRIPE_*` - For payment processing

## Service Credentials (Development Only)

| Service | Username | Password |
|---------|----------|----------|
| PostgreSQL | skillforge | skillforge_dev |
| MinIO | skillforge | skillforge_dev |
| Meilisearch | - | skillforge_dev_key |
| ClickHouse | skillforge | skillforge_dev |

**⚠️ Never use these credentials in production!**

## Production Deployment

For production, use the base `docker-compose.yml` with your own configurations:

```bash
docker compose -f docker/docker-compose.yml up -d
```

Build and deploy application containers:

```bash
# Build API image
docker build -f docker/Dockerfile.api -t skillforge-api .

# Build Web image
docker build -f docker/Dockerfile.web -t skillforge-web .
```

## Architecture

```
                                    ┌─────────────┐
                                    │   Browser   │
                                    └──────┬──────┘
                                           │
                                    ┌──────▼──────┐
                                    │   Web App   │
                                    │  (Next.js)  │
                                    │  :3000      │
                                    └──────┬──────┘
                                           │
                                    ┌──────▼──────┐
                                    │     API     │
                                    │  (Fastify)  │
                                    │  :4000      │
                                    └──────┬──────┘
                                           │
           ┌───────────────────────────────┼───────────────────────────────┐
           │                               │                               │
    ┌──────▼──────┐                 ┌──────▼──────┐                ┌──────▼──────┐
    │  PostgreSQL │                 │ Meilisearch │                │    MinIO    │
    │   :5432     │                 │   :7700     │                │  :9000/9001 │
    └─────────────┘                 └─────────────┘                └─────────────┘
           │                               
    ┌──────▼──────┐                 ┌─────────────┐
    │    Redis    │                 │ ClickHouse  │
    │   :6379     │                 │   :8123     │
    └─────────────┘                 └─────────────┘
```

## Troubleshooting

### Services won't start

Check Docker logs:
```bash
./docker/dev.sh logs
```

### Database connection issues

Ensure PostgreSQL is healthy:
```bash
docker ps | grep postgres
```

### Reset everything

```bash
./docker/dev.sh stop
docker volume prune -f
./docker/dev.sh infra
./docker/dev.sh migrate
./docker/dev.sh seed
```
