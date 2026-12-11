import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('Coordenação Clínica separa educação e criação, inclusive no celular',async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.setContent('<div class="app-shell"><dialog class="management-area-dialog"><header>Coordenação Clínica</header><div class="management-area-dialog__body"><details class="quick-form" open><summary>Nova atividade</summary><form><select id="activity-area"><option>area-coordenacao-clinica</option></select><input name="title"></form></details><section id="management-area-detail">Atividades</section></div><footer class="management-area-dialog__footer"><form><button>VOLTAR</button></form></footer></dialog></div>');
    for(const path of ['src/styles.css','src/management-cards.css'])await page.addStyleTag({path});
    const code=await readFile('src/clinical-education.js','utf8');
    await page.evaluate(async code=>{
      const {configureClinicalArea}=await import(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));
      const area=document.querySelector('dialog');
      window.configure=(enable,write=true)=>configureClinicalArea(area,area.querySelector('section'),write?area.querySelector('details form'):null,enable);
      area.showModal();
      window.configure(true);
    },code);
    const menu=page.locator('.clinical-education');
    for(const [width,height] of [[320,568],[1280,800]]){
      await page.setViewportSize({width,height});
      await page.locator('[data-clinical-education] > button').click();
      const box=await menu.boundingBox();
      assert.ok(Math.abs(box.x+box.width/2-width/2)<2&&Math.abs(box.y+box.height/2-height/2)<2);
      assert.ok(await menu.evaluate(node=>node.scrollWidth<=node.clientWidth));
      for(const option of ['INSTITUCIONAL','EQUIPE']){
        await menu.getByRole('button',{name:'EDUCAÇÃO CONTINUADA '+option}).click();
        assert.ok(await menu.locator('p').isVisible());
        await menu.locator('footer button').click();
        assert.equal(await menu.locator('h2').textContent(),'EDUCAÇÃO CONTINUADA');
      }
      await menu.locator('footer button').click();
      assert.equal(await menu.isVisible(),false);
      assert.equal(await page.locator('.clinical-area').isVisible(),true);
    }
    const create=page.locator('.clinical-area > footer > button');
    assert.equal(await page.locator('input').isVisible(),false);
    await create.click();
    assert.ok(await page.locator('input').evaluate(el=>el===document.activeElement));
    await create.click();
    await page.evaluate(()=>window.configure(false));
    assert.equal(await page.locator('[data-clinical-education]').count(),0);
    assert.ok(await page.locator('summary').isVisible());
    await page.evaluate(()=>{document.querySelector('details').remove();window.configure(true,false);});
    assert.equal(await create.count(),0);
    await page.locator('[data-clinical-education] > button').click();
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(),false);
  }finally{await browser.close();}
});
