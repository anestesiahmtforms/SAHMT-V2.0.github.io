import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {scoredActivityCards} from '../src/scoring-activity-links.js';
import {renderRankingActivityDetails,showNextScorePage,toggleScoreTopic} from '../src/functional-activity-ranking.js';

const person={activities:new Map([['t',{kind:'TRAINING',title:'Protocolo interno',points:1}]]),replacedCredits:new Set()};
const ead={label:'Educação Continuada Institucional · EAD 2026 · 12/12 participações',when:'2026-12-11T08:00:00Z',points:12};
const review={label:'Sugestão aprovada',points:4};
test('o extrato anterior também separa o crédito anual sem duplicar ou mover treinamentos obrigatórios',()=>{
  const html=renderRankingActivityDetails(person,[{source:'CONTRIBUTION',entries:[ead,review]}]);
  const cards=html.split('<section').slice(1);
  assert.equal(cards.length,scoredActivityCards.length);
  const education=cards.find(card=>card.includes('<span>Educação Continuada</span>'));
  const contributions=cards.find(card=>card.includes('<span>Contribuições da Equipe</span>'));
  const training=cards.find(card=>card.includes('<span>Treinamentos - SAHMT</span>'));
  assert.match(education,/12 pontos/);
  assert.doesNotMatch(education,/Sugestão|Protocolo/);
  assert.match(contributions,/4 pontos.*Sugestão/);
  assert.doesNotMatch(contributions,/EAD/);
  assert.match(training,/Protocolo interno/);
  assert.match(cards.find(card=>card.includes('<span>Indicadores</span>')),/0 pontos.*Nenhum lançamento neste cartão/);
  assert.equal(html.split('EAD 2026').length,2);
});

test('o banner central mantém o título e o retorno fixos enquanto os temas abrem e rolam',async()=>{
  const html=renderRankingActivityDetails(person,[
    {source:'CLINICAL_EDUCATION',entries:[ead]},
    {source:'CONTRIBUTION',entries:[review]},
    {source:'FG',entries:Array.from({length:35},(_,i)=>({label:'Conferência do preceptor '+i,when:Date.parse('2026-12-11T08:00:00Z')+i*60000,points:i===0?-1:1}))}
  ]);
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.setContent('<div class="app-shell"><dialog id="fk-detail" class="functional-detail functional-ranking-person functional-activity-banner">'+
      '<header><h2 data-fk-ranking-title>Atividades pontuadas</h2><p>Nome do integrante</p></header>'+
      '<div class="functional-detail-body"><section data-activity-banner>'+html+'</section></div>'+
      '<footer><form method="dialog"><button class="functional-detail-back">Voltar aos integrantes</button></form></footer></dialog></div>');
    for(const path of ['src/styles.css','src/functional-ui.css'])await page.addStyleTag({path});
    await page.addScriptTag({content:toggleScoreTopic.toString()+"\n"+showNextScorePage.toString()});
    await page.evaluate(()=>{
      document.addEventListener('click',e=>{
        const button=e.target.closest('.fk-topic-button');
        if(button)window.toggleScoreTopic(button);
        const next=e.target.closest('[data-score-next]');
        if(next)window.showNextScorePage(next);
      });
    });
    for(const [width,height] of [[320,568],[1280,850]]){
      await page.setViewportSize({width,height});
      await page.locator('[data-activity-banner]').evaluate((node,content)=>{node.innerHTML=content;},html);
      await page.evaluate(()=>document.querySelector('dialog').showModal());
      const box=await page.locator('dialog').boundingBox();
      assert.ok(Math.abs(box.x+box.width/2-width/2)<2&&Math.abs(box.y+box.height/2-height/2)<2);
      const back=page.getByRole('button',{name:'Voltar aos integrantes'});
      assert.ok(await page.locator('[data-activity-banner]').evaluate(host=>{
        const [first,second]=host.querySelectorAll('.functional-score-topic-card');
        return second.getBoundingClientRect().top-first.getBoundingClientRect().bottom>=12;
      }));
      const education=page.getByRole('button',{name:/Educação Continuada.*12 pontos/});
      await education.click();
      assert.ok(await page.getByText(ead.label).isVisible());
      await page.keyboard.press('Enter');
      assert.equal(await education.getAttribute('aria-expanded'),'false');
      const check=page.getByRole('button',{name:/Checklist Diário.*33 pontos/});
      await check.click();
      const head=await page.locator('header').boundingBox(),foot=await back.boundingBox();
      assert.ok(foot.y+foot.height<=height);
      assert.ok(await page.locator('.functional-detail-body').evaluate(el=>{
        el.scrollTop=el.scrollHeight;
        return el.scrollTop>0&&el.scrollWidth<=el.clientWidth;
      }));
      assert.deepEqual(await page.locator('header').boundingBox(),head);
      assert.deepEqual(await back.boundingBox(),foot);
      const card=page.locator('.functional-score-topic-card').filter({has:check});
      const history=card.locator('[data-score-history] > li');
      assert.match(await history.first().innerText(),/preceptor 34/);
      assert.equal(await history.count(),20);
      assert.match(await history.last().innerText(),/preceptor 15/);
      await card.getByRole('button',{name:'Ver mais lançamentos'}).click();
      assert.equal(await history.count(),35);
      assert.match(await history.last().innerText(),/preceptor 0/);
      assert.ok(await check.getByText('33 pontos').isVisible());
      await check.click();
      await back.click();
      assert.equal(await page.locator('dialog').isVisible(),false);
    }
  }finally{await browser.close();}
});

test('ajustes antigos e novos usam seu próprio cartão sem repetir os créditos',()=>{
  const html=renderRankingActivityDetails(person,[
    {source:'CONTRIBUTION',entries:[review,{label:'Ajuste administrativo · Conferência do Checklist',when:Date.parse('2026-12-10T13:00:00Z'),points:-3}]},
    {source:'ADMINISTRATIVE_ADJUSTMENT',entries:[{label:'Compensação registrada',points:2}]}
  ]);
  const cards=html.split('<section').slice(1);
  const adjusted=cards.find(card=>card.includes('Ajuste Administrativo'));
  assert.match(adjusted,/-1 ponto[\s\S]*10\/12\/2026.*10:00/);
  assert.match(adjusted,/Compensação registrada/);
  assert.doesNotMatch(cards.find(card=>card.includes('Contribuições da Equipe')),/Conferência do Checklist|Compensação registrada/);
});
