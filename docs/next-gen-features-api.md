# SkillForge Next-Gen Features (v4.0) API Reference

This document covers the APIs for the 10 next-generation features introduced in SkillForge v4.0.

## Table of Contents

1. [Skill Orchestration Engine](#skill-orchestration-engine)
2. [Live Skill Debugging Console](#live-skill-debugging-console)
3. [Skill Marketplace Intelligence](#skill-marketplace-intelligence)
4. [Zero-Config Enterprise SSO Hub](#zero-config-enterprise-sso-hub)
5. [Skill Dependency Graph Visualizer](#skill-dependency-graph-visualizer)
6. [AI Skill Refactoring Assistant](#ai-skill-refactoring-assistant)
7. [Collaborative Skill IDE](#collaborative-skill-ide)
8. [Skill Certification Program](#skill-certification-program)
9. [Private Skill Marketplace Templates](#private-skill-marketplace-templates)
10. [Cross-Platform Skill Sync](#cross-platform-skill-sync)

---

## Skill Orchestration Engine

Chain multiple skills together into sophisticated workflows with conditional logic, parallel execution, and error handling.

### Base URL
```
/api/v1/orchestration
```

### Endpoints

#### Create Workflow
```http
POST /workflows
```

Create a new workflow with steps and configuration.

**Request Body:**
```json
{
  "name": "Data Processing Pipeline",
  "description": "Process and transform data through multiple skills",
  "steps": [
    {
      "id": "step-1",
      "name": "Fetch Data",
      "skillId": "skill-fetch-api",
      "config": { "url": "https://api.example.com/data" },
      "order": 0
    },
    {
      "id": "step-2",
      "name": "Transform",
      "skillId": "skill-transform",
      "dependsOn": ["step-1"],
      "order": 1
    }
  ],
  "errorHandling": {
    "strategy": "RETRY_THEN_FAIL",
    "maxRetries": 3
  }
}
```

**Response:** `201 Created`
```json
{
  "id": "wf-abc123",
  "name": "Data Processing Pipeline",
  "status": "DRAFT",
  "steps": [...],
  "createdAt": "2024-01-15T10:00:00Z"
}
```

#### Execute Workflow
```http
POST /workflows/{workflowId}/execute
```

Start a workflow execution with optional input parameters.

**Request Body:**
```json
{
  "input": {
    "dataSource": "production",
    "limit": 1000
  },
  "dryRun": false
}
```

#### Get Execution Status
```http
GET /executions/{executionId}
```

Retrieve the current status and results of a workflow execution.

#### Schedule Workflow
```http
POST /workflows/{workflowId}/schedules
```

Create a recurring schedule for workflow execution.

**Request Body:**
```json
{
  "cron": "0 9 * * *",
  "timezone": "America/New_York",
  "enabled": true,
  "input": { "mode": "daily" }
}
```

---

## Live Skill Debugging Console

Interactive debugging with breakpoints, variable inspection, and step-through execution.

### Base URL
```
/api/v1/debug
```

### Endpoints

#### Create Debug Session
```http
POST /sessions
```

Start a new debugging session for a skill.

**Request Body:**
```json
{
  "skillId": "skill-abc123",
  "version": "1.0.0",
  "input": { "test": "data" }
}
```

#### Set Breakpoint
```http
POST /sessions/{sessionId}/breakpoints
```

Add a breakpoint to the debugging session.

**Request Body:**
```json
{
  "file": "index.ts",
  "line": 42,
  "condition": "x > 10",
  "logMessage": "Value of x: {x}"
}
```

#### Step Operations
```http
POST /sessions/{sessionId}/step-over
POST /sessions/{sessionId}/step-into
POST /sessions/{sessionId}/step-out
POST /sessions/{sessionId}/continue
```

Control execution flow during debugging.

#### Evaluate Expression
```http
POST /sessions/{sessionId}/evaluate
```

Evaluate an expression in the current context.

**Request Body:**
```json
{
  "expression": "items.filter(x => x.active).length"
}
```

#### Get Variables
```http
GET /sessions/{sessionId}/variables
```

Retrieve all variables in the current scope.

---

## Skill Marketplace Intelligence

AI-powered analytics providing market insights, demand forecasting, and pricing optimization.

### Base URL
```
/api/v1/intelligence
```

### Endpoints

#### Get Market Insights
```http
GET /insights
```

Retrieve general marketplace insights and trends.

**Query Parameters:**
- `category` - Filter by skill category
- `period` - Time period (7d, 30d, 90d, 1y)

#### Analyze Market Gap
```http
POST /gaps/analyze
```

Identify underserved market segments.

**Request Body:**
```json
{
  "categories": ["ai", "automation", "analytics"],
  "minDemandScore": 70
}
```

#### Get Demand Forecast
```http
GET /forecast/{skillId}
```

Predict future demand for a specific skill.

#### Get Pricing Recommendations
```http
POST /pricing/recommend
```

Get AI-powered pricing suggestions.

**Request Body:**
```json
{
  "skillId": "skill-abc123",
  "targetMargin": 0.3,
  "competitorAnalysis": true
}
```

---

## Zero-Config Enterprise SSO Hub

Unified SSO management supporting SAML, OIDC, and LDAP with automatic configuration.

### Base URL
```
/api/v1/sso
```

### Endpoints

#### List Providers
```http
GET /providers
```

List available SSO provider types (SAML, OIDC, LDAP, etc.).

#### Create Connection
```http
POST /connections
```

Create a new SSO connection for an organization.

**Request Body (SAML):**
```json
{
  "organizationId": "org-123",
  "providerId": "saml",
  "name": "Corporate SSO",
  "config": {
    "entityId": "https://idp.company.com",
    "ssoUrl": "https://idp.company.com/sso",
    "certificate": "MIIC..."
  },
  "emailDomains": ["company.com"],
  "jitProvisioning": true,
  "defaultRole": "MEMBER"
}
```

#### Initiate Login
```http
POST /login
```

Start the SSO login flow.

**Request Body:**
```json
{
  "connectionId": "conn-abc123",
  "returnUrl": "https://app.skillforge.dev/dashboard"
}
```

#### Handle Callback
```http
POST /callback
```

Process the SSO callback from the identity provider.

---

## Skill Dependency Graph Visualizer

Interactive visualization of skill dependencies with conflict detection.

### Base URL
```
/api/v1/dependencies
```

### Endpoints

#### Analyze Dependencies
```http
POST /skills/{skillId}/analyze
```

Perform a full dependency analysis.

**Query Parameters:**
- `version` - Specific version to analyze
- `includeDevDependencies` - Include dev dependencies (default: false)
- `maxDepth` - Maximum depth to traverse (default: 10)

#### Get Dependency Graph
```http
GET /skills/{skillId}/graph
```

Retrieve the dependency graph data.

#### Detect Conflicts
```http
GET /skills/{skillId}/conflicts
```

Identify version conflicts in dependencies.

#### Detect Circular Dependencies
```http
GET /skills/{skillId}/cycles
```

Find circular dependency chains.

#### Impact Analysis
```http
POST /skills/{skillId}/impact
```

Analyze the impact of updating or removing a dependency.

**Request Body:**
```json
{
  "changeType": "UPDATE",
  "targetVersion": "2.0.0",
  "changedApis": ["deprecatedMethod"]
}
```

#### Security Scan
```http
POST /skills/{skillId}/security-scan
```

Scan dependencies for known vulnerabilities.

#### Get Visualization
```http
GET /skills/{skillId}/visualization
```

Get rendered graph data for visualization.

**Query Parameters:**
- `layout` - FORCE, HIERARCHICAL, RADIAL, TREE
- `highlightCycles` - Highlight circular dependencies
- `highlightCriticalPath` - Show critical path

---

## AI Skill Refactoring Assistant

AI-powered code analysis and automated refactoring suggestions.

### Base URL
```
/api/v1/refactoring
```

### Endpoints

#### Analyze Skill
```http
POST /analyze
```

Analyze a skill for refactoring opportunities.

**Request Body:**
```json
{
  "skillId": "skill-abc123",
  "version": "1.0.0",
  "refactoringTypes": [
    "EXTRACT_FUNCTION",
    "SIMPLIFY_CONDITIONAL",
    "REMOVE_DEAD_CODE"
  ],
  "minSeverity": "WARNING"
}
```

#### Get Suggestions
```http
GET /analyses/{analysisId}/suggestions
```

Retrieve refactoring suggestions from an analysis.

#### Preview Refactoring
```http
POST /suggestions/{suggestionId}/preview
```

Preview the changes before applying.

#### Apply Refactoring
```http
POST /suggestions/{suggestionId}/apply
```

Apply a refactoring suggestion.

**Request Body:**
```json
{
  "skillId": "skill-abc123",
  "dryRun": false
}
```

#### Apply Bulk Refactorings
```http
POST /apply-bulk
```

Apply multiple refactorings in order.

---

## Collaborative Skill IDE

Browser-based IDE with real-time collaboration, syntax highlighting, and AI assistance.

### Base URL
```
/api/v1/ide
```

### Endpoints

#### Create Project
```http
POST /projects
```

Create a new IDE project.

**Request Body:**
```json
{
  "skillId": "skill-abc123",
  "name": "My Skill Development",
  "settings": {
    "theme": "DARK",
    "fontSize": 14,
    "tabSize": 2,
    "formatOnSave": true
  }
}
```

#### Add Collaborator
```http
POST /projects/{projectId}/collaborators
```

Invite a collaborator to the project.

**Request Body:**
```json
{
  "userId": "user-xyz789",
  "role": "EDITOR"
}
```

#### Update Cursor
```http
POST /projects/{projectId}/cursor
```

Update cursor position for real-time collaboration.

#### Get Active Cursors
```http
GET /projects/{projectId}/cursors
```

Get all active collaborator cursors.

#### Save File
```http
POST /projects/{projectId}/files
```

Save file changes with optimistic locking.

**Request Body:**
```json
{
  "file": "src/index.ts",
  "content": "export const skill = { ... }",
  "version": 5
}
```

#### Create Comment
```http
POST /projects/{projectId}/comments
```

Add a code review comment.

**Request Body:**
```json
{
  "file": "src/index.ts",
  "line": 42,
  "content": "Consider using memoization here"
}
```

#### Get AI Assistance
```http
POST /projects/{projectId}/ai-assist
```

Request AI coding assistance.

**Request Body:**
```json
{
  "file": "src/utils.ts",
  "line": 25,
  "type": "COMPLETE",
  "prompt": "Add error handling"
}
```

---

## Skill Certification Program

Skill certification with learning paths, assessments, and badges.

### Base URL
```
/api/v1/certification
```

### Endpoints

#### List Tracks
```http
GET /tracks
```

List available certification tracks.

**Query Parameters:**
- `category` - Filter by category
- `level` - BEGINNER, INTERMEDIATE, ADVANCED, EXPERT

#### Get Track
```http
GET /tracks/{trackId}
```

Get certification track details including modules.

#### Enroll
```http
POST /enrollments
```

Enroll in a certification track.

**Request Body:**
```json
{
  "trackId": "track-fundamentals"
}
```

#### Complete Module
```http
POST /enrollments/{enrollmentId}/modules
```

Mark a module as completed.

**Request Body:**
```json
{
  "moduleId": "mod-intro-001"
}
```

#### Start Exam
```http
POST /enrollments/{enrollmentId}/exam
```

Begin the certification exam.

#### Submit Exam
```http
POST /exams/{examId}/submit
```

Submit the completed exam for grading.

#### Get Badges
```http
GET /users/{userId}/badges
```

List badges earned by a user.

#### Verify Certificate
```http
GET /verify/{certificateId}
```

Verify a certificate's authenticity (public endpoint).

---

## Private Skill Marketplace Templates

Pre-configured templates for deploying private marketplaces.

### Base URL
```
/api/v1/templates
```

### Endpoints

#### List Templates
```http
GET /templates
```

List available marketplace templates.

**Query Parameters:**
- `category` - STARTER, ENTERPRISE, ECOMMERCE, etc.
- `tier` - FREE, STARTER, PROFESSIONAL, ENTERPRISE

#### Get Template
```http
GET /templates/{templateId}
```

Get template details including skills and infrastructure.

#### Deploy Template
```http
POST /deployments
```

Deploy a template to create a private marketplace.

**Request Body:**
```json
{
  "templateId": "template-enterprise",
  "organizationId": "org-123",
  "name": "Acme Skill Store",
  "config": {
    "provider": "AWS",
    "region": "us-east-1",
    "environment": "PRODUCTION",
    "scaling": {
      "minInstances": 2,
      "maxInstances": 10
    },
    "customDomain": "skills.acme.com",
    "sslEnabled": true
  }
}
```

#### Get Deployment
```http
GET /deployments/{deploymentId}
```

Get deployment status and details.

#### Start/Stop Deployment
```http
POST /deployments/{deploymentId}/start
POST /deployments/{deploymentId}/stop
```

Control deployment lifecycle.

#### Get Deployment Logs
```http
GET /deployments/{deploymentId}/logs
```

Retrieve deployment logs.

#### Get Deployment Metrics
```http
GET /deployments/{deploymentId}/metrics
```

Get performance and usage metrics.

#### Scale Deployment
```http
POST /deployments/{deploymentId}/scale
```

Adjust scaling configuration.

---

## Cross-Platform Skill Sync

Synchronize skills with external registries (NPM, PyPI, etc.).

### Base URL
```
/api/v1/registry
```

### Endpoints

#### List Registries
```http
GET /registries
```

List available external registries.

#### Create Registry
```http
POST /registries
```

Register a new external registry (admin only).

**Request Body:**
```json
{
  "name": "Company NPM",
  "type": "NPM",
  "url": "https://npm.company.com",
  "authType": "TOKEN",
  "authConfig": {
    "token": "npm_xxxxx"
  },
  "syncConfig": {
    "autoSync": true,
    "syncInterval": 3600
  }
}
```

#### Create Connection
```http
POST /connections
```

Connect an organization to a registry.

**Request Body:**
```json
{
  "registryId": "reg-npm-public",
  "organizationId": "org-123",
  "publishEnabled": true,
  "autoUpdate": true,
  "versionPolicy": "STABLE"
}
```

#### Import Package
```http
POST /import
```

Import a package from an external registry.

**Request Body:**
```json
{
  "connectionId": "conn-001",
  "packageName": "lodash",
  "version": "4.17.21"
}
```

#### Publish Package
```http
POST /publish
```

Publish a skill to an external registry.

**Request Body:**
```json
{
  "connectionId": "conn-001",
  "skillId": "skill-abc123",
  "version": "1.0.0",
  "readme": "# My Skill\n...",
  "changelog": "## 1.0.0\n- Initial release"
}
```

#### Start Sync Job
```http
POST /sync
```

Start a synchronization job.

**Request Body:**
```json
{
  "connectionId": "conn-001",
  "mode": "INCREMENTAL"
}
```

#### Get Sync Statistics
```http
GET /connections/{connectionId}/stats
```

Get synchronization statistics.

---

## Authentication

All endpoints require authentication unless otherwise noted. Use one of:

- **Bearer Token**: `Authorization: Bearer <jwt_token>`
- **API Key**: `X-API-Key: <api_key>`

## Rate Limiting

- Default: 1000 requests per hour
- Enterprise: Custom limits available

## Error Responses

All errors follow this format:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input",
    "details": [
      { "field": "name", "message": "Name is required" }
    ]
  }
}
```

Common error codes:
- `400` - Bad Request
- `401` - Unauthorized
- `403` - Forbidden
- `404` - Not Found
- `409` - Conflict
- `429` - Rate Limited
- `500` - Internal Server Error

## Versioning

The API is versioned via URL path (e.g., `/api/v1/`). Breaking changes will result in a new version.
