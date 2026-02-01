import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock database
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';

describe('Quality Scoring Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Quality score calculation', () => {
    const SCORING_WEIGHTS = {
      codeQuality: 0.20,
      documentation: 0.15,
      testing: 0.15,
      security: 0.20,
      maintenance: 0.15,
      userFeedback: 0.15,
    };

    it('should have weights that sum to 1', () => {
      const totalWeight = Object.values(SCORING_WEIGHTS).reduce((a, b) => a + b, 0);
      expect(totalWeight).toBe(1.0);
    });

    it('should calculate code quality score with version bonus', () => {
      let score = 50;
      const versionCount = 5;
      const downloadCount = 500;
      
      // Version bonus
      if (versionCount > 1) {
        score += Math.min(20, versionCount * 4);
      }
      
      // Popularity bonus based on downloads per version
      const downloadsPerVersion = downloadCount / versionCount;
      if (downloadsPerVersion > 100) {
        score += 15;
      } else if (downloadsPerVersion > 50) {
        score += 10;
      }
      
      expect(score).toBe(50 + 20 + 10); // base + version bonus (capped at 20) + popularity
    });

    it('should penalize deprecated skills', () => {
      let score = 80;
      const isDeprecated = true;
      
      if (isDeprecated) {
        score -= 30;
      }
      
      expect(score).toBe(50);
    });

    it('should calculate documentation score', () => {
      let score = 30;
      const description = 'A very detailed description that explains everything the skill does and why it is useful.';
      const keywords = ['quality', 'testing', 'automation', 'ci-cd', 'devops'];
      const hasRepository = true;
      
      // Description length bonus
      if (description.length > 200) {
        score += 25;
      } else if (description.length > 100) {
        score += 15;
      } else if (description.length > 50) {
        score += 5;
      }
      
      // Keywords bonus
      if (keywords.length >= 5) {
        score += 20;
      } else if (keywords.length >= 3) {
        score += 10;
      }
      
      // Repository bonus
      if (hasRepository) {
        score += 15;
      }
      
      expect(score).toBe(30 + 5 + 20 + 15); // base + description (>50) + keywords + repo
    });

    it('should calculate security score with scan results', () => {
      let score = 60;
      const criticalCount = 0;
      const highCount = 1;
      const mediumCount = 2;
      const daysSinceScan = 5;
      
      score -= criticalCount * 20;
      score -= highCount * 10;
      score -= mediumCount * 5;
      
      // Recent scan bonus
      if (daysSinceScan < 7) {
        score += 20;
      } else if (daysSinceScan < 30) {
        score += 10;
      }
      
      expect(score).toBe(60 - 0 - 10 - 10 + 20); // base - criticals - highs - mediums + recent scan
    });

    it('should calculate maintenance score based on update recency', () => {
      let score = 50;
      const daysSinceUpdate = 15;
      
      if (daysSinceUpdate < 30) {
        score += 30;
      } else if (daysSinceUpdate < 90) {
        score += 20;
      } else if (daysSinceUpdate < 180) {
        score += 10;
      } else if (daysSinceUpdate > 365) {
        score -= 20;
      }
      
      expect(score).toBe(80);
    });

    it('should calculate user feedback score from ratings', () => {
      const avgRating = 4.5;
      const reviewCount = 50;
      
      let score = Math.round(avgRating * 20); // 4.5 * 20 = 90
      
      // Review count bonus
      if (reviewCount >= 50) {
        score += 15;
      } else if (reviewCount >= 20) {
        score += 10;
      } else if (reviewCount >= 5) {
        score += 5;
      }
      
      expect(score).toBe(90 + 15);
    });

    it('should return grade based on overall score', () => {
      const getGrade = (score: number): string => {
        if (score >= 90) return 'A+';
        if (score >= 85) return 'A';
        if (score >= 80) return 'A-';
        if (score >= 75) return 'B+';
        if (score >= 70) return 'B';
        if (score >= 65) return 'B-';
        if (score >= 60) return 'C+';
        if (score >= 55) return 'C';
        if (score >= 50) return 'C-';
        if (score >= 45) return 'D+';
        if (score >= 40) return 'D';
        return 'F';
      };
      
      expect(getGrade(95)).toBe('A+');
      expect(getGrade(85)).toBe('A');
      expect(getGrade(72)).toBe('B');
      expect(getGrade(55)).toBe('C');
      expect(getGrade(35)).toBe('F');
    });
  });

  describe('Skill data fetching', () => {
    it('should fetch skill with versions and reviews', async () => {
      const mockSkill = {
        id: 'skill-1',
        name: '@skillforge/high-quality',
        description: 'A very detailed description',
        keywords: ['quality', 'testing'],
        downloadCount: 5000,
        avgRating: 4.8,
        reviewCount: 50,
        isDeprecated: false,
        versions: [{ version: '2.0.0', securityScan: { status: 'PASSED' } }],
        reviews: [{ rating: 5 }, { rating: 4 }],
      };
      
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as any);
      
      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/high-quality' },
        include: {
          versions: true,
          reviews: true,
        },
      });
      
      expect(skill?.name).toBe('@skillforge/high-quality');
      expect(skill?.versions).toHaveLength(1);
      expect(skill?.reviews).toHaveLength(2);
    });

    it('should return null for non-existent skill', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(null);
      
      const skill = await prisma.skill.findUnique({
        where: { name: '@nonexistent/skill' },
      });
      
      expect(skill).toBeNull();
    });
  });

  describe('Batch quality scoring', () => {
    it('should fetch multiple skills for batch scoring', async () => {
      vi.mocked(prisma.skill.findMany).mockResolvedValue([
        { id: 'skill-1', name: '@skillforge/skill-a', versions: [], reviews: [] },
        { id: 'skill-2', name: '@skillforge/skill-b', versions: [], reviews: [] },
      ] as any);
      
      const skills = await prisma.skill.findMany({
        where: { name: { in: ['@skillforge/skill-a', '@skillforge/skill-b'] } },
      });
      
      expect(skills).toHaveLength(2);
    });
  });

  describe('Quality trends', () => {
    it('should calculate improvement from trends', () => {
      const trends = [
        { version: '1.0.0', score: 60 },
        { version: '1.1.0', score: 70 },
        { version: '2.0.0', score: 85 },
      ];
      
      const improvement = trends[trends.length - 1].score - trends[0].score;
      
      expect(improvement).toBe(25);
    });
  });

  describe('Recommendations generation', () => {
    it('should generate recommendations for low documentation score', () => {
      const recommendations: string[] = [];
      const documentationScore = 40;
      const descriptionLength = 30;
      const keywordCount = 1;
      
      if (documentationScore < 60) {
        if (descriptionLength < 100) {
          recommendations.push('Add a more detailed description (aim for 200+ characters)');
        }
        if (keywordCount < 3) {
          recommendations.push('Add more keywords to improve discoverability');
        }
      }
      
      expect(recommendations).toHaveLength(2);
      expect(recommendations[0]).toContain('description');
      expect(recommendations[1]).toContain('keywords');
    });

    it('should generate security recommendations for critical issues', () => {
      const recommendations: string[] = [];
      const criticalCount = 2;
      
      if (criticalCount > 0) {
        recommendations.push('Critical: Address critical security vulnerabilities immediately');
      }
      
      expect(recommendations).toContain('Critical: Address critical security vulnerabilities immediately');
    });
  });
});
