# SkillForge

> The Marketplace for GitHub Copilot Agent Skills

SkillForge is a marketplace and development platform for GitHub Copilot Agent Skills—modular, reusable capabilities that extend what AI agents can do. Think "npm for agent capabilities" or "App Store for Copilot."

## Features

- **🔍 Discover** - Browse and search 1000+ skills across categories
- **📦 Install** - One command to add capabilities to your agent
- **🚀 Publish** - Share your skills with the community
- **💰 Monetize** - Earn revenue from paid skills (70% creator share)
- **🔒 Secure** - All skills are security scanned and verified
- **🏢 Enterprise** - Private skills, SSO, compliance features
- **🤖 AI Generation** - Generate skills from natural language descriptions
- **🔄 Real-time Collaboration** - Edit skills together with WebSocket support
- **🛡️ Sandbox Execution** - Run skills safely in isolated environments
- **📊 Analytics** - Track skill usage, downloads, and revenue

## Quick Start

### Install the CLI

```bash
npm install -g skillforge
```

### Search for Skills

```bash
skillforge search github
```

### Install a Skill

```bash
skillforge install @skillforge/github
```

### Use in Your Agent

```typescript
import { createCopilotSession } from '@github/copilot-sdk';
import { githubSkill } from '@skillforge/github';

const session = await createCopilotSession({
  skills: [
    githubSkill({
      token: process.env.GITHUB_TOKEN,
    }),
  ],
});
```

## Project Structure

```
skillforge/
├── apps/
│   ├── api/          # Fastify REST API
│   ├── cli/          # CLI tool
│   └── web/          # Next.js marketplace frontend
├── packages/
│   ├── database/     # Prisma database layer
│   ├── sdk/          # Skill development SDK
│   ├── shared/       # Shared utilities
│   └── tsconfig/     # TypeScript configs
├── services/
│   ├── ai-generation/ # AI-powered skill generation
│   ├── analytics/     # Usage and revenue analytics
│   ├── auth/          # Authentication service
│   ├── collaboration/ # Real-time collaboration
│   ├── governance/    # Policy and compliance
│   ├── playground/    # Sandbox execution
│   ├── publisher/     # Skill publishing workflow
│   ├── registry/      # Skill registry
│   ├── search/        # Meilisearch integration
│   ├── security/      # Security scanning
│   ├── storage/       # S3 storage
│   └── trust-score/   # Trust score calculation
├── skills/
│   └── github/       # Example GitHub skill
└── docs/             # Documentation
```

## Development

### Prerequisites

- Node.js >= 20.0.0
- npm >= 10.0.0
- PostgreSQL (for database)
- Meilisearch (for search)
- MinIO/S3 (for storage)

### Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/skillforge/skillforge.git
   cd skillforge
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Generate Prisma client**
   ```bash
   npm run db:generate
   ```

5. **Run database migrations**
   ```bash
   npm run db:migrate
   ```

6. **Seed the database** (optional)
   ```bash
   npm run db:seed
   ```

### Running Locally

```bash
# Start all services in development mode
npm run dev

# Or run individual services
cd apps/api && npm run dev
cd apps/web && npm run dev
```

### Building

```bash
npm run build
```

### Testing

```bash
# Run all unit tests
npm run test

# Run integration tests
npm run test:integration
```

### Type Checking

```bash
npm run typecheck
```

## Creating a Skill

### 1. Initialize a new skill

```bash
skillforge init my-skill
cd my-skill
```

### 2. Define your skill manifest (`skillforge.yaml`)

```yaml
name: "@yourname/my-skill"
version: "1.0.0"
description: "A skill that does amazing things"

author:
  name: "Your Name"
  email: "you@example.com"

license: MIT

copilot:
  sdkVersion: ">=1.0.0"

capabilities:
  - my-skill:read
  - my-skill:write

tools:
  - name: my_tool
    description: "Does something useful"
    parameters:
      type: object
      properties:
        input:
          type: string
          description: "Input parameter"
      required:
        - input

keywords:
  - utility
  - automation
```

### 3. Implement your skill

```typescript
// src/index.ts
import { defineSkill, defineTool } from '@skillforge/sdk';

export interface MySkillConfig {
  apiKey: string;
}

export const mySkill = defineSkill<MySkillConfig>({
  name: '@yourname/my-skill',
  version: '1.0.0',
  
  tools: [
    defineTool({
      name: 'my_tool',
      description: 'Does something useful',
      parameters: {
        type: 'object',
        properties: {
          input: { type: 'string', description: 'Input parameter' },
        },
        required: ['input'],
      },
      execute: async (params, context) => {
        const { input } = params as { input: string };
        const { config } = context;
        
        // Your implementation here
        return { result: `Processed: ${input}` };
      },
    }),
  ],
});
```

### 4. Build and publish

```bash
npm run build
skillforge publish
```

## API Reference

### Skills API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/skills` | GET | List all public skills |
| `/api/v1/skills/:name` | GET | Get skill details |
| `/api/v1/skills` | POST | Create a new skill |
| `/api/v1/skills/:name/publish` | POST | Publish a new version |
| `/api/v1/skills/:name/:version/download` | GET | Download a skill package |

### Search API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/search` | GET | Search for skills |
| `/api/v1/search/trending` | GET | Get trending skills |
| `/api/v1/search/recommendations` | GET | Get personalized recommendations |

### Auth API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/auth/login` | POST | Log in with email/password |
| `/api/v1/auth/register` | POST | Register a new account |
| `/api/v1/auth/github` | GET | GitHub OAuth flow |
| `/api/v1/auth/api-keys` | GET/POST/DELETE | Manage API keys |

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | - |
| `JWT_SECRET` | Secret for JWT signing | - |
| `MEILISEARCH_URL` | Meilisearch URL | `http://localhost:7700` |
| `MEILISEARCH_API_KEY` | Meilisearch API key | - |
| `S3_ENDPOINT` | S3-compatible endpoint | - |
| `S3_BUCKET` | S3 bucket name | `skillforge-packages` |
| `S3_ACCESS_KEY` | S3 access key | - |
| `S3_SECRET_KEY` | S3 secret key | - |
| `GITHUB_CLIENT_ID` | GitHub OAuth client ID | - |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth client secret | - |
| `OPENAI_API_KEY` | OpenAI API key (for AI generation) | - |
| `ANTHROPIC_API_KEY` | Anthropic API key (for AI generation) | - |

## Documentation

- [API Reference](docs/api-reference.md) - Complete REST API documentation
- [Deployment Guide](docs/deployment.md) - Production deployment instructions
- [AI Providers](docs/ai-providers.md) - Configure AI providers for skill generation
- [Sandbox Runtime](docs/sandbox-runtime.md) - Secure skill execution environments
- [Visual Builder](docs/visual-builder.md) - No-code skill creation
- [Collaboration](docs/collaboration.md) - Real-time collaborative editing
- [MCP Protocol](docs/mcp-protocol.md) - Model Context Protocol integration
- [Admin UI](docs/admin-ui.md) - Trust score and certification management
- [Monitoring](docs/monitoring.md) - Observability and alerting

## Contributing

We welcome contributions! Please see our [Contributing Guide](CONTRIBUTING.md) for details.

## License

MIT © 2026 SkillForge

## Links

- [Documentation](https://docs.skillforge.dev)
- [Marketplace](https://skillforge.dev)
- [CLI Reference](https://docs.skillforge.dev/cli)
- [SDK Reference](https://docs.skillforge.dev/sdk)
