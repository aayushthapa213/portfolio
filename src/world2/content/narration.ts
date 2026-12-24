/**
 * Every line the robot says in world2, by clip id. One source for the subtitles and for the recordings:
 * `WORLD2=1 node scripts/render-voice-clips.mjs` renders public/audio/world2/vo/<id>.mp3 from this table.
 * DRAFT until the captain approves the script. Facts about Aayush come from approved-facts.md only.
 * Newer than their recordings (corrected 2026-12-24, still to be rendered): c1-03, board-lamjung-drop, board-shopit-nepal.
 * After editing a line, re-render just that id: `WORLD2=1 CLIPS=c2-02 node scripts/render-voice-clips.mjs`.
 */
export const NARRATION = {
  'c1-01': 'Every story starts somewhere. This one starts in a village like this.',
  'c1-02': 'I’m Aayush Jr. I’ll be your guide.',
  'c1-03': 'Aayush is a full-stack developer building AI-powered apps. He loves building scalable solutions and learning about intelligent systems.',
  'c1-04': 'He spent his childhood in Lamjung, until grade 5. Come. Let’s find him.',
  'c2-01': 'His creative journey started with video editing.',
  'c2-02': 'For about six months he edited short reels and videos for Swornim Anubhav, a podcast channel.',
  'c2-03': 'Then, from June to December 2025, he was a junior video editor at TechSkills Institute.',
  'c2-04': 'Editing got him interested in turning stories and ideas into visuals.',
  'c3-01': 'Over time, he moved from the timeline to the code editor: software, web development and AI-powered apps.',
  'c3-02': 'He builds full-stack web apps with React, Next.js and Node.',
  'c3-03': 'His way of working: agentic workflows and multi-agent orchestration. Building software is his main direction now.',
  'c4-01': 'Every village has a place like this. People stop, sit, and talk.',
  'c4-02': 'Namaste! I’m showing a visitor around.',
  'c4-03': 'Just for a moment. They’re here to learn about Aayush.',
  'c4-04': 'Away from code, Aayush enjoys films, storytelling, animation, nature, football, cricket, chess, swimming, riding and travel.',
  'c4-05': 'He’s curious and observant. He likes learning by making things.',
  'c5-01': 'Since January 2026, he’s been a Student Coordinator at TechSkills Institute.',
  'c5-02': 'And he keeps building. The boards in the square show The Lamjung Drop and ShopIt Nepal.',
  'c5-03': 'If you’d like to reach him, it’s all here. Thanks for walking with me.',
  'board-lamjung-drop': 'The Lamjung Drop sells bottled water in cartons and jars in Lamjung. Aayush built its storefront and an admin area for sales, orders, customers and accounts, with Next.js on Cloudflare Workers.',
  'board-shopit-nepal': 'ShopIt Nepal is Aayush’s personal rebuild, not the official site: a grocery storefront, an operations dashboard and an API in one TypeScript project.',
} as const;

export type ClipId = keyof typeof NARRATION;
