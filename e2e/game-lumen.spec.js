'use strict';

const { test, expect } = require('@playwright/test');

test('LUMEN opens from the catalogue and keeps the flight after reload', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/games/');
    await page.getByRole('link', { name: /LUMEN/ }).click();
    await expect(page).toHaveTitle('LUMEN');
    await page.getByText('Играть', { exact: true }).click();
    await page.getByText('Начать забег').click();
    await expect(page.getByText(/Волна 1\s*\//i)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Пауза' })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Продолжить', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
});
