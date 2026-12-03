import { filledSegmentCount, normalizeConfidence, scoreColor } from '../lib/score';
import type { ConfidenceLevel } from '../lib/types';

interface ScoreSegmentsProps {
  score: number;
  segments?: number;
  confidence?: ConfidenceLevel;
}

export function ScoreSegments({ score, segments = 10, confidence = 'high' }: ScoreSegmentsProps) {
  const filled = filledSegmentCount(score, segments);
  const color = scoreColor(score, 'dark');
  const isMedium = normalizeConfidence(confidence) === 'medium';

  return (
    <span className="oc-segments" aria-hidden="true">
      {Array.from({ length: segments }, (_, index) => {
        const isFilled = index < filled;
        return (
          <span
            key={index}
            className="oc-segment"
            data-filled={isFilled ? 'true' : 'false'}
            style={
              isFilled
                ? { backgroundColor: color, opacity: isMedium ? 0.78 : undefined }
                : undefined
            }
          />
        );
      })}
    </span>
  );
}
