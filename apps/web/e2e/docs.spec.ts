import { test, expect } from '@playwright/test';

test.describe('Documentation', () => {
  test('should load docs index page', async ({ page }) => {
    await page.goto('/docs');
    
    await expect(page.getByRole('heading', { name: /documentation/i })).toBeVisible();
  });

  test('should have links to doc sections', async ({ page }) => {
    await page.goto('/docs');
    
    await expect(page.getByRole('link', { name: /getting started/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /creating skills/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /cli/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /sdk/i })).toBeVisible();
  });

  test('should load getting started page', async ({ page }) => {
    await page.goto('/docs/getting-started');
    
    await expect(page.getByRole('heading', { name: /getting started/i })).toBeVisible();
  });

  test('should load creating skills page', async ({ page }) => {
    await page.goto('/docs/creating-skills');
    
    await expect(page.getByRole('heading', { name: /creating skills/i })).toBeVisible();
  });

  test('should load CLI reference page', async ({ page }) => {
    await page.goto('/docs/cli');
    
    await expect(page.getByRole('heading', { name: /cli/i })).toBeVisible();
  });

  test('should load SDK reference page', async ({ page }) => {
    await page.goto('/docs/sdk');
    
    await expect(page.getByRole('heading', { name: /sdk/i })).toBeVisible();
  });
});

test.describe('Pricing Page', () => {
  test('should load pricing page', async ({ page }) => {
    await page.goto('/pricing');
    
    await expect(page.getByRole('heading', { name: /pricing/i })).toBeVisible();
  });

  test('should display pricing tiers', async ({ page }) => {
    await page.goto('/pricing');
    
    await expect(page.getByText('Free')).toBeVisible();
    await expect(page.getByText('Pro')).toBeVisible();
    await expect(page.getByText('Enterprise')).toBeVisible();
  });

  test('should have call-to-action buttons', async ({ page }) => {
    await page.goto('/pricing');
    
    await expect(page.getByRole('link', { name: /get started/i })).toBeVisible();
  });
});
