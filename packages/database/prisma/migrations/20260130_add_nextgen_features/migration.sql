-- Migration: add_nextgen_features
-- Description: Adds 17 new models for next-generation marketplace features
-- Features: Composition Engine, Playground, AI Generation, Trust Scores, 
--           Collaboration, Analytics, Governance, Adapters, Time-Travel, Embedded Marketplace

-- =============================================================================
-- COMPOSITION ENGINE TABLES
-- =============================================================================

-- ComposedSkill: DAG-based skill chains
CREATE TABLE "ComposedSkill" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "definition" JSONB NOT NULL,
    "isValid" BOOLEAN NOT NULL DEFAULT false,
    "validationErrors" JSONB,
    "authorId" TEXT NOT NULL,
    "organizationId" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComposedSkill_pkey" PRIMARY KEY ("id")
);

-- CompositionNode: Individual nodes in a composition
CREATE TABLE "CompositionNode" (
    "id" TEXT NOT NULL,
    "composedSkillId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "nodeType" TEXT NOT NULL,
    "skillId" TEXT,
    "skillVersion" TEXT,
    "toolName" TEXT,
    "config" JSONB NOT NULL DEFAULT '{}',
    "positionX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "positionY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "inputMappings" JSONB NOT NULL DEFAULT '[]',
    "outputMappings" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompositionNode_pkey" PRIMARY KEY ("id")
);

-- CompositionExecution: Execution logs for compositions
CREATE TABLE "CompositionExecution" (
    "id" TEXT NOT NULL,
    "composedSkillId" TEXT NOT NULL,
    "userId" TEXT,
    "status" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "nodeExecutions" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "durationMs" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "CompositionExecution_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- PLAYGROUND TABLES
-- =============================================================================

-- PlaygroundSession: Sandbox testing sessions
CREATE TABLE "PlaygroundSession" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT,
    "skillId" TEXT,
    "skillVersion" TEXT,
    "config" JSONB NOT NULL DEFAULT '{}',
    "mockData" JSONB NOT NULL DEFAULT '{}',
    "cpuLimitMs" INTEGER NOT NULL DEFAULT 5000,
    "memoryLimitMb" INTEGER NOT NULL DEFAULT 128,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaygroundSession_pkey" PRIMARY KEY ("id")
);

-- PlaygroundExecution: Individual tool executions in playground
CREATE TABLE "PlaygroundExecution" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "toolName" TEXT NOT NULL,
    "parameters" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "errorMessage" TEXT,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaygroundExecution_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- AI GENERATION TABLES
-- =============================================================================

-- SkillGenerationRequest: AI-powered skill generation requests
CREATE TABLE "SkillGenerationRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "complexity" TEXT NOT NULL DEFAULT 'STANDARD',
    "context" JSONB,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "generatedManifest" JSONB,
    "generatedCode" JSONB,
    "refinements" JSONB NOT NULL DEFAULT '[]',
    "publishedSkillId" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "SkillGenerationRequest_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- TRUST SCORE TABLES
-- =============================================================================

-- SkillTrustScore: Trust and certification for skills
CREATE TABLE "SkillTrustScore" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "overallScore" INTEGER NOT NULL DEFAULT 0,
    "securityScore" INTEGER NOT NULL DEFAULT 0,
    "qualityScore" INTEGER NOT NULL DEFAULT 0,
    "popularityScore" INTEGER NOT NULL DEFAULT 0,
    "maintenanceScore" INTEGER NOT NULL DEFAULT 0,
    "authorScore" INTEGER NOT NULL DEFAULT 0,
    "certificationLevel" TEXT NOT NULL DEFAULT 'NONE',
    "certifiedAt" TIMESTAMP(3),
    "certifiedBy" TEXT,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "lastScanAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkillTrustScore_pkey" PRIMARY KEY ("id")
);

-- AuthorTrustScore: Trust scores for skill authors
CREATE TABLE "AuthorTrustScore" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "overallScore" INTEGER NOT NULL DEFAULT 0,
    "skillQuality" INTEGER NOT NULL DEFAULT 0,
    "responseRate" INTEGER NOT NULL DEFAULT 0,
    "communityStanding" INTEGER NOT NULL DEFAULT 0,
    "badges" JSONB NOT NULL DEFAULT '[]',
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthorTrustScore_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- COLLABORATION TABLES
-- =============================================================================

-- CollaborationSession: Real-time collaboration sessions
CREATE TABLE "CollaborationSession" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "maxParticipants" INTEGER NOT NULL DEFAULT 10,
    "currentState" JSONB NOT NULL DEFAULT '{}',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "CollaborationSession_pkey" PRIMARY KEY ("id")
);

