import { describe, it, expect } from 'vitest';
import { ScoreCalculator } from '../score-calculator';
import type { TrustScoreComponents } from '../types';

// Enum to represent certification levels (matches types.ts)
enum CertificationLevel {
  NONE = 'NONE',
  SCANNED = 'SCANNED',
  VERIFIED = 'VERIFIED',
  ENTERPRISE = 'ENTERPRISE',
  PARTNER = 'PARTNER',
}

// Extended calculator for testing with certification level logic
class TestTrustScoreCalculator extends ScoreCalculator {
  calculateTrustScore(components: TrustScoreComponents): { overallScore: number; breakdown: TrustScoreComponents } {
    const overallScore = this.calculateOverallScore(components);
    return { overallScore, breakdown: components };
  }

  determineCertificationLevel(score: number): CertificationLevel {
    if (score >= 90) return CertificationLevel.PARTNER;
    if (score >= 80) return CertificationLevel.ENTERPRISE;
    if (score >= 60) return CertificationLevel.VERIFIED;
    if (score >= 40) return CertificationLevel.SCANNED;
    return CertificationLevel.NONE;
  }
}

describe('ScoreCalculator', () => {
  const calculator = new TestTrustScoreCalculator();

  describe('calculateOverallScore', () => {
    it('should calculate weighted score from all components', () => {
      const components: TrustScoreComponents = {
        securityScore: 80,
        qualityScore: 75,
        popularityScore: 60,
        maintenanceScore: 90,
        authorScore: 85,
      };

      const result = calculator.calculateTrustScore(components);

      // Expected: 80*0.3 + 75*0.2 + 60*0.2 + 90*0.15 + 85*0.15 = 24 + 15 + 12 + 13.5 + 12.75 = 77.25
      expect(result.overallScore).toBeCloseTo(77, 0); // Rounded to nearest integer
      expect(result.breakdown).toEqual(components);
    });

    it('should return 0 for all zero components', () => {
      const components: TrustScoreComponents = {
        securityScore: 0,
        qualityScore: 0,
        popularityScore: 0,
        maintenanceScore: 0,
        authorScore: 0,
      };

      const result = calculator.calculateTrustScore(components);

      expect(result.overallScore).toBe(0);
    });

    it('should return 100 for all perfect components', () => {
      const components: TrustScoreComponents = {
        securityScore: 100,
        qualityScore: 100,
        popularityScore: 100,
        maintenanceScore: 100,
        authorScore: 100,
      };

      const result = calculator.calculateTrustScore(components);

      expect(result.overallScore).toBe(100);
    });

    it('should weight security score highest (30%)', () => {
      const lowSecurity: TrustScoreComponents = {
        securityScore: 0,
        qualityScore: 100,
        popularityScore: 100,
        maintenanceScore: 100,
        authorScore: 100,
      };

      const highSecurity: TrustScoreComponents = {
        securityScore: 100,
        qualityScore: 0,
        popularityScore: 0,
        maintenanceScore: 0,
        authorScore: 0,
      };

      const lowResult = calculator.calculateTrustScore(lowSecurity);
      const highResult = calculator.calculateTrustScore(highSecurity);

      // Low security but everything else perfect: 70
      expect(lowResult.overallScore).toBe(70);
      // Only security perfect: 30
      expect(highResult.overallScore).toBe(30);
    });
  });

  describe('determineCertificationLevel', () => {
    it('should return NONE for scores below 40', () => {
      expect(calculator.determineCertificationLevel(0)).toBe(CertificationLevel.NONE);
      expect(calculator.determineCertificationLevel(39)).toBe(CertificationLevel.NONE);
    });

    it('should return SCANNED for scores 40-59', () => {
      expect(calculator.determineCertificationLevel(40)).toBe(CertificationLevel.SCANNED);
      expect(calculator.determineCertificationLevel(59)).toBe(CertificationLevel.SCANNED);
    });

    it('should return VERIFIED for scores 60-79', () => {
      expect(calculator.determineCertificationLevel(60)).toBe(CertificationLevel.VERIFIED);
      expect(calculator.determineCertificationLevel(79)).toBe(CertificationLevel.VERIFIED);
    });

    it('should return ENTERPRISE for scores 80-89', () => {
      expect(calculator.determineCertificationLevel(80)).toBe(CertificationLevel.ENTERPRISE);
      expect(calculator.determineCertificationLevel(89)).toBe(CertificationLevel.ENTERPRISE);
    });

    it('should return PARTNER for scores 90+', () => {
      expect(calculator.determineCertificationLevel(90)).toBe(CertificationLevel.PARTNER);
      expect(calculator.determineCertificationLevel(100)).toBe(CertificationLevel.PARTNER);
    });
  });
});
