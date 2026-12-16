/** How long a finished answer stays up before it fades. */
export const readingPause = (text: string) => Math.min(9000, 2500 + text.length * 45);
