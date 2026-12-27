import {mountIndicator} from '../satisfacao-cliente/index.js';

const indicators=[
  ['epidemiological','Perfil Epidemiológico'],
  ['climate','Pesquisa de Clima Organizacional'],
  ['stress','Avaliação de Estresse']
];

export function mount(panel,context){
  if(context.peopleDirectory)return context.peopleDirectory();
  return mountIndicator(panel,context,indicators);
}
