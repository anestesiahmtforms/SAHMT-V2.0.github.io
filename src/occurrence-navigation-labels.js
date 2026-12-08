import {OCCURRENCE_GROUPS} from './occurrence-schema.js';

const incidentSubtopicLetters=Object.freeze({
  F01:'a', F02:'b', F03:'c', F04:'d', F05:'e', F06:'f', F07:'g'
});

export function occurrenceTopicLabel(group) {
  return `${OCCURRENCE_GROUPS.indexOf(group)+1}. ${group.title}`;
}

export function occurrenceSubtopicMarker(form) {
  const letter=incidentSubtopicLetters[form.id];
  return letter ? `<span class="occurrence-item-marker">${letter})</span> ` : '';
}
