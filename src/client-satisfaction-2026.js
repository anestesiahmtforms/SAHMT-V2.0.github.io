import {escapeNoticeHtml as escape} from './communication-notice-text.js';

const satisfactionQuestions=[
  'Realizou consulta pré-anestésica em consultório no Hospital Madre Teresa?',
  'O anestesista explicou os cuidados e procedimentos na consulta pré-anestésica com clareza?',
  'Recebeu anestesia durante a internação?',
  'Sentiu-se seguro com os cuidados durante a preparação e a realização da anestesia?',
  'Ficou satisfeito com os cuidados na sala de recuperação?',
  'As orientações para a recuperação no leito ou em casa foram claras?'
];

const number=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2,minimumFractionDigits:2});
const percent=(count,total)=>number.format(count/total*100)+'%';
const sectionTitles={analysis:'Análise do gestor',proposal:'Ação de melhoria proposta',action:'Ação realizada'};

function resultHtml(result) {
  const {period,total,nps,promoters,neutral,detractors,answers,monthlyScores}=result;
  return `<p>Período do relatório <strong>${escape(period)}</strong> · ${escape(total)} respostas no total</p>
    <div class="client-satisfaction-summary"><strong>NPS ${escape(nps)}</strong><span>${escape(promoters+neutral+detractors)} respostas sobre recomendação<br>${escape(promoters)} promotores · ${escape(neutral)} neutros · ${escape(detractors)} detratores</span></div>
    <p>Índice mensal do relatório · Junho <strong>${number.format(monthlyScores.june)}</strong> · Julho <strong>${number.format(monthlyScores.july)}</strong></p>
    <div class="client-satisfaction-questions">${satisfactionQuestions.map((question,index)=>{
      const {yes,no}=answers[index];
      return `<article><h4>${escape(question)}</h4><div class="client-satisfaction-bar" aria-hidden="true"><span style="width:${yes/(yes+no)*100}%"></span></div>
        <p>Sim <strong>${percent(yes,yes+no)}</strong> (${escape(yes)}) · Não <strong>${percent(no,yes+no)}</strong> (${escape(no)}) · Base ${yes+no}</p></article>`;
    }).join('')}</div>`;
}

