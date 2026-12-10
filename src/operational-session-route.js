// A route may use multiple domains; enabling one never starts an exchange.
const consumers = Object.freeze({
  FI: Object.freeze([]),
  FJ: Object.freeze(['schedule', 'events', 'checklist', 'admin', 'people', 'absence-score-review', 'schedule-score-rules']),
  FH: Object.freeze(['labels', 'admin']),
  FG: Object.freeze(['checklist', 'fg-performance'])
});
export const absenceScoreRoute='#/fi-control/ausencias';
export const operationalSessionConsumer=(route,hash)=>route==='fi-control'
  ? ({[absenceScoreRoute]:'absence-score-review','#/fi-control/pontuacao':'schedule-score-rules'}[hash]??route) : route;
/** Recheck the actual route at use time; navigation events can be missed or delayed. */
export function synchronizeOperationalSessionRoute({station,session,readRoute}) {
  const active=Object.hasOwn(consumers,station)&&consumers[station].includes(readRoute());
  void session.setActive(active).catch(()=>{});
  return active;
}
export function bindOperationalSessionRoute({station, session, readRoute, subscribe}) {
  const update = () => synchronizeOperationalSessionRoute({station,session,readRoute});
  const stop = subscribe(update);
  update();
  return stop;
}
