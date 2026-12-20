const scheduleWeekday = new Intl.DateTimeFormat('pt-BR', {weekday: 'long', timeZone: 'America/Sao_Paulo'});

export function scheduleTodayWeekday(date = new Date()) {
  return scheduleWeekday.format(date);
}

export function scheduleDateWeekday(value) {
  // Meio-dia UTC mantém o dia do calendário em São Paulo em qualquer fuso do aparelho.
  return isValidDateKey(value) ? scheduleWeekday.format(new Date(value + 'T12:00:00Z')) : '';
}

export function localDateKey(date = new Date(), timeZone = 'America/Sao_Paulo') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function isValidDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= daysPerMonth[month - 1];
}

export function shiftDateKey(value, days) {
  if (!isValidDateKey(value) || !Number.isInteger(days)) {
    throw new TypeError('Informe uma data ISO válida e um deslocamento inteiro.');
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new TypeError('A data informada não existe.');
  }
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}