export async function mountClientSatisfaction(host,{openRepository,current}) {
  host.innerHTML=`<div class="client-satisfaction">
    <section class="client-satisfaction-card"><h3>Resultado da pesquisa</h3><div data-satisfaction-result></div></section>
    <div data-satisfaction-followup></div><p role="status" data-satisfaction-status></p>
  </div>`;
  const followup=host.querySelector('[data-satisfaction-followup]'),status=host.querySelector('[data-satisfaction-status]');
  status.textContent='Carregando acompanhamento…';
  try {
    const repo=await openRepository(current);
    let {report,feedback,administrator}=await repo.load();
    if(!current())return;
    host.querySelector('[data-satisfaction-result]').innerHTML=resultHtml(report.result);

    function paint() {
      followup.innerHTML=Object.entries(sectionTitles).map(([key,title])=>`
        <section class="client-satisfaction-card"><h3>${title}</h3>
          <p class="client-satisfaction-text">${escape(report[key]||'Aguardando registro do gestor.')}</p>
          ${key==='analysis'?'':`<button type="button" class="secondary-button" data-ack="${key}" data-confirmed="${feedback[key+'Version']===report[key+'Version']}" ${!report[key]||feedback[key+'Version']===report[key+'Version']?'disabled':''}>${feedback[key+'Version']===report[key+'Version']?'Ciência registrada':'Dar ciência'}</button>`}
          ${key==='proposal'?`<form data-suggestion><label>Sugestão<textarea name="suggestion" required maxlength="2000" rows="3">${escape(feedback.suggestionVersion===report.proposalVersion?feedback.suggestion:'')}</textarea></label><button type="submit" class="secondary-button">${feedback.suggestionVersion===report.proposalVersion?'Atualizar sugestão':'Enviar sugestão'}</button></form>`:''}
        </section>`).join('');
      for(const button of followup.querySelectorAll('[data-ack]'))button.onclick=async()=>{
        const section=button.dataset.ack;
        button.disabled=true;
        try {
          await repo.acknowledge(section,report[section+'Version']);
          if(!current())return;
          feedback[section+'Version']=report[section+'Version'];
          button.textContent='Ciência registrada';
          button.dataset.confirmed='true';
          status.textContent='Ciência registrada.';
        }catch {
          if(current()){button.disabled=false;status.textContent='Não foi possível registrar a ciência. Reabra o resultado para conferir a versão atual.';}
        }
      };
      const suggestion=followup.querySelector('[data-suggestion]');
      suggestion.onsubmit=async event=>{
        event.preventDefault();
        const text=suggestion.elements.suggestion.value.trim(),button=suggestion.querySelector('button');
        if(!current()||!text||button.disabled)return;
        button.disabled=true;
        try {
          await repo.suggest(text,report.proposalVersion);
          if(!current())return;
          feedback={...feedback,suggestion:text,suggestionVersion:report.proposalVersion};
          button.textContent='Atualizar sugestão';
          status.textContent='Sugestão salva.';
        }catch {if(current())status.textContent='Não foi possível salvar a sugestão. Reabra o resultado e tente novamente.';}
        finally {if(current())button.disabled=false;}
      };
      if(administrator)mountManagement();
    }

    function mountManagement() {
      followup.insertAdjacentHTML('beforeend',`<section class="client-satisfaction-card"><details data-satisfaction-editor>
        <summary>Editar acompanhamento</summary><form>${Object.entries(sectionTitles).map(([key,title])=>
          `<label>${title}<textarea name="${key}" maxlength="4000" rows="4">${escape(report[key])}</textarea></label>`).join('')}
        <button type="submit" class="secondary-button">Salvar acompanhamento</button></form>
        <button type="button" class="secondary-button" data-show-suggestions>Ver sugestões</button><div data-suggestions></div>
      </details></section>`);
      const editor=followup.querySelector('[data-satisfaction-editor]'),form=editor.querySelector('form');
      form.onsubmit=async event=>{
        event.preventDefault();
        const button=form.querySelector('button');
        if(!current()||button.disabled)return;
        const fields=Object.fromEntries(Object.keys(sectionTitles).map(key=>[key,form.elements[key].value.trim()]));
        if(!fields.proposal){status.textContent='Preencha a ação de melhoria proposta.';return;}
        button.disabled=true;
        try {
          report=await repo.save(fields,report);
          if(current()){paint();status.textContent='Acompanhamento atualizado.';}
        }catch {if(current())status.textContent='Não foi possível salvar. Reabra o resultado para conferir a versão atual.';}
        finally {if(current())button.disabled=false;}
      };
      const more=editor.querySelector('[data-show-suggestions]'),list=editor.querySelector('[data-suggestions]');
      let cursor=null;
      more.onclick=async()=>{
        if(!current()||more.disabled)return;
        more.disabled=true;
        try {
          const page=await repo.suggestions(cursor);
          if(!current())return;
          if(!cursor&&!page.rows.length)list.textContent='Nenhuma sugestão registrada.';
          for(const item of page.rows){
            const entry=host.ownerDocument.createElement('p');
            entry.className='client-satisfaction-text';
            entry.textContent=item.suggestion;
            list.append(entry);
          }
          cursor=page.cursor;
          more.hidden=!cursor;
          more.textContent='Ver mais sugestões';
        }catch {if(current())status.textContent='Não foi possível carregar as sugestões.';}
        finally {if(current())more.disabled=false;}
      };
    }
    paint();
    status.textContent='';
  }catch {
    if(current()){
      followup.innerHTML=Object.values(sectionTitles).map(title=>'<section class="client-satisfaction-card"><h3>'+title+'</h3></section>').join('');
      status.textContent='O acompanhamento está indisponível. Volte e tente novamente.';
    }
  }
}
