const formatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone:'America/Sao_Paulo', dateStyle:'short', timeStyle:'short', hourCycle:'h23'
});

export function occurrenceTime(value) {
  const ms = value?.toMillis?.() ?? (value instanceof Date ? value.getTime()
    : Number.isFinite(value?.seconds) ? value.seconds * 1000 : value);
  // Pending results and acknowledgements use 0, not a recorded instant.
  if (!Number.isFinite(ms) || ms <= 0 || !Number.isFinite(new Date(ms).getTime())) return '';
  return formatter.format(ms).replace(', ', ' às ') + ' (Brasília)';
}

export function occurrenceStamp(label,value) {
  const time=occurrenceTime(value);
  return time ? '<small style="display:block;white-space:normal">'+label+' · '+time+'</small>' : '';
}
