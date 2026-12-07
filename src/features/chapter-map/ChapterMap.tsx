import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { chapterHash } from '../../utils/nav.ts';

export function ChapterMap() {
  return (
    <Page title="Chapter Map" intro="The journey in order. Every chapter can be opened directly.">
      <ol className="flex flex-col gap-3">
        {content.chapters.map((c) => (
          <li key={c.id}>
            <a href={chapterHash(c.id)} className="card block">
              <span className="eyebrow block">{c.label}</span>
              <span className="block font-display text-2xl">{c.title}</span>
              <span className="block text-mist">{c.purpose}</span>
            </a>
          </li>
        ))}
      </ol>
    </Page>
  );
}
