// Exercise the same saved-address path used on both phones without network calls.
export async function saveAddress(page,address,nickname='Home'){
  const act=key=>page.locator('[data-act="'+key+'"]').last().click()
  await act('modal:location')
  await act('modal:manage-places')
  await page.fill('#set-location [name=nickname]',nickname)
  await page.fill('#set-location [name=address]',address)
  await act('pick-pin')
  await page.fill('#trip-map input','10.00000, 76.00000')
  await page.locator('[data-find]').click()
  await page.locator('[data-save-pin]').click()
  await page.locator('#set-location button[type=submit]').click()
  await page.locator('.location-text').filter({hasText:nickname}).waitFor()
}
