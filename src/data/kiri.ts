/**
 * Kiri's lines, one set per camera stop. The first is the possible opening copy from plan §4.1.
 */
export interface KiriLine {
  stopId: string;
  text: string;
  approved: boolean;
}

export const kiriLines: readonly KiriLine[] = [
  { stopId: 'mouth', text: 'Some journeys begin with a destination. Others begin with a question.', approved: true },
  { stopId: 'signal', text: 'Follow the red light. The valley is just ahead.', approved: true },
  { stopId: 'valley', text: 'The markers along the trail tell where this started.', approved: true },
  { stopId: 'terrace', text: 'Look through the instrument. It points at what holds interest.', approved: true },
  { stopId: 'gallery_1', text: 'This is the first exhibit. Open it to read the case study.', approved: true },
];

export const linesFor = (stopId: string): KiriLine[] => kiriLines.filter((line) => line.stopId === stopId);
