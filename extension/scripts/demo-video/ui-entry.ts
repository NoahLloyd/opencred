// Bundled into the v2 launch-film stage page: the extension's real content-script UI plus the
// site's featured posts. `src/lib/storage` is swapped for ../demo-video/storage-stub.ts at bundle
// time (see build-ui.ts), so the Deep View reads records from web/src/data/subjects.json.
import {
  FEATURED_BLUESKY_POSTS,
  FEATURED_LINKEDIN_POSTS,
  FEATURED_X_POSTS,
} from '../../../web/src/app/featured-posts';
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
  shouldShowInlineMark,
} from '../../src/lib/score';

(globalThis as unknown as { OC: unknown }).OC = {
  FEATURED_X_POSTS,
  FEATURED_LINKEDIN_POSTS,
  FEATURED_BLUESKY_POSTS,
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
  shouldShowInlineMark,
};
