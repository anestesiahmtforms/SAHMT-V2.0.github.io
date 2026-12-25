import {escapeNoticeHtml as esc} from './communication-notice-text.js';

const labels={team:'Efetivos',resident:'Residentes',substitute:'Substitutos'};
const date=value=>value.split('-').reverse().join('/');
const stamp=value=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const action=(key,label)=>'<button type="button" class="secondary-button" data-action="'+key+'">'+label+'</button>';
function progress(item){
  const n=item.people.filter(p=>p.at!==null).length,total=item.people.length;
  if(!total)return '<strong>Sem participantes habilitados</strong>';
  return '<strong>'+n+' de '+total+' presentes · '+Math.round(n/total*100)+'%</strong>'+
    '<progress max="'+total+'" value="'+n+'" aria-label="Participação"></progress><small>Pendentes · '+(total-n)+'</small>';
}
function description(t){
  return '<h3>'+esc(t.title)+'</h3><time>'+date(t.date)+'</time>'+
    (t.description?'<p>'+esc(t.description)+'</p>':'')+
    (/^https:\/\//i.test(t.url)?'<a href="'+esc(t.url)+'" target="_blank" rel="noopener noreferrer">Abrir material do treinamento</a>':'');
}
function checklist(people,attendance=false,locked=false){
  return Object.entries(labels).map(([group,label])=>{
    const rows=people.filter(p=>p.group===group);
    if(!rows.length)return '';
    return '<fieldset><legend>'+label+' ('+rows.length+')</legend>'+rows.map(p=>
      '<label><input type="checkbox" name="member" value="'+esc(p.uid)+'"'+
      (attendance&&p.at!==null?' checked':'')+(locked?' disabled':'')+'><span>'+esc(p.name)+
      (attendance?'<small>'+(p.at===null?'Pendente':'Confirmada em '+stamp(p.at))+'</small>':'')+'</span></label>').join('')+'</fieldset>';
  }).join('');
}

const percent=(n,total)=>(100*n/total).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
// The second 2026 list contains titles only. The signed annual report remains
// the sole source of attendance and credits.
export const additional2026=[
  'Treinamento de hemocomponente',
  'Metas de segurança do paciente',
  'Planejamento de alta hospitalar',
  'TEV',
  'Protocolo de AVCi',
  'Protocolo de sepse',
  'Protocolo de dor torácica',
  'Medidas de prevenção de IRAS',
  'Reconciliação medicamentosa',
  'Uso racional de antibióticos',
  'Antibioticoprofilaxia',
  'Registro de disclosure',
  'Siglas perigosas'
];

export function renderAnnualReport(report){
  if(!report)return '';
  const {courses,people,year,manage}=report;
  const total=people.reduce((sum,p)=>sum+p.counted,0);
  const courseCount=courses.length+(report.additional?.length??0);
  const slots=people.length*courseCount;
  const additional=report.additional??(year===2026?additional2026:[]);
  const list=titles=>titles.map(course=>'<li>'+esc(course)+'</li>').join('');
  const catalog='<section class="clinical-catalog"><h3>Treinamentos · '+year+' <span>'+ (courses.length+additional.length)+'</span></h3>'+
    '<div tabindex="0" role="region" aria-label="Lista de treinamentos institucionais"><h4>Treinamentos EAD · '+courses.length+'</h4>'+
    '<ol>'+list(courses)+'</ol>'+(additional.length?'<h4>'+(report.additional?'Treinamentos complementares':'Aguardando dados de participação')+' · '+additional.length+'</h4>'+
    '<ol start="'+(courses.length+1)+'">'+list(additional)+'</ol>':'')+'</div></section>';
  const indices=[];
  const indexRow=(label,n,possible)=>'<li><strong>'+label+'</strong><span>'+n+'/'+possible+' · '+percent(n,possible)+'</span></li>';
  const rows=items=>'<ul>'+items.map(p=>'<li><strong>'+esc(p.name)+'</strong><span>'+p.counted+'/'+courseCount+' · '+percent(p.counted,courseCount)+'</span>'+
    '<small>'+(p.raw>courses.length?'Registro original de '+p.raw+' participações. ':'')+
    (report.additional?'EAD '+(p.counted-(p.additionalCount??0))+'/'+courses.length+' · Complementares '+(p.additionalCount??0)+'/'+additional.length+' · ':'')+
    (p.credited===null?'Crédito pendente de conferência':p.credited+(p.credited===1?' ponto':' pontos'))+'</small></li>').join('')+'</ul>';
  const groups=!manage?'':Object.entries({...labels,unknown:'Vínculo a conferir'}).map(([key,label])=>{
    const members=people.filter(p=>(Object.hasOwn(labels,p.group)?p.group:'unknown')===key)
      .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    if(!members.length)return '';
    const n=members.reduce((sum,p)=>sum+p.counted,0),possible=members.length*courseCount;
    indices.push(indexRow(label,n,possible));
    return '<details open><summary>'+label+' ('+members.length+')</summary>'+rows(members)+'</details>';
  }).join('');
  const summary=manage&&slots?'<section class="clinical-indices"><h4>Índices de participação</h4><ul>'+
    indices.join('')+indexRow('Total da equipe',total,slots)+'</ul></section>':'';
  return '<div class="clinical-annual clinical-report">'+catalog+
    '<section class="clinical-participation"><h3>'+(manage?'Participação da equipe':'Minha participação')+'</h3>'+
    (people.length?'<p>Índices calculados sobre '+courseCount+' treinamentos com dados de participação.</p>'+
      (manage?groups+summary:rows(people)):
      '<p>Não há registro individual vinculado a esta conta em '+year+'.</p>')+'</section></div>';
}

export function teamParticipation({items,today,manage}){
  const years=new Map();
  for(const item of items){
    if(item.date>today||manage&&!item.people.length)continue;
    const year=item.date.slice(0,4);
    if(!years.has(year))years.set(year,new Map());
    const groups=years.get(year);
    const audience=manage?item.people:[{uid:'self',group:'self',at:item.ownAt}];
    for(const {uid,name,group,at} of audience){
      if(!groups.has(group))groups.set(group,new Map());
      const members=groups.get(group);
      if(!members.has(uid))members.set(uid,{name,present:0,total:0});
      const row=members.get(uid);
      row.total++;
      if(at!=null)row.present++;
    }
  }
  const ratio=({present,total})=>present+'/'+total+' · '+percent(present,total);
  return [...years.keys()].sort().reverse().map(year=>{
    const groups=years.get(year);
    const header='<section class="clinical-annual"><h3>'+(manage?'Participação da equipe':'Minha participação')+' · '+year+'</h3>';
    if(!manage)return header+'<strong>'+ratio(groups.get('self').get('self'))+'</strong></section>';
    const sum=rows=>rows.reduce((s,r)=>({present:s.present+r.present,total:s.total+r.total}),{present:0,total:0});
    const overall=sum([...groups.values()].flatMap(m=>[...m.values()]));
    return header+'<p><strong>'+ratio(overall)+'</strong> de presenças confirmadas</p>'+
      '<p>Cada pessoa entra no cálculo apenas nos treinamentos para os quais foi selecionada até hoje.</p>'+
      Object.entries(labels).map(([key,label])=>{
        if(!groups.has(key))return '';
        const rows=[...groups.get(key).values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
        return '<details open><summary>'+label+' · '+ratio(sum(rows))+'</summary><ul>'+
          rows.map(row=>'<li><strong>'+esc(row.name)+'</strong><span>'+ratio(row)+'</span></li>').join('')+'</ul></details>';
      }).join('')+'</section>';
  }).join('');
}

export function mountInstitutionalEducation(root,api,{team=false,onProgress}={}){
  let disposed=false,screen='list',data,ticket=0,busy=false;
  const show=html=>{
    root.innerHTML=html+'<p role="status"></p>';
    root.parentElement.scrollTop=0;
  };
  const status=text=>{root.querySelector('[role="status"]').textContent=text;};
  async function request(action,input,success,writing=false){
    if(busy||disposed)return;
    const id=++ticket;
    busy=true;
    if(!writing)show('<p>Carregando…</p>');
    else{
      root.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=true);
      status('Salvando…');
    }
    try{
      const result=await api(team?action.replace('CLINICAL_','CLINICAL_TEAM_'):action,input);
      if(!disposed&&id===ticket)success(result);
    }catch(error){
      if(disposed||id!==ticket)return;
      if(error.status===403||error.status===401){
        data=null;screen='list';
        show('<p>Acesso indisponível. Confira sua sessão e o vínculo com a Coordenação Clínica.</p>');
      }else if(error.status===409){
        data=null;screen='list';
        show('<p>O registro mudou. Atualize a lista antes de continuar.</p>'+actionButton());
      }else if(writing){
        root.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=false);
        status(error.status===400?'Revise os campos e a seleção da equipe.':'Não foi possível confirmar o envio. Tente novamente.');
      }else show('<p>Não foi possível consultar os treinamentos.</p>'+actionButton());
    }finally{if(ticket===id)busy=false;}
  }
  const actionButton=()=>action('refresh','Atualizar lista');
  function list(){
    screen='list';
    request('CLINICAL_LIST',{},result=>{data=result;renderList();});
  }
  function renderList(){
    screen='list';
    const colors=data.items.map(t=>{
      if(!data.manage)return t.ownAt==null?'red':'green';
      const count=t.people.filter(p=>p.at!=null).length;
      return !count?'red':count===t.people.length?'green':'yellow';
    });
    onProgress?.(colors.every(c=>c==='red')?'red':colors.every(c=>c==='green')?'green':'yellow');
    show((team?'':renderAnnualReport(data.annual))+'<h3>Treinamentos com lista de presença</h3><div class="clinical-toolbar">'+(data.manage?action('create','Cadastrar treinamento'):'')+actionButton()+'</div>'+
      (data.items.length?data.items.map((t,i)=>'<article data-scored-card data-progress-color="'+colors[i]+'">'+description(t)+
        (data.manage?progress(t)+(t.people.length?action('open-'+i,'Acompanhar participação'):''):
        '<strong>'+(t.ownAt===null?'Participação pendente':'Participação confirmada em '+stamp(t.ownAt))+'</strong>')+
        '</article>').join(''):'<p>Nenhum treinamento disponível.</p>')+(team?teamParticipation(data):''));
  }
  function create(){
    screen='create';
    request('CLINICAL_ROSTER',{},({people})=>{
      if(!people.length)return show('<p>Nenhum integrante ativo encontrado.</p>');
      const id=crypto.randomUUID();
      show('<h3>Cadastrar treinamento</h3><form><label>Título<input required maxlength="160" name="title"></label>'+
        '<label>Data do treinamento<input type="date" name="date" required value="'+data.today+'"></label>'+
        '<label>Descrição ou local<textarea name="description" maxlength="1500" rows="3"></textarea></label>'+
        '<label>Link do material (opcional)<input name="url" type="url" pattern="https://.+" maxlength="1000" placeholder="https://"></label>'+
        '<h4>Público do treinamento</h4><div class="clinical-toolbar">'+action('all','Selecionar todos')+action('none','Limpar seleção')+'</div>'+
        checklist(people)+'<button class="primary-button" type="submit">Cadastrar treinamento</button></form>');
      root.querySelector('form').onsubmit=e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        const audience=f.getAll('member');
        if(!audience.length)return status('Selecione pelo menos um integrante.');
        request('CLINICAL_CREATE',{id,title:f.get('title'),date:f.get('date'),description:f.get('description'),url:f.get('url'),audience},item=>{
          data.items.unshift(item);renderList();status('Treinamento cadastrado.');
        },true);
      };
    });
  }
  function attendance(index){
    screen='attendance';
    const item=data.items[index],locked=item.date>data.today;
    show(description(item)+progress(item)+'<form><h4>Lista de presença</h4><p>'+
      (locked?'A confirmação estará disponível na data do treinamento.':'Marque quem participou. Desmarque para corrigir uma presença. Os horários seguem o fuso de Brasília.')+
      '</p>'+checklist(item.people,true,locked)+(locked?'':'<button class="primary-button" type="submit">Salvar presenças</button>')+'</form>');
    root.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      if(locked)return;
      const present=new FormData(e.currentTarget).getAll('member');
      request('CLINICAL_ATTENDANCE',{id:item.id,version:item.version,present},saved=>{
        data.items[index]=saved;renderList();status('Presenças atualizadas.');
      },true);
    };
  }
  root.onclick=e=>{
    const key=e.target.closest('button')?.dataset.action;
    if(!key||busy)return;
    if(key==='refresh')return list();
    if(!data?.manage)return;
    if(key==='create')return create();
    if(key.startsWith('open-'))return attendance(Number(key.slice(5)));
    if(key==='all'||key==='none')root.querySelectorAll('[name="member"]').forEach(el=>el.checked=key==='all');
  };
  list();
  return {
    back(){
      if(screen==='list')return false;
      ++ticket;busy=false;list();return true;
    },
    dispose(){disposed=true;root.onclick=null;root.replaceChildren();data=null;}
  };
}
