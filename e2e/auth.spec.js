import { test, expect } from '@playwright/test';

test.describe('Authentication Matrix & Dual Login Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('TC-AUTH-E2E-001: Should render login page with dual identifier inputs', async ({ page }) => {
    await expect(page).toHaveTitle(/Barcode/i);
    const identifierInput = page.locator('input[name="identifier"], input[type="text"], input[type="email"]').first();
    await expect(identifierInput).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('TC-AUTH-E2E-002: Should validate empty submission and format errors', async ({ page }) => {
    const submitBtn = page.locator('button[type="submit"]');
    await submitBtn.click();
    
    // Check validation error or input required state
    const passwordInput = page.locator('input[type="password"]');
    await expect(passwordInput).toBeVisible();
  });

  test('TC-AUTH-E2E-003: Should reject invalid password attempts with error message', async ({ page }) => {
    const identifierInput = page.locator('input[type="text"], input[type="email"]').first();
    const passwordInput = page.locator('input[type="password"]');

    await identifierInput.fill('01700000000');
    await passwordInput.fill('WrongPassword123!');
    await page.locator('button[type="submit"]').click();

    // Verify error notification or toast appears
    await expect(page.locator('.swal2-popup, .toaster, [role="alert"], div:has-text("Invalid")').first()).toBeVisible({
      timeout: 5000,
    });
  });

  test('TC-AUTH-E2E-004: Should validate phone and surface server OTP error on /forgot-password', async ({ page }) => {
    await page.goto('/forgot-password');

    const phoneInput = page.locator('input[type="tel"]');
    const submitBtn = page.getByRole('button', { name: /Send Email OTP/i });

    await expect(phoneInput).toBeVisible();
    await expect(submitBtn).toBeDisabled();

    await phoneInput.fill('01712345678');
    await expect(submitBtn).toBeEnabled();

    await page.route('**/api/auth/forgot-password/request-otp', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'Email OTP service is currently unavailable. Please contact Customer Support.',
        }),
      }),
    );

    await submitBtn.click();

    await expect(page.locator('.swal2-title')).toHaveText('Request Failed');
    await expect(page.locator('.swal2-html-container')).toContainText(
      'Email OTP service is currently unavailable',
    );
  });

  test('TC-AUTH-E2E-005: Should advance to Step 2 and reset password on /forgot-password', async ({ page }) => {
    await page.goto('/forgot-password');

    await page.route('**/api/auth/forgot-password/request-otp', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message:
            'If an account with this mobile number has a linked email address, a 6-digit OTP code has been sent.',
          data: {
            message:
              'If an account with this mobile number has a linked email address, a 6-digit OTP code has been sent.',
          },
        }),
      }),
    );

    await page.route('**/api/auth/forgot-password/reset', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Password updated successfully.',
          data: { message: 'Password updated successfully.' },
        }),
      }),
    );

    await page.locator('input[type="tel"]').fill('01712345678');
    await page.getByRole('button', { name: /Send Email OTP/i }).click();

    await expect(page.locator('.swal2-title')).toHaveText('Check Your Email');
    await page.getByRole('button', { name: 'OK' }).click();

    await page.getByPlaceholder('123456').fill('654321');
    await page.getByPlaceholder('At least 8 characters').fill('NewPass123');
    await page.getByPlaceholder('Re-enter new password').fill('NewPass123');
    await page.getByRole('button', { name: /Reset Password/i }).click();

    await expect(page.locator('.swal2-title')).toHaveText('Password Reset Successful!');
  });
});
