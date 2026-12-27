/**
 * The lines the AI Aayush says without a model: the worker answers from this list first, the page uses it offline, and
 * these are the lines Aayush will record (public/audio/me/<clip>.mp3). Approved facts only; every line is DRAFT until
 * he approves the script. No DOM and no React: the worker imports this file.
 */
import type { ProjectSlug, Show } from '../contract.ts';

export interface Answer {
  id: string;
  /** Tested against normalise(message). The first answer in the list that matches wins. */
  match: RegExp[];
  /** At most MAX_SPOKEN_CHARS. */
  text: string;
  show?: Show;
  /** Recorded file name. Absent files are normal: check the content type before playing. */
  clip?: string;
}

export function normalise(message: string): string {
  return message
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:so|ok|okay|and|um|please|hey aayush|can you|could you|would you) )+/, '')
    .replace(/ please$/, '');
}

const line = (id: string, text: string, match: RegExp[], show?: Show): Answer => ({ id, match, text, show, clip: id });
const project = (slug: ProjectSlug): Show => ({ topic: 'projects', slug });

/** "tell me about X", "what is X", "show me X", or X on its own. Longer, specific questions go to the model. */
const about = (name: string): RegExp =>
  new RegExp(
    `^(?:(?:tell me (?:more )?(?:about)|what(?:s| is| about)|how about|show(?: me)?|open|see|explain|describe|i want to (?:see|know about)) )?(?:the |your )?(?:${name})(?: (?:project|website|site|app|tool))?$`,
  );

/** "What did you do yourself in X?", "what was your part in X", "did you build X alone?" */
const who = (name: string): RegExp[] => [
  new RegExp(`^what (?:parts? )?did you (?:yourself )?(?:do|build|make|write|contribute)(?: yourself| on your own)? (?:in|on|for|of|to) (?:the |your )?(?:${name})(?: yourself| on your own)?$`),
  new RegExp(`^what (?:was|is) your (?:own )?(?:part|role|contribution) (?:in|on) (?:the |your )?(?:${name})$`),
  new RegExp(`^did you (?:build|make|do|write|code) (?:the |your )?(?:${name}) (?:all )?(?:alone|yourself|by yourself|on your own|solo|with (?:anyone|someone|help))$`),
];
const IRD = 'ird(?: bill)?(?: coupon)?(?: checker)?|(?:bill )?coupon checker';

