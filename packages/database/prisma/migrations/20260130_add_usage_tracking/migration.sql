-- CreateTable
CREATE TABLE "UsageRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "organizationId" TEXT,
    "apiKeyId" TEXT,
    "skillId" TEXT NOT NULL,
    "endpoint" TEXT,
    "operation" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "computeMs" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "billingPeriod" TEXT,
    "unitCost" DECIMAL(10,6),
    "totalCost" DECIMAL(10,4),
    "billed" BOOLEAN NOT NULL DEFAULT false,
    "invoiceId" TEXT,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageTier" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minUnits" INTEGER NOT NULL,
    "maxUnits" INTEGER,
    "unitPrice" DECIMAL(10,6) NOT NULL,
    "flatFee" DECIMAL(10,2),
    "includedUnits" INTEGER NOT NULL DEFAULT 0,
    "hardCap" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsageTier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageQuota" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "organizationId" TEXT,
    "skillId" TEXT NOT NULL,
    "monthlyLimit" INTEGER NOT NULL,
    "currentUsage" INTEGER NOT NULL DEFAULT 0,
    "billingPeriod" TEXT NOT NULL,
    "alertAt" INTEGER,
    "alertSent" BOOLEAN NOT NULL DEFAULT false,
    "allowOverage" BOOLEAN NOT NULL DEFAULT false,
    "overageRate" DECIMAL(10,6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsageQuota_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UsageRecord_userId_timestamp_idx" ON "UsageRecord"("userId", "timestamp");

-- CreateIndex
CREATE INDEX "UsageRecord_organizationId_timestamp_idx" ON "UsageRecord"("organizationId", "timestamp");

-- CreateIndex
CREATE INDEX "UsageRecord_skillId_timestamp_idx" ON "UsageRecord"("skillId", "timestamp");

-- CreateIndex
CREATE INDEX "UsageRecord_billingPeriod_billed_idx" ON "UsageRecord"("billingPeriod", "billed");

-- CreateIndex
CREATE INDEX "UsageTier_skillId_isActive_idx" ON "UsageTier"("skillId", "isActive");

-- CreateIndex
CREATE INDEX "UsageQuota_billingPeriod_idx" ON "UsageQuota"("billingPeriod");

-- CreateIndex
CREATE UNIQUE INDEX "UsageQuota_userId_skillId_billingPeriod_key" ON "UsageQuota"("userId", "skillId", "billingPeriod");

-- CreateIndex
CREATE UNIQUE INDEX "UsageQuota_organizationId_skillId_billingPeriod_key" ON "UsageQuota"("organizationId", "skillId", "billingPeriod");

-- AddForeignKey
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageTier" ADD CONSTRAINT "UsageTier_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageQuota" ADD CONSTRAINT "UsageQuota_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Add deprecationMessage field to SkillVersion
ALTER TABLE "SkillVersion" ADD COLUMN IF NOT EXISTS "deprecationMessage" TEXT;
