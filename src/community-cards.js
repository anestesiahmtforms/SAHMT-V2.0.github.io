export const COMMUNITY_CARD_TEMPLATES=Object.freeze([
 {id:'birthday-blue',label:'Aniversário SAHMT'},
 {id:'solidarity-soft',label:'Solidariedade'},
 {id:'celebration-gold',label:'Comemoração'},
 {id:'pride-colors',label:'Orgulho e reconhecimento'},
 {id:'gratitude-green',label:'Agradecimento'}
]);

export const MANUAL_CARD_KINDS=Object.freeze([
 {id:'SOLIDARITY',label:'Solidariedade',title:'Estamos com você',message:'Conte com o carinho e o apoio de toda a equipe SAHMT.'},
 {id:'CONGRATULATIONS',label:'Congratulações',title:'Parabéns pela conquista!',message:'Sua dedicação merece ser celebrada. Receba o reconhecimento de toda a equipe SAHMT.'},
 {id:'PRIDE',label:'Elogio e reconhecimento',title:'Nosso orgulho',message:'Seu trabalho inspira e fortalece toda a equipe SAHMT. Obrigado por fazer parte desta história.'},
 {id:'GRATITUDE',label:'Agradecimento',title:'Muito obrigado!',message:'A equipe SAHMT agradece sua contribuição, parceria e compromisso.'},
 {id:'OTHER',label:'Outra mensagem',title:'Uma mensagem da equipe SAHMT',message:''}
]);

export function personalBirthdayMessage(recipient,sender){
 const signature=String(sender||'').trim().replace(/\s+/g,' ');
 return 'Feliz aniversário, '+recipient+'! 🎉\n\nDesejo a você muita saúde, alegria e bons momentos ao lado de quem você ama. Que este novo ano de vida traga muitas realizações!\n\nUm abraço'+(signature?',\n'+signature:'!');
}

export const DEFAULT_BIRTHDAY_MESSAGE='A equipe SAHMT deseja um dia especial, com muita saúde, alegria e muitas conquistas.';
export const DEFAULT_BIRTHDAY_TEMPLATE='birthday-blue';

export function isCommunityCardTemplate(value){
 return COMMUNITY_CARD_TEMPLATES.some(template=>template.id===value);
}

export function manualCardPreset(kind){
 return MANUAL_CARD_KINDS.find(item=>item.id===kind)||MANUAL_CARD_KINDS.at(-1);
}
