import { Page } from '../components/Page.tsx';

/** An address the site does not have. The header, the back link and these three all lead somewhere. */
export function NotFound() {
  return (
    <Page title="There is no page here" intro="The address may be old or mistyped. Everything on this site is one step away.">
      <div className="flex flex-wrap gap-4">
        <a className="btn btn-primary" href={import.meta.env.BASE_URL}>
          Go to the start
        </a>
        <a className="btn" href="#projects">
          See the projects
        </a>
        <a className="btn" href="#contact">
          Contact
        </a>
      </div>
    </Page>
  );
}
