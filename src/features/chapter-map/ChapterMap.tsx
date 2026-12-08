import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { chapterHash } from '../../utils/nav.ts';

export function ChapterMap() {
  return (
    <Page title="Chapter Map" intro="My story in order. Open any chapter directly.">
      <ol className="divide-y divide-hairline border-y border-hairline">
        {content.chapters.map((c) => (
          <li key={c.id}>
            <a href={chapterHash(c.id)} className="group grid gap-x-8 py-6 sm:grid-cols-[8rem_1fr]">
              <span className="meta pt-2">{c.label}</span>
              <span>
                <span className="block font-display text-2xl leading-tight underline-offset-4 group-hover:underline sm:text-3xl">{c.title}</span>
                <span className="mt-1 block text-stone">{c.purpose}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </Page>
  );
}
