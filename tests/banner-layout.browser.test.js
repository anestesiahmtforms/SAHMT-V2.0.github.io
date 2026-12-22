import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {chromium, webkit} from 'playwright';

const guide = readFileSync(new URL('../docs/novos-modulos.md', import.meta.url), 'utf8');
const example = guide.match(/<dialog class="sahmt-banner"[\s\S]*?<\/dialog>/)?.[0];
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

for (const engine of [chromium, webkit]) {
  test('Modelo de banner centralizado com retorno sempre visível em ' + engine.name(), async t => {
    assert.ok(example, 'O guia deve conter um exemplo utilizável.');
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>' +
      styles + '</style><main class="app-shell">' + example + '</main></html>');
    const dialog = page.getByRole('dialog', {name: 'Pesquisas da equipe'});
    const back = page.getByRole('button', {name: 'Voltar'});
    for (const [width, height] of [[320, 568], [390, 844], [740, 360], [1280, 850]]) {
      await page.setViewportSize({width, height});
      await page.evaluate(() => document.querySelector('dialog').showModal());
      const layout = await dialog.evaluate(el => {
        const rect = node => node.getBoundingClientRect();
        const panel = rect(el), title = rect(el.querySelector('h2'));
        const body = el.querySelector('.sahmt-banner-body');
        const [first, second] = [...body.children].map(rect);
        const center = r => Math.abs(r.left + r.width / 2 - innerWidth / 2);
        return {
          x: center(panel), y: Math.abs(panel.top + panel.height / 2 - innerHeight / 2),
          title: center(title), back: center(rect(el.querySelector('footer button'))),
          gap: second.top - first.bottom, compact: panel.height < Math.min(innerHeight, 390)
        };
      });
      for (const key of ['x', 'y', 'title', 'back']) assert.ok(layout[key] < 2, key + ' ' + width);
      assert.ok(layout.gap >= 19 && layout.compact, JSON.stringify(layout));
      const body = dialog.locator('.sahmt-banner-body');
      const initial = await dialog.boundingBox();
      await body.evaluate(el => el.lastElementChild.remove());
      assert.ok((await dialog.boundingBox()).height < initial.height);
      await body.evaluate(el => {
        const button = el.firstElementChild;
        for (let i = 0; i < 15; i++) {
          const more = button.cloneNode(true);
          more.textContent = 'Consultar os resultados das atividades de ' + 'A'.repeat(50);
          el.append(more);
        }
      });
      const before = await back.boundingBox();
      assert.ok(before.y > 0 && before.y + before.height <= height);
      assert.ok(await body.evaluate(el => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop > 0 && el.scrollWidth <= el.clientWidth + 1 &&
          el.lastElementChild.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1;
      }));
      assert.deepEqual(await back.boundingBox(), before);
      await back.click();
      assert.equal(await dialog.count(), 0);
      await page.evaluate(html => { document.querySelector('main').innerHTML = html; }, example);
    }
  });
}
