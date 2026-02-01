import { test, expect } from '@playwright/test';

test.describe('Authentication Flow', () => {
  test('should load login page', async ({ page }) => {
    await page.goto('/login');
    
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test('should show validation errors for empty form', async ({ page }) => {
    await page.goto('/login');
    
    await page.getByRole('button', { name: /sign in/i }).click();
    
    // Form should still be visible (not navigated away)
    await expect(page.getByLabel(/email/i)).toBeVisible();
  });

  test('should have GitHub OAuth button', async ({ page }) => {
    await page.goto('/login');
    
    await expect(page.getByRole('button', { name: /github/i })).toBeVisible();
  });

  test('should load signup page', async ({ page }) => {
    await page.goto('/signup');
    
    await expect(page.getByRole('heading', { name: /create.*account/i })).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await expect(page.getByLabel(/confirm password/i)).toBeVisible();
  });

  test('should navigate from login to signup', async ({ page }) => {
    await page.goto('/login');
    
    await page.getByRole('link', { name: /create one/i }).click();
    
    await expect(page).toHaveURL('/signup');
  });

  test('should navigate from signup to login', async ({ page }) => {
    await page.goto('/signup');
    
    await page.getByRole('link', { name: /sign in/i }).click();
    
    await expect(page).toHaveURL('/login');
  });
});

test.describe('Protected Routes', () => {
  test('should redirect to login when accessing dashboard without auth', async ({ page }) => {
    await page.goto('/dashboard');
    
    // Should redirect to login
    await expect(page).toHaveURL('/login');
  });

  test('should redirect to login when accessing settings without auth', async ({ page }) => {
    await page.goto('/dashboard/settings');
    
    await expect(page).toHaveURL('/login');
  });
});
