import {isValidDateKey} from './schedule-date.js';

// Nationwide dates in the federal calendar, excluding optional observances.
const nationalFixedHolidays = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];

function goodFridayKey(year) {
  // Gregorian Easter (Meeus/Jones/Butcher), then subtract two days.
  const golden = year % 19;
  const century = Math.floor(year / 100);
  const withinCentury = year % 100;
  const leapCorrection = Math.floor(century / 4);
  const lunarCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const paschalMoon = (19 * golden + century - leapCorrection - lunarCorrection + 15) % 30;
  const weekday = (32 + 2 * (century % 4) + 2 * Math.floor(withinCentury / 4) - paschalMoon - withinCentury % 4) % 7;
  const correction = Math.floor((golden + 11 * paschalMoon + 22 * weekday) / 451);
  const monthAndDay = paschalMoon + weekday - 7 * correction + 114;
  const friday = new Date(0);
  friday.setUTCFullYear(year, Math.floor(monthAndDay / 31) - 1, monthAndDay % 31 - 1);
  return friday.toISOString().slice(0, 10);
}

// Exceção pontual do Checklist, sem repetição anual. Vigências 3 e 4 da Central de Pontuação.
export function checklistDemandPeriod(day) {
  return isValidDateKey(day) && day >= '2026-12-24' && day <= '2027-01-03';
}

export function checklistScoringDayExemption(day) {
  if (!isValidDateKey(day)) throw new Error('FG_PERFORMANCE_DAY_INVALID');
  const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
  if (weekday === 0 || weekday === 6) return 'WEEKEND';
  if (['08-15', '12-08'].includes(day.slice(5))) return 'LOCAL_HOLIDAY';
  if (nationalFixedHolidays.includes(day.slice(5)) || goodFridayKey(Number(day.slice(0, 4))) === day) return 'NATIONAL_HOLIDAY';
  return checklistDemandPeriod(day) ? 'ON_DEMAND' : null;
}
