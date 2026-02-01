import { test, expect } from '@playwright/test';

test.describe('Skills Browsing', () => {
  test('should load skills page with skill cards', async ({ page }) => {
    await page.goto('/skills');
    
    await expect(page.getByRole('heading', { name: /browse skills/i })).toBeVisible();
    
    // Should display skill cards
    await expect(page.locator('a[href^="/skills/"]').first()).toBeVisible();
  });

  test('should have filter controls', async ({ page }) => {
    await page.goto('/skills');
    
    // Search input
    await expect(page.getByPlaceholder(/search/i)).toBeVisible();
    
    // Category filter
    await expect(page.getByRole('combobox').first()).toBeVisible();
  });

  test('should filter by search query', async ({ page }) => {
    await page.goto('/skills');
    
    const searchInput = page.getByPlaceholder(/search/i);
    await searchInput.fill('github');
    
    // Wait for filtering to take effect
    await page.waitForTimeout(500);
    
    // Should show skills matching "github"
    await expect(page.getByText('@skillforge/github')).toBeVisible();
  });

  test('should filter by category', async ({ page }) => {
    await page.goto('/skills');
    
    // Select a category
    await page.getByRole('combobox').first().selectOption('Testing');
    
    // Wait for filtering
    await page.waitForTimeout(300);
    
    // Should show testing category skills
    await expect(page.locator('span:has-text("Testing")')).toBeVisible();
  });

  test('should filter by price', async ({ page }) => {
    await page.goto('/skills');
    
    // Find price filter and select "Free Only"
    const priceSelect = page.locator('select').nth(1);
    await priceSelect.selectOption('free');
    
    // All visible skills should show "Free"
    const freeLabels = page.getByText('Free', { exact: true });
    await expect(freeLabels.first()).toBeVisible();
  });

  test('should sort by different criteria', async ({ page }) => {
    await page.goto('/skills');
    
    // Find sort selector and change it
    const sortSelect = page.locator('select').last();
    await sortSelect.selectOption('rating');
    
    // Page should still be functional
    await expect(page.getByRole('heading', { name: /browse skills/i })).toBeVisible();
  });

  test('should navigate to skill detail page', async ({ page }) => {
    await page.goto('/skills');
    
    // Click on first skill card
    const skillCard = page.locator('a[href^="/skills/"]').first();
    await skillCard.click();
    
    // Should be on a skill detail page
    await expect(page).toHaveURL(/\/skills\/.+/);
  });

  test('should clear filters', async ({ page }) => {
    await page.goto('/skills');
    
    // Apply a filter that results in no skills
    const searchInput = page.getByPlaceholder(/search/i);
    await searchInput.fill('nonexistentskill123456');
    
    await page.waitForTimeout(500);
    
    // Should show "no skills found" message
    await expect(page.getByText(/no skills found/i)).toBeVisible();
    
    // Click clear filters
    await page.getByText(/clear filters/i).click();
    
    // Should show skills again
    await expect(page.locator('a[href^="/skills/"]').first()).toBeVisible();
  });
});

test.describe('Skill Detail Page', () => {
  test('should load skill detail page', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@skillforge/github'));
    
    // Should show skill name
    await expect(page.getByRole('heading', { name: '@skillforge/github' })).toBeVisible();
  });

  test('should display skill metadata', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@skillforge/github'));
    
    // Should show description
    await expect(page.getByText(/github integration/i)).toBeVisible();
    
    // Should show install command
    await expect(page.getByText(/skillforge install/)).toBeVisible();
    
    // Should show rating and downloads
    await expect(page.getByText(/★/)).toBeVisible();
    await expect(page.getByText(/downloads/i)).toBeVisible();
  });

  test('should display tools list', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@skillforge/github'));
    
    // Should show tools section
    await expect(page.getByRole('heading', { name: /tools/i })).toBeVisible();
    
    // Should list tool names
    await expect(page.getByText('github_get_repo')).toBeVisible();
  });

  test('should display sidebar info', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@skillforge/github'));
    
    // Should show details section
    await expect(page.getByText('Version')).toBeVisible();
    await expect(page.getByText('License')).toBeVisible();
    await expect(page.getByText('Price')).toBeVisible();
  });

  test('should display keywords', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@skillforge/github'));
    
    // Should show keywords section
    await expect(page.getByRole('heading', { name: /keywords/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'github' })).toBeVisible();
  });

  test('should show 404 for unknown skill', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@unknown/nonexistent'));
    
    await expect(page.getByText(/not found/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /back to skills/i })).toBeVisible();
  });

  test('should have breadcrumb navigation', async ({ page }) => {
    await page.goto('/skills/' + encodeURIComponent('@skillforge/github'));
    
    // Should have breadcrumb with link back to skills
    await expect(page.getByRole('link', { name: 'Skills' })).toBeVisible();
  });
});
