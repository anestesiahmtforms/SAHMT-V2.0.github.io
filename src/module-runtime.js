import {governanceSessionReady} from './governance-access.js';

// The same gate is used for cards, deep links, lazy imports and each call.
// Server permissions remain authoritative. Nothing here grants a Firebase role.
export function createModuleHost(entries, {target, folderState}) {
  const modules = new Map(entries.map(entry => ['modulo/' + entry.id, entry]));

  function resolve(route, session) {
    const item = modules.get(route);
    if (target !== 'FA' || !item?.enabled || !item.folder || !governanceSessionReady(session)
      || session.offline || session.validatingProfile || session.activityPreview
      || !session.user.providerData?.some(provider => provider?.providerId === 'google.com')) return;
    const admin = session.accountMode !== 'team' &&
      (session.profile.role === 'administrador_app' || session.profile.permissions?.admin === true);
    if (item.access !== 'members' && !(item.access === 'admin' && admin)) return;
    const state=folderState(item.folder);
    return state==='active'||(item.id==='satisfacao-cliente'&&admin&&state==='inactive')?item:undefined;
  }

  function cards(session, escape) {
    return [...modules.keys()].map(route => {
      const item = resolve(route, session);
      if (!item || item.placement !== 'home') return '';
      return `<button type="button" class="module-card" data-route="${escape(route)}" data-folder-state="active">
        <span class="module-mark" aria-hidden="true">${escape(item.title.slice(0, 2).toUpperCase())}</span>
        <span><strong>${escape(item.title)}</strong><small>${escape(item.description)}</small></span>
        <span class="arrow" aria-hidden="true">›</span></button>`;
    }).join('');
  }

  // Return disposal immediately. Navigation can finish before import() or mount().
  function open(route, content, getSession, onRoute) {
    const item = resolve(route, getSession());
    if (!item || !content?.isConnected || !onRoute()) return;
    const uid = getSession().user.uid;
    const doc = content.ownerDocument;
    const panel = doc.createElement('div');
    const lifecycle = new AbortController();
    const {signal} = lifecycle;
    const pending = new Map();
    let cleanup;
    const isCurrent = () => !signal.aborted && content.isConnected && onRoute()
      && getSession().user?.uid === uid && resolve(route, getSession()) === item;

    function cancelRequests() {
      for (const call of pending.values()) call.controller.abort();
      pending.clear();
    }
    function dispose() {
      if (signal.aborted) return;
      lifecycle.abort();
      cancelRequests();
      panel.remove();
      return cleanup?.();
    }
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) cancelRequests();
    }, {signal});

    // Only the reviewed adapter can call a service. Coalesce concurrent
    // identical actions within this view. No cache across users or navigations.
    function requester(adapter) {
      return async (action, data = {}) => {
        if (!isCurrent() || doc.hidden) throw new DOMException('Acesso interrompido', 'AbortError');
        if (!item.actions.includes(action) || !adapter) throw Error('Ação indisponível');
        const key = JSON.stringify([action, data]);
        if (pending.has(key)) return pending.get(key).promise;
        const controller = new AbortController();
        const valid = () => isCurrent() && !controller.signal.aborted && !doc.hidden;
        const call = {controller};
        call.promise = Promise.resolve().then(() => {
          if (!valid()) throw new DOMException('Acesso interrompido', 'AbortError');
          return adapter.request(action, data, {uid, signal: controller.signal, isCurrent: valid});
        }).then(result => {
          if (!valid()) throw new DOMException('Resposta descartada', 'AbortError');
          return result;
        }).finally(() => {
          if (pending.get(key) === call) pending.delete(key);
        });
        pending.set(key, call);
        return call.promise;
      };
    }

    async function run() {
      const [view, adapter] = await Promise.all([item.load(), item.adapter?.()]);
      if (!isCurrent()) return;
      content.replaceChildren(panel);
      const close = await view.mount(panel, Object.freeze({signal, isCurrent, request: requester(adapter)}));
      if (typeof close === 'function') {
        if (signal.aborted) await close();
        else cleanup = close;
      }
      if (!isCurrent()) await dispose();
    }
    void run().catch(() => {
      if (isCurrent()) content.textContent = 'Não foi possível abrir o módulo. Volte ao início e tente novamente.';
      void dispose();
    });
    return dispose;
  }

  const pending = route => modules.has(route) && folderState(modules.get(route).folder) === null;
  return {resolve, cards, open, pending, routes: [...modules.keys()]};
}
