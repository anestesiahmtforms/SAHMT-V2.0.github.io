import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
let server,browser,url;
before(async()=>{server=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0}});await server.listen();url=server.resolvedUrls.local[0]+'tests/fixtures/communication-obligation-banner.html';browser=await chromium.launch({headless:true,...(process.env.CI?{}:{channel:'msedge'})});});
after(async()=>{await browser?.close();await server?.close();});
async function pageFor(options={}){const page=await browser.newPage(options);page.setDefaultTimeout(10000);await page.goto(url,{timeout:30000});await page.locator('[data-obligation-banner]').waitFor();return page;}
const panel=page=>page.locator('[data-obligation-banner]');

test('Uma pasta pausada não bloqueia nem verifica a atividade e preserva a pendência',async()=>{
 const page=await pageFor();
 try{
  await page.evaluate(async()=>{
   await banner.refresh();
   fixture.paused=['training','climate'];
   banner.policyChanged();
   fixture.calls=[];
   await age(500);
  });
  assert.equal(await panel(page).count(),0);
  assert.equal(await page.locator('#general').evaluate(button=>button.closest('[inert]')===null),true);
  assert.deepEqual(await page.evaluate(()=>fixture.calls.map(call=>call.action)),['PENDING_ACTIVITIES']);
  await page.evaluate(async()=>{fixture.paused=['training'];banner.policyChanged();await banner.refresh();});
  assert.equal(await panel(page).locator('[data-open="new"]').count(),1);
  assert.equal(await panel(page).locator('[data-open="old"]').count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.calls.filter(call=>call.action==='VERIFY_ACTIVITY').map(call=>call.input.id)),['new']);
 }finally{await page.close();}
});

test('restaura a lista de treinamentos após recarregar e só muda a cor com confirmação',async()=>{
 const page=await pageFor();
 try {
  await page.evaluate(async()=>{
   fixture.items.push({...fixture.items[0],id:'second-training',activity:{...fixture.items[0].activity,title:'Segundo treinamento'}});
   await banner.refresh();
  });
  const first=panel(page).getByRole('button',{name:'Treinamento seguro · Pendente'});
  const second=panel(page).getByRole('button',{name:'Segundo treinamento · Pendente'});
  assert.ok((await first.boundingBox()).y<(await second.boundingBox()).y);
  assert.equal(await first.getAttribute('data-state'),'pending');
  assert.equal(await first.evaluate(button=>getComputedStyle(button).backgroundColor),'rgb(163, 33, 45)');
  await page.evaluate(async()=>{fixture.completed.push('old');await banner.refresh();});
  const completed=panel(page).getByRole('button',{name:'Treinamento seguro · Concluída'});
  assert.equal(await completed.getAttribute('data-state'),'completed');
  assert.equal(await completed.evaluate(button=>getComputedStyle(button).backgroundColor),'rgb(26, 102, 60)');
  assert.equal(await completed.isDisabled(),true);
  await page.goto(url+'?offline');
  await second.waitFor();
  await completed.waitFor();
  await page.evaluate(async()=>{
   fixture.items.push({...fixture.items[0],id:'second-training',activity:{...fixture.items[0].activity,title:'Segundo treinamento'}});
   fixture.fail=false;fixture.empty=true;await banner.refresh();
  });
  await second.waitFor();
  await page.evaluate(async()=>{banner.cleanup();fixture.fail=true;window.mount('other-user');});
  assert.equal(await panel(page).count(),0);
 }finally{await page.close();}
});

test('Cadastro Profissional dos Substitutos usa as 48 horas da convocação',async()=>{
 const page=await pageFor({viewport:{width:980,height:760}});
 try {
  await page.evaluate(async()=>{
   const publishAt=Date.parse('2026-11-27T12:00:00Z');
   fixture.now=publishAt;
   fixture.items=[{id:'activity-substitutes',publishAt,dueAt:publishAt+48*3600000,substituteConvocation:true,
    activity:{kind:'SURVEY',id:'professional',title:'Cadastro Profissional',cycle:'2026'}}];
   await banner.refresh();
  });
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  assert.match(await panel(page).locator('[data-deadline]').textContent(),/29\/11\/2026, 09:00/);
  await page.evaluate(async()=>{fixture.now=fixture.items[0].dueAt;await banner.refresh();});
  assert.equal(await panel(page).getAttribute('data-blocking'),'true');
  assert.equal((await panel(page).boundingBox()).width,980);
 } finally {await page.close();}
});

