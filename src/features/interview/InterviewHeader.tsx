import { LABEL } from './facts.ts';

/** The header on the landing. "AI version of Aayush" lives here, under the name: one fixed place in every state. */
export function InterviewHeader() {
  return (
    <header className="iv-bar">
      <div className="iv-who">
        <a className="iv-mark" href="#" aria-label="aayush04, home">
          aayush04
        </a>
        <p className="iv-label">{LABEL}</p>
      </div>
      <nav aria-label="Main">
        <a className="iv-nav" href="#projects">
          Projects
        </a>
        <a className="iv-nav" href="#resume">
          Résumé
        </a>
        <a className="iv-nav" href="#contact">
          Contact
        </a>
      </nav>
    </header>
  );
}
