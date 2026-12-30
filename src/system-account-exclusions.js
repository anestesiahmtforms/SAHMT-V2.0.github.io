const SYSTEM_OWNER_EMAILS=new Set([
 'anestesiahmtforms@gmail.com',
 'anestesiahmtforms2@gmail.com',
 'anestesiahmtforms3@gmail.com',
 'anestesiahmtforms4@gmail.com',
 'anestesiahmtforms5@gmail.com',
 'anestesiahmtforms6@gmail.com'
]);

export function isSystemOwnerEmail(value){
 return typeof value==='string'&&SYSTEM_OWNER_EMAILS.has(value.trim().toLowerCase());
}

const testProfiles=new Map([
 ['sahmtbh@gmail.com','CONTA TESTE SUBSTITUTOS'],
 ['wx2901@gmail.com','CONTA TESTE-RESIDENTE']
]);

export function participantDisplayName(email,original){
 return (typeof email==='string'&&testProfiles.get(email.trim().toLowerCase()))||original;
}

export function isObligationBannerExempt(value){
 return isTestAccount(value);
}

export function isTestAccount(value){
 return typeof value==='string'&&testProfiles.has(value.trim().toLowerCase());
}
