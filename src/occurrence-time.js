const formatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone:'America/Sao_Paulo', dateStyle:'short', timeStyle:'short', hourCycle:'h23'
});

export function occurrenceTime(value) {
  const ms = value?.toMillis?.() ?? (value instanceof Date ? value.getTime()
    : Number.isFinite(value?.seconds) ? value.seconds * 1000 : value);
  if (!Number.isFinite(ms) || !Number.isFinite(new Date(ms).getTime())) return '';
  return formatter.format(ms).replace(', ', ' às ') + ' (Brasília)';
}

export function occurrenceStamp(label,value) {
  const time=occurrenceTime(value);
  return time ? '<small style="display:block;white-space:normal">'+label+' · '+time+'</small>' : '';
}
