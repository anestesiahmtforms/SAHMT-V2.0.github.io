import {parseTechniquePrint,parseIndicatorPrint} from './qmentum-print-import.js';
import {decodePrintPng,prepareMonthlyPrintRaster} from './qmentum-print-raster.js';
import {makeDigitTemplates,recognizePrintedInteger} from './qmentum-print-digits.js';

export const MONTHLY_PRINTS = Object.freeze({
 techniques:'Técnicas anestésicas',
 block:'Bloco / Hemodinâmica',
 endoscopy:'Endoscopia',
 indicators:'Indicadores obrigatórios'
});

const indicatorFields=['techniqueChanges','difficultAirway','toxicity','unplannedIcu','ponv','acutePain','diabetes','hypoglycemia','hypothermia','cardiacArrest'];
const lines=text=>text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);

function strictCount(text) {
 if(!/^(?:\d+|\d{1,3}(?:[. ]\d{3})+)$/.test(text))throw Error('Confira o número destacado no canto inferior direito.');
 const n=Number(text.replace(/[. ]/g,''));
 if(!Number.isSafeInteger(n)||n>10000000)throw Error('Confira o número destacado no canto inferior direito.');
 return n;
}

export function parseMonthlyPrint(kind,{labels='',values,rows}) {
 const numbers=lines(values);
 if(kind==='block'||kind==='endoscopy'){
  if(numbers.length!==1)throw Error('O número do canto inferior direito está ilegível ou ambíguo.');
  return strictCount(numbers[0]);
 }
 const names=lines(labels).map(line=>{
  if(kind!=='indicators')return line;
  const label=line.replace(/^[0-9A-Z]{1,2}\s*[-–—.:]\s*/,'');
  return /^event[oa] pcr$/i.test(label)?'PCR':label;
 });
 if(names.length!==rows||numbers.length!==rows)throw Error('Há linhas com rótulo ou quantidade ilegível. Envie uma captura completa e mais nítida.');
 const pairs=names.map((label,index)=>label+' | '+strictCount(numbers[index])).join('\n');
 if(kind==='techniques'){
  try{return parseTechniquePrint(pairs,{requireTotal:false}).counts;}
  catch(error){
   if(error.message.endsWith('TOTAL_MISMATCH'))throw Error('O Total geral diverge da soma da primeira coluna Quantidade.');
   throw Error('Confira os nomes e as quantidades na primeira coluna da tabela.');
  }
 }
 let counts;
 try{({counts}=parseIndicatorPrint(pairs));}
 catch{throw Error('Confira o código, o rótulo e o número de cada cartão.');}
 const missing=indicatorFields.filter(field=>!Object.hasOwn(counts,field));
 if(missing.length)throw Error('Os dez cartões, de 01 a 09, incluindo 7A e 7B, precisam estar legíveis.');
 return counts;
}

export function makeMonthlyPrintPreview(period,readings) {
 const surgical=readings.block+readings.endoscopy;
 if(!Number.isSafeInteger(surgical)||surgical>10000000)throw Error('Confira os dois valores que formam o total cirúrgico.');
 return {period,block:readings.block,endoscopy:readings.endoscopy,counts:{...readings.techniques,surgical,...readings.indicators}};
}

async function imageRaster(file) {
 if(!file||!['image/png','image/jpeg'].includes(file.type)||file.size>2097152)throw Error('Use uma imagem PNG ou JPEG de até 2 MB.');
 const bitmap=await createImageBitmap(file).catch(()=>null);
 if(!bitmap)throw Error('A imagem não pôde ser aberta.');
 try{
  if(bitmap.width>4096||bitmap.height>4096||bitmap.width*bitmap.height>4000000)throw Error('Reduza as dimensões da captura.');
  const canvas=document.createElement('canvas');
  canvas.width=bitmap.width;
  canvas.height=bitmap.height;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.drawImage(bitmap,0,0);
  const {data,width,height}=context.getImageData(0,0,canvas.width,canvas.height);
  return {rgba:data,width,height};
 }finally{bitmap.close();}
}

export async function readMonthlyPrints(files,{onProgress=()=>{},isCurrent=()=>true}={}) {
 const {createWorker}=await import('tesseract.js');
 const base=new URL(`${import.meta.env.BASE_URL}dosimetry-ocr/`,location.origin).href;
 const worker=await createWorker('por',1,{workerPath:`${base}worker.min.js`,corePath:base,langPath:base,gzip:false,workerBlobURL:false,cacheMethod:'none'});
 const readings={},errors={};
 try{
  const templates=makeDigitTemplates();
  for(const kind of Object.keys(MONTHLY_PRINTS)){
   if(!isCurrent())break;
   onProgress(MONTHLY_PRINTS[kind]);
   try{
    const raster=prepareMonthlyPrintRaster(await imageRaster(files[kind]),kind);
    if(!raster)throw Error('A estrutura da captura não pôde ser reconhecida. Confira o print e envie uma imagem mais nítida.');
    let labels='';
    if(raster.labels){
     await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});
     ({data:{text:labels}}=await worker.recognize(raster.labels));
    }
    await worker.setParameters({tessedit_pageseg_mode:'8',tessedit_char_whitelist:'0123456789.'});
    const values=[];
    for(const [index,bytes] of raster.values.entries()){
     if(!isCurrent())break;
     let value=recognizePrintedInteger(decodePrintPng(bytes),templates);
     if(value===null){
      const {data}=await worker.recognize(bytes);
      const candidate=data.text.trim();
      if(data.confidence>=80&&/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(candidate))value=candidate;
     }
     if(value===null)throw Error(raster.labels?`Quantidade ilegível na linha ou cartão ${index+1}.`:'Valor do canto inferior direito ilegível.');
     values.push(value);
    }
    if(isCurrent())readings[kind]=parseMonthlyPrint(kind,{labels,values:values.join('\n'),rows:raster.rows});
   }catch(error){errors[kind]=error.message;}
  }
  return {readings,errors};
 }finally{await worker.terminate();}
}
