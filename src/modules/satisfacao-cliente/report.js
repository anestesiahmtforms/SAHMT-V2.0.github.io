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
    period.startsWith('pessoas-')?'Ciclo '+period.split('-')[1]:period.slice(-1)+'º semestre de '+period.slice(0,4);
  header.append(make('span',cycle,'sat-edition'));
  article.append(header);
  let section=header,figure,heading='';
  for(const block of blocks){
    const {type,text}=block;
    if(type==='title')header.append(make('h2',text));
    else if(type==='h2'){
      section=make('section');
      heading=text;
      section.append(make('h3',text));
      article.append(section);
    }else if(type==='h3')section.append(make('h4',text));
    else if(type==='p'){
      const dates=section===header&&/\d{2}\/\d{2}\/\d{4}/.test(text);
      section.append(make('p',dates?'Período de coleta · '+text:text));
    }else if(type==='bars'&&Array.isArray(block.rows)&&Number.isFinite(block.scale)&&block.scale>0){
      const group=make('figure','','sat-bars');
      group.append(make('figcaption',text));
      for(const row of block.rows){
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
    }else if(type==='table'){
      const wrapper=make('div','', 'sat-table');
      wrapper.tabIndex=0;
      wrapper.setAttribute('role','region');
      wrapper.setAttribute('aria-label',heading);
      const table=make('table'),head=make('thead'),body=make('tbody');
      if(block.rows[0].length>=4)wrapper.classList.add('sat-wide');
      for(const [i,row] of block.rows.entries()){
        const tr=make('tr');
        for(const [j,cell] of row.entries()){
          const td=make(!i||!j?'th':'td',cell);
          if(!i||!j)td.scope=i?'row':'col';
          if(i)td.dataset.label=block.rows[0][j];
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
