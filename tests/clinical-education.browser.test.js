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
      window.configure=(enable,write=true,access={institutional:true})=>configureClinicalArea(area,area.querySelector('section'),write?area.querySelector('details form'):null,enable,null,access);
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
    await page.evaluate(()=>window.configure(true,true,{institutional:true,educationOnly:true}));
    assert.equal(await create.count(),0);
    await page.locator('[data-clinical-education] > button').click();
    assert.deepEqual(await menu.locator('.clinical-options button:visible').allTextContents(),['EDUCAÇÃO CONTINUADA INSTITUCIONAL','EDUCAÇÃO CONTINUADA EQUIPE']);
    await menu.locator('footer button').click();
    await page.evaluate(()=>{document.querySelector('details').remove();window.configure(true,false,{institutional:false});});
    assert.equal(await create.count(),0);
    await page.locator('[data-clinical-education] > button').click();
    assert.deepEqual(await menu.locator('.clinical-options button:visible').allTextContents(),['EDUCAÇÃO CONTINUADA EQUIPE']);
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(),false);
  }finally{await browser.close();}
});

test('institucional cadastra e registra presença pelo celular e volta ao menu',async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:320,height:568}});
    await page.route('https://fixture.test/**',async route=>{
      const file=new URL(route.request().url()).pathname.slice(1);
      if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div class="app-shell"><dialog class="management-area-dialog"><div class="management-area-dialog__body"><section></section></div><footer></footer></dialog></div>'});
      if(!['clinical-education.js','institutional-education.js','communication-notice-text.js'].includes(file))return route.abort();
      await route.fulfill({contentType:'text/javascript',body:await readFile('src/'+file)});
    });
    await page.goto('https://fixture.test/');
    for(const path of ['src/styles.css','src/management-cards.css'])await page.addStyleTag({path});
    await page.evaluate(async()=>{
      const {configureClinicalArea}=await import('/clinical-education.js');
      const dialog=document.querySelector('dialog');
      dialog.showModal();
      const people=[{name:'Pessoa A',uid:'a',group:'team'},{name:'Pessoa B',uid:'b',group:'resident'}];
      window.calls=[];
      configureClinicalArea(dialog,dialog.querySelector('section'),null,true,async(action,input)=>{
        calls.push({action,input});
        if(action==='CLINICAL_TEAM_LIST')return {items:[],manage:true,today:'2026-12-11'};
        action=action.replace('CLINICAL_TEAM_','CLINICAL_');
        if(action==='CLINICAL_LIST')return {items:[],manage:true,today:'2026-12-11',annual:{year:2026,manage:true,
          courses:Array.from({length:12},(_,i)=>'Curso '+(i+1)),people:[{name:'Participante',group:'team',raw:15,counted:12,credited:12},{name:'Outra pessoa',group:'resident',raw:6,counted:6,credited:6}]}};

        if(action==='CLINICAL_ROSTER')return {people};
        if(action==='CLINICAL_CREATE')return window.record={...input,version:1,people:people.map(p=>({...p,at:null}))};
        return {...record,version:2,people:record.people.map(p=>({...p,at:input.present.includes(p.uid)?Date.now():null}))};
      },{institutional:true});
    });
    page.setDefaultTimeout(5000);
    const button=name=>page.getByRole('button',{name,exact:true}).click();
    await button('Educação Continuada');
    await button('EDUCAÇÃO CONTINUADA INSTITUCIONAL');
    await page.locator('.clinical-annual').waitFor();
    assert.equal(await page.locator('.clinical-annual ol li').count(),25);
    assert.deepEqual(await page.locator('.clinical-annual summary').allTextContents(),['Efetivos (1)','Residentes (1)']);
    assert.deepEqual(await page.locator('.clinical-indices span').allTextContents(),['12/12 · 100%','6/12 · 50%','18/24 · 75%']);
    for(const [width,height] of [[1280,800],[320,568]]){
      await page.setViewportSize({width,height});
      const catalog=page.locator('.clinical-catalog');
      const dialog=await page.locator('.clinical-education').boundingBox();
      assert.ok(Math.abs((await catalog.boundingBox()).height-dialog.height/3)<2);
      assert.ok(await catalog.locator('[role=region]').evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth<=el.clientWidth));
      assert.equal(await catalog.locator('li').last().textContent(),'Siglas perigosas');
    }
    assert.equal(await page.locator('.clinical-participation > :last-child').getAttribute('class'),'clinical-indices');
    assert.match(await page.locator('.clinical-annual ul').first().innerText(),/12\/12.*100%[\s\S]*15 participações.*12 pontos/);
    await button('Cadastrar treinamento');
    await page.locator('[name=title]').fill('<b>Teste</b>');
    await button('Selecionar todos');
    await button('Cadastrar treinamento');
    await page.getByText('0 de 2 presentes',{exact:false}).waitFor();
    assert.equal(await page.locator('article b').count(),0);
    await button('Acompanhar participação');
    await page.locator('[value=a]').check();
    assert.ok(await page.locator('.clinical-institutional').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await button('Salvar presenças');
    await page.getByText('1 de 2 presentes · 50%').waitFor();
    assert.deepEqual(await page.evaluate(()=>calls.at(-1).input.present),['a']);
    await button('VOLTAR');
    await button('EDUCAÇÃO CONTINUADA EQUIPE');
    await page.getByText('Nenhum treinamento disponível.').waitFor();
    assert.equal(await page.locator('.clinical-annual').count(),0);
    await button('Cadastrar treinamento');
    await page.locator('[name=title]').fill('Oficina da equipe');
    await button('Selecionar todos');
    await button('Cadastrar treinamento');
    await button('Acompanhar participação');
    await page.locator('[value=b]').check();
    await button('Salvar presenças');
    await page.getByText('1 de 2 presentes · 50%').waitFor();
    assert.deepEqual(await page.locator('.clinical-annual summary').allTextContents(),['Efetivos · 0/1 · 0%','Residentes · 1/1 · 100%']);
    assert.deepEqual(await page.evaluate(()=>calls.slice(-4).map(c=>c.action)),['CLINICAL_TEAM_LIST','CLINICAL_TEAM_ROSTER','CLINICAL_TEAM_CREATE','CLINICAL_TEAM_ATTENDANCE']);
    await button('VOLTAR');
    await button('EDUCAÇÃO CONTINUADA INSTITUCIONAL');
    await page.locator('.clinical-catalog').waitFor();
    assert.equal(await page.locator('.clinical-catalog ol').count(),2);
    assert.equal(await page.getByText('Oficina da equipe').count(),0);
  }finally{await browser.close();}
});
