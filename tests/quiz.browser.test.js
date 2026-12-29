import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('Quiz no celular — menu clínico, importação de banco, horário manual e banner sem repetição',async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const p=await browser.newPage({viewport:{width:360,height:740}});
    p.setDefaultTimeout(4500);
    await p.setContent('<div class="app-shell"><dialog id="area"><div><section></section></div><footer></footer></dialog><div id="editor"></div><div id="home" style="display:contents"></div></div>');
    for (const path of ['src/styles.css','src/management-cards.css','src/quiz.css']) await p.addStyleTag({path});
    const code=await Promise.all(['clinical-education','modules/quiz-de-conhecimentos/index','quiz-banner'].map(f=>readFile('src/'+f+'.js','utf8')));
    await p.evaluate(async sources=>{
      const [clinical,editor,banners]=await Promise.all(sources.map(code=>import(URL.createObjectURL(new Blob([code],{type:'text/javascript'})))));
      const area=document.querySelector('#area');
      clinical.configureClinicalArea(area,area.querySelector('section'),null,true,null,{institutional:true,openQuiz:()=>{window.opened=true;}});
      area.showModal();
      window.calls=[];
      window.mountEditor=async()=>{
        area.querySelector('dialog').close();area.close();
        const state={revision:0,items:[],library:{general:410,restricted:135,documents:66},canSchedule:true,today:'2026-12-15',slot:null};
        state.external=[{id:'ex',title:'Banco de exemplo',count:1,active:1,entries:[{id:'q1',active:true,code:'EX-1'}]}];
        state.documents=[
          {question:'Qual é a primeira letra?',options:['A','B'],correct:0,sourceTitle:'Alfabeto',comment:'O alfabeto começa por A.'},
          {question:'Qual é a segunda letra?',options:['A','B'],correct:1,sourceTitle:'Letras',restricted:true}
        ];
        await editor.mount(document.querySelector('#editor'),{signal:new AbortController().signal,isCurrent:()=>true,
          async request(action,data) {
            window.calls.push([action,data]);
            if(action==='quiz.bank'&&data.external)return {questions:[{question:'Texto externo',options:['Sim','Não'],correct:1,comment:'Histórico.',notes:['Nota original'],references:'Revista',sourceTitle:'Exemplo'}]};
            if(action==='quiz.import')state.items.push(...data.questions.map((q,i)=>({...q,id:String(i+1),active:true})));
            if(action==='quiz.schedule')state.slot=data;
            if(action==='quiz.stop')state.slot=null;
            return {...state,revision:state.revision++};
          }});
      };
      window.clock=0;
      window.reactions=[];
      window.addEventListener('sahmt-answer-feedback',e=>window.reactions.push(e.detail));
      window.banner=banners.createQuizBanner(async (action,data)=>{
        window.calls.push([action,data]);
        if(action==='quiz.offer')return {state:'available',durationMs:30000,availableMs:60000,slot:'abc'};
        if(action==='quiz.start'&&window.expireStart)return {state:'done'};
        if(action==='quiz.start')return {state:'question',attempt:'x',question:'Qual o resultado de dois mais dois?',
          points:1,remainingMs:30000,options:['Cinco','Quatro','Três','Dois']};
        const feedback={answer:'Quatro',choice:1,comment:'Dois mais dois são quatro.',references:'Fonte de teste.'};
        if(action==='quiz.feedback')return {state:'expired',points:0,feedback};
        return {state:'correct',points:1,feedback};
      },{now:()=>window.clock});
      window.showBanner=()=>window.banner.show(document.querySelector('#home'),'p',()=>true);
    },code);
    const button=name=>p.getByRole('button',{name,exact:true});
    await button('Educação Continuada').click();
    await button('Quiz de Conhecimentos').click();
    assert(await p.evaluate(()=>window.opened));
    await p.evaluate(()=>window.mountEditor());
    assert(await button('Ativar neste período').isEnabled());
    const origin = name=>p.getByRole('radio',{name,exact:true});
    assert(await origin('Ambos os bancos').isChecked());
    assert.equal(await p.locator('.quiz-sources label strong').allTextContents().then(a=>a.join(',')),'545,1,546');
    await p.getByText(/410 questões gerais/).waitFor();
    await p.setViewportSize({width:320,height:740});
    assert(await p.locator('#editor').evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    await p.setViewportSize({width:360,height:740});
    const card=p.locator('.quiz-question');
    assert.equal(await card.locator('h4').textContent(),'Qual é a primeira letra?');
    assert.equal(await card.locator('li').count(),2);
    assert.equal(await card.locator('.quiz-correct span').textContent(),'A');
    assert.equal(await card.locator('.quiz-comment p').textContent(),'O alfabeto começa por A.');
    await button('Próxima').click();
    assert.equal(await card.locator('.quiz-comment p').textContent(),'Sem comentário no documento original.');
    await p.getByLabel('Buscar nas questões').fill('comeca');
    assert.equal(await card.locator('h4').textContent(),'Qual é a primeira letra?');
    assert.equal(await p.evaluate(()=>window.calls.length),1);
    await p.getByLabel('Buscar nas questões').fill('');
    assert.equal(await p.locator('#editor input[type=checkbox]').count(),0);
    await p.getByLabel('Arquivo JSON do banco próprio').setInputFiles({name:'banco.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({questions:[{question:'Qual o resultado de dois mais dois?',options:['Dois','Três','Quatro','Cinco'],correct:2}]}))});
    await button('Importar arquivo JSON').click();
    await p.waitForFunction(()=>window.calls.some(([action])=>action==='quiz.import'));
    assert.equal(await p.evaluate(()=>Object.keys(window.calls.at(-1)[1]).join(',')),'revision,questions');
    assert.deepEqual(await p.evaluate(()=>window.calls.map(row=>row[0])),['quiz.bank','quiz.import']);
    await origin('Banco externo').check();
    await button('Consultar banco externo').click();
    await p.getByText('Texto externo',{exact:true}).waitFor();
    await p.getByText('Revista',{exact:true}).waitFor();
    await button('Ver questões').click();
    await button('Consultar banco externo').click();
    assert.equal(await p.evaluate(()=>window.calls.filter(([,d])=>d.external).length),1);
    await p.setViewportSize({width:320,height:740});
    assert(await p.locator('#editor').evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    await p.getByLabel('Dia',{exact:true}).fill('2026-12-15');
    await p.getByLabel('Início',{exact:true}).fill('10:00');
    await p.getByLabel('Fim',{exact:true}).fill('12:00');
    assert(await origin('Banco externo').isChecked());
    await button('Ver questões').click();
    assert(await origin('Banco externo').isChecked());
    assert(await p.locator('#editor').evaluate(node=>node.scrollWidth<=node.clientWidth+1));
    await button('Ativar neste período').click();
    await p.getByText('Sorteio · Banco externo',{exact:true}).waitFor();
    assert.equal(await p.evaluate(()=>window.calls.at(-1)[1].source),'external');
    await button('Desativar período').click();
    assert(await origin('Ambos os bancos').isChecked());
    await origin('Gestão de Documentos').check();
    assert(await origin('Gestão de Documentos').isChecked());
    await p.evaluate(()=>{document.querySelector('#editor').remove();window.showBanner();});
    await button('Vamos começar?').waitFor();
    await p.getByText('Responda ao quiz, acerte a pergunta e ganhe pontos na sua Avaliação de Desempenho!').waitFor();
    await p.evaluate(()=>{
      for(let i=0;i<10;i++){
        window.banner.hide();
        window.banner.show(document.querySelector('#home'),'p',()=>true,true);
      }
    });
    await button('Vamos começar?').click();
    const dialog=p.locator('.quiz-banner');
    await dialog.getByText('30 s',{exact:true}).waitFor();
    await dialog.getByText(/Você tem 30 segundos para responder/).waitFor();
    assert.equal((await p.evaluate(()=>window.calls.filter(([key])=>key==='quiz.offer').length)),1);
    assert(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    await button('B · Quatro').click();
    await dialog.getByText(/Acertou! \+1 ponto/).waitFor();
    await dialog.getByText('Gabarito · B · Quatro').waitFor();
    assert.deepEqual(await p.evaluate(()=>window.calls.at(-1)),['quiz.answer',{attempt:'x',choice:1}]);
    assert.deepEqual(await p.evaluate(()=>window.reactions),[{correct:true}]);
    await button('Fechar').click();
    await p.evaluate(()=>{window.banner.reset();window.showBanner();});
    await button('Vamos começar?').click();
    await p.evaluate(()=>{window.clock=30001;});
    await dialog.getByText(/Tempo esgotado/).waitFor();
    await dialog.getByText('Gabarito · B · Quatro').waitFor();
    await dialog.getByText(/Dois mais dois são quatro/).waitFor();
    assert.equal(await p.evaluate(()=>window.calls.filter(([key])=>key==='quiz.feedback').length),1);
    assert.equal(await p.evaluate(()=>window.calls.filter(([key])=>key==='quiz.answer').length),1);
    await button('Fechar').click();
    await p.evaluate(()=>{window.banner.reset();window.expireStart=true;window.clock=0;window.showBanner();});
    await button('Vamos começar?').click();
    await dialog.getByText(/O período continua aberto, mas não restam 30 segundos/).waitFor();
  } finally {await browser.close();}
});
