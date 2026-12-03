import { filledSegmentCount, scoreColor } from '../lib/score';

interface ScoreSegmentsProps {
  score: number;
  segments?: number;
}

export function ScoreSegments({ score, segments = 10 }: ScoreSegmentsProps) {
  const filled = filledSegmentCount(score, segments);
  const color = scoreColor(score, 'dark');

  return (
    <span className="oc-segments" aria-hidden="true">
      {Array.from({ length: segments }, (_, index) => {
        const isFilled = index < filled;
        return (
          <span
            key={index}
            className="oc-segment"
            data-filled={isFilled ? 'true' : 'false'}
            style={isFilled ? { backgroundColor: color } : undefined}
          />
        );
      })}
    </span>
  );
}
