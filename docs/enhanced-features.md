# Enhanced Features Documentation

This document covers the enhanced capabilities added to SkillForge's governance, time-travel, embedded marketplace, and adapter services.

## Table of Contents

1. [Compliance Reporting](#compliance-reporting)
2. [Version Diffing](#version-diffing)
3. [Marketplace Webhooks](#marketplace-webhooks)
4. [Platform Adapters](#platform-adapters)

---

## Compliance Reporting

The Governance Service now includes comprehensive compliance reporting capabilities for enterprise customers.

### Generate Compliance Report

Generate a detailed compliance report for an organization:

```typescript
import { GovernanceService } from '@skillforge/governance-service';

const governance = new GovernanceService();

const report = await governance.generateComplianceReport('org-id', {
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31'),
  includePolicyDetails: true,
  includeViolationDetails: true,
});

// Report structure:
{
  organizationId: 'org-id',
  generatedAt: Date,
  period: { startDate, endDate },
  totalPolicies: 5,
  activePolicies: 4,
  totalViolations: 23,
  resolvedViolations: 18,
  overallComplianceScore: 87.5,
  summary: {
    byPolicyType: { SECURITY: 12, LICENSE: 8, ... },
    bySeverity: { HIGH: 5, MEDIUM: 10, LOW: 8 },
    trend: 'IMPROVING'
  },
  policyBreakdown: [
    {
      policyId: 'policy-1',
      policyName: 'Security Policy',
      violationCount: 12,
      complianceRate: 85.2
    }
  ]
}
```

### Compliance Trend Analysis

Track compliance trends over time:

```typescript
const trend = await governance.getComplianceTrend('org-id', 30); // Last 30 days

// Returns daily data points:
{
  organizationId: 'org-id',
  periodDays: 30,
  dataPoints: [
    { date: '2024-01-01', violationCount: 5, complianceScore: 82.5 },
    { date: '2024-01-02', violationCount: 3, complianceScore: 85.0 },
    // ...
  ],
  overallTrend: 'IMPROVING', // IMPROVING | STABLE | DECLINING
  averageComplianceScore: 86.3
}
```

### Policy Effectiveness

Analyze how effective individual policies are:

```typescript
const effectiveness = await governance.getPolicyEffectiveness('policy-id');

{
  policyId: 'policy-id',
  policyName: 'Security Policy',
  policyType: 'SECURITY',
  createdAt: Date,
  totalViolationsCaught: 45,
  severityBreakdown: {
    HIGH: 10,
    MEDIUM: 25,
    LOW: 10
  },
  monthlyTrend: [
    { month: '2024-01', violations: 15 },
    { month: '2024-02', violations: 12 },
    // ...
  ],
  effectivenessScore: 78.5
}
```

### Export Compliance Data

Export compliance data for external reporting:

```typescript
// Export as JSON
const jsonExport = await governance.exportComplianceData('org-id', {
  format: 'json',
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31'),
});

// Export as CSV
const csvExport = await governance.exportComplianceData('org-id', {
  format: 'csv',
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31'),
});

// Returns:
{
  format: 'json' | 'csv',
  data: string, // Serialized data
  filename: 'compliance-report-org-id-2024.json',
  generatedAt: Date
}
```

---

## Version Diffing

The Time-Travel Service now includes powerful version comparison capabilities.

### Diff Two Versions

Compare changes between two skill versions:

```typescript
import { TimeTravelService } from '@skillforge/time-travel-service';

const timeTravel = new TimeTravelService();

const diff = await timeTravel.diffVersions('skill-id', 'v1.0.0', 'v2.0.0');

{
  skillId: 'skill-id',
  fromVersion: '1.0.0',
  toVersion: '2.0.0',
  
  // Tool changes
  toolChanges: {
    added: ['new_tool'],
    removed: ['deprecated_tool'],
    modified: [
      {
        name: 'existing_tool',
        changes: [
          { field: 'description', from: 'Old desc', to: 'New desc' },
          { field: 'parameters.limit.default', from: 10, to: 20 }
        ]
      }
    ]
  },
  
  // Dependency changes
  dependencyChanges: {
    added: { 'new-pkg': '^2.0.0' },
    removed: { 'old-pkg': '^1.0.0' },
    modified: {
      'updated-pkg': { from: '^1.0.0', to: '^2.0.0' }
    }
  },
  
  // Manifest field changes
  manifestChanges: [
    { field: 'description', from: 'Old', to: 'New' }
  ],
  
  // Summary statistics
  summary: {
    totalChanges: 15,
    breakingChanges: 2,
    toolsAdded: 1,
    toolsRemoved: 1,
    toolsModified: 3
  }
}
```

### Compare Snapshots

Compare two point-in-time snapshots:

```typescript
const comparison = await timeTravel.compareSnapshots('snapshot-1', 'snapshot-2');

{
  snapshot1Id: 'snapshot-1',
  snapshot2Id: 'snapshot-2',
  snapshot1Date: Date,
  snapshot2Date: Date,
  
  differences: {
    added: { /* new keys and values */ },
    removed: { /* deleted keys and values */ },
    modified: { /* changed keys with before/after */ }
  },
  
  summary: {
    totalDifferences: 8,
    addedCount: 3,
    removedCount: 2,
    modifiedCount: 3
  }
}
```

### Version Timeline

Get a chronological timeline of all version events:

```typescript
const timeline = await timeTravel.getVersionTimeline('skill-id');

{
  skillId: 'skill-id',
  events: [
    {
      type: 'VERSION_PUBLISHED',
      date: Date,
      version: '1.0.0',
      description: 'Initial release',
      metadata: { changelog: '...' }
    },
    {
      type: 'SNAPSHOT_CREATED',
      date: Date,
      snapshotId: 'snap-1',
      snapshotType: 'AUTO',
      description: 'Automatic backup'
    },
    {
      type: 'MIGRATION_COMPLETED',
      date: Date,
      fromVersion: '1.0.0',
      toVersion: '2.0.0',
      status: 'COMPLETED'
    },
    // ...
  ]
}
```

---

## Marketplace Webhooks

The Embedded Marketplace now supports webhooks for real-time event notifications.

### Register a Webhook

```typescript
import { EmbeddedMarketplaceService } from '@skillforge/embedded-service';

const embedded = new EmbeddedMarketplaceService();

const webhook = await embedded.registerWebhook('marketplace-id', {
  name: 'Install Notifications',
  url: 'https://your-server.com/webhooks/skillforge',
  events: ['skill.installed', 'skill.purchased', 'skill.uninstalled'],
  secret: 'your-signing-secret', // Optional, auto-generated if not provided
});

// Returns:
{
  id: 'webhook-id',
  name: 'Install Notifications',
  url: 'https://your-server.com/webhooks/skillforge',
  events: ['skill.installed', 'skill.purchased', 'skill.uninstalled'],
  secretHash: '***', // Hashed secret for reference
  isActive: true,
  createdAt: Date
}
```

### Supported Events

| Event | Description |
|-------|-------------|
| `skill.installed` | A skill was installed |
| `skill.uninstalled` | A skill was uninstalled |
| `skill.purchased` | A skill was purchased |
| `skill.viewed` | A skill detail page was viewed |
| `search.performed` | A search was performed |
| `marketplace.visited` | The marketplace was visited |

### Webhook Payload

```json
{
  "id": "delivery-id",
  "event": "skill.installed",
  "timestamp": "2024-01-15T10:30:00Z",
  "marketplace": {
    "id": "marketplace-id",
    "name": "Acme Marketplace"
  },
  "data": {
    "skillId": "skill-id",
    "skillName": "@acme/my-skill",
    "userId": "user-id",
    "version": "1.2.0"
  }
}
```

### Webhook Signature

Webhooks are signed using HMAC-SHA256. Verify signatures in your handler:

```typescript
// Header: X-SkillForge-Signature: t=1234567890,v1=abc123...

function verifySignature(payload: string, signature: string, secret: string) {
  const [timestamp, hash] = signature.split(',').map(p => p.split('=')[1]);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}
```

### Manage Webhooks

```typescript
// List webhooks
const webhooks = await embedded.listWebhooks('marketplace-id');

// Update webhook
await embedded.updateWebhook('webhook-id', {
  name: 'Updated Name',
  events: ['skill.installed'], // Change events
  isActive: false, // Disable
});

// Delete webhook
await embedded.deleteWebhook('webhook-id');

// View delivery history
const deliveries = await embedded.getWebhookDeliveries('webhook-id', {
  limit: 50,
  status: 'failed', // Filter by status
});

// Retry failed delivery
await embedded.retryWebhook('delivery-id');
```

### White-Label Theming

Customize marketplace appearance:

```typescript
await embedded.updateBranding('marketplace-id', {
  primaryColor: '#FF5733',
  secondaryColor: '#333333',
  logoUrl: 'https://example.com/logo.png',
  customCss: `
    .skill-card { border-radius: 12px; }
    .header { background: linear-gradient(...); }
  `,
});

// Preview theme
const preview = await embedded.getThemePreview('marketplace-id');
// Returns CSS variables and preview HTML
```

---

## Platform Adapters

The Adapters Service now includes pre-built adapters for popular platforms.

### Built-in Platform Adapters

#### Slack Adapter

```typescript
import { AdaptersService } from '@skillforge/adapters-service';

const adapters = new AdaptersService();

const slackAdapter = await adapters.generateSlackAdapter('skill-id');

// Returns:
{
  platform: 'slack',
  code: '...', // Full Slack bot code using @slack/bolt
  instructions: `
    1. Create a Slack app at api.slack.com/apps
    2. Enable Socket Mode
    3. Add bot scopes: chat:write, commands
    4. Install to workspace
    5. Set environment variables:
       - SLACK_BOT_TOKEN
       - SLACK_APP_TOKEN
       - SLACK_SIGNING_SECRET
  `,
  dependencies: ['@slack/bolt'],
  envVars: ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'SLACK_SIGNING_SECRET']
}
```

#### Microsoft Teams Adapter

```typescript
const teamsAdapter = await adapters.generateTeamsAdapter('skill-id');

{
  platform: 'teams',
  code: '...', // Full Teams bot code using botbuilder
  instructions: `
    1. Register bot in Azure Portal
    2. Create Teams app in Developer Portal
    3. Configure messaging endpoint
    4. Set environment variables:
       - MICROSOFT_APP_ID
       - MICROSOFT_APP_PASSWORD
  `,
  dependencies: ['botbuilder', 'botbuilder-adapter-slack'],
  envVars: ['MICROSOFT_APP_ID', 'MICROSOFT_APP_PASSWORD']
}
```

#### Discord Adapter

```typescript
const discordAdapter = await adapters.generateDiscordAdapter('skill-id');

{
  platform: 'discord',
  code: '...', // Full Discord bot code using discord.js
  instructions: `
    1. Create application at discord.com/developers
    2. Create bot user
    3. Generate OAuth2 URL with bot scope
    4. Set environment variables:
       - DISCORD_TOKEN
       - DISCORD_CLIENT_ID
  `,
  dependencies: ['discord.js'],
  envVars: ['DISCORD_TOKEN', 'DISCORD_CLIENT_ID']
}
```

### Custom Adapter SDK

Create adapters for any platform:

```typescript
const sdkTemplate = await adapters.generateCustomAdapterSDK('skill-id', {
  platform: 'my-platform',
  language: 'typescript',
});

// Generated SDK includes:
// - SkillForgeAdapter abstract base class
// - Type definitions for tools
// - Helper methods for tool invocation
// - Example implementation
```

### Adapter Management

```typescript
// Create custom adapter
const custom = await adapters.createPlatformAdapter({
  name: 'Telegram Adapter',
  platform: 'telegram',
  description: 'Telegram bot integration',
  version: '1.0.0',
  adapterCode: '...', // Your adapter code
  configSchema: {
    botToken: { type: 'string', required: true }
  },
  authType: 'API_KEY',
});

// List all adapters (built-in + custom)
const allAdapters = await adapters.listPlatformAdapters();

// Filter by platform
const slackAdapters = await adapters.listPlatformAdapters({
  platform: 'slack'
});

// Get specific adapter
const adapter = await adapters.getPlatformAdapter('telegram');
```

### Validate Adapter Code

```typescript
const validation = await adapters.validateAdapter(adapterCode);

{
  valid: true,
  errors: [], // Any critical errors
  warnings: [
    'Consider adding error handling for network failures',
    'Missing cleanup method implementation'
  ],
  suggestions: [
    'Add rate limiting for API calls',
    'Implement retry logic'
  ]
}
```

### Adapter Template Structure

All adapters follow this interface:

```typescript
abstract class SkillForgeAdapter {
  // Initialize the adapter (connect to platform)
  abstract initialize(config: AdapterConfig): Promise<void>;
  
  // Handle incoming requests from the platform
  abstract handleRequest(request: PlatformRequest): Promise<PlatformResponse>;
  
  // Cleanup resources
  abstract cleanup(): Promise<void>;
  
  // Helper: Invoke a skill tool
  protected async invokeTool(name: string, params: object): Promise<any>;
  
  // Helper: List available tools
  protected listTools(): ToolDefinition[];
}
```

---

## Migration Notes

### In-Memory Stores

Some features currently use in-memory stores pending database migrations:

- **Marketplace Webhooks**: Uses `webhookStore` Map
- **Custom Platform Adapters**: Uses `customAdapterStore` Map

To persist this data, run the Prisma migration after updating the schema.

### Database Models Needed

```prisma
model MarketplaceWebhook {
  id              String   @id @default(cuid())
  marketplaceId   String
  name            String
  url             String
  events          String[]
  secretHash      String
  isActive        Boolean  @default(true)
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  
  deliveries      MarketplaceWebhookDelivery[]
  
  @@index([marketplaceId])
}

model CustomPlatformAdapter {
  id              String   @id @default(cuid())
  name            String
  platform        String
  description     String?
  version         String
  adapterCode     String
  configSchema    Json?
  authType        String
  isPublic        Boolean  @default(false)
  authorId        String?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  
  @@index([platform])
  @@index([authorId])
}
```
