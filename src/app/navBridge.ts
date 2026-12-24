import { navBridge } from '../stores/experienceStore.ts';
import { chapterHash, openWorld, replaceHash, tidyPath } from '../utils/nav.ts';

/** Connects the store's navigation API to the address bar. Called once, before the first render. */
export function connectNavigation(): void {
  tidyPath();
  navBridge.openWorld = openWorld;
  navBridge.show2dChapter = (chapter) => replaceHash(chapterHash(chapter));
}
