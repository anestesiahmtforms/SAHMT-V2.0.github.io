import {createQuizBanner} from './quiz-banner.js';
import {fiControlRequest} from './fi-control-client.js';
import './quiz.css';
import './satisfaction.css';
import {registeredModules, quizEnabled} from './module-registry.js';
import {deployment} from './deployment-context.js';
import {operationalFolderState} from './operational-folder-runtime.js';
import {registerModuleRoutes} from './router.js';
import {createModuleHost} from './module-runtime.js';

export const moduleHost = createModuleHost(registeredModules, {
  target: deployment.target,
  folderState: operationalFolderState
});
registerModuleRoutes(moduleHost.routes);
moduleHost.quizEnabled = quizEnabled;
const banner = createQuizBanner(fiControlRequest);
let visibleController;
moduleHost.hideBanner = () => {
  visibleController?.abort();
  banner.hide();
};
moduleHost.resetBanner = () => {
  visibleController?.abort();
  banner.reset();
};
moduleHost.showBanner = (root, getSession, current) => {
  const uid = getSession().user?.uid;
  const permitted = () => current() && uid && getSession().user?.uid === uid &&
    moduleHost.resolve('modulo/quiz-de-conhecimentos', getSession());
  if (!permitted()) return;
  const doc = root.ownerDocument;
  visibleController?.abort();
  visibleController = new AbortController();
  const visible = () => {
    if (!root.isConnected || !permitted()) return;
    if (doc.hidden) banner.hide();
    else banner.show(root, uid, permitted, true);
  };
  doc.addEventListener('visibilitychange', visible, {signal: visibleController.signal});
  if (!doc.hidden) banner.show(root, uid, permitted);
};
