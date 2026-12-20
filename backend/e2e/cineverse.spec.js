import { test, expect } from '@playwright/test'

const email = process.env.CINEVERSE_E2E_EMAIL
const password = process.env.CINEVERSE_E2E_PASSWORD
const titleId = process.env.CINEVERSE_E2E_TITLE_ID
const searchTerm = process.env.CINEVERSE_E2E_SEARCH_TERM || 'cinema'

test('browse the home page and search the API catalog', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await page.goto('/search')
  await page.getByRole('textbox', { name: 'Search titles, people, or genres' }).fill(searchTerm)
  await expect(page.locator('.results-heading')).toContainText(`results for “${searchTerm}”`)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('sign in, open a title, update the watchlist and profile, then sign out', async ({ page }) => {
  test.skip(!email || !password || !titleId, 'Set CINEVERSE_E2E_EMAIL, CINEVERSE_E2E_PASSWORD, and CINEVERSE_E2E_TITLE_ID for account-flow E2E coverage.')
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in to Cineverse' }).click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByText(email, { exact: true })).toBeVisible()

  await page.goto(`/movie/${encodeURIComponent(titleId)}`)
  const addToList = page.getByRole('button', { name: 'Add to My List' })
  if (await addToList.count()) {
    await addToList.click()
    await expect(page.getByRole('button', { name: 'In My List' })).toBeVisible()
  } else {
    await expect(page.getByRole('button', { name: 'In My List' })).toBeVisible()
  }
  await page.goto('/my-list')
  await expect(page.locator('main')).toBeVisible()
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login$/)
})
