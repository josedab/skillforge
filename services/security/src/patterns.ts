import type { Severity, FindingType } from './types';

export interface SecurityPattern {
  id: string;
  name: string;
  type: FindingType;
  severity: Severity;
  pattern: RegExp;
  description: string;
  recommendation: string;
  cwe?: string;
  fileTypes?: string[];
}

export const SECRET_PATTERNS: SecurityPattern[] = [
  {
    id: 'aws-access-key',
    name: 'AWS Access Key',
    type: 'hardcoded-secret',
    severity: 'critical',
    pattern: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/g,
    description: 'Hardcoded AWS access key detected',
    recommendation: 'Use environment variables or AWS Secrets Manager',
    cwe: 'CWE-798',
  },
  {
    id: 'aws-secret-key',
    name: 'AWS Secret Key',
    type: 'hardcoded-secret',
    severity: 'critical',
    pattern: /(?:aws)?_?(?:secret)?_?(?:access)?_?key['"]?\s*[:=]\s*['"]?[A-Za-z0-9/+=]{40}/gi,
    description: 'Hardcoded AWS secret key detected',
    recommendation: 'Use environment variables or AWS Secrets Manager',
    cwe: 'CWE-798',
  },
  {
    id: 'github-token',
    name: 'GitHub Token',
    type: 'hardcoded-secret',
    severity: 'critical',
    pattern: /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,255}/g,
    description: 'Hardcoded GitHub token detected',
    recommendation: 'Use environment variables or GitHub Secrets',
    cwe: 'CWE-798',
  },
  {
    id: 'stripe-key',
    name: 'Stripe API Key',
    type: 'hardcoded-secret',
    severity: 'critical',
    pattern: /(?:sk|pk)_(?:test|live)_[A-Za-z0-9]{24,}/g,
    description: 'Hardcoded Stripe API key detected',
    recommendation: 'Use environment variables',
    cwe: 'CWE-798',
  },
  {
    id: 'generic-api-key',
    name: 'Generic API Key',
    type: 'hardcoded-secret',
    severity: 'high',
    pattern: /(?:api[_-]?key|apikey|api[_-]?secret)['"]?\s*[:=]\s*['"][A-Za-z0-9_\-]{20,}['"]/gi,
    description: 'Potential hardcoded API key detected',
    recommendation: 'Use environment variables',
    cwe: 'CWE-798',
  },
  {
    id: 'jwt-secret',
    name: 'JWT Secret',
    type: 'hardcoded-secret',
    severity: 'critical',
    pattern: /(?:jwt[_-]?secret|jwt[_-]?key)['"]?\s*[:=]\s*['"][^'"]{16,}['"]/gi,
    description: 'Hardcoded JWT secret detected',
    recommendation: 'Use environment variables',
    cwe: 'CWE-798',
  },
  {
    id: 'private-key',
    name: 'Private Key',
    type: 'hardcoded-secret',
    severity: 'critical',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
    description: 'Private key detected in source code',
    recommendation: 'Store private keys securely outside of source code',
    cwe: 'CWE-798',
  },
  {
    id: 'password-assignment',
    name: 'Hardcoded Password',
    type: 'hardcoded-secret',
    severity: 'high',
    pattern: /(?:password|passwd|pwd)['"]?\s*[:=]\s*['"][^'"]{8,}['"]/gi,
    description: 'Potential hardcoded password detected',
    recommendation: 'Use environment variables or secret management',
    cwe: 'CWE-798',
  },
];

export const CODE_PATTERNS: SecurityPattern[] = [
  {
    id: 'eval-usage',
    name: 'Eval Usage',
    type: 'eval-usage',
    severity: 'high',
    pattern: /\beval\s*\(/g,
    description: 'Use of eval() can lead to code injection',
    recommendation: 'Avoid eval(); use safer alternatives like JSON.parse()',
    cwe: 'CWE-95',
    fileTypes: ['.js', '.ts', '.jsx', '.tsx'],
  },
  {
    id: 'function-constructor',
    name: 'Function Constructor',
    type: 'code-injection',
    severity: 'high',
    pattern: /new\s+Function\s*\(/g,
    description: 'Function constructor can lead to code injection',
    recommendation: 'Avoid dynamic function creation',
    cwe: 'CWE-95',
    fileTypes: ['.js', '.ts', '.jsx', '.tsx'],
  },
  {
    id: 'child-process-exec',
    name: 'Command Execution',
    type: 'command-injection',
    severity: 'high',
    pattern: /(?:exec|execSync|spawn|spawnSync)\s*\([^)]*\$\{/g,
    description: 'Command execution with interpolated strings can lead to command injection',
    recommendation: 'Use parameterized commands or sanitize inputs',
    cwe: 'CWE-78',
    fileTypes: ['.js', '.ts'],
  },
  {
    id: 'sql-injection',
    name: 'SQL Injection Risk',
    type: 'code-injection',
    severity: 'high',
    pattern: /(?:query|execute)\s*\(\s*['"`].*\$\{/g,
    description: 'SQL query with string interpolation may be vulnerable to SQL injection',
    recommendation: 'Use parameterized queries',
    cwe: 'CWE-89',
    fileTypes: ['.js', '.ts'],
  },
  {
    id: 'path-traversal',
    name: 'Path Traversal Risk',
    type: 'path-traversal',
    severity: 'medium',
    pattern: /(?:readFile|writeFile|createReadStream|createWriteStream)\s*\([^)]*(?:\+|concat|\$\{)/g,
    description: 'File operations with user input may be vulnerable to path traversal',
    recommendation: 'Validate and sanitize file paths',
    cwe: 'CWE-22',
    fileTypes: ['.js', '.ts'],
  },
  {
    id: 'prototype-pollution',
    name: 'Prototype Pollution Risk',
    type: 'prototype-pollution',
    severity: 'medium',
    pattern: /\[['"](?:__proto__|constructor|prototype)['"]\]/g,
    description: 'Accessing __proto__ or constructor can lead to prototype pollution',
    recommendation: 'Validate object keys before assignment',
    cwe: 'CWE-1321',
    fileTypes: ['.js', '.ts'],
  },
  {
    id: 'regex-dos',
    name: 'ReDoS Risk',
    type: 'regex-dos',
    severity: 'medium',
    pattern: /new\s+RegExp\s*\([^)]*\+/g,
    description: 'Dynamic regex creation may be vulnerable to ReDoS',
    recommendation: 'Validate and sanitize regex patterns',
    cwe: 'CWE-1333',
    fileTypes: ['.js', '.ts'],
  },
];

export const ALL_PATTERNS = [...SECRET_PATTERNS, ...CODE_PATTERNS];
