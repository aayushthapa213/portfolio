/**
 * Kiri's lines, one set per camera stop. The first is the possible opening copy from plan §4.1.
 * TODO — OWNER APPROVAL: every line is draft copy. The panel shows a TODO mark on unapproved lines.
 */
export interface KiriLine {
  stopId: string;
  text: string;
  approved: boolean;
}

export const kiriLines: readonly KiriLine[] = [
  { stopId: 'mouth', text: 'Some journeys begin with a destination. Others begin with a question.', approved: false },
  { stopId: 'signal', text: 'Follow the red light. The valley is just ahead.', approved: false },
  { stopId: 'valley', text: 'The markers along the trail tell where this started.', approved: false },
  { stopId: 'terrace', text: 'Look through the instrument. It points at what holds interest.', approved: false },
  { stopId: 'gallery_1', text: 'This is the first exhibit. Open it to read the case study.', approved: false },
];

export const linesFor = (stopId: string): KiriLine[] => kiriLines.filter((line) => line.stopId === stopId);
