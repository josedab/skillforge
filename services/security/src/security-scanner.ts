import { randomUUID } from 'crypto';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';

import { ALL_PATTERNS, SecurityPattern } from './patterns';
import type { SecurityFinding, ScanResult, ScanOptions } from './types';

const logger = createChildLogger('security-scanner');

export class SecurityScanner {
  private patterns: SecurityPattern[];

  constructor(additionalPatterns?: SecurityPattern[]) {
    this.patterns = [...ALL_PATTERNS, ...(additionalPatterns || [])];
  }

  async scanContent(
    content: string,
    filename: string,
    _options?: ScanOptions
  ): Promise<SecurityFinding[]> {
    const findings: SecurityFinding[] = [];
    const extension = filename.substring(filename.lastIndexOf('.'));

    for (const pattern of this.patterns) {
      // Skip if pattern is for specific file types and this isn't one
      if (pattern.fileTypes && !pattern.fileTypes.includes(extension)) {
        continue;
      }

      // Reset regex lastIndex for global patterns
      pattern.pattern.lastIndex = 0;
      
      let match;
      while ((match = pattern.pattern.exec(content)) !== null) {
        const line = this.getLineNumber(content, match.index);
        const column = this.getColumnNumber(content, match.index);
        
        findings.push({
          id: randomUUID(),
          type: pattern.type,
          severity: pattern.severity,
          title: pattern.name,
          description: pattern.description,
          file: filename,
          line,
          column,
          code: this.getCodeSnippet(content, match.index),
          recommendation: pattern.recommendation,
          cwe: pattern.cwe,
        });

        // Prevent infinite loops for patterns without global flag
        if (!pattern.pattern.global) break;
      }
    }

    return findings;
  }

  async scanPackage(
    files: Map<string, string>,
    options?: ScanOptions
  ): Promise<ScanResult> {
    const startTime = Date.now();
    const allFindings: SecurityFinding[] = [];

    for (const [filename, content] of files) {
      // Skip files matching skip patterns
      if (options?.skipPatterns?.some(p => filename.includes(p))) {
        continue;
      }

      // Skip large files
      if (options?.maxFileSize && content.length > options.maxFileSize) {
        logger.warn({ filename, size: content.length }, 'Skipping large file');
        continue;
      }

      const findings = await this.scanContent(content, filename, options);
      allFindings.push(...findings);
    }

    const summary = this.summarizeFindings(allFindings);
    const status = this.determineStatus(summary);

    return {
      status,
      findings: allFindings,
      summary,
      scannedAt: new Date(),
      scanDuration: Date.now() - startTime,
    };
  }

  async scanSkillVersion(skillVersionId: string): Promise<ScanResult> {
    logger.info({ skillVersionId }, 'Starting security scan');

    // Update scan status to running
    const scan = await prisma.securityScan.create({
      data: {
        status: 'RUNNING',
        startedAt: new Date(),
      },
    });

    try {
      // Get the skill version
      const skillVersion = await prisma.skillVersion.findUnique({
        where: { id: skillVersionId },
        include: { skill: true },
      });

      if (!skillVersion) {
        throw new Error('Skill version not found');
      }

      // TODO: Download and extract package from storage
      // For now, use a mock scan
      const mockFiles = new Map<string, string>();
      mockFiles.set('index.js', '// Mock content');

      const result = await this.scanPackage(mockFiles);

      // Update scan record
      await prisma.securityScan.update({
        where: { id: scan.id },
        data: {
          status: result.status === 'passed' ? 'PASSED' : 'FAILED',
          findings: result.findings as unknown as never,
          criticalCount: result.summary.critical,
          highCount: result.summary.high,
          mediumCount: result.summary.medium,
          lowCount: result.summary.low,
          completedAt: new Date(),
          scanDuration: result.scanDuration,
        },
      });

      // Update skill version with scan reference
      await prisma.skillVersion.update({
        where: { id: skillVersionId },
        data: { securityScanId: scan.id },
      });

      // Update skill security status
      const securityStatus = result.status === 'passed' 
        ? 'PASSED' 
        : result.summary.critical > 0 
          ? 'FAILED' 
          : 'WARNING';

      await prisma.skill.update({
        where: { id: skillVersion.skillId },
        data: { securityStatus },
      });

      logger.info({ skillVersionId, status: result.status, findings: result.summary.total }, 'Scan completed');

      return result;
    } catch (error) {
      // Update scan as error
      await prisma.securityScan.update({
        where: { id: scan.id },
        data: {
          status: 'ERROR',
          completedAt: new Date(),
        },
      });

      logger.error({ error, skillVersionId }, 'Scan failed');
      throw error;
    }
  }

  private getLineNumber(content: string, index: number): number {
    return content.substring(0, index).split('\n').length;
  }

  private getColumnNumber(content: string, index: number): number {
    const lastNewline = content.lastIndexOf('\n', index);
    return index - lastNewline;
  }

  private getCodeSnippet(content: string, index: number, contextLines = 2): string {
    const lines = content.split('\n');
    const lineNumber = this.getLineNumber(content, index) - 1;
    
    const start = Math.max(0, lineNumber - contextLines);
    const end = Math.min(lines.length, lineNumber + contextLines + 1);
    
    return lines
      .slice(start, end)
      .map((line, i) => {
        const num = start + i + 1;
        const marker = num === lineNumber + 1 ? '>' : ' ';
        return `${marker} ${num.toString().padStart(4)} | ${line}`;
      })
      .join('\n');
  }

  private summarizeFindings(findings: SecurityFinding[]): ScanResult['summary'] {
    const summary = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
      total: findings.length,
    };

    for (const finding of findings) {
      summary[finding.severity]++;
    }

    return summary;
  }

  private determineStatus(summary: ScanResult['summary']): ScanResult['status'] {
    if (summary.critical > 0) return 'failed';
    if (summary.high > 0) return 'warning';
    return 'passed';
  }
}

export const securityScanner = new SecurityScanner();