test('banner compacto mostra botões individuais e os caminhos na Home',async()=>{
 const page=await pageFor({viewport:{width:320,height:568}});try{
  const banner=panel(page);
  assert.deepEqual(await banner.locator('[data-state="pending"]').allTextContents(),['Treinamento seguro · Pendente','Pesquisa de Clima Organizacional · Pendente']);
  assert.deepEqual(await banner.locator('[data-path]').allTextContents(),['Home › Governança › Grupos de Gestão › Gestão de Documentos › Treinamento seguro','Home › Governança › ATIVIDADES E FERRAMENTAS › PESQUISAS › Pesquisa de Clima Organizacional']);
  assert.doesNotMatch(await banner.innerText(),/https:\/\/|link abaixo/);
  const box=await banner.boundingBox();
  assert.ok(Math.abs(box.width-288)<=1&&box.y>=0&&box.y+box.height<=568,JSON.stringify(box));
  for(const button of await banner.getByRole('button').all()){
   const bounds=await button.boundingBox();
   assert.ok(bounds.y>=box.y&&bounds.y+bounds.height<=box.y+box.height);
  }
  assert.equal(await banner.evaluate(el=>[el,el.querySelector('[data-activity-list]'),el.querySelector('.communication-obligation__content')]
   .some(part=>['auto','scroll'].includes(getComputedStyle(part).overflowY))),false);
  await banner.getByRole('button',{name:'Pesquisa de Clima Organizacional · Pendente'}).click();
  assert.deepEqual(await page.evaluate(()=>fixture.opens),['new']);
 }finally{await page.close();}
});
test('usa 90% da largura até o prazo definido e volta ao tamanho normal após mudança de prazo',async()=>{
 const page=await pageFor({viewport:{width:390,height:844}});try{
  await page.evaluate(()=>{fixture.items=[{...fixture.items[0],dueAt:fixture.now+6*3600000}];});
  await page.evaluate(()=>window.age(5));
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  assert.ok(Math.abs((await panel(page).boundingBox()).width-351)<=1);
  await page.evaluate(()=>window.age(6));
  assert.equal(await panel(page).getAttribute('data-blocking'),'true');
  const deadline=await panel(page).boundingBox();assert.equal(deadline.width,390);assert.equal(deadline.height,844);
  await page.evaluate(async()=>{fixture.items[0].dueAt=fixture.now+72*3600000;await banner.refresh();});
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  assert.ok(Math.abs((await panel(page).boundingBox()).width-351)<=1);
 }finally{await page.close();}
});

test('server-confirmed age, oldest priority and bounded request budget; no read or dismiss',async()=>{
 const page=await pageFor();try{
  assert.equal(await panel(page).locator('[data-open]').first().getAttribute('data-open'),'old');
  for(const [hours,stage] of [[0,0],[23,0],[24,1],[48,2],[72,3],[96,4],[119,4],[120,5]]){
   await page.evaluate(h=>window.age(h),hours);assert.equal(await panel(page).getAttribute('data-stage'),String(stage));
  }
  assert.equal(await panel(page).getByRole('button',{name:/fechar|dispensar/i}).count(),0);
  assert.equal(await page.evaluate(()=>fixture.calls.some(c=>/READ|MARK/.test(c.action))),false);
  assert.deepEqual(await page.evaluate(()=>[...new Set(fixture.calls.filter(c=>c.action==='VERIFY_ACTIVITY').map(c=>c.input.id))]),['old','new']);
  await page.evaluate(()=>{Date.now=()=>9999999999999;localStorage.setItem('obligation-clock','9999999999999');});
  await page.evaluate(()=>window.age(0));assert.equal(await panel(page).getAttribute('data-stage'),'0');
  await panel(page).getByRole('button',{name:'Pesquisa de Clima Organizacional · Pendente'}).click();
  assert.deepEqual(await page.evaluate(()=>fixture.opens),['new']);
  const requests=await page.evaluate(async()=>{banner.setActivityActive(null);fixture.items=Array.from({length:20},(_,i)=>({...fixture.items[0],id:'pending-'+i,publishAt:1700000000000+i}));fixture.calls=[];await banner.refresh();return fixture.calls.map(c=>c.action);});
  assert.equal(requests[0],'PENDING_ACTIVITIES');
  assert.ok(requests.slice(1).every(action=>action==='VERIFY_ACTIVITY')&&requests.length<=6);
 }finally{await page.close();}
});

