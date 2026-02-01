# Admin UI

SkillForge includes an admin dashboard for managing trust scores, certifications, and skill governance.

## Accessing the Admin UI

The admin UI is available at `/admin` for users with admin privileges.

```
https://your-skillforge-instance.com/admin
```

## Trust Score Management

### Dashboard Overview

The main admin dashboard (`/admin/trust-scores`) provides:

- **Statistics Cards**: Total scores, pending reviews, certified skills, average score
- **Trust Score Table**: Paginated list of all skill trust scores
- **Quick Actions**: View details, certify, flag for review

### Statistics

| Metric | Description |
|--------|-------------|
| Total Scores | Number of skills with trust scores |
| Pending Review | Skills awaiting certification |
| Certified | Skills with official certification |
| Average Score | Mean trust score across all skills |

### Filtering & Sorting

```typescript
// Available filters
{
  search: string,           // Skill name search
  certificationLevel: 'ALL' | 'NONE' | 'BASIC' | 'STANDARD' | 'PREMIUM',
  status: 'ALL' | 'PENDING' | 'CERTIFIED' | 'FLAGGED',
}
```

### Trust Score Table

| Column | Description |
|--------|-------------|
| Skill | Skill name with link to details |
| Creator | Username of skill creator |
| Overall Score | Combined trust score (0-100) |
| Certification | Current certification level |
| Status | Pending/Certified/Flagged |
| Actions | View, Certify, Flag buttons |

## Trust Score Detail View

Navigate to `/admin/trust-scores/[id]` to view detailed information about a specific skill's trust score.

### Score Breakdown

| Score Type | Weight | Description |
|------------|--------|-------------|
| Security | 40% | Code security analysis results |
| Quality | 30% | Code quality and best practices |
| Reliability | 20% | Runtime performance and stability |
| Documentation | 10% | Completeness of documentation |

### Score History

Track how scores change over time:

```typescript
{
  date: '2024-01-15',
  overallScore: 85,
  securityScore: 90,
  qualityScore: 80,
  reliabilityScore: 85,
  reason: 'Security scan completed'
}
```

### Security Findings

View detailed security scan results:

```typescript
{
  severity: 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO',
  finding: 'Potential SQL injection',
  location: 'src/tools/database.ts:45',
  recommendation: 'Use parameterized queries'
}
```

### Certification Actions

| Action | Description |
|--------|-------------|
| Certify | Grant official certification |
| Flag for Review | Mark for manual review |
| Revoke | Remove existing certification |

## Certification Levels

### None
- No certification
- Basic marketplace listing
- No verification badge

### Basic
- Automated checks passed
- Minimum score: 50
- Basic verification badge

### Standard
- Manual review completed
- Minimum score: 70
- Security audit passed
- Standard verification badge

### Premium
- Comprehensive manual review
- Minimum score: 85
- Security audit + penetration testing
- Premium verification badge
- Featured placement

## Workflow

### Certification Process

1. **Automated Scan**: Security and quality scans run automatically
2. **Score Calculation**: Trust score computed from scan results
3. **Review Queue**: Skills meeting threshold enter review queue
4. **Manual Review**: Admin reviews findings and code
5. **Certification**: Admin grants appropriate certification level

### Review Checklist

When certifying a skill, verify:

- [ ] Security scan shows no critical findings
- [ ] Code follows best practices
- [ ] Documentation is complete
- [ ] Tests have adequate coverage
- [ ] No malicious patterns detected
- [ ] API integrations are secure
- [ ] Error handling is appropriate

## API Integration

### Get Trust Scores

```typescript
GET /api/admin/trust-scores
Query: { page, limit, certification, status, search }

Response:
{
  scores: TrustScore[],
  pagination: { page, limit, total, pages }
}
```

### Get Trust Score Detail

```typescript
GET /api/admin/trust-scores/:id

Response:
{
  score: TrustScore,
  skill: Skill,
  history: ScoreHistory[],
  findings: SecurityFinding[]
}
```

### Update Certification

```typescript
POST /api/admin/trust-scores/:id/certify
Body: {
  level: 'BASIC' | 'STANDARD' | 'PREMIUM',
  notes?: string
}

Response:
{
  success: true,
  score: TrustScore
}
```

### Flag for Review

```typescript
POST /api/admin/trust-scores/:id/flag
Body: {
  reason: string,
  priority: 'LOW' | 'MEDIUM' | 'HIGH'
}

Response:
{
  success: true,
  score: TrustScore
}
```

## Components

### TrustScoreCard

Displays a compact summary of trust score:

```tsx
<TrustScoreCard
  score={{
    overallScore: 85,
    certificationLevel: 'STANDARD',
    securityScore: 90,
    qualityScore: 80,
  }}
/>
```

### ScoreBreakdown

Shows detailed score breakdown:

```tsx
<ScoreBreakdown
  security={90}
  quality={80}
  reliability={85}
  documentation={75}
/>
```

### CertificationBadge

Displays certification level badge:

```tsx
<CertificationBadge level="STANDARD" />
```

### SecurityFindingsList

Lists security findings:

```tsx
<SecurityFindingsList
  findings={[
    { severity: 'MEDIUM', finding: '...', location: '...' }
  ]}
/>
```

## Permissions

| Role | View Scores | Certify | Revoke |
|------|-------------|---------|--------|
| Admin | ✓ | ✓ | ✓ |
| Reviewer | ✓ | ✓ | ✗ |
| User | ✗ | ✗ | ✗ |

## Best Practices

1. **Review security findings** before certifying
2. **Document certification decisions** with notes
3. **Monitor score trends** for certified skills
4. **Re-review** when major updates are published
5. **Use consistent criteria** across reviews

## Troubleshooting

### Score Not Updating
- Check that scans have completed
- Verify database connectivity
- Review scan logs for errors

### Certification Failed
- Ensure all required criteria are met
- Check for blocking security findings
- Verify admin permissions

### UI Not Loading
- Clear browser cache
- Check API connectivity
- Verify authentication status
