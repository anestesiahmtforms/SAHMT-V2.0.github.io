import {OCCURRENCE_GROUPS, OCCURRENCE_GRA_CLASSES} from './occurrence-schema.js';

export function occurrenceTopicLabel(group) {
  return `${OCCURRENCE_GROUPS.indexOf(group)+1}. ${group.title}`;
}

export function occurrenceSubtopicMarker(form) {
  const category=OCCURRENCE_GRA_CLASSES[form.id];
  return category?.startsWith('1') ? `<span class="occurrence-item-marker">${category[1].toLowerCase()})</span> ` : '';
}
