/** The lazy 3D world: first-person free roam through the reused baked environments. */
import RoamWorld from './RoamWorld.tsx';

interface Props {
  caseStudyOpen: boolean;
  onExit: () => void;
}

export default function ExperienceCanvas({ caseStudyOpen, onExit }: Props) {
  return <RoamWorld caseStudyOpen={caseStudyOpen} onExit={onExit} />;
}
