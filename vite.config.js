import {defineConfig,loadEnv} from 'vite';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {validateAppPublication} from './scripts/lib/app-publication.js';
import {GOOGLE_PROJECT_CONFIG} from './src/google-project-auth-config.js';
import {assertGoogleProjectAuthRelease} from './scripts/lib/google-project-auth-release.js';
import {moduleCatalog} from './scripts/lib/module-catalog.js';
import {dosimetryOcrAssets} from './scripts/lib/dosimetry-ocr-vite.js';

const target = process.env.SAHMT_DEPLOYMENT_TARGET || 'FA';
if (!['FA','FB'].includes(target)) throw Error('BUILD_TARGET_INVALID');
export default defineConfig(({mode,command})=>{
  const env={...loadEnv(mode,process.cwd(),''),...process.env};
  const publication=command==='build'&&process.env.SAHMT_PUBLICATION_FILE
    ? validateAppPublication(JSON.parse(readFileSync(process.env.SAHMT_PUBLICATION_FILE,'utf8'))) : null;
  if(publication&&process.env.GITHUB_SHA&&publication.sourceRevision!==process.env.GITHUB_SHA)throw Error('APP_PUBLICATION_SOURCE_MISMATCH');
  if(command==='build')assertGoogleProjectAuthRelease({enabled:env.VITE_GOOGLE_PROJECT_AUTH_ENABLED,entries:GOOGLE_PROJECT_CONFIG,target,
    legacyEnabled:['VITE_FIREBASE_PROJECT_AUTH_ENABLED','VITE_FIREBASE_PROJECT_AUTH_AUTO_CONNECT_ENABLED','VITE_MANAGEMENT_FA_FIRST_LOGIN_ENABLED'].some(key=>env[key]==='true')});
  return {
  plugins: [dosimetryOcrAssets(), moduleCatalog(target),{
    name:'sahmt-fl-browser-reads',enforce:'pre',apply:'build',
    resolveId(id,importer){
      if(!importer||importer.includes('node_modules')||!importer.replaceAll('\\','/').includes('/src/')||/fl-(full|lite)\.js$/.test(importer))return null;
      if(id!=='firebase/firestore'&&id!=='firebase/firestore/lite')return null;
      return fileURLToPath(new URL(id.endsWith('/lite')?'./src/fl-lite.js':'./src/fl-full.js',import.meta.url));
    }
  }],
  define: {
    __SAHMT_DEPLOYMENT__: JSON.stringify({target, externalManagementEnabled:process.env.SAHMT_FB_CUTOVER === 'true'}),
    ...(publication?{__SAHMT_PUBLISHED_APP_VERSION__:JSON.stringify(publication.appVersion)}:{})
  },
  base: target === 'FB' ? '/SAHMT-V2.0.github.io/gestao/' : '/SAHMT-V2.0.github.io/',
  build: {outDir: target === 'FB' ? 'dist/gestao' : 'dist', emptyOutDir: true, manifest: 'assets-manifest.json',rollupOptions:{input:{app:'index.html'}}},
  server: {host: '0.0.0.0'}
};});