-- CollaborationParticipant: Participants in collaboration sessions
CREATE TABLE "CollaborationParticipant" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cursorPosition" JSONB,
    "cursorColor" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canEdit" BOOLEAN NOT NULL DEFAULT true,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollaborationParticipant_pkey" PRIMARY KEY ("id")
);

-- CollaborationChange: Change history for collaboration
CREATE TABLE "CollaborationChange" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "changeType" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollaborationChange_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- ANALYTICS TABLES
-- =============================================================================

-- SkillAnalytics: Aggregated analytics for skills
CREATE TABLE "SkillAnalytics" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "totalViews" INTEGER NOT NULL DEFAULT 0,
    "uniqueViews" INTEGER NOT NULL DEFAULT 0,
    "totalInstalls" INTEGER NOT NULL DEFAULT 0,
    "totalUninstalls" INTEGER NOT NULL DEFAULT 0,
    "totalInvocations" INTEGER NOT NULL DEFAULT 0,
    "avgResponseTimeMs" DOUBLE PRECISION,
    "errorRate" DOUBLE PRECISION,
    "userSatisfaction" DOUBLE PRECISION,
    "geoDistribution" JSONB NOT NULL DEFAULT '{}',
    "referralSources" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillAnalytics_pkey" PRIMARY KEY ("id")
);

-- SkillEventLog: Detailed event logs for analytics
CREATE TABLE "SkillEventLog" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "userId" TEXT,
    "sessionId" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillEventLog_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- GOVERNANCE TABLES
-- =============================================================================

-- GovernancePolicy: Enterprise governance policies
CREATE TABLE "GovernancePolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "policyType" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GovernancePolicy_pkey" PRIMARY KEY ("id")
);

-- SkillApprovalRequest: Approval workflow for skills
CREATE TABLE "SkillApprovalRequest" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "skillVersionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewerId" TEXT,
    "policyViolations" JSONB NOT NULL DEFAULT '[]',
    "reviewNotes" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "SkillApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- PolicyViolation: Violations detected by governance policies
CREATE TABLE "PolicyViolation" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "skillVersionId" TEXT,
    "violationType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PolicyViolation_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- FRAMEWORK ADAPTER TABLES
-- =============================================================================

-- FrameworkAdapter: Generated adapters for different frameworks
CREATE TABLE "FrameworkAdapter" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "skillVersionId" TEXT NOT NULL,
    "framework" TEXT NOT NULL,
    "adapterCode" TEXT NOT NULL,
    "dependencies" JSONB NOT NULL DEFAULT '[]',
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FrameworkAdapter_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- TIME-TRAVEL TABLES
-- =============================================================================

-- SkillSnapshot: Point-in-time snapshots for rollback
CREATE TABLE "SkillSnapshot" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "snapshotType" TEXT NOT NULL,
    "manifest" JSONB NOT NULL,
    "codeBundle" TEXT,
    "dependencies" JSONB NOT NULL DEFAULT '{}',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "description" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillSnapshot_pkey" PRIMARY KEY ("id")
);

-- VersionMigration: Migration paths between versions
CREATE TABLE "VersionMigration" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "fromVersionId" TEXT NOT NULL,
    "toVersionId" TEXT NOT NULL,
    "migrationGuide" TEXT,
    "breakingChanges" JSONB NOT NULL DEFAULT '[]',
    "deprecations" JSONB NOT NULL DEFAULT '[]',
    "automatedSteps" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VersionMigration_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- EMBEDDED MARKETPLACE TABLES
-- =============================================================================

-- EmbeddedMarketplace: White-label marketplace instances
CREATE TABLE "EmbeddedMarketplace" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "branding" JSONB NOT NULL,
    "curation" JSONB NOT NULL DEFAULT '{}',
    "allowedCategories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "blockedSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "customDomain" TEXT,
    "apiKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmbeddedMarketplace_pkey" PRIMARY KEY ("id")
);

