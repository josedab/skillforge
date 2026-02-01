import { test, expect } from '@playwright/test';

test.describe('Admin Trust Score Management', () => {
  test.beforeEach(async ({ page }) => {
    // Mock admin authentication
    await page.addInitScript(() => {
      localStorage.setItem('auth_token', 'mock_admin_token');
      localStorage.setItem('user_role', 'admin');
    });
  });

  test.describe('Trust Scores Dashboard', () => {
    test('should display trust scores dashboard', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Check page title
      await expect(page.locator('h1')).toContainText('Trust Score Management');

      // Check statistics cards are present
      await expect(page.locator('[data-testid="stats-total"]')).toBeVisible();
      await expect(page.locator('[data-testid="stats-pending"]')).toBeVisible();
      await expect(page.locator('[data-testid="stats-certified"]')).toBeVisible();
      await expect(page.locator('[data-testid="stats-average"]')).toBeVisible();
    });

    test('should display trust scores table', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Check table headers
      await expect(page.locator('th:has-text("Skill")')).toBeVisible();
      await expect(page.locator('th:has-text("Creator")')).toBeVisible();
      await expect(page.locator('th:has-text("Overall Score")')).toBeVisible();
      await expect(page.locator('th:has-text("Certification")')).toBeVisible();
    });

    test('should filter by certification level', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Select certification filter
      await page.selectOption('[data-testid="filter-certification"]', 'STANDARD');

      // Wait for filtered results
      await page.waitForResponse(resp => resp.url().includes('/api/admin/trust-scores'));

      // Verify filter is applied
      const url = page.url();
      expect(url).toContain('certification=STANDARD');
    });

    test('should search skills by name', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Enter search term
      await page.fill('[data-testid="search-input"]', 'github');

      // Wait for debounced search
      await page.waitForTimeout(500);
      await page.waitForResponse(resp => resp.url().includes('/api/admin/trust-scores'));

      // Verify search is applied
      const url = page.url();
      expect(url).toContain('search=github');
    });

    test('should navigate to skill detail page', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Click on first skill link
      const firstSkillLink = page.locator('table tbody tr:first-child a').first();
      await firstSkillLink.click();

      // Verify navigation to detail page
      await expect(page).toHaveURL(/\/admin\/trust-scores\/[a-zA-Z0-9-]+/);
    });
  });

  test.describe('Trust Score Detail Page', () => {
    test('should display skill trust score details', async ({ page }) => {
      // Navigate to a specific trust score
      await page.goto('/admin/trust-scores/test-skill-id');

      // Check main sections are present
      await expect(page.locator('[data-testid="score-breakdown"]')).toBeVisible();
      await expect(page.locator('[data-testid="score-history"]')).toBeVisible();
      await expect(page.locator('[data-testid="security-findings"]')).toBeVisible();
    });

    test('should display score breakdown', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Check individual scores
      await expect(page.locator('[data-testid="security-score"]')).toBeVisible();
      await expect(page.locator('[data-testid="quality-score"]')).toBeVisible();
      await expect(page.locator('[data-testid="reliability-score"]')).toBeVisible();
      await expect(page.locator('[data-testid="documentation-score"]')).toBeVisible();
    });

    test('should show certification actions', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Check action buttons
      await expect(page.locator('[data-testid="btn-certify"]')).toBeVisible();
      await expect(page.locator('[data-testid="btn-flag"]')).toBeVisible();
    });

    test('should open certification modal', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Click certify button
      await page.click('[data-testid="btn-certify"]');

      // Check modal is open
      await expect(page.locator('[data-testid="certification-modal"]')).toBeVisible();
      await expect(page.locator('select[name="level"]')).toBeVisible();
    });

    test('should submit certification', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Open certification modal
      await page.click('[data-testid="btn-certify"]');

      // Fill form
      await page.selectOption('select[name="level"]', 'STANDARD');
      await page.fill('textarea[name="notes"]', 'Approved after security review');

      // Submit
      await page.click('[data-testid="btn-submit-certification"]');

      // Wait for API response
      await page.waitForResponse(resp => 
        resp.url().includes('/api/admin/trust-scores') && 
        resp.request().method() === 'POST'
      );

      // Check success message
      await expect(page.locator('[data-testid="toast-success"]')).toBeVisible();
    });

    test('should flag for review', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Click flag button
      await page.click('[data-testid="btn-flag"]');

      // Check flag modal
      await expect(page.locator('[data-testid="flag-modal"]')).toBeVisible();

      // Fill reason
      await page.fill('textarea[name="reason"]', 'Suspicious code pattern detected');
      await page.selectOption('select[name="priority"]', 'HIGH');

      // Submit
      await page.click('[data-testid="btn-submit-flag"]');

      // Check success
      await expect(page.locator('[data-testid="toast-success"]')).toBeVisible();
    });
  });

  test.describe('Security Findings', () => {
    test('should display security findings list', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Navigate to findings section
      const findingsSection = page.locator('[data-testid="security-findings"]');
      await expect(findingsSection).toBeVisible();

      // Check finding cards
      await expect(findingsSection.locator('[data-testid="finding-card"]').first()).toBeVisible();
    });

    test('should filter findings by severity', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Select severity filter
      await page.selectOption('[data-testid="filter-severity"]', 'HIGH');

      // Verify only high severity findings are shown
      const findings = page.locator('[data-testid="finding-card"]');
      const count = await findings.count();
      
      for (let i = 0; i < count; i++) {
        await expect(findings.nth(i).locator('[data-testid="severity-badge"]')).toContainText('HIGH');
      }
    });

    test('should expand finding details', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Click on finding to expand
      await page.click('[data-testid="finding-card"]:first-child');

      // Check details are visible
      await expect(page.locator('[data-testid="finding-details"]')).toBeVisible();
      await expect(page.locator('[data-testid="finding-location"]')).toBeVisible();
      await expect(page.locator('[data-testid="finding-recommendation"]')).toBeVisible();
    });
  });

  test.describe('Score History', () => {
    test('should display score history chart', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Check history section
      await expect(page.locator('[data-testid="score-history"]')).toBeVisible();
      await expect(page.locator('[data-testid="history-chart"]')).toBeVisible();
    });

    test('should display history table', async ({ page }) => {
      await page.goto('/admin/trust-scores/test-skill-id');

      // Check history entries
      await expect(page.locator('[data-testid="history-table"]')).toBeVisible();
      await expect(page.locator('[data-testid="history-entry"]').first()).toBeVisible();
    });
  });

  test.describe('Access Control', () => {
    test('should redirect non-admin users', async ({ page }) => {
      // Clear admin token
      await page.addInitScript(() => {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('user_role');
      });

      await page.goto('/admin/trust-scores');

      // Should redirect to login or show unauthorized
      await expect(page).toHaveURL(/\/(login|unauthorized)/);
    });

    test('should show admin navigation', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Check admin nav links
      await expect(page.locator('nav a[href="/admin"]')).toBeVisible();
      await expect(page.locator('nav a[href="/admin/trust-scores"]')).toBeVisible();
    });
  });

  test.describe('Pagination', () => {
    test('should paginate trust scores', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Check pagination controls
      await expect(page.locator('[data-testid="pagination"]')).toBeVisible();

      // Go to next page
      await page.click('[data-testid="pagination-next"]');

      // Verify page changed
      const url = page.url();
      expect(url).toContain('page=2');
    });

    test('should change page size', async ({ page }) => {
      await page.goto('/admin/trust-scores');

      // Change page size
      await page.selectOption('[data-testid="page-size"]', '50');

      // Verify page size changed
      const url = page.url();
      expect(url).toContain('limit=50');
    });
  });
});
