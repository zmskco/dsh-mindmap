/** Host half of mindmap: authenticated workspace file reads, creates and atomic auto-saves. */

import { registerMindmapFileRoute } from './src/host-files.js';

export const inject = ['connection'];

export function apply(ctx) {
  registerMindmapFileRoute(ctx);
}
