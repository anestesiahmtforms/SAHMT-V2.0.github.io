import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('FH only loads staff for an open editor and retains selection while the catalog loads',async()=>{
 const main=(await readFile(new URL('../src/main.js',import.meta.url),'utf8')).replaceAll('\r','');
 const begin=main.indexOf("    const entry = document.querySelector('#label-entry-dialog');");
 const observer=main.slice(begin,main.indexOf('\n    return;',begin));
 const loader=main.slice(main.indexOf('async function loadLabelStaffCatalog()'),main.indexOf('function updateLabelEntryFields('))
  .replace("await import('./data.js')","window.fixture");
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage();
  await page.setContent('<dialog id="label-entry-dialog"><form data-module-form="labels"><input name="staffSiglas"><div id="label-staff-options"></div><span id="label-staff-catalog-note"></span></form></dialog>');
  await page.addScriptTag({content:`let loadedLabelStaffSiglas=[],session={user:{uid:'actor'}};
    window.calls=[];window.fixture={listLabelStaffSiglas:({uid})=>new Promise(resolve=>{calls.push(uid);window.reply=resolve;})};
    ${loader}\n${observer}`});
  assert.deepEqual(await page.evaluate(()=>window.calls),[]);
  await page.evaluate(()=>{setLabelStaffSiglas(['AA']);entry.showModal();});
  await page.waitForFunction(()=>window.calls.length===1);
  await page.evaluate(()=>{entry.close();setLabelStaffSiglas(['BB']);entry.showModal();window.reply(['AA','BB']);});
  await page.locator('[data-sigla="BB"][aria-pressed="true"]').waitFor({timeout:4000});
  assert.equal(await page.locator('input').inputValue(),'BB');
  await page.evaluate(()=>{entry.close();entry.showModal();});
  assert.deepEqual(await page.evaluate(()=>window.calls),['actor']);
  await page.evaluate(()=>{const o=document.querySelector('#label-staff-options');delete o.dataset.catalog;loadLabelStaffCatalog();});
  await page.waitForFunction(()=>window.calls.length===2);
  await page.evaluate(()=>{session.user.uid='someone-else';window.reply(['CC']);});
  assert.equal(await page.locator('[data-sigla="CC"]').count(),0);
 }finally{await browser.close();}
});