test('phone pointer/touch and keyboard movement stay bounded; routes and native modal preserve access',async()=>{
 const page=await pageFor({viewport:{width:320,height:568},hasTouch:true});try{
  const handle=page.getByLabel(/Mover aviso/);await handle.focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowUp');
  const before=await panel(page).boundingBox();await handle.press('Shift+ArrowDown');const after=await panel(page).boundingBox();assert.ok(after.y>before.y);
  const drag=await handle.boundingBox();await page.mouse.move(drag.x+20,drag.y+10);await page.mouse.down();await page.mouse.move(2000,2000);await page.mouse.up();
  const touch=await page.context().newCDPSession(page),touchHandle=await handle.boundingBox();
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchHandle.x+30,y:touchHandle.y+15}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:1,y:1}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touch.detach();
  const bounds=await panel(page).boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=321&&bounds.y+bounds.height<=569,JSON.stringify(bounds));
  await page.evaluate(()=>{document.querySelector('#route').innerHTML='<button id="route-two">Outra rota</button>';document.querySelector('#native').showModal();});
  await panel(page).locator('xpath=ancestor::dialog[@id="native"]').waitFor();
  assert.equal(await panel(page).evaluate(el=>el.closest('dialog')?.id),'native');
  await page.evaluate(()=>{const second=document.createElement('dialog');second.id='second';second.innerHTML='<button>Segundo modal</button>';document.body.append(second);second.showModal();});
  await panel(page).locator('xpath=ancestor::dialog[@id="second"]').waitFor();
  await page.evaluate(()=>{const first=document.querySelector('#native');first.close();first.showModal();});
  await panel(page).locator('xpath=ancestor::dialog[@id="native"]').waitFor();
  await handle.focus();await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Treinamento seguro · Pendente');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
 }finally{await page.close();}
});

test('120h blocks general controls while the selected activity stays usable',async()=>{
 const page=await pageFor({viewport:{width:320,height:568}});try{
  await page.evaluate(()=>window.age(120));assert.equal(await panel(page).getAttribute('data-blocking'),'true');
  assert.equal(await page.locator('#route').evaluate(el=>el.inert),true);
  await page.evaluate(()=>document.querySelector('#general').click());assert.equal(await page.evaluate(()=>fixture.general),0);
  await panel(page).getByRole('button',{name:'Treinamento seguro · Pendente'}).click();
  await panel(page).waitFor({state:'hidden'});
  assert.equal(await page.locator('#route').evaluate(el=>el.inert),false);
  await page.locator('#activity-control').click();assert.equal(await page.evaluate(()=>fixture.submitted),1);
  await page.evaluate(()=>{fixture.completed=['old'];window.dispatchEvent(new Event('communication:activity-completed'));});
  await page.waitForFunction(()=>document.querySelector('[data-open="old"]')?.dataset.state==='completed');
  await panel(page).waitFor();
  await page.evaluate(()=>{document.querySelector('#native').close();banner.setActivityActive(null);});
  await panel(page).getByRole('button',{name:/Pesquisa de Clima.*Pendente/}).waitFor();
  await page.evaluate(async()=>{fixture.completed=['old','new'];await banner.refresh();});
  assert.equal(await panel(page).count(),0);assert.equal(await page.locator('#route').evaluate(el=>el.inert),false);
 }finally{await page.close();}
});

