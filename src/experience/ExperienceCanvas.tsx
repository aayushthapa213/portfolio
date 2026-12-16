/** The lazy 3D world: first-person free roam through the reused baked environments. Leaving it is ExperienceHost's button. */
import RoamWorld from './RoamWorld.tsx';

interface Props {
  caseStudyOpen: boolean;
  onExit: () => void;
}

const ExperienceCanvas: React.ComponentType<Props> = () => <RoamWorld />;

export default ExperienceCanvas;
