import { content } from '../../data/content.ts';
import { textOf } from '../../data/select.ts';
import { Settings } from './Settings.tsx';

export function SiteFooter() {
  return (
    <footer className="site-footer border-t border-hairline">
      <div className="wrap flex flex-col justify-between gap-6 py-12 sm:flex-row">
        <p className="font-display text-xl">{textOf(content.profile.name)}</p>
        <Settings />
      </div>
    </footer>
  );
}