test('source failure preserves pending state and recovers; confirmed completion removes only its item',async()=>{
 const page=await pageFor();try{
  await page.evaluate(async()=>{fixture.fail=true;await banner.refresh();});await page.getByText(/Não foi possível verificar/).waitFor();assert.equal(await panel(page).locator('[data-state="pending"]').count(),2);
  await page.evaluate(()=>{fixture.fail=false;window.dispatchEvent(new Event('online'));});await page.getByText(/Não foi possível verificar/).waitFor({state:'hidden'});
  await page.evaluate(async()=>{fixture.unavailable=true;await banner.refresh();});await page.getByText(/Atividade indisponível/).waitFor();
  await page.evaluate(async()=>{fixture.unavailable=false;fixture.completed.push('old');window.dispatchEvent(new Event('communication:activity-completed'));});
  await panel(page).getByRole('button',{name:'Treinamento seguro · Concluída'}).waitFor();
  await page.evaluate(async()=>{fixture.completed.push('new');await banner.refresh();});assert.equal(await panel(page).count(),0);
 }finally{await page.close();}
});

test('a limpeza dos avisos remove itens já armazenados no aparelho e permite avisos futuros',async()=>{
 const page=await pageFor();try{
  await panel(page).getByRole('button',{name:/Treinamento seguro.*Pendente/}).waitFor();
  await page.evaluate(async()=>{fixture.dismissed=['old'];await banner.refresh();});
  assert.equal(await panel(page).locator('[data-open="old"]').count(),0);
  await panel(page).getByRole('button',{name:/Pesquisa de Clima.*Pendente/}).waitFor();
  await page.evaluate(async()=>{fixture.dismissed.push('new');await banner.refresh();});
  assert.equal(await panel(page).count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('sahmt:activity-obligations:v1:synthetic-user')),null);
 }finally{await page.close();}
});

test('cleanup suppresses late responses and old-session resume events',async()=>{
 const page=await pageFor();try{
  await page.evaluate(()=>{fixture.hold=true;window.pendingRefresh=banner.refresh();});await page.waitForFunction(()=>typeof fixture.release==='function');
  await page.evaluate(async()=>{banner.cleanup();fixture.current=false;fixture.release();await pendingRefresh;});assert.equal(await panel(page).count(),0);
  const count=await page.evaluate(()=>fixture.calls.length);await page.evaluate(()=>window.dispatchEvent(new Event('online')));assert.equal(await page.evaluate(()=>fixture.calls.length),count);
 }finally{await page.close();}
});

test('FF reúne eventos de retorno sem atrasar confirmações de atividade',async()=>{
 const page=await browser.newPage();
 try{
  await page.clock.install();
  await page.goto(url);
  await panel(page).waitFor();
  const count=()=>page.evaluate(()=>fixture.calls.filter(c=>c.action==='PENDING_ACTIVITIES').length);
  const resume=()=>page.evaluate(()=>{
   window.dispatchEvent(new Event('pageshow'));
   document.dispatchEvent(new Event('visibilitychange'));
   window.dispatchEvent(new Event('focus'));
  });
  const n=await count();
  await resume();assert.equal(await count(),n);
  await page.clock.fastForward(31000);
  await resume();await resume();
  assert.equal(await count(),n+1);
  await page.evaluate(()=>window.dispatchEvent(new Event('communication:activity-completed')));
  assert.equal(await count(),n+2);
 }finally{await page.close();}
});

test('Cadastro Profissional abre pela convocação e reaparece após sair sem enviar',async()=>{
 const page=await pageFor({viewport:{width:320,height:568},hasTouch:true});
 try{
  await page.evaluate(async()=>{
   fixture.items=[{...fixture.items[1],id:'activity-registration',activity:{kind:'SURVEY',id:'professional',title:'Cadastro Profissional - SAHMT',cycle:'2026'}}];
   await banner.refresh();
  });
  const open=panel(page).getByRole('button',{name:'Cadastro Profissional - SAHMT · Pendente',exact:true});
  await open.click();
  assert.deepEqual(await page.evaluate(()=>fixture.destination),{
   base:'/SAHMT-V2.0.github.io/',hash:'#/management-hub/professional/required/activity-registration'
  });
  await panel(page).waitFor({state:'hidden'});
  await page.locator('#activity-control').click();
  await page.evaluate(()=>{document.querySelector('#native').close();banner.setActivityActive(null);});
  await open.waitFor();
  await page.evaluate(()=>{
   fixture.completed.push('activity-registration');
   window.dispatchEvent(new Event('communication:activity-completed'));
  });
  await panel(page).waitFor({state:'detached'});
 }finally{await page.close();}
});

