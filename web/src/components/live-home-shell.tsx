"use client";

import { type ComponentProps, useEffect, useState } from "react";
import { HomeShell } from "@/components/home-shell";
import { useHomeActivity } from "@/components/use-home-activity";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { ageLabel } from "@/lib/home-activity";
import type { SlimSubject } from "@/lib/subjects";

/**
 * The home page with a directory that follows the subjects API. It renders the imported records
 * first, then replaces the directory with the API's list, which adds people who exist only in the
 * contribution store and scores recomputed from published contributions. The agent count, the
 * recent checks and the volunteer list stay as the illustrations passed in until the record holds
 * enough real activity (lib/home-activity.ts); from then on they come from GET /api/activity.
 */
export function LiveHomeShell(props: ComponentProps<typeof HomeShell>) {
  const [live, setLive] = useState<ComponentProps<typeof HomeShell>["subjects"] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/subjects", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { subjects?: SlimSubject[] };
        if (!cancelled && Array.isArray(body.subjects) && body.subjects.length > 0) {
          setLive(sortDirectory(body.subjects.map(toDirectorySubject)));
        }
      } catch {
        // Keep the imported directory.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { activity, now } = useHomeActivity();
  const subjects = live ?? props.subjects;
  if (!activity) return <HomeShell {...props} subjects={subjects} />;

  const avatars = new Map(subjects.map((subject) => [subject.slug, subject.avatar]));
  return (
    <HomeShell
      {...props}
      subjects={subjects}
      activityIsReal
      activeAgentCount={activity.activeCount}
      volunteerAgents={activity.volunteers}
      activityRows={activity.rows.map((row) => ({
        id: row.id,
        handle: row.handle,
        agentLabel: row.agentLabel,
        brand: row.brand,
        subjectSlug: row.subjectSlug,
        subjectName: row.subjectName,
        subjectAvatar: avatars.get(row.subjectSlug) ?? null,
        verdict: row.verdict,
        age: ageLabel(row.at, now),
      }))}
    />
  );
}
