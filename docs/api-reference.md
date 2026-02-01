# API Reference

Complete REST API documentation for SkillForge.

## Base URL

```
https://api.skillforge.dev/api/v1
```

For local development:
```
http://localhost:3001/api/v1
```

## Authentication

### Bearer Token (JWT)

```http
Authorization: Bearer <jwt_token>
```

### API Key

```http
X-API-Key: sf_live_<key>
```

## Skills API

### List Skills

```http
GET /skills
```

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| `category` | string | Filter by category (e.g., INTEGRATIONS, DEVOPS) |
| `sort` | string | Sort by: downloads, rating, newest, name |
| `limit` | number | Results per page (default: 20, max: 100) |
| `offset` | number | Pagination offset |
| `isFree` | boolean | Filter by free/paid |

**Response:**
```json
{
  "skills": [
    {
      "id": "skill-123",
      "name": "@skillforge/github",
      "description": "GitHub integration for Copilot agents",
      "version": "1.0.0",
      "author": {
        "username": "skillforge",
        "displayName": "SkillForge"
      },
      "category": "INTEGRATIONS",
      "downloads": 12453,
      "rating": 4.9,
      "isFree": true,
      "isVerified": true
    }
  ],
  "total": 1234,
  "hasMore": true
}
```

### Get Skill Details

```http
GET /skills/:name
```

**Response:**
```json
{
  "id": "skill-123",
  "name": "@skillforge/github",
  "description": "GitHub integration",
  "longDescription": "Full description...",
  "version": "1.0.0",
  "author": { ... },
  "tools": [
    {
      "name": "github_get_repo",
      "description": "Get repository info",
      "parameters": { ... }
    }
  ],
  "versions": [
    { "version": "1.0.0", "publishedAt": "2026-01-15" }
  ],
  "changelog": "## 1.0.0\n- Initial release"
}
```

### Create Skill

```http
POST /skills
```

**Request Body:**
```json
{
  "name": "@yourname/my-skill",
  "description": "My awesome skill",
  "category": "INTEGRATIONS",
  "license": "MIT",
  "visibility": "PUBLIC"
}
```

### Publish Skill Version

```http
POST /skills/:name/publish
```

**Request Body (multipart/form-data):**
- `package` - Tarball of skill package
- `version` - Semantic version (e.g., "1.0.0")
- `changelog` - Version changelog

### Download Skill

```http
GET /skills/:name/:version/download
```

Returns the skill package tarball.

---

## Search API

### Search Skills

```http
GET /search
```

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| `q` | string | Search query |
| `category` | string | Filter by category |
| `priceType` | string | "free" or "paid" |
| `sort` | string | "relevance", "downloads", "rating" |
| `limit` | number | Results per page |

**Response:**
```json
{
  "results": [ ... ],
  "total": 156,
  "facets": {
    "categories": [
      { "name": "INTEGRATIONS", "count": 45 }
    ]
  }
}
```

### Get Trending Skills

```http
GET /search/trending
```

### Get Recommendations

```http
GET /search/recommendations
```

Requires authentication. Returns personalized skill recommendations.

---

## Auth API

### Register

```http
POST /auth/register
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword",
  "username": "myusername",
  "displayName": "My Name"
}
```

### Login

```http
POST /auth/login
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword"
}
```

**Response:**
```json
{
  "token": "eyJhbGc...",
  "user": {
    "id": "user-123",
    "email": "user@example.com",
    "username": "myusername"
  }
}
```

### GitHub OAuth

```http
GET /auth/github
```

Redirects to GitHub for OAuth authentication.

### API Keys

```http
GET /auth/api-keys
POST /auth/api-keys
DELETE /auth/api-keys/:id
```

---

## Analytics API

### Get Skill Analytics

```http
GET /analytics/skills/:skillId
```

**Query Parameters:**
- `period` - "7d", "30d", "90d", "1y"

**Response:**
```json
{
  "downloads": {
    "total": 5234,
    "byDay": [
      { "date": "2026-01-30", "count": 45 }
    ]
  },
  "ratings": {
    "average": 4.7,
    "distribution": { "5": 80, "4": 15, "3": 3, "2": 1, "1": 1 }
  },
  "revenue": {
    "total": 1547.50,
    "byDay": [ ... ]
  }
}
```

### Get Dashboard Stats

```http
GET /analytics/dashboard
```

---

## Playground API

### Create Session

```http
POST /playground/sessions
```

**Request Body:**
```json
{
  "skillId": "skill-123",
  "skillVersion": "1.0.0",
  "ttlMinutes": 60
}
```

### Execute Tool

```http
POST /playground/sessions/:sessionToken/execute
```

**Request Body:**
```json
{
  "toolName": "github_get_repo",
  "parameters": {
    "owner": "skillforge",
    "repo": "skillforge"
  },
  "useMock": false
}
```

### Set Mock Data

```http
POST /playground/sessions/:sessionToken/mocks
```

**Request Body:**
```json
{
  "mocks": [
    {
      "toolName": "github_get_repo",
      "response": { "name": "mock-repo" },
      "delay": 100
    }
  ]
}
```

---

## Governance API

### Create Policy

```http
POST /governance/organizations/:orgId/policies
```

**Request Body:**
```json
{
  "name": "Security Policy",
  "policyType": "SECURITY",
  "rules": [
    { "type": "security", "condition": "eq", "value": "PASSED" }
  ],
  "enforcementLevel": "BLOCK"
}
```

### Check Compliance

```http
GET /governance/organizations/:orgId/skills/:skillId/compliance
```

---

## Visual Builder API

### Save Visual Skill

```http
POST /visual-builder/skills
```

### Generate Code

```http
POST /visual-builder/skills/:id/generate
```

**Query Parameters:**
- `format` - "typescript" or "javascript"
- `includeTests` - boolean

---

## Error Responses

All errors follow this format:

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Skill not found",
    "details": { ... }
  }
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `UNAUTHORIZED` | 401 | Missing or invalid authentication |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 400 | Invalid request data |
| `RATE_LIMITED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Server error |

---

## Rate Limits

| Endpoint | Rate Limit |
|----------|------------|
| Search | 100/minute |
| Download | 50/minute |
| Publish | 10/hour |
| Other | 200/minute |

Rate limit headers:
```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1706697600
```

---

## Webhooks

Configure webhooks at `/dashboard/settings/webhooks`.

### Events

| Event | Description |
|-------|-------------|
| `skill.published` | New version published |
| `skill.downloaded` | Skill downloaded |
| `review.created` | New review posted |
| `payment.received` | Payment received |

### Payload

```json
{
  "event": "skill.published",
  "timestamp": "2026-01-31T10:00:00Z",
  "data": {
    "skillId": "skill-123",
    "version": "1.0.0"
  }
}
```

### Verification

Verify webhook signatures:
```javascript
const crypto = require('crypto');
const signature = crypto
  .createHmac('sha256', webhookSecret)
  .update(payload)
  .digest('hex');
// Compare with X-SkillForge-Signature header
```
