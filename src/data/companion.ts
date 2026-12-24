/**
 * Aayush Jr.'s lines, one set per camera stop. Scene description only: nothing here claims anything about the owner.
 */
export interface GuideLine {
  stopId: string;
  text: string;
  approved: boolean;
}

export const guideLines: readonly GuideLine[] = [
  { stopId: 'mouth', text: 'Some journeys begin with a destination. Others begin with a question.', approved: true },
  { stopId: 'signal', text: 'Follow the red light. The valley is just ahead.', approved: true },
  { stopId: 'valley', text: 'The markers along the trail tell where this started.', approved: true },
  { stopId: 'terrace', text: 'Look out over the valley from here.', approved: true },
  { stopId: 'gallery_1', text: 'This is the first exhibit. Open it to read the case study.', approved: true },
  { stopId: 'workshop_0', text: 'Mind the shavings. Come and look around.', approved: true },
  { stopId: 'workshop_1', text: 'A warm lamp and an open laptop. This bench stays busy.', approved: true },
  { stopId: 'workshop_2', text: 'So many shapes on one wall. Follow the red thread.', approved: true },
  { stopId: 'workshop_3', text: 'Every tool has its hook. Take a closer look.', approved: true },
  { stopId: 'chamber_0', text: 'It is quiet here. Not everything has a shape yet.', approved: true },
  { stopId: 'chamber_1', text: 'Step up to the ring. This part of the map is still being drawn.', approved: true },
  { stopId: 'horizon_0', text: 'The lake is very still. Stay a moment.', approved: true },
  { stopId: 'horizon_1', text: 'Look across the water. The peak is still catching light.', approved: true },
  { stopId: 'finale_0', text: 'A roof, two lamps and a long view. We have arrived.', approved: true },
  { stopId: 'finale_1', text: 'This is the meeting place. Everything you need is on the panel.', approved: true },
];

export const linesFor = (stopId: string): GuideLine[] => guideLines.filter((line) => line.stopId === stopId);

/**
 * The landing intro, spoken by the robot as itself. DRAFT copy from the creative scout (copy.md), built only from the
 * owner-approved story (video editing first, then software and AI-powered apps). Captain to correct.
 */
/** The two lines under the name on the landing, from owner-approved facts (landing-village brief, 2026-12-17). */
export const heroLine = ['Full-stack developer building AI-powered apps', '& final-semester BCA student.'] as const;

/** What the robot's speech card says before anyone taps (owner's landing reference, 2026-12-17). */
export const heroKicker = 'Ready for a tour of my world?';

export const introLines: readonly string[] = [
  'Hi, I’m Aayush Jr., your guide to Aayush’s work.',
  'He started in video editing, then moved into software and AI-powered apps.',
  'Want to explore? Come on in.',
];
