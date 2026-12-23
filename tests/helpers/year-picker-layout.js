import assert from 'node:assert/strict';

export async function assertYearLayout(page, entry) {
  const controls = page.locator('.qm-controls');
  const box = await controls.boundingBox();
  const row = await controls.locator('.sahmt-year').boundingBox();
  const select = await controls.locator('.sahmt-year :is(select,input)').boundingBox();
  const button = await entry.boundingBox();
  const center = box.x + box.width / 2;
  const diagnostic = JSON.stringify({box, row, select, button});
  assert.ok(Math.abs(select.x + select.width / 2 - (row.x + row.width / 2)) < 1, diagnostic);
  assert.ok(Math.abs(select.height - button.height) < 1, diagnostic);
  if (box.width >= 416 && !await controls.evaluate(node=>node.classList.contains('strategic-year-controls'))) {
    assert.ok(row.x + row.width < button.x && Math.abs(select.y - button.y) < 1, diagnostic);
    assert.ok(Math.abs((row.x + button.x + button.width) / 2 - center) < 1, diagnostic);
  } else {
    assert.ok(row.y + row.height < button.y, diagnostic);
    for (const item of [row, button]) assert.ok(Math.abs(item.x + item.width / 2 - center) < 1, diagnostic);
  }
}
