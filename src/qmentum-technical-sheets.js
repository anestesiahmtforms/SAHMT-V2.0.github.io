// Individual PDF files in the institutional Google Drive folder.
const driveSheetIds=Object.freeze({
 QM01:'1tqlIXDnWLLqM_oSVpSeSwp883113xgpH',
 QM02:'1ySTfCrmevDZkxYGwmufWJxXcUNk8oYiV',
 QM03:'1QAfCYrbzCOOycr3btQZ-CcqoO01SCdFo',
 QM04:'1SD_Pw5m_FuqjYBLyedfYZqFHHWx7tlWw',
 QM05:'1IFFyO13KniM76Ll3cm9OQIiJTJMw8Ghj',
 QM06:'1xML4zV2BBGyQC6PktHurxiShhWhE3jjl',
 QM07:'1utM78UzVpPqcDPKf0RQmKfubCP4cuwsf',
 QM09:'1s6Mk-RE_RH0lGyLrwwYEaywfDqnxEjHa',
 QM10:'1yClp40n5goBjyuZPfQJH5Sn2IkmQMPbY',
 QM11:'14dNu7feHCpYwF26hb5-pkkClyqxf-mqJ',
 QM12:'1YRy8McnLq68CR4HN7-bS7iPtWMcSarHk',
 QM13:'1Ah2IpOqdUJTQ8lMjMFw7UjcUHRM_gjYP',
 QM14:'11bFjzIumMZWiPa5OO8jg4tByd6Pr_3fr',
 QM15:'1sIbaijcRXaoCe6cdA8DlFzG692k8fr1X',
 QM16:'1NBk500G7EwhlXpJlz6e3VAjqgc63tBy9',
 QM17:'1ISkUR17ny6mU9D7y0pfwuy6JXN33r5gf'
});

const localSheetFiles=Object.freeze({
 QM08:'ficha-tecnica-hipoglicemia-perioperatoria.pdf',
 QM18:'ficha-tecnica-cirurgia-segura.pdf',
 fasting:'ficha-tecnica-jejum-pre-operatorio.pdf'
});

export function qmentumTechnicalSheetUrl(indicatorId) {
 if(Object.hasOwn(localSheetFiles,indicatorId))return import.meta.env.BASE_URL+'assets/qmentum/'+localSheetFiles[indicatorId];
 return Object.hasOwn(driveSheetIds,indicatorId)?`https://drive.google.com/file/d/${driveSheetIds[indicatorId]}/view`:null;
}
