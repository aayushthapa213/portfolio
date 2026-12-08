import { Page } from '../../components/Page.tsx';
import { ResumeActions } from './ResumeActions.tsx';

export function ResumeView() {
  return (
    <Page title="My résumé" intro="Read it here, or print it from the printable view.">
      <ResumeActions />
    </Page>
  );
}
