// Bundled into the demo-video stage page: the extension's real content-script UI.
// `src/lib/storage` is swapped for ./storage-stub.ts at bundle time (see ../render-demo-video.mjs).
import { FEATURED_X_POSTS } from '../../../web/src/app/featured-posts';
import subjects from '../../../web/src/data/subjects.json';
import { DeepViewController } from '../../src/content/deep-view';
import { PopoverController } from '../../src/content/popover';
import { formatIntegerScore } from '../../src/lib/format';
import {
  createOutcomeMarkSvg,
  createStageMarkSvg,
  formatClaimCount,
  orderedSubScores,
  outcomeMeta,
  scoreColor,
  scoreDisplay,
  scoreTextColor,
} from '../../src/lib/score';

(globalThis as unknown as { OC: unknown }).OC = {
  FEATURED_X_POSTS,
  SUBJECTS: subjects,
  DeepViewController,
  PopoverController,
  createOutcomeMarkSvg,
  createStageMarkSvg,
  formatClaimCount,
  formatIntegerScore,
  orderedSubScores,
  outcomeMeta,
  scoreColor,
  scoreDisplay,
  scoreTextColor,
};