test('sexta-feira bloqueia a navegação até confirmar o Cadastro Profissional',async()=>{
 const page=await pageFor({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  await page.clock.install();
  const item=await page.evaluate(async()=>{
   const cutoff=Date.parse('2026-11-27T00:00:00-03:00');
   fixture.now=cutoff-500;
   const registration={id:'activity-registration',publishAt:cutoff-86400000,dueAt:cutoff+86400000,
    activity:{kind:'SURVEY',id:'professional',title:'Cadastro Profissional - SAHMT',cycle:'2026'}};
   fixture.items=[{...fixture.items[0],publishAt:cutoff-86400000},registration];
   await banner.refresh();
   return registration;
  });
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  await page.evaluate(()=>{fixture.now+=500;});
  await page.clock.runFor(550);
  const banner=panel(page);
  assert.equal(await banner.getAttribute('data-blocking'),'true');
  assert.deepEqual(await banner.locator('[data-open]:enabled').evaluateAll(buttons=>buttons.map(button=>button.dataset.open).sort()),[item.id,'old']);
  const bounds=await banner.boundingBox();
  assert.equal(bounds.width,390);
  assert.equal(bounds.height,844);
  await page.evaluate(()=>document.querySelector('#general').click());
  assert.equal(await page.evaluate(()=>fixture.general),0);
  await banner.getByRole('button',{name:'Cadastro Profissional - SAHMT · Pendente'}).click();
  await banner.waitFor({state:'hidden'});
  await page.evaluate(()=>{
   const feedback=document.createElement('dialog');
   feedback.id='save-feedback';
   feedback.innerHTML='<button>Confirmar</button>';
   document.querySelector('#native').append(feedback);
   feedback.showModal();
  });
  await page.getByRole('button',{name:'Confirmar'}).click();
  assert.equal(await banner.isVisible(),false);
  await page.evaluate(()=>{
   document.querySelector('#save-feedback').close();
   document.querySelector('#native').close();
   banner.setActivityActive(null);
  });
  await banner.waitFor();
  assert.equal(await banner.getAttribute('data-blocking'),'true');
  await page.goto(url+'?offline');
  await banner.waitFor();
  assert.equal(await banner.getAttribute('data-blocking'),'true');
  await page.evaluate(async item=>{
   fixture.fail=false;
   fixture.now=Date.parse('2026-11-27T00:00:00-03:00');
   fixture.items=[item];
   fixture.completed=[item.id];
   await banner.refresh();
  },item);
  assert.equal(await banner.count(),0);
  assert.equal(await page.locator('#route').evaluate(el=>el.inert),false);
 }finally{await page.close();}
});

for (const [affiliation, group, label] of [['resident','resident','Residentes'],['substitute','team','Equipe']]) {
 test('o banner epidemiológico abre o formulário para '+affiliation, async()=>{
  const page=await pageFor({viewport:{width:390,height:844}});
  try{
   await page.evaluate(async({affiliation,group})=>{
    const publishAt=Date.parse('2026-11-27T12:00:00Z');
    fixture.now=publishAt+48*3600000;
    fixture.epidemiologicalGroup=group;
    fixture.items=[{id:'activity-epidemiological',publishAt,dueAt:fixture.now,[affiliation+'Convocation']:true,
     activity:{kind:'SURVEY',id:'epidemiological',title:'Cadastro Epidemiológico SAHMT',cycle:'2026'}}];
    await banner.refresh();
   },{affiliation,group});
   assert.equal(await panel(page).getAttribute('data-blocking'),'true');
   await panel(page).getByRole('button',{name:'Cadastro Epidemiológico SAHMT · Pendente'}).click();
   await page.getByRole('heading',{name:label,exact:true}).waitFor({timeout:4000});
   assert.equal(await panel(page).isVisible(),false);
   await page.check('[name=consent]');
   await page.getByRole('button',{name:'Iniciar Pesquisa'}).click();
   const questions=page.locator('.survey-questions');
   assert.equal(await questions.isVisible(),true);
   await questions.evaluate(async dialog=>{
    const {EPIDEMIOLOGICAL_FIELDS}=await import('/src/registration-domain.js');
    for(const field of EPIDEMIOLOGICAL_FIELDS){
     if(field.id==='bmiBand')continue;
     const input=dialog.querySelector('[name="'+field.id+'"]');
     if(field.type==='checks')input.checked=true;
     else input.value=field.options[0][0];
    }
    dialog.querySelector('[data-local-weight]').value='70.2';
    dialog.querySelector('[data-local-height]').value='175';
   });
   await questions.getByRole('button',{name:'Enviar resposta'}).click();
   await page.waitForFunction(()=>fixture.epidemiologicalSubmission!=null);
   assert.equal(await page.evaluate(()=>fixture.epidemiologicalSubmission.group),group);
  }finally{await page.close();}
 });
}

test('o reenvio do Cadastro Profissional para a Equipe respeita o novo prazo de 48 horas',async()=>{
 const page=await pageFor({viewport:{width:390,height:844}});
 try{
  await page.evaluate(async()=>{
   const publishAt=Date.parse('2026-11-27T12:00:00Z');
   fixture.now=publishAt;
   fixture.items=[{id:'activity-team-renewal',publishAt,dueAt:publishAt+48*3600000,
    activity:{kind:'SURVEY',id:'professional',title:'Cadastro Profissional - SAHMT',cycle:'2026'}}];
   await banner.refresh();
  });
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  assert.match(await panel(page).locator('[data-deadline]').textContent(),/29\/11\/2026, 09:00/);
  await page.evaluate(async()=>{fixture.now=fixture.items[0].dueAt;await banner.refresh();});
  assert.equal(await panel(page).getAttribute('data-blocking'),'true');
  await panel(page).getByRole('button',{name:'Cadastro Profissional - SAHMT · Pendente'}).click();
  assert.equal(await panel(page).isVisible(),false);
 }finally{await page.close();}
});

test('as atividades reabertas ficam acessíveis antes da expansão em 4 de dezembro',async()=>{
 const page=await pageFor({viewport:{width:390,height:844}});
 try{
  await page.evaluate(async()=>{
   banner.cleanup();
   fixture.now=Date.parse('2026-12-04T05:59:00-03:00');
   fixture.items=[{id:'reopened-climate',publishAt:Date.parse('2026-11-30T12:00:00-03:00'),
    dueAt:Date.parse('2026-12-01T18:00:00-03:00'),
    activity:{kind:'SURVEY',id:'climate',title:'Pesquisa de Clima Organizacional',cycle:'2026'}}];
   window.mount('december-participant');
   await banner.refresh();
  });
  assert.equal(await panel(page).getAttribute('data-stage'),'0');
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  assert.equal(await panel(page).locator('[data-deadline]').isVisible(),false);
  assert.equal(await panel(page).getByRole('button',{name:/Pesquisa de Clima/}).isEnabled(),true);
  await page.evaluate(async()=>{fixture.now=Date.parse('2026-12-04T06:00:00-03:00');await banner.refresh();});
  assert.equal(await panel(page).getAttribute('data-stage'),'4');
  assert.equal(await panel(page).locator('[data-deadline]').isVisible(),true);
  assert.match(await panel(page).locator('[data-deadline]').textContent(),/07\/12\/2026, 18:00/);
  await page.evaluate(async()=>{
   fixture.now=Date.parse('2026-12-08T10:00:00-03:00');
   Object.assign(fixture.items[0],{deadlineAdjusted:true,dueAt:Date.parse('2026-12-08T16:00:00-03:00')});
   await banner.refresh();
  });
  assert.equal(await panel(page).getAttribute('data-blocking'),'false');
  assert.match(await panel(page).locator('[data-deadline]').textContent(),/08\/12\/2026, 16:00/);
 }finally{await page.close();}
});

test('A suspensão não exibe o cache nem mantém a tela bloqueada enquanto confirma a participação',async()=>{
 const page=await pageFor({viewport:{width:375,height:750}});
 try{
  await page.evaluate(async()=>{
   await age(500);
   banner.cleanup();
   localStorage.setItem('sahmt:activity-obligations:v1:synthetic-user',JSON.stringify({items:fixture.items,serverNow:fixture.now}));
   fixture.confirmBeforeDisplay=true;
   fixture.hold=true;
   fixture.disabled=true;
   fixture.empty=true;
   fixture.calls=[];
   mount();
  });
  assert.equal(await panel(page).count(),0);
  assert.equal(await page.evaluate(()=>!!localStorage.getItem('sahmt:activity-obligations:v1:synthetic-user')),true);
  await page.evaluate(async()=>{fixture.hold=false;fixture.release();await banner.refresh();});
  assert.equal(await panel(page).count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('sahmt:activity-obligations:v1:synthetic-user')),null);
  assert.equal(await page.locator('#general').evaluate(b=>!b.closest('[inert]')),true);
  assert.deepEqual(await page.evaluate(()=>fixture.calls.map(c=>c.action)),['PENDING_ACTIVITIES']);
 }finally{await page.close();}
});