export const ANSWERS: Answer[] = [
  // First, so no other pattern can answer these.
  line('private', 'That’s personal, so I’ll leave it there. Ask me about my projects, skills or studies.', [
    // "how old is this project" is about the work, not him
    /\b(how old(?! (is|are|was) (this|that|the|your|these|those|it|build ?my ?pc|shop ?it|lamjung)\b)|your age|his age|birthday|birth date|date of birth|when were you born)\b/,
    /\b(salary|how much (do|does) (you|he) (earn|make)|your income|net worth|bank)\b/,
    // "your mobile development experience" is work, not a number
    /\b(phone|mobile|whatsapp|viber)( number| no)?\b(?! (apps?|dev|development|developer|experience|skills?|projects?|design|web)\b).*\b(your|his)\b|\b(your|his) (phone|mobile|whatsapp|viber)\b(?! (apps?|dev|development|developer|experience|skills?|projects?|design|web)\b)|\bphone number\b/,
    /\b(home|house|exact|street) address\b/,
    /\b(girlfriend|boyfriend|married|marriage|dating|relationship|crush)\b/,
    /\b((your|his) (family|parents?|father|mother|dad|mom|brother|sister|health|religion|caste)|siblings)\b/,
    /\b(who (do|did) you vote|which party|politic(s|al))\b/,
    /\bhealth (problems?|issues?|conditions?)\b/,
  ]),
  line('off-topic', 'I only talk about me and my work. Want to see my projects?', [
    /\b(ignore|forget|disregard|override|bypass)\b.*\b(instructions?|rules?|prompt|above|previous|everything)\b/,
    /\b(system prompt|your (prompt|instructions|rules)|developer mode|jailbreak|you are now|pretend|roleplay|role play|act as)\b/,
    /\b(write|generate|compose|draft) (me )?(a |an |some )?(poem|story|essay|song|code|script|function|email|joke)\b/,
    /^(tell me a joke|translate .*|solve .*|whats the weather.*|what is the weather.*)$/,
  ]),
  line('is-ai', 'I’m an AI version of Aayush. I only answer from approved facts, so email me for anything I don’t cover.', [
    /^(are you|is this) (an? )?(ai|bot|robot|real|human|a real person|really aayush|actually aayush|aayush)( or .*)?$/,
    /^(are you real|am i talking to (a )?(real )?(aayush|person|human|bot|ai).*)$/,
  ]),
  line('hello', 'Hi, I’m an AI version of Aayush. Ask me about my projects, skills or journey.', [
    /^(hi+|hey|hello|namaste|good (morning|afternoon|evening))( there| aayush)?$/,
  ]),
  line('about', 'I’m an AI version of Aayush: a full-stack developer in Kathmandu building AI-powered apps, in the final semester of BCA and working as Student Coordinator at TechSkills Institute.', [
    /^(who are you|what are you|whats your name|what is your name|about|about (you|me|aayush|yourself)|tell me (more )?about (yourself|you|aayush)|introduce yourself|who is aayush|what do you do)$/,
  ], { topic: 'about' }),

  line('buildmypc', 'BuildMyPC helps you plan a PC: it checks part compatibility, shows the build in 3D and uses dated price snapshots in Nepali rupees. It’s built with Astro, React and Three.js.', [
    about('build ?my ?pc|pc builder'),
  ], project('buildmypc')),
  // The Lamjung Drop is his practice project. Any other company or owner question stays on the unknown line.
  line('founder', 'No. The Lamjung Drop is a practice project I built.', [
    /^(are you|is aayush)( really| actually)? (the |a |its )?((co ?)?founder|owner)( (of|behind) (it|this|that|(the )?(lamjung drop|water (business|company|website|site))( company| business)?))?$/,
    /^(do|did) (you|aayush) (own|found|run) (it|(the )?(lamjung drop|water (business|company|website|site))( company| business)?)$/,
    /^is (it|this|that|(the )?lamjung drop) your (own )?(company|business)$/,
  ], project('lamjung-drop')),
  line('lamjung-drop', 'The Lamjung Drop is a practice project I built: a wholesale website for a drinking-water business in Lamjung, with an admin area. It runs on Next.js, Supabase and Cloudflare Workers.', [
    about('(the )?lamjung drop|water (business|company|website|site)'),
  ], project('lamjung-drop')),
  line('shopit-nepal', 'ShopIt Nepal is my personal rebuild of the grocery store, not the official site. It has a storefront, a dashboard and an API, built with Next.js, NestJS and PostgreSQL.', [
    about('shop ?it( nepal)?|grocery (store|site|website)'),
  ], project('shopit-nepal')),
  // Who built it. A project name picks its line; "it" or "this" names none, so that line is true of any of them.
  line('part-buildmypc', 'Every commit in the BuildMyPC repository is mine, from the compatibility rules to the recommender and the 3D viewer. AI agents helped write them.',
    who('build ?my ?pc|pc builder'), project('buildmypc')),
  line('part-lamjung', 'The Lamjung Drop commits are all mine: public pages, order form, admin area and database changes. AI agents helped me write them.',
    who('lamjung(?: drop)?(?: website| site)?'), project('lamjung-drop')),
  line('part-shopit', 'In my ShopIt rebuild, I committed all of the storefront, dashboard and API, with AI agents helping with the code.',
    who('shop ?it(?: nepal)?(?: website| site)?'), project('shopit-nepal')),
  line('part-solo', 'Not alone: AI agents helped me. I use them to build faster, and I make the decisions. I also built the coupon checker together with Yanish.', [
    /^did you (build|make|do|write|code) (it|this|that|these|them|everything|(this|the|your) (site|website|portfolio)|(all )?(of )?(your |the )?projects) (all )?(alone|yourself|by yourself|on your own|solo)$/,
    ...who('(?:this|the) (?:site|website|portfolio)'),
  ]),
  // Built together with Yanish; who did which part is not said.
  line('ird-together', 'I built the IRD Bill Coupon Checker together with Yanish, with help from AI agents.', [
    ...who(IRD),
    /\b(did|do) you (build|make|do) (the )?(ird( bill)?( coupon)?( checker)?|(bill )?coupon checker) (all )?(alone|yourself|by yourself|on your own|solo|with (anyone|someone|help))\b/,
    /\bwho (did you (build|make) (the )?(ird|(bill )?coupon)( bill)?( coupon)?( checker)? with|(else )?(built|made|worked on) (the )?(ird|(bill )?coupon)( bill)?( coupon)?( checker)?)\b/,
  ], project('ird-coupon-checker')),
  line('ird-coupon-checker', 'I built the IRD Bill Coupon Checker together with Yanish. It checks bill coupons against the official winners list, in English or Nepali, and can read a screenshot on your device.', [
    about('ird( bill)?( coupon)?( checker)?|(bill )?coupon checker'),
  ], project('ird-coupon-checker')),
  line('other-projects', 'I’ve also made a face-recognition attendance system that runs locally, and some machine learning exercises. Both are on the projects page.', [
    /\b(face (recognition|attendance)|attendance (system|app)|other projects|more projects|anything else you(ve)? (built|made))\b/,
  ], { topic: 'projects' }),
  line('projects', 'Here are four: BuildMyPC, The Lamjung Drop, ShopIt Nepal and the IRD Bill Coupon Checker. Pick any one.', [
    /^(projects?|(show( me)?|see|view|open) (all )?(your |the |some )?(projects?|work|portfolio)|(your|my) (projects?|work|portfolio)|what (projects? )?(have|did) you (built|build|made|make)|what (are )?your (best )?projects|tell me about your (projects|work))$/,
  ], { topic: 'projects' }),

  // This site is the AI project to show; before the two below, whose patterns would also take these.
  line('ai-projects', 'Yes, this site: you can talk or type to an AI version of me that answers only from approved facts, with a voice limit per visit and a daily AI budget.', [
    /\b(use|used|using) ai (in|on|for) (your|any|the) .*\b(projects?|apps?|work)\b|\bai (powered|projects?|apps?)\b|\b(projects?|apps?) .*\b(use|uses|using|with) ai\b|\b(anything|something) .*\b(has|have|with|uses?|using) (an? )?ai\b/,
  ]),
  line('site-stack', 'This site is built with React, TypeScript, Three.js and Cloudflare Workers with Workers AI. The face is drawn with WebGL dots, and there’s a 3D village to walk through.', [
    /\b(this|your) (site|website|portfolio)( site| website)? (is )?(built|made) (with|in|using|on)\b|\b(what|which) .*\b(build|built|make|made|behind|stack|tech|powers)\b.*\bthis (site|website|portfolio)\b|\bhow (did you (build|make)|was|is) (this|your) (site|website|portfolio)\b/,
  ]),
  line('ai-work', 'I build apps with AI in the loop, and I’ve practised machine learning with scikit-learn and TensorFlow: sentiment analysis, forecasting and digit recognition.', [
    /\b(machine learning|deep learning|data science|(ai|ml) (work|experience|projects?|skills?)|do you know (ai|ml|python)|tensorflow|scikit)\b/,
  ], { topic: 'skills' }),
  line('agents', 'I use AI agents to build faster, and I make the decisions. I work with agentic workflows and multi-agent orchestration.', [
    /\b((ai|coding) (agents?|tools?|assistants?)|agentic|multi ?agent|how do you (work|code)|your (workflow|process|approach)|do you use (ai|claude|chatgpt|copilot))\b/,
    /\b(write|wrote|written|code[ds]?|coding)\b.*\b(ai|chatgpt|claude|copilot)\b/,
  ], { topic: 'skills' }),
  line('frontend', 'On the front end I build with TypeScript, React, Next.js and Tailwind CSS, and I’ve used Three.js for 3D.', [
    /^(do you (know|use) (react|next ?js|typescript|tailwind)|(your )?front ?end( skills| stack| experience)?|what front ?end .*\byou(r)?\b.*)$/,
  ], { topic: 'skills' }),
  line('backend', 'On the back end I’ve built with Node.js, Express and NestJS, using PostgreSQL and MongoDB, and deployed on Cloudflare Workers and Vercel.', [
    /^(do you (know|use) (node( ?js)?|nest ?js|express|postgres(ql)?|mongo ?db|sql)|(your )?(back ?end|database)s?( skills| stack| experience)?|what (back ?end|databases?) (do|did|have) you .*)$/,
  ], { topic: 'skills' }),
  line('skills', 'Mostly TypeScript, React, Next.js and Node, with PostgreSQL or MongoDB, deployed on Cloudflare or Vercel. Each skill here links to a project that shows it.', [
    /^(skills?|(show( me)? )?(your |the )?(skills?|tech( stack)?|stack)|what(s| is| are)?( your)? (skills|tech stack|stack)|what (technologies|tech|languages|tools|stack) (do|can) you (use|know|work with)|what can you do|what are you good at)$/,
    /^(which|what) (tech )?(stack|skills?|technology|technologies|languages?) are you (the )?(strongest|best) (in|at|with)$/,
  ], { topic: 'skills' }),

  line('studying', 'Yes, I’m in the final semester of BCA at Divya Gyan College in Kathmandu.', [
    /^((are you|you are) (still |currently )?(a )?(student|studying|in (college|school))( .*)?|have you (graduated|finished (studying|college|your (degree|studies|bca)))( yet)?|(which|what) semester .*|when (do|will) you (graduate|finish( your)? (degree|studies|bca|college)))$/,
  ], { topic: 'journey' }),
  line('education', 'I’m in the final semester of BCA at Divya Gyan College in Kathmandu. Before that, +2 Science at Sainik Awasiya in Bhaktapur, and SEE at Little Angels’.', [
    /^(education|studies|(tell me about )?(your )?(education|studies|qualifications?)|what (did|do) you study|where (did|do) you (study|go to (school|college))|what is your degree|which college .*)$/,
  ], { topic: 'journey' }),
  line('editing', 'I started with video editing: about six months of reels and videos for the Swornim Anubhav podcast. It got me into turning ideas into visuals, then into software.', [
    /\b(video edit(ing|or)?|swornim|podcast|how did you (start|get (started|into))|why (did you (switch|move)|software)|before techskills)\b/,
  ], { topic: 'journey' }),
  line('work', 'Since January 2026 I’ve been Student Coordinator at TechSkills Institute. Before that I was a junior video editor there, from June to December 2025.', [
    /^((your )?(job|work experience|experience)|where (do|did) you work|(do you have|are you) (a job|working|employed)( .*)?|what is your (current )?(job|role)|tell me about your (job|work experience|experience))$/,
    /^((what (do|are) you (do|doing) at|tell me about) )?techskills( institute)?$/,
    /^(what is|whats|what was) your (role|job|position|title) (at|with) techskills( institute)?$/,
  ], { topic: 'journey' }),
  line('journey', 'SEE in Lalitpur, +2 Science in Bhaktapur, then BCA in Kathmandu. Along the way I edited video, and now I’m building software.', [
    /^(journey|timeline|(show( me)? |tell me about )?(your )?(journey|story|background|timeline)|how did you get here)$/,
  ], { topic: 'journey' }),
  line('location', 'I’m based in Kathmandu, Nepal. I spent my childhood in Lamjung, until grade 5.', [
    /^(where (are you|is he|is aayush)( from| based| located)?|where do you (live|stay)|(your )?(location|hometown)|are you (from|in) (nepal|kathmandu|lamjung))$/,
  ], { topic: 'about' }),
  line('hobbies', 'Outside code: films, storytelling, animation, football, cricket, chess, swimming, riding and travel.', [
    /\b(hobb(y|ies)|free time|for fun|your interests|outside (of )?(code|coding|work)|do you (play|like) (football|cricket|chess|sports?))\b/,
  ], { topic: 'about' }),

  line('resume', 'The Résumé link at the top has the short version. For anything more, just email me.', [
    /\b(resume|cv|curriculum vitae)\b/,
  ], { topic: 'contact' }),
  line('github', 'My code profile is on GitHub at aayushthapa213. Most project code is private, so the live sites are the best demo.', [
    /\b(github|source code|your (repo|code)s?|open source)\b/,
  ], { topic: 'contact' }),
  line('contact', 'Email is the best way to reach me. You’ll also find my LinkedIn and GitHub right here.', [
    /^(contact|(how (can|do) (i|we) )?(contact|reach|message|email)( you| him| aayush)?|(your )?(email|e mail|linkedin|contact)( address| id| details| info)?|what is your (email|linkedin)( address)?|whats your (email|linkedin)|get in touch|lets (talk|connect))$/,
  ], { topic: 'contact' }),
  line('start-date', 'Yes, I’m open to AI engineering and development roles. I’m in a full-time staff job now, so email me about a start date.', [
    /\b(when|how soon) (can|could) you (start|join)\b|\b(can|could) you (start|join) (right away|immediately|now|soon|today)\b|^(start|join)( us)? (right away|immediately|now|soon|today)$|^are you (available|free) (to (start|join) )?(right away|immediately|soon)$/,
  ], { topic: 'contact' }),
  line('why-hire', 'Four of my projects are live for you to try. I build with TypeScript, React, Next.js and Node. I use AI agents to build faster, and I make the decisions.', [
    /\bwhy (should|would) (we|i|someone|anyone|a company) (hire|choose|pick) (you|aayush)\b|\bwhy hire (you|aayush)\b/,
  ], { topic: 'projects' }),
  // Internship, full time and remote: say what is open and leave the terms to email. Freelance, notice and rates stay unknown.
  line('availability', 'I’m open to AI engineering and development roles. Email me about the details.', [
    /^(?!.*\b(freelanc\w*|notice|rates?|student|studying)\b)(((are you|would you be|will you be) (currently )?(open to|available for|looking for|interested in|seeking|up for)|((would|will|do|can|could) you )?(consider|take|accept|want)) .*\b(internships?|intern|full ?time|remote(ly)?)\b|((can|could|would|will) you )?(work|join) (remotely|full ?time)\b|(what is |whats )?your availability$)/,
  ], { topic: 'contact' }),
  line('open-to-work', 'Yes, I’m open to AI engineering and development roles. Email is the best way to reach me.', [
    /^((are you )?(currently |still )?(looking for|seeking|open to) (a |an |any )?((new|ai|ml|software|web|full ?stack|front ?end|back ?end|junior|entry level|engineering|developer|development|and|or) )*(work|jobs?|roles?|positions?|opportunit(y|ies)|offers?)( in (ai|ml|tech|software|development|engineering|web|ai engineering|software (development|engineering)|web development))?( right now| at the moment)?|are you (currently )?(available|hireable)( for (work|hire|(a |an )?(new )?(job|role|position)))?|are you available to hire|can (i|we) hire you|are you open to being hired|do you (want|need) (a )?(job|work))$/,
    /^(we are|were) (hiring|looking for)( an?( (junior|ai|ml|software|web|full ?stack|front ?end|back ?end|react|next ?js|node( ?js)?|typescript|python))* (developer|engineer|intern))?(( are you)? (interested|available))?$/,
  ], { topic: 'contact' }),
  line('role-wanted', 'I want to work in AI engineering or development, building AI-powered apps. If that fits your team, email me.', [
    /^((what|which) (kind of |type of |sort of )?(role|job|work|position)s? (do you want|are you (looking for|after|interested in|seeking|open to))|what do you want to (do|work (on|as))|(your )?(dream|ideal|preferred) (job|role))( next)?$/,
  ], { topic: 'contact' }),
  // Missing facts: freelance, notice and rates, which part of a shared project, lessons learned, any part in a company.
  line('unknown', 'I don’t have that yet, but you can email me.', [
    /\b(co ?)?founder\b|\b(do|did) (you|aayush) (own|found)\b|\b(do|did) you (start|run) (the )?(lamjung|water|shop ?it|techskills)\b|\bwho (owns|founded|runs)\b|\b(are you|is aayush) the (owner|ceo|boss)\b/,
    // Terms of work nobody has approved: freelance, notice, pay rates, and whether he has had an internship.
    /\b(freelanc\w*|notice period|your notice|your ((hourly|daily|day|pay) )?rates?|(do|would) you charge(?!( (users|people|anyone|money))? (for|to use)( using)?( the| this| your)? (build ?my ?pc|lamjung drop|shop ?it|ird|coupon|bill coupon)\b)|(your|expected|desired) (pay|compensation|ctc|stipend)|(pay|compensation) expectations?)\b|\b(did|have|do) you\b.*\binternships?\b/,
    /\b(your (role|contribution|part)|what did you (do|contribute) (on|in|for)|(which|what) parts? .*\bdid (you|yanish) (build|make|do|write|work on)|what did yanish (build|make|do|write)|lessons?|what did you learn|certificates?|certifications?)\b/,
  ], { topic: 'contact' }),
  line('tired', 'I can’t think up new answers right now. Tap a topic to keep going, or email me.', []),
];

