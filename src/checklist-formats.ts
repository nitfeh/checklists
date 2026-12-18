import { afsFormat } from '@/formats/afs.js';
import { dynonSkyviewFormat } from '@/formats/dynon-skyview.js';
import { foreflightFormat } from '@/formats/foreflight.js';
import { garminAceFormat } from '@/formats/garmin-ace.js';
import { garminPilotFormat } from '@/formats/garmin-pilot.js';
import { grtFormat } from '@/formats/grt.js';
import type { ChecklistFormat } from '@/schemas/checklist-format.js';

/** Returns every format this package writes and reads, with what each carries. */
export function listFormats(): ChecklistFormat[] {
  return [
    dynonSkyviewFormat,
    afsFormat,
    grtFormat,
    garminAceFormat,
    garminPilotFormat,
    foreflightFormat,
  ];
}
