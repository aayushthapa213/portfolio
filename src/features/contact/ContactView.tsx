import { Page } from '../../components/Page.tsx';
import { Contact } from './Contact.tsx';

export function ContactView() {
  return (
    <Page title="Say hello" intro="Write to me, or find my work online.">
      <div className="max-w-3xl">
        <Contact resume />
      </div>
    </Page>
  );
}
