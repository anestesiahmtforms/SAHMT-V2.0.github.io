// Build semantic HTML using only text and inline PNGs from the authenticated report.
export function renderReport(doc,blocks,period){
  const make=(tag,value,cls)=>{
    const el=doc.createElement(tag);
    if(value)el.textContent=value;
    if(cls)el.className=cls;
    return el;
  };
  const article=make('article','','sat-paper');
  const header=make('header','','sat-cover');
  header.append(make('span',period.slice(-1)+'º semestre de '+period.slice(0,4),'sat-edition'));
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
