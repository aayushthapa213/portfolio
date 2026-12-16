/** Entry module for workerd, which accepts only handler exports here. Everything else lives in brain.ts. */
import { handler } from './brain.ts';

export default handler;
