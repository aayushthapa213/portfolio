/** The header on the landing: aayush04, Projects, Résumé, Contact. The pages behind those links are the existing routes. */
export function InterviewHeader() {
  return (
    <header className="iv-bar">
      <a className="iv-mark" href="#" aria-label="aayush04, home">
        aayush04
        <i className="live" aria-hidden="true" />
      </a>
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