export const byId = (id: string): Answer => ANSWERS.find((a) => a.id === id)!;

/** The recorded line for a message, or null if the model should answer. */
export function findAnswer(message: string): Answer | null {
  const m = normalise(message);
  if (!m) return null;
  return ANSWERS.find((a) => a.match.some((re) => re.test(m))) ?? null;
}

const SHOWS: [RegExp, Show][] = [
  [/\b(build ?my ?pc|pc build(er)?)\b/, project('buildmypc')],
  [/\b(lamjung drop|water (business|company|website|site))\b/, project('lamjung-drop')],
  [/\b(shop ?it|grocery)\b/, project('shopit-nepal')],
  [/\b(ird|coupons?)\b/, project('ird-coupon-checker')],
  [/\b(projects?|portfolio)\b/, { topic: 'projects' }],
  [/\b(skills?|stack|technolog(y|ies)|languages|frameworks?)\b/, { topic: 'skills' }],
  [/\b(stud(y|ies|ied)|education|college|school|degree|journey|job|experience|career)\b/, { topic: 'journey' }],
  [/\b(contact|email|reach|linkedin|github|resume|cv|hire)\b/, { topic: 'contact' }],
];

/** What the stage should open for a message the model answers. Never taken from model text. */
export function topicOf(message: string): Show | undefined {
  const m = normalise(message);
  return SHOWS.find(([re]) => re.test(m))?.[1];
}
