import { Page } from '../../components/Page.tsx';
import { ResumeActions } from './ResumeActions.tsx';

export function ResumeView() {
  return (
    <Page title="Résumé" intro="Read it on this site, or print it from the printable view.">
      <ResumeActions />
    </Page>
  );
}
