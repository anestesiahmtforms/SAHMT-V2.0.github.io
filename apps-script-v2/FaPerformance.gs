// Checklist still checks this mode before queuing or delivering points to FB.
function faPerformanceOnly_() {
  return PropertiesService.getScriptProperties().getProperty('SAHMT_FA_PERFORMANCE_MODE') === 'FA_ONLY';
}
