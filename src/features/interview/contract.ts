/** Shared by the page and the worker. Change it with care: both sides depend on it. */
export type Persona = 'aayush' | 'guide';
export type Topic = 'projects' | 'skills' | 'journey' | 'about' | 'contact';
export type ProjectSlug = 'buildmypc' | 'lamjung-drop' | 'shopit-nepal' | 'ird-coupon-checker';

/** What the stage should open. Comes from the answer list or the topic matcher, never from model text. */
export interface Show {
  topic: Topic;
  slug?: ProjectSlug;
}

/** voice=false: AI speech is spent for today, for everyone. spokenLeft counts this visit's voice questions. */
export interface Quota {
  spokenLeft: number;
  voice: boolean;
}

/** POST /api/chat for persona 'aayush'. Without a persona the request is the world robot's and nothing changes. */
export interface AskRequest {
  persona: 'aayush';
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  /** Random id kept in sessionStorage. */
  visit: string;
  via: 'voice' | 'text';
}

export type AskEvent =
  | { t: 'text'; v: string }
  | { t: 'show'; show: Show }
  | {
      t: 'done';
      source: 'answer' | 'model' | 'tired';
      quota: Quota;
      /** Recorded answer: /audio/me/<clip>.mp3 */
      clip?: string;
      /** Single-use permission to speak exactly this reply through /api/tts. Only for via 'voice'. */
      say?: string;
    };

/** POST /api/tts for persona 'aayush'. A body of { text } alone is the robot's and stays as it was. */
export interface SpeakRequest {
  text: string;
  visit: string;
  say: string;
}
export interface SpeakRefused {
  error: 'limit' | 'budget' | 'bad-request' | 'voice-unavailable';
}

export const VOICE_QUESTIONS = 5;
export const MAX_SPOKEN_CHARS = 220;
