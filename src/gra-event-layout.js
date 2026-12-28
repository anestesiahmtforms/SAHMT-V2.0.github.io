import {getOccurrenceForm,occurrenceFormSections,occurrenceOrderedInputFields,OCCURRENCE_PRIVATE_FIELDS} from './occurrence-schema.js';

const confidential=new Set([...OCCURRENCE_PRIVATE_FIELDS,'author','lotNumber','tagNumber','serialNumber','serviceCallNumber','incidentLocation']);
export const protectedField=f=>confidential.has(f.id)||f.type==='date'||f.type==='time';
export const narrativeField=f=>!protectedField(f)&&!f.fixedValue&&f.type!=='select'&&f.id!=='description';

// Use the registration schema, including the patient block and follow-up fields inserted by each form.
export function graLayout(formId){
 const form=getOccurrenceForm(formId);
 if(!form)return [];
 const {classification,details}=occurrenceFormSections(form);
 const factors=new Set(form.actionFollowup?.factors.map(f=>f.id));
 const fields=occurrenceOrderedInputFields(form);
 if(!form.noGeneralInformation)fields.unshift({id:'author',label:'Autor'});
 let section=form.noGeneralInformation?'':'Informações Gerais';
 return fields.map(field=>{
  if(field===classification[0])section='Classificação';
  if(field===details[0])section='Dados do formulário';
  return {...field,section,factor:factors.has(field.id)};
 });
}
