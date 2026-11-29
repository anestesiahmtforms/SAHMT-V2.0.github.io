export const CHECKLIST_MAINTENANCE_FIELDS = Object.freeze(['preventiveAnnual', 'electricalAnnual', 'calibrationSemiannual']);

function isIsoDay(value) {
  if (typeof value !== 'string' || value.startsWith('0000-') || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function isIsoMonth(value) {
  return typeof value === 'string' && !value.startsWith('0000-') && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function checklistMaintenanceInputType(value) {
  return isIsoDay(value) ? 'date' : 'month';
}

export function normalizeChecklistMaintenance(value) {
  return Object.fromEntries(CHECKLIST_MAINTENANCE_FIELDS.map((key) => [key,
    value && typeof value === 'object' && typeof value[key] === 'string' ? value[key].trim() : ''
  ]));
}

export function checklistMaintenanceOverdue(value, today, reportedOverdue) {
  const dates = normalizeChecklistMaintenance(value);
  const reported = Array.isArray(reportedOverdue) ? reportedOverdue : [];
  return Object.fromEntries(CHECKLIST_MAINTENANCE_FIELDS.map((key) => [key,
    reported.includes(key) || isIsoDay(today) && (isIsoMonth(dates[key])
      ? dates[key] < today.slice(0, 7)
      : isIsoDay(dates[key]) && dates[key] < today)
  ]));
}

export function checklistMaintenanceStillReportedOverdue(station, maintenance) {
  const previous = normalizeChecklistMaintenance(station.maintenance);
  const next = normalizeChecklistMaintenance(maintenance);
  return CHECKLIST_MAINTENANCE_FIELDS.filter((key) =>
    station.maintenanceReportedOverdue.includes(key) && previous[key] === next[key]);
}

export function checklistMaintenanceForWrite(value) {
  // Preserve the text schema already used by earlier versions of the PWA.
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.length > 1000) throw new Error('Limite a manutenção a 1000 caracteres.');
    return text;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== CHECKLIST_MAINTENANCE_FIELDS.length ||
      !CHECKLIST_MAINTENANCE_FIELDS.every((key) => Object.hasOwn(value, key) && typeof value[key] === 'string')) {
    throw new Error('Confira os três campos de data da manutenção.');
  }
  const dates = normalizeChecklistMaintenance(value);
  if (Object.values(dates).some((date) => date !== '' && !isIsoDay(date) && !isIsoMonth(date))) {
    throw new Error('Informe datas válidas para a manutenção.');
  }
  return dates;
}
