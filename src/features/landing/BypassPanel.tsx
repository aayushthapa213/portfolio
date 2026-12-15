import { Dialog } from '../../components/overlays/Dialog.tsx';

const LINKS = [
  ['#projects', 'Projects', 'Every project, with its live link'],
  ['#contact', 'Contact', 'Email, LinkedIn and GitHub'],
  ['#resume', 'Résumé', 'Read or print the résumé'],
] as const;

/** The recruiter shortcut: plain links, no WebGL, no intro, no voice. A modal with a focus trap, Esc and focus return. */
export function BypassPanel({ onClose, returnFocus }: { onClose: () => void; returnFocus: () => HTMLElement | null }) {
  return (
    <Dialog titleId="bypass-title" onClose={onClose} returnFocus={returnFocus}>
      <h2 id="bypass-title" className="mb-2 text-heading">
        Show me the work
      </h2>
      <p className="mb-6 text-stone">No intro, no voice, no 3D.</p>
      <ul className="divide-y divide-hairline border-y border-hairline">
        {LINKS.map(([href, label, hint]) => (
          <li key={href}>
            <a className="flex min-h-14 flex-col justify-center py-2 text-body" href={href} onClick={onClose}>
              <span className="font-display text-heading">{label}</span>
              <span className="text-small text-stone">{hint}</span>
            </a>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
