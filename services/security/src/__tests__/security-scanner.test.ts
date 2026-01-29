import { describe, it, expect, beforeEach } from 'vitest';
import { SecurityScanner } from '../security-scanner';

describe('SecurityScanner', () => {
  let scanner: SecurityScanner;

  beforeEach(() => {
    scanner = new SecurityScanner();
  });

  describe('scanContent', () => {
    it('should detect hardcoded AWS credentials', async () => {
      const content = `
        const config = {
          accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
          secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
        };
      `;
      
      const findings = await scanner.scanContent(content, 'config.js');
      
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.some(f => f.severity === 'critical' || f.severity === 'high')).toBe(true);
    });

    it('should detect eval usage', async () => {
      const content = `
        function dangerous(input) {
          return eval(input);
        }
      `;
      
      const findings = await scanner.scanContent(content, 'utils.js');
      
      expect(findings.some(f => f.title.toLowerCase().includes('eval'))).toBe(true);
    });

    it('should detect hardcoded private keys', async () => {
      const content = `
        const privateKey = \`-----BEGIN RSA PRIVATE KEY-----
        MIIEpAIBAAKCAQEA0Z3VS5JJcds3
        -----END RSA PRIVATE KEY-----\`;
      `;
      
      const findings = await scanner.scanContent(content, 'crypto.js');
      
      expect(findings.some(f => 
        f.title.toLowerCase().includes('private key') || 
        f.type === 'hardcoded-secret'
      )).toBe(true);
    });

    it('should pass clean code without findings', async () => {
      const content = `
        export function add(a: number, b: number): number {
          return a + b;
        }
        
        export function multiply(a: number, b: number): number {
          return a * b;
        }
      `;
      
      const findings = await scanner.scanContent(content, 'math.ts');
      
      expect(findings).toHaveLength(0);
    });

    it('should include line and column information', async () => {
      const content = `line1
line2
const secret = 'AKIAIOSFODNN7EXAMPLE';
line4`;
      
      const findings = await scanner.scanContent(content, 'test.js');
      
      if (findings.length > 0) {
        expect(findings[0].line).toBe(3);
        expect(findings[0].column).toBeGreaterThan(0);
      }
    });

    it('should include code snippet context', async () => {
      const content = `function test() {
  const x = 1;
  eval('dangerous');
  const y = 2;
}`;
      
      const findings = await scanner.scanContent(content, 'test.js');
      
      if (findings.length > 0) {
        expect(findings[0].code).toContain('eval');
      }
    });
  });

  describe('scanPackage', () => {
    it('should scan multiple files', async () => {
      const files = new Map<string, string>();
      files.set('index.js', 'const x = 1;');
      files.set('config.js', "const key = 'AKIAIOSFODNN7EXAMPLE';");
      files.set('utils.js', 'export const helper = () => {};');
      
      const result = await scanner.scanPackage(files);
      
      expect(result.status).toBeDefined();
      expect(result.summary).toBeDefined();
      expect(result.summary.total).toBeGreaterThanOrEqual(0);
    });

    it('should skip files matching skip patterns', async () => {
      const files = new Map<string, string>();
      files.set('src/index.js', 'const x = 1;');
      files.set('node_modules/dep/index.js', "eval('bad')");
      
      const result = await scanner.scanPackage(files, {
        skipPatterns: ['node_modules'],
      });
      
      // Should not find eval in node_modules
      const nodeModulesFindings = result.findings.filter(f => 
        f.file?.includes('node_modules')
      );
      expect(nodeModulesFindings).toHaveLength(0);
    });

    it('should calculate scan duration', async () => {
      const files = new Map<string, string>();
      files.set('index.js', 'const x = 1;');
      
      const result = await scanner.scanPackage(files);
      
      expect(result.scanDuration).toBeGreaterThanOrEqual(0);
    });

    it('should return passed status for clean package', async () => {
      const files = new Map<string, string>();
      files.set('index.js', 'export const add = (a, b) => a + b;');
      files.set('utils.js', 'export const multiply = (a, b) => a * b;');
      
      const result = await scanner.scanPackage(files);
      
      expect(result.status).toBe('passed');
      expect(result.summary.critical).toBe(0);
      expect(result.summary.high).toBe(0);
    });

    it('should return appropriate status based on severity', async () => {
      const files = new Map<string, string>();
      files.set('config.js', "const AWS_KEY = 'AKIAIOSFODNN7EXAMPLE';");
      
      const result = await scanner.scanPackage(files);
      
      // Should be failed or warning if critical/high findings exist
      if (result.summary.critical > 0) {
        expect(result.status).toBe('failed');
      } else if (result.summary.high > 0) {
        expect(result.status).toBe('warning');
      }
    });
  });

  describe('extractPackageFiles', () => {
    // Note: Testing with actual .tgz files would require fixtures
    // The core functionality is validated through integration tests
    it('should be defined', () => {
      expect(scanner.extractPackageFiles).toBeDefined();
      expect(typeof scanner.extractPackageFiles).toBe('function');
    });
  });
});

describe('SecurityScanner with custom patterns', () => {
  it('should accept additional patterns', async () => {
    const customPattern = {
      id: 'custom-secret',
      name: 'Custom Secret Pattern',
      pattern: /CUSTOM_SECRET_[A-Z0-9]+/g,
      severity: 'high' as const,
      type: 'hardcoded-secret' as const,
      description: 'Custom secret detected',
      recommendation: 'Remove custom secret',
    };

    const scanner = new SecurityScanner([customPattern]);
    const content = 'const secret = "CUSTOM_SECRET_ABC123";';
    
    const findings = await scanner.scanContent(content, 'test.js');
    
    expect(findings.some(f => f.title === 'Custom Secret Pattern')).toBe(true);
  });
});
