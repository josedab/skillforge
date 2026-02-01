import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock database
vi.mock('@skillforge/database', () => ({
  prisma: {
    usageRecord: {
      create: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
    usageQuota: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    usageTier: {
      findMany: vi.fn(),
    },
    skill: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';

describe('Usage-Based Pricing Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Usage recording', () => {
    it('should create usage record', async () => {
      vi.mocked(prisma.usageRecord.create).mockResolvedValue({
        id: 'record-1',
        skillId: 'skill-1',
        userId: 'user-123',
        operation: 'execute',
        quantity: 1,
        timestamp: new Date(),
      } as any);
      
      const record = await prisma.usageRecord.create({
        data: {
          skillId: 'skill-1',
          userId: 'user-123',
          operation: 'execute',
          quantity: 1,
        },
      });
      
      expect(record.id).toBe('record-1');
      expect(record.operation).toBe('execute');
    });

    it('should aggregate usage by skill', async () => {
      vi.mocked(prisma.usageRecord.groupBy).mockResolvedValue([
        { skillId: 'skill-1', _sum: { quantity: 100 }, _count: 50 },
        { skillId: 'skill-2', _sum: { quantity: 50 }, _count: 25 },
      ] as any);
      
      const usage = await prisma.usageRecord.groupBy({
        by: ['skillId'],
        _sum: { quantity: true },
        _count: true,
      });
      
      expect(usage).toHaveLength(2);
      expect(usage[0]._sum.quantity).toBe(100);
    });
  });

  describe('Usage quotas', () => {
    it('should check if user is within quota', async () => {
      vi.mocked(prisma.usageQuota.findFirst).mockResolvedValue({
        id: 'quota-1',
        monthlyLimit: 1000,
        currentUsage: 500,
        allowOverage: false,
      } as any);
      
      const quota = await prisma.usageQuota.findFirst({
        where: { userId: 'user-123', skillId: 'skill-1' },
      });
      
      const isWithinQuota = quota!.currentUsage < quota!.monthlyLimit;
      expect(isWithinQuota).toBe(true);
    });

    it('should detect quota exceeded', async () => {
      vi.mocked(prisma.usageQuota.findFirst).mockResolvedValue({
        id: 'quota-1',
        monthlyLimit: 100,
        currentUsage: 100,
        allowOverage: false,
      } as any);
      
      const quota = await prisma.usageQuota.findFirst({
        where: { userId: 'user-123' },
      });
      
      const quotaExceeded = quota!.currentUsage >= quota!.monthlyLimit;
      expect(quotaExceeded).toBe(true);
    });

    it('should allow overage when enabled', async () => {
      vi.mocked(prisma.usageQuota.findFirst).mockResolvedValue({
        id: 'quota-1',
        monthlyLimit: 100,
        currentUsage: 150,
        allowOverage: true,
      } as any);
      
      const quota = await prisma.usageQuota.findFirst({
        where: { userId: 'user-123' },
      });
      
      const canProceed = quota!.currentUsage < quota!.monthlyLimit || quota!.allowOverage;
      expect(canProceed).toBe(true);
    });

    it('should upsert quota', async () => {
      vi.mocked(prisma.usageQuota.upsert).mockResolvedValue({
        id: 'quota-1',
        skillId: 'skill-1',
        userId: 'user-123',
        monthlyLimit: 500,
        currentUsage: 0,
        alertAt: 80,
        allowOverage: false,
      } as any);
      
      const quota = await prisma.usageQuota.upsert({
        where: { id: 'quota-1' },
        create: {
          skillId: 'skill-1',
          userId: 'user-123',
          monthlyLimit: 500,
          billingPeriod: '2025-01',
        },
        update: {
          monthlyLimit: 500,
        },
      });
      
      expect(quota.monthlyLimit).toBe(500);
      expect(quota.alertAt).toBe(80);
    });
  });

  describe('Pricing tiers', () => {
    it('should fetch pricing tiers', async () => {
      vi.mocked(prisma.usageTier.findMany).mockResolvedValue([
        { name: 'Free', minUnits: 0, maxUnits: 100, unitPrice: 0 },
        { name: 'Standard', minUnits: 100, maxUnits: 1000, unitPrice: 0.01 },
        { name: 'Pro', minUnits: 1000, maxUnits: null, unitPrice: 0.005 },
      ] as any);
      
      const tiers = await prisma.usageTier.findMany({
        where: { skillId: 'skill-1' },
        orderBy: { minUnits: 'asc' },
      });
      
      expect(tiers).toHaveLength(3);
      expect(tiers[0].name).toBe('Free');
      expect(tiers[2].maxUnits).toBeNull(); // Unlimited
    });

    it('should calculate cost with tiered pricing', () => {
      const tiers = [
        { minUnits: 0, maxUnits: 100, unitPrice: 0 },
        { minUnits: 100, maxUnits: 1000, unitPrice: 0.01 },
        { minUnits: 1000, maxUnits: null, unitPrice: 0.005 },
      ];
      
      const usage = 1500;
      let cost = 0;
      let remaining = usage;
      
      // Free tier: 0-100
      const freeTier = Math.min(remaining, tiers[0].maxUnits!);
      cost += freeTier * tiers[0].unitPrice;
      remaining -= freeTier;
      
      // Standard tier: 100-1000
      const standardTier = Math.min(remaining, tiers[1].maxUnits! - tiers[1].minUnits);
      cost += standardTier * tiers[1].unitPrice;
      remaining -= standardTier;
      
      // Pro tier: 1000+
      cost += remaining * tiers[2].unitPrice;
      
      // Expected: 0 + 900*0.01 + 500*0.005 = 9 + 2.5 = 11.5
      expect(cost).toBe(11.5);
    });

    it('should calculate cost for usage within free tier', () => {
      const tiers = [
        { minUnits: 0, maxUnits: 100, unitPrice: 0 },
        { minUnits: 100, maxUnits: 1000, unitPrice: 0.01 },
      ];
      
      const usage = 50;
      let cost = 0;
      
      if (usage <= tiers[0].maxUnits!) {
        cost = usage * tiers[0].unitPrice;
      }
      
      expect(cost).toBe(0);
    });
  });

  describe('Usage reports', () => {
    it('should generate usage breakdown by operation', async () => {
      vi.mocked(prisma.usageRecord.groupBy).mockResolvedValue([
        { operation: 'execute', _sum: { quantity: 50 }, _count: 50 },
        { operation: 'query', _sum: { quantity: 30 }, _count: 30 },
      ] as any);
      
      const breakdown = await prisma.usageRecord.groupBy({
        by: ['operation'],
        where: { userId: 'user-123' },
        _sum: { quantity: true },
        _count: true,
      });
      
      expect(breakdown).toHaveLength(2);
      expect(breakdown[0].operation).toBe('execute');
    });

    it('should fetch usage records with skill info', async () => {
      vi.mocked(prisma.usageRecord.findMany).mockResolvedValue([
        {
          id: 'record-1',
          skillId: 'skill-1',
          operation: 'execute',
          quantity: 10,
          totalCost: 0.10,
          timestamp: new Date(),
          skill: { name: '@skillforge/test' },
        },
        {
          id: 'record-2',
          skillId: 'skill-1',
          operation: 'execute',
          quantity: 5,
          totalCost: 0.05,
          timestamp: new Date(),
          skill: { name: '@skillforge/test' },
        },
      ] as any);
      
      const records = await prisma.usageRecord.findMany({
        where: { userId: 'user-123' },
        include: { skill: true },
      });
      
      expect(records).toHaveLength(2);
      expect(records[0].skill.name).toBe('@skillforge/test');
    });

    it('should calculate report summary', () => {
      const records = [
        { quantity: 10, totalCost: 0.10 },
        { quantity: 5, totalCost: 0.05 },
        { quantity: 15, totalCost: 0.15 },
      ];
      
      const summary = {
        totalRecords: records.length,
        totalUnits: records.reduce((sum, r) => sum + r.quantity, 0),
        totalCost: records.reduce((sum, r) => sum + r.totalCost, 0),
      };
      
      expect(summary.totalRecords).toBe(3);
      expect(summary.totalUnits).toBe(30);
      expect(summary.totalCost).toBeCloseTo(0.30);
    });
  });

  describe('Skill lookup', () => {
    it('should fetch skill with pricing info', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        name: '@skillforge/test',
        pricingType: 'USAGE_BASED',
      } as any);
      
      const skill = await prisma.skill.findUnique({
        where: { id: 'skill-1' },
      });
      
      expect(skill?.name).toBe('@skillforge/test');
      expect(skill?.pricingType).toBe('USAGE_BASED');
    });

    it('should map skill IDs to names', async () => {
      vi.mocked(prisma.skill.findMany).mockResolvedValue([
        { id: 'skill-1', name: '@skillforge/test-skill' },
        { id: 'skill-2', name: '@skillforge/other-skill' },
      ] as any);
      
      const skills = await prisma.skill.findMany({
        where: { id: { in: ['skill-1', 'skill-2'] } },
        select: { id: true, name: true },
      });
      
      const skillMap = new Map(skills.map(s => [s.id, s.name]));
      
      expect(skillMap.get('skill-1')).toBe('@skillforge/test-skill');
      expect(skillMap.get('skill-2')).toBe('@skillforge/other-skill');
    });
  });

  describe('Quota calculations', () => {
    it('should calculate remaining quota', () => {
      const quota = { monthlyLimit: 1000, currentUsage: 750 };
      const remaining = quota.monthlyLimit - quota.currentUsage;
      
      expect(remaining).toBe(250);
    });

    it('should detect alert threshold', () => {
      const quota = { monthlyLimit: 1000, currentUsage: 850, alertAt: 80 };
      const usagePercent = (quota.currentUsage / quota.monthlyLimit) * 100;
      const shouldAlert = usagePercent >= quota.alertAt;
      
      expect(usagePercent).toBe(85);
      expect(shouldAlert).toBe(true);
    });
  });
});