-- EmbeddedMarketplaceEvent: Analytics for embedded marketplaces
CREATE TABLE "EmbeddedMarketplaceEvent" (
    "id" TEXT NOT NULL,
    "marketplaceId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "skillId" TEXT,
    "userId" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmbeddedMarketplaceEvent_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- INDEXES
-- =============================================================================

-- ComposedSkill indexes
CREATE UNIQUE INDEX "ComposedSkill_slug_key" ON "ComposedSkill"("slug");
CREATE INDEX "ComposedSkill_authorId_idx" ON "ComposedSkill"("authorId");
CREATE INDEX "ComposedSkill_organizationId_idx" ON "ComposedSkill"("organizationId");
CREATE INDEX "ComposedSkill_isPublic_idx" ON "ComposedSkill"("isPublic");

-- CompositionNode indexes
CREATE INDEX "CompositionNode_composedSkillId_idx" ON "CompositionNode"("composedSkillId");
CREATE INDEX "CompositionNode_skillId_idx" ON "CompositionNode"("skillId");
CREATE UNIQUE INDEX "CompositionNode_composedSkillId_nodeId_key" ON "CompositionNode"("composedSkillId", "nodeId");

-- CompositionExecution indexes
CREATE INDEX "CompositionExecution_composedSkillId_idx" ON "CompositionExecution"("composedSkillId");
CREATE INDEX "CompositionExecution_userId_idx" ON "CompositionExecution"("userId");
CREATE INDEX "CompositionExecution_status_idx" ON "CompositionExecution"("status");

-- PlaygroundSession indexes
CREATE UNIQUE INDEX "PlaygroundSession_sessionToken_key" ON "PlaygroundSession"("sessionToken");
CREATE INDEX "PlaygroundSession_userId_idx" ON "PlaygroundSession"("userId");
CREATE INDEX "PlaygroundSession_skillId_idx" ON "PlaygroundSession"("skillId");
CREATE INDEX "PlaygroundSession_expiresAt_idx" ON "PlaygroundSession"("expiresAt");

-- PlaygroundExecution indexes
CREATE INDEX "PlaygroundExecution_sessionId_idx" ON "PlaygroundExecution"("sessionId");

-- SkillGenerationRequest indexes
CREATE INDEX "SkillGenerationRequest_userId_idx" ON "SkillGenerationRequest"("userId");
CREATE INDEX "SkillGenerationRequest_status_idx" ON "SkillGenerationRequest"("status");
CREATE INDEX "SkillGenerationRequest_publishedSkillId_idx" ON "SkillGenerationRequest"("publishedSkillId");

-- SkillTrustScore indexes
CREATE UNIQUE INDEX "SkillTrustScore_skillId_key" ON "SkillTrustScore"("skillId");
CREATE INDEX "SkillTrustScore_certificationLevel_idx" ON "SkillTrustScore"("certificationLevel");
CREATE INDEX "SkillTrustScore_overallScore_idx" ON "SkillTrustScore"("overallScore");

-- AuthorTrustScore indexes
CREATE UNIQUE INDEX "AuthorTrustScore_userId_key" ON "AuthorTrustScore"("userId");
CREATE INDEX "AuthorTrustScore_verificationStatus_idx" ON "AuthorTrustScore"("verificationStatus");

-- CollaborationSession indexes
CREATE INDEX "CollaborationSession_skillId_idx" ON "CollaborationSession"("skillId");
CREATE INDEX "CollaborationSession_ownerId_idx" ON "CollaborationSession"("ownerId");
CREATE INDEX "CollaborationSession_status_idx" ON "CollaborationSession"("status");

-- CollaborationParticipant indexes
CREATE INDEX "CollaborationParticipant_sessionId_idx" ON "CollaborationParticipant"("sessionId");
CREATE INDEX "CollaborationParticipant_userId_idx" ON "CollaborationParticipant"("userId");
CREATE UNIQUE INDEX "CollaborationParticipant_sessionId_userId_key" ON "CollaborationParticipant"("sessionId", "userId");

-- CollaborationChange indexes
CREATE INDEX "CollaborationChange_sessionId_idx" ON "CollaborationChange"("sessionId");
CREATE INDEX "CollaborationChange_userId_idx" ON "CollaborationChange"("userId");
CREATE INDEX "CollaborationChange_createdAt_idx" ON "CollaborationChange"("createdAt");

-- SkillAnalytics indexes
CREATE INDEX "SkillAnalytics_skillId_idx" ON "SkillAnalytics"("skillId");
CREATE INDEX "SkillAnalytics_period_idx" ON "SkillAnalytics"("period");
CREATE INDEX "SkillAnalytics_periodStart_idx" ON "SkillAnalytics"("periodStart");
CREATE UNIQUE INDEX "SkillAnalytics_skillId_period_periodStart_key" ON "SkillAnalytics"("skillId", "period", "periodStart");

-- SkillEventLog indexes
CREATE INDEX "SkillEventLog_skillId_idx" ON "SkillEventLog"("skillId");
CREATE INDEX "SkillEventLog_eventType_idx" ON "SkillEventLog"("eventType");
CREATE INDEX "SkillEventLog_timestamp_idx" ON "SkillEventLog"("timestamp");
CREATE INDEX "SkillEventLog_userId_idx" ON "SkillEventLog"("userId");

-- GovernancePolicy indexes
CREATE INDEX "GovernancePolicy_organizationId_idx" ON "GovernancePolicy"("organizationId");
CREATE INDEX "GovernancePolicy_policyType_idx" ON "GovernancePolicy"("policyType");
CREATE INDEX "GovernancePolicy_isActive_idx" ON "GovernancePolicy"("isActive");

-- SkillApprovalRequest indexes
CREATE INDEX "SkillApprovalRequest_skillId_idx" ON "SkillApprovalRequest"("skillId");
CREATE INDEX "SkillApprovalRequest_organizationId_idx" ON "SkillApprovalRequest"("organizationId");
CREATE INDEX "SkillApprovalRequest_status_idx" ON "SkillApprovalRequest"("status");
CREATE INDEX "SkillApprovalRequest_requesterId_idx" ON "SkillApprovalRequest"("requesterId");

-- PolicyViolation indexes
CREATE INDEX "PolicyViolation_policyId_idx" ON "PolicyViolation"("policyId");
CREATE INDEX "PolicyViolation_skillId_idx" ON "PolicyViolation"("skillId");
CREATE INDEX "PolicyViolation_status_idx" ON "PolicyViolation"("status");
CREATE INDEX "PolicyViolation_severity_idx" ON "PolicyViolation"("severity");

-- FrameworkAdapter indexes
CREATE INDEX "FrameworkAdapter_skillId_idx" ON "FrameworkAdapter"("skillId");
CREATE INDEX "FrameworkAdapter_framework_idx" ON "FrameworkAdapter"("framework");
CREATE UNIQUE INDEX "FrameworkAdapter_skillId_skillVersionId_framework_key" ON "FrameworkAdapter"("skillId", "skillVersionId", "framework");

-- SkillSnapshot indexes
CREATE INDEX "SkillSnapshot_skillId_idx" ON "SkillSnapshot"("skillId");
CREATE INDEX "SkillSnapshot_versionId_idx" ON "SkillSnapshot"("versionId");
CREATE INDEX "SkillSnapshot_snapshotType_idx" ON "SkillSnapshot"("snapshotType");
CREATE INDEX "SkillSnapshot_createdAt_idx" ON "SkillSnapshot"("createdAt");

-- VersionMigration indexes
CREATE INDEX "VersionMigration_skillId_idx" ON "VersionMigration"("skillId");
CREATE UNIQUE INDEX "VersionMigration_fromVersionId_toVersionId_key" ON "VersionMigration"("fromVersionId", "toVersionId");

-- EmbeddedMarketplace indexes
CREATE UNIQUE INDEX "EmbeddedMarketplace_slug_key" ON "EmbeddedMarketplace"("slug");
CREATE UNIQUE INDEX "EmbeddedMarketplace_apiKey_key" ON "EmbeddedMarketplace"("apiKey");
CREATE INDEX "EmbeddedMarketplace_organizationId_idx" ON "EmbeddedMarketplace"("organizationId");

-- EmbeddedMarketplaceEvent indexes
CREATE INDEX "EmbeddedMarketplaceEvent_marketplaceId_idx" ON "EmbeddedMarketplaceEvent"("marketplaceId");
CREATE INDEX "EmbeddedMarketplaceEvent_eventType_idx" ON "EmbeddedMarketplaceEvent"("eventType");
CREATE INDEX "EmbeddedMarketplaceEvent_timestamp_idx" ON "EmbeddedMarketplaceEvent"("timestamp");

-- =============================================================================
-- FOREIGN KEYS
-- =============================================================================

-- ComposedSkill foreign keys
ALTER TABLE "ComposedSkill" ADD CONSTRAINT "ComposedSkill_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ComposedSkill" ADD CONSTRAINT "ComposedSkill_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CompositionNode foreign keys
ALTER TABLE "CompositionNode" ADD CONSTRAINT "CompositionNode_composedSkillId_fkey" FOREIGN KEY ("composedSkillId") REFERENCES "ComposedSkill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompositionNode" ADD CONSTRAINT "CompositionNode_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CompositionExecution foreign keys
ALTER TABLE "CompositionExecution" ADD CONSTRAINT "CompositionExecution_composedSkillId_fkey" FOREIGN KEY ("composedSkillId") REFERENCES "ComposedSkill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompositionExecution" ADD CONSTRAINT "CompositionExecution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- PlaygroundSession foreign keys
ALTER TABLE "PlaygroundSession" ADD CONSTRAINT "PlaygroundSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PlaygroundSession" ADD CONSTRAINT "PlaygroundSession_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- PlaygroundExecution foreign keys
ALTER TABLE "PlaygroundExecution" ADD CONSTRAINT "PlaygroundExecution_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PlaygroundSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SkillGenerationRequest foreign keys
ALTER TABLE "SkillGenerationRequest" ADD CONSTRAINT "SkillGenerationRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SkillGenerationRequest" ADD CONSTRAINT "SkillGenerationRequest_publishedSkillId_fkey" FOREIGN KEY ("publishedSkillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- SkillTrustScore foreign keys
ALTER TABLE "SkillTrustScore" ADD CONSTRAINT "SkillTrustScore_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkillTrustScore" ADD CONSTRAINT "SkillTrustScore_certifiedBy_fkey" FOREIGN KEY ("certifiedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AuthorTrustScore foreign keys
ALTER TABLE "AuthorTrustScore" ADD CONSTRAINT "AuthorTrustScore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CollaborationSession foreign keys
ALTER TABLE "CollaborationSession" ADD CONSTRAINT "CollaborationSession_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollaborationSession" ADD CONSTRAINT "CollaborationSession_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CollaborationParticipant foreign keys
ALTER TABLE "CollaborationParticipant" ADD CONSTRAINT "CollaborationParticipant_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CollaborationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollaborationParticipant" ADD CONSTRAINT "CollaborationParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CollaborationChange foreign keys
ALTER TABLE "CollaborationChange" ADD CONSTRAINT "CollaborationChange_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CollaborationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollaborationChange" ADD CONSTRAINT "CollaborationChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SkillAnalytics foreign keys
ALTER TABLE "SkillAnalytics" ADD CONSTRAINT "SkillAnalytics_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SkillEventLog foreign keys
ALTER TABLE "SkillEventLog" ADD CONSTRAINT "SkillEventLog_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- GovernancePolicy foreign keys
ALTER TABLE "GovernancePolicy" ADD CONSTRAINT "GovernancePolicy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GovernancePolicy" ADD CONSTRAINT "GovernancePolicy_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SkillApprovalRequest foreign keys
ALTER TABLE "SkillApprovalRequest" ADD CONSTRAINT "SkillApprovalRequest_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkillApprovalRequest" ADD CONSTRAINT "SkillApprovalRequest_skillVersionId_fkey" FOREIGN KEY ("skillVersionId") REFERENCES "SkillVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkillApprovalRequest" ADD CONSTRAINT "SkillApprovalRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkillApprovalRequest" ADD CONSTRAINT "SkillApprovalRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SkillApprovalRequest" ADD CONSTRAINT "SkillApprovalRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- PolicyViolation foreign keys
ALTER TABLE "PolicyViolation" ADD CONSTRAINT "PolicyViolation_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "GovernancePolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PolicyViolation" ADD CONSTRAINT "PolicyViolation_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PolicyViolation" ADD CONSTRAINT "PolicyViolation_skillVersionId_fkey" FOREIGN KEY ("skillVersionId") REFERENCES "SkillVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PolicyViolation" ADD CONSTRAINT "PolicyViolation_resolvedBy_fkey" FOREIGN KEY ("resolvedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- FrameworkAdapter foreign keys
ALTER TABLE "FrameworkAdapter" ADD CONSTRAINT "FrameworkAdapter_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FrameworkAdapter" ADD CONSTRAINT "FrameworkAdapter_skillVersionId_fkey" FOREIGN KEY ("skillVersionId") REFERENCES "SkillVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SkillSnapshot foreign keys
ALTER TABLE "SkillSnapshot" ADD CONSTRAINT "SkillSnapshot_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkillSnapshot" ADD CONSTRAINT "SkillSnapshot_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "SkillVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SkillSnapshot" ADD CONSTRAINT "SkillSnapshot_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- VersionMigration foreign keys
ALTER TABLE "VersionMigration" ADD CONSTRAINT "VersionMigration_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VersionMigration" ADD CONSTRAINT "VersionMigration_fromVersionId_fkey" FOREIGN KEY ("fromVersionId") REFERENCES "SkillVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VersionMigration" ADD CONSTRAINT "VersionMigration_toVersionId_fkey" FOREIGN KEY ("toVersionId") REFERENCES "SkillVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- EmbeddedMarketplace foreign keys
ALTER TABLE "EmbeddedMarketplace" ADD CONSTRAINT "EmbeddedMarketplace_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- EmbeddedMarketplaceEvent foreign keys
ALTER TABLE "EmbeddedMarketplaceEvent" ADD CONSTRAINT "EmbeddedMarketplaceEvent_marketplaceId_fkey" FOREIGN KEY ("marketplaceId") REFERENCES "EmbeddedMarketplace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
