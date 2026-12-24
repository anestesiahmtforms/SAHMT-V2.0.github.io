// Only authenticated aggregate blocks reach this view. Labels are always text.
export function renderReport(doc,blocks,period){
  const make=(tag,value,cls)=>{
    const el=doc.createElement(tag);
    if(value)el.textContent=value;
    if(cls)el.className=cls;
    return el;
  };
  const article=make('article','','sat-paper');
  const header=make('header','','sat-cover');
  const cycle=period.startsWith('tri-')?period.split('-')[2]+'º trimestre de '+period.split('-')[1]:
    period.startsWith('sem-')?period.split('-')[2]+'º semestre de '+period.split('-')[1]:
    period.startsWith('ano-')?'Ano de '+period.split('-')[1]:
    period.startsWith('pessoas-')?'Ciclo '+period.split('-')[1]:period.slice(-1)+'º semestre de '+period.slice(0,4);
  const structured=blocks.some(b=>b.part==='analysis');
  header.append(make('span',cycle,'sat-edition'));
  if(structured)header.append(make('strong','1. Gráficos e resultados','sat-stage'));
  article.append(header);
  let section=header,figure,heading='';
  for(const block of blocks){
    const {type,text}=block;
    if(type==='title')header.append(make('h2',text));
    else if(type==='h2'){
      section=make('section');
      heading=text;
      if(block.part==='analysis')section.className='sat-critical';
      section.append(make('h3',block.part==='analysis'?'2. '+text:text));
      article.append(section);
    }else if(type==='h3')section.append(make('h4',text));
    else if(type==='p'){
      const dates=section===header&&/\d{2}\/\d{2}\/\d{4}/.test(text);
      section.append(make('p',dates?'Período de coleta · '+text:text));
    }else if(type==='action-one'&&typeof text==='string'&&typeof block.title==='string'){
      const action=make('article','','sat-action-one sat-plan-action-one');
      action.append(make('small','AÇÃO 1 · PRIORIDADE DA FASE I'),
        make('h4',block.title),make('p',text));
      section.append(action);
    }else if(type==='bars'&&Array.isArray(block.rows)&&Number.isFinite(block.scale)&&block.scale>0){
      const group=make('figure','','sat-bars');
      group.append(make('figcaption',text));
      const target=Number.isFinite(block.target)&&block.target>=0&&block.target<=block.scale;
      if(target)group.append(make('small','Traço vertical · Referência da análise '+block.goal));
      for(const row of block.rows){
        if(block.showMissing&&row.value===null){
          const absent=make('div','','sat-bar');
          if(block.zeroPlaceholder){
            absent.dataset.missing='';
            absent.append(make('span',row.label),make('strong','0%'),make('div','','sat-track'));
            absent.setAttribute('aria-label',row.label+' · Sem lançamento');
            absent.title='Sem lançamento';
          }else absent.append(make('span',row.label),make('strong','Sem medição'));
          group.append(absent);
          continue;
        }
        if(!Number.isFinite(row.value)||row.value<0||row.value>block.scale)continue;
        const item=make('div','','sat-bar');
        if(['team','resident','overall'].includes(row.series))item.dataset.series=row.series;
        const track=make('div','','sat-track'),fill=make('div');
        track.setAttribute('aria-hidden','true');
        if(block.bands===3&&block.scale===3&&[1,2,3].includes(row.value)){
          track.classList.add('sat-range');
          fill.style.gridColumn=String(row.value);
        }else fill.style.width=100*row.value/block.scale+'%';
        track.append(fill);
        if(target){
          const mark=make('i','','sat-target');
          mark.style.left='clamp(1px,'+(block.target/block.scale*100)+'%,calc(100% - 1px))';
          track.append(mark);
        }
        item.append(make('span',row.label),make('strong',row.display),track);
        group.append(item);
      }
      if(group.childElementCount>1)section.append(group);
    }else if(type==='chart'&&/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(block.png)){
      figure=make('figure');
      const image=make('img');
      image.alt=heading;
      image.src='data:image/png;base64,'+block.png;
      figure.append(image);
      section.append(figure);
    }else if(type==='caption'&&figure){
      figure.append(make('figcaption',text));
      figure=null;
    }else if(type==='table'&&block.layout==='identity'){
      const details=make('dl','','sat-identity');
      for(const [name,value] of block.rows){
        const line=make('div');
        line.append(make('dt',name),make('dd',value));
        details.append(line);
      }
      section.append(details);
    }else if(type==='table'){
      const wrapper=make('div','', 'sat-table');
      if(block.layout==='causes')wrapper.classList.add('sat-causes');
      wrapper.tabIndex=0;
      wrapper.setAttribute('role','region');
      wrapper.setAttribute('aria-label',block.layout==='causes'?'Quadro de causas por problema':heading);
      const table=make('table'),head=make('thead'),body=make('tbody');
      if(block.rows[0].length>=4)wrapper.classList.add('sat-wide');
      for(const [i,row] of block.rows.entries()){
        const tr=make('tr');
        for(const [j,cell] of row.entries()){
          const td=make(!i||!j?'th':'td',cell);
          if(!i||!j)td.scope=i?'row':'col';
          if(i){
            td.dataset.label=block.rows[0][j];
            if(block.layout==='causes')td.prepend(make('strong',block.rows[0][j],'sat-cell-label'));
          }
          tr.append(td);
        }
        (i?body:head).append(tr);
      }
      table.append(head,body);
      wrapper.append(table);
      section.append(wrapper);
    }
  }
  return article;
}
