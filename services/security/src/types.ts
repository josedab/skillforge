export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface SecurityFinding {
  id: string;
  type: FindingType;
  severity: Severity;
  title: string;
  description: string;
  file?: string;
  line?: number;
  column?: number;
  code?: string;
  recommendation?: string;
  cwe?: string;
  references?: string[];
}

export type FindingType =
  | 'hardcoded-secret'
  | 'dangerous-function'
  | 'vulnerable-dependency'
  | 'insecure-permission'
  | 'code-injection'
  | 'path-traversal'
  | 'eval-usage'
  | 'prototype-pollution'
  | 'command-injection'
  | 'regex-dos'
  | 'information-disclosure'
  | 'other';

export interface ScanResult {
  status: 'passed' | 'failed' | 'warning';
  findings: SecurityFinding[];
  summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
    total: number;
  };
  scannedAt: Date;
  scanDuration: number;
}

export interface ScanOptions {
  skipPatterns?: string[];
  maxFileSize?: number;
  includeDependencies?: boolean;
}