test('ANE só consulta obrigações confirmadas do perfil e de pastas ativas',async()=>{
 const page=await pageFor();
 try{
  const count=await page.evaluate(async()=>{await banner.refresh();return banner.personalDeadlines()?.length;});
  assert.ok(count>0);
  assert.equal(await page.evaluate(()=>{fixture.paused=fixture.items.map(i=>i.activity.id);banner.policyChanged();return banner.personalDeadlines()?.length;}),0);
  assert.equal(await page.evaluate(async()=>{fixture.disabled=true;await banner.refresh();return banner.personalDeadlines();}),null);
 }finally{await page.close();}
});

test('ANE encaminha a pendência selecionada para o formulário sem enviar respostas',async()=>{
 const page=await pageFor({viewport:{width:390,height:844}});
 try{
  await page.evaluate(async()=>{
   const {mountLuna}=await import('/src/luna.js');
   const publishAt=Date.parse('2026-11-30T12:00:00Z');
   fixture.now=publishAt+3600000;
   fixture.epidemiologicalGroup='team';
   fixture.dismissed=fixture.items.map(i=>i.id);
   fixture.items=[{id:'activity-epidemiological',publishAt,dueAt:publishAt+86400000,
    activity:{kind:'SURVEY',id:'epidemiological',title:'Cadastro Epidemiológico SAHMT',cycle:'2026'}}];
   await banner.refresh();
   window.stopAne=mountLuna({uid:'synthetic-user',mode:'team',route:'home',active:()=>true,available:()=>true,
    activitySession:fixture,personal:()=>({items:[],nativeActivities:true})});
  });
  const root=page.locator('[data-luna]');
  await root.locator('#bubble[aria-label="Atividades pendentes"]').waitFor();
  await root.getByText('Vamos fazer agora?',{exact:true}).waitFor();
  await root.getByRole('button',{name:/Cadastro Epidemiológico SAHMT.*Abrir/}).click();
  await page.getByRole('heading',{name:'Equipe',exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>[fixture.opens,fixture.submitted,fixture.completed]),[['activity-epidemiological'],0,[]]);
 }finally{await page.close();}
});

test('ANE mantém o prazo nativo quando a Central falha, sem repetir a leitura FF',async()=>{
 const page=await pageFor({viewport:{width:390,height:844}});
 try{
  const calls=await page.evaluate(async()=>{
   const {mountLuna}=await import('/src/luna.js');
   fixture.fail=true;
   await banner.refresh();
   const count=fixture.calls.length;
   const native={id:'check',title:'Conferência local',dueAt:Date.now()+3600000,open(){}};
   window.stopAne=mountLuna({uid:'synthetic-user',mode:'team',route:'home',active:()=>true,available:()=>true,
    activitySession:fixture,personal:()=>({items:[],nativeActivities:true}),readActivities:async()=>[native]});
   return count;
  });
  const root=page.locator('[data-luna]');
  await root.locator('[data-id="check"]').waitFor();
  await root.locator('#status').evaluate(b=>b.click());
  await root.locator('[data-id="check"]').waitFor();
  const text=await root.locator('#bubble').innerText();
  assert.match(text,/Conferência local.*Vence em até 48 h/s);
  assert.doesNotMatch(text,/Consulta incompleta|Treinamento seguro|Comunicação/);
  assert.equal(await page.evaluate(()=>fixture.calls.length),calls);
 }finally{await page.close();}
});
