import * as sdk from 'firebase/firestore/lite';
import {getAuth} from 'firebase/auth';
import {protect} from './fl-read-control.js';
export * from 'firebase/firestore/lite';
const {read,write}=protect(sdk,app=>getAuth(app).currentUser);
export const getDoc=read('getDoc',true),getDocs=read('getDocs',false);

export const setDoc=write('setDoc'),updateDoc=write('updateDoc'),addDoc=write('addDoc'),deleteDoc=write('deleteDoc'),runTransaction=write('runTransaction');
