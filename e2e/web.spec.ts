import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('overview is responsive and has no serious accessibility violations', async ({ page }) => {
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { name: '지금 무엇이 관찰되었는지' })).toBeVisible();
  await expect(page.getByText('5 개 합성 자산')).toBeVisible();

  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(
    accessibility.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious',
    ),
  ).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(documentWidth).toBe(390);
  await expect(page.getByRole('link', { name: '개인정보' })).toBeVisible();
});

test('witness sharing is off by default, previews minimal data, submits once, and retracts', async ({
  page,
}) => {
  let witnessPostCount = 0;
  let witnessPostBody: string | null = null;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/witnesses')) {
      witnessPostCount += 1;
      witnessPostBody = request.postData();
    }
  });

  await page.goto('/#/nearby');
  const firstAsset = page.getByRole('article').filter({ hasText: 'Demo Elevator A' });
  await firstAsset.getByRole('button', { name: '관찰 보고하기' }).click();
  await firstAsset.getByRole('radio', { name: '운행 중', exact: true }).check();
  await firstAsset.getByRole('button', { name: '내 위치로 범위 확인' }).click();
  await expect(firstAsset.getByText(/정확한 좌표는 즉시 폐기/u)).toBeVisible();
  await firstAsset.getByRole('button', { name: '공유 데이터 미리보기 만들기' }).click();

  const submit = firstAsset.getByRole('button', { name: '이 관찰 공유하기' });
  await expect(submit).toBeDisabled();
  expect(witnessPostCount).toBe(0);
  const preview = await firstAsset.locator('.payload-preview pre').textContent();
  expect(preview).not.toContain('"latitude"');
  expect(preview).not.toContain('"longitude"');
  expect(preview).not.toMatch(/"deleteToken"\s*:/u);
  expect(preview).toContain('deleteTokenHash');

  await firstAsset.getByRole('checkbox', { name: '집계 관찰 공유' }).check();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(firstAsset.getByText(/관찰이 접수되었습니다/u)).toBeVisible();
  await expect(firstAsset.getByText('최근 관찰자 1명')).toBeVisible();
  expect(witnessPostCount).toBe(1);
  expect(witnessPostBody).not.toContain('"latitude"');
  expect(witnessPostBody).not.toContain('"longitude"');
  expect(witnessPostBody).not.toMatch(/"deleteToken"\s*:/u);

  await page.getByRole('link', { name: '개인정보' }).click();
  const receiptSection = page.locator('.receipts-section');
  await expect(receiptSection.getByRole('button', { name: '철회' })).toBeVisible();
  await receiptSection.getByRole('button', { name: '철회' }).click();
  await expect(page.getByText('로컬에 보관된 삭제 영수증이 없습니다.')).toBeVisible();
  await expect(page.getByText(/관찰을 철회하고/u)).toBeVisible();
});
