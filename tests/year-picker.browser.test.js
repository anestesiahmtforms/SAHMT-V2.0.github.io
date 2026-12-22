import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {chromium, webkit} from 'playwright';
import {currentSahmtYear} from '../src/year-picker.js';

const source = readFileSync(new URL('../src/year-picker.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('A virada de ano segue o horário de São Paulo', () => {
  assert.equal(currentSahmtYear(new Date('2027-01-01T02:59:59Z')), 2026);
  assert.equal(currentSahmtYear(new Date('2027-01-01T03:00:00Z')), 2027);
});

for (const engine of [chromium, webkit]) {
  test('Seletor de ano em consultas, cadastros e importações com ' + engine.name(), async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.clock.setFixedTime(new Date('2026-07-01T12:00:00Z'));
    await page.setContent(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
      <style>${styles}</style><main class="app-shell"><form>
      <label>Exercício<select name="year">
        <option>2029</option><option disabled>2028</option><option>2026</option>
        <option>2025</option><option>2027</option></select></label>
      <label>Ano confirmado do histórico<input name="report" type="number" min="1900" max="2200"></label>
      <label>Campanha<select disabled><option>2025</option><option>2026</option></select></label>
      <button>Confirmar</button></form></main></html>`);
    await page.addScriptTag({type: 'module', content: source + `
      window.attach = attachYearPicker;
      window.events = [];
      for (const field of document.querySelectorAll('select, input')) attachYearPicker(field, {startCurrent: field.name === 'year'});
      for (const name of ['input','change','submit']) document.addEventListener(name, e => {
        e.preventDefault();
        window.events.push([name, e.target.value]);
      });
    `});
    const year = page.getByRole('combobox', {name:'Exercício'});
    const numeric = page.getByRole('spinbutton', {name:'Ano confirmado do histórico'});
    const rows = page.locator('.sahmt-year');
    const before = i => rows.nth(i).getByRole('button', {name:'Ano anterior'});
    const after = i => rows.nth(i).getByRole('button', {name:'Ano seguinte'});
    await before(0).waitFor();
    const notice = page.locator('.sahmt-year-notice').first();
    assert.equal(await numeric.inputValue(), '');
    assert.equal(await year.inputValue(), '2026');
    assert.equal(await notice.isVisible(), false);
    assert.equal(await page.locator('.sahmt-year-notice').nth(1).textContent(), 'Ano atual 2026');
    assert.equal(await before(2).isDisabled(), true);
    assert.equal(await after(2).isDisabled(), true);
    assert.deepEqual(await page.evaluate(() => window.events), []);
    for (const [width, height] of [[320,568],[390,844],[740,360],[1280,850]]) {
      await page.setViewportSize({width, height});
      assert.ok(await rows.evaluateAll(rows => rows.every(row => {
        const [previous, field, next] = Array.from(row.children, child => child.getBoundingClientRect());
        const label = row.parentElement.querySelector('label').getBoundingClientRect();
        const center = field.x + field.width / 2;
        return previous.width >= 44 && next.width >= 44 && previous.height >= 44 &&
          previous.right < field.left && next.left > field.right && next.right <= innerWidth &&
          previous.left >= 0 && Math.abs(center - (previous.left + next.right) / 2) < 1 &&
          Math.abs(center - (label.x + label.width / 2)) < 1 && label.bottom <= field.top;
      })), String(width));
    }
    await after(0).click();
    assert.deepEqual(await page.evaluate(() => window.events), [['input','2027'],['change','2027']]);
    assert.equal(await notice.innerText(), 'Data futura · Ano atual 2026');
    assert.equal(await year.evaluate(el => getComputedStyle(el).color), 'rgb(166, 17, 33)');
    await after(0).click();
    assert.equal(await year.inputValue(), '2029');
    assert.equal(await after(0).isDisabled(), true);
    await before(0).click();
    assert.equal(await year.inputValue(), '2027');
    await year.selectOption('2025');
    assert.equal(await notice.innerText(), 'Data passada · Ano atual 2026');
    await after(0).click();
    assert.equal(await notice.isVisible(), false);
    assert.equal(await year.evaluate(el => getComputedStyle(el).color), 'rgb(18, 52, 76)');
    await year.selectOption('2025');
    assert.equal(await before(0).isDisabled(), true);
    await year.evaluate(field => { field.disabled = true; window.attach(field); });
    assert.equal(await after(0).isDisabled(), true);
    assert.equal(await rows.count(), 3);
    await numeric.fill('2199');
    await numeric.press('Tab');
    await after(1).click();
    assert.equal(await numeric.inputValue(), '2200');
    assert.equal(await page.locator('.sahmt-year-notice').nth(1).innerText(), 'Data futura · Ano atual 2026');
    assert.equal(await after(1).isDisabled(), true);
    await numeric.fill('1900');
    assert.equal(await before(1).isDisabled(), true);
    await numeric.fill('');
    await numeric.press('Tab');
    assert.equal(await numeric.inputValue(), '');
    assert.equal(await page.evaluate(() => window.events.some(([type]) => type === 'submit')), false);
  });
}
