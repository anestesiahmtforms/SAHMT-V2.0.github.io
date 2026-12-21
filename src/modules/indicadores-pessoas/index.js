import {mountIndicator} from '../satisfacao-cliente/index.js';

const indicators=[
  ['epidemiological','Perfil Epidemiológico'],
  ['climate','Pesquisa de Clima Organizacional'],
  ['stress','Avaliação de Estresse']
];

export function mount(panel,context){
  return mountIndicator(panel,context,indicators);
}
