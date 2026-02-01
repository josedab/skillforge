import { test, expect } from '@playwright/test';

test.describe('Home Page', () => {
  test('should load landing page with featured skills', async ({ page }) => {
    await page.goto('/');
    
    await expect(page).toHaveTitle(/SkillForge/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('should have navigation links', async ({ page }) => {
    await page.goto('/');
    
    await expect(page.getByRole('link', { name: /browse skills/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /documentation/i })).toBeVisible();
  });
});

test.describe('Skills Browse', () => {
  test('should load skills page', async ({ page }) => {
    await page.goto('/skills');
    
    await expect(page.getByRole('heading', { name: /skills/i })).toBeVisible();
  });

  test('should have search functionality', async ({ page }) => {
    await page.goto('/skills');
    
    const searchInput = page.getByPlaceholder(/search/i);
    await expect(searchInput).toBeVisible();
    
    await searchInput.fill('github');
    await expect(searchInput).toHaveValue('github');
  });
});
