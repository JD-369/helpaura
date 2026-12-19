// Exercise the same saved-address path used on both phones without network calls.
export async function saveAddress(page,address,nickname='Home'){
  const act=key=>page.locator('[data-act="'+key+'"]').last().click()
  await act('modal:location')
  await act('modal:manage-places')
  await page.fill('#set-location [name=nickname]',nickname)
  await page.fill('#set-location [name=address]',address)
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort())
  await act('pick-pin')
  await page.locator('#trip-map .street-map').click({position:{x:160,y:120}})
  await page.locator('[data-save-pin]').click()
  await page.locator('#set-location button[type=submit]').click()
  await page.locator('.location-text').filter({hasText:nickname}).waitFor()
}
