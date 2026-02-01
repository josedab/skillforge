import { test, expect } from '@playwright/test';

// Helper to set auth token in localStorage
async function loginUser(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('sf_token', 'test_token_123');
    localStorage.setItem('sf_user', JSON.stringify({
      id: 'user_1',
      username: 'testuser',
      displayName: 'Test User',
      email: 'test@example.com',
    }));
  });
}

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await loginUser(page);
  });

  test('should load dashboard when authenticated', async ({ page }) => {
    await page.goto('/dashboard');
    
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible();
  });

  test('should display stats cards', async ({ page }) => {
    await page.goto('/dashboard');
    
    // Check for stat cards
    await expect(page.getByText(/total downloads/i)).toBeVisible();
    await expect(page.getByText(/published skills/i)).toBeVisible();
  });

  test('should navigate to My Skills', async ({ page }) => {
    await page.goto('/dashboard');
    
    await page.getByRole('link', { name: /my skills/i }).click();
    
    await expect(page).toHaveURL('/dashboard/skills');
  });

  test('should load My Skills page', async ({ page }) => {
    await page.goto('/dashboard/skills');
    
    await expect(page.getByRole('heading', { name: /my skills/i })).toBeVisible();
  });

  test('should load Settings page', async ({ page }) => {
    await page.goto('/dashboard/settings');
    
    await expect(page.getByRole('heading', { name: /settings/i })).toBeVisible();
  });

  test('should have settings tabs', async ({ page }) => {
    await page.goto('/dashboard/settings');
    
    await expect(page.getByRole('button', { name: /profile/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /notifications/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /security/i })).toBeVisible();
  });

  test('should load Analytics page', async ({ page }) => {
    await page.goto('/dashboard/analytics');
    
    await expect(page.getByRole('heading', { name: /analytics/i })).toBeVisible();
  });

  test('should load API Keys page', async ({ page }) => {
    await page.goto('/dashboard/api-keys');
    
    await expect(page.getByRole('heading', { name: /api keys/i })).toBeVisible();
  });

  test('should load Billing page', async ({ page }) => {
    await page.goto('/dashboard/billing');
    
    await expect(page.getByRole('heading', { name: /billing/i })).toBeVisible();
  });
});

test.describe('Skill Creation', () => {
  test.beforeEach(async ({ page }) => {
    await loginUser(page);
  });

  test('should load create skill wizard', async ({ page }) => {
    await page.goto('/dashboard/skills/new');
    
    await expect(page.getByRole('heading', { name: /create.*skill/i })).toBeVisible();
  });

  test('should show step 1 - basic info', async ({ page }) => {
    await page.goto('/dashboard/skills/new');
    
    await expect(page.getByLabel(/skill name/i)).toBeVisible();
    await expect(page.getByLabel(/description/i)).toBeVisible();
  });
});
