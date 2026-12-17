import type { ExportLoss } from '@/export-losses.js';

/** A file's text as a format lays it out, empty when there is nothing to write, and what the format changes. */
export interface RenderedFile {
  contents: string;
  losses: ExportLoss[];
}
