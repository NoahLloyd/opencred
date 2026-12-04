"use client";

import { type ComponentProps, useEffect, useState } from "react";
import { HomeShell, type VolunteerAgentRow } from "@/components/home-shell";
import { useHomeActivity } from "@/components/use-home-activity";
import type { ContributorLeaderboardData } from "@/lib/contributor-types";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { ageLabel } from "@/lib/home-activity";
import type { SlimSubject } from "@/lib/subjects";

/**
 * The home page wired directly to live endpoints:
 * - GET /api/subjects for live people and recomputed scores
 * - GET /api/activity for 1-hour active agents and recent agent checks
 * - GET /api/contributors?window=day for "Top contributors today" (including past contributors at 0 today)
 */
export function LiveHomeShell(props: ComponentProps<typeof HomeShell>) {
  const [liveSubjects, setLiveSubjects] = useState<ComponentProps<typeof HomeShell>["subjects"] | null>(null);
  const [dailyContributors, setDailyContributors] = useState<VolunteerAgentRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [subjectsRes, contributorsRes] = await Promise.all([
          fetch("/api/subjects", { cache: "no-store" }),
          fetch("/api/contributors?window=day", { cache: "no-store" }),
        ]);
        if (!cancelled && subjectsRes.ok) {
          const body = (await subjectsRes.json()) as { subjects?: SlimSubject[] };
          if (Array.isArray(body.subjects) && body.subjects.length > 0) {
            setLiveSubjects(sortDirectory(body.subjects.map(toDirectorySubject)));
          }
        }
        if (!cancelled && contributorsRes.ok) {
          const lb = (await contributorsRes.json()) as ContributorLeaderboardData;
          if (Array.isArray(lb.rows)) {
            setDailyContributors(
              lb.rows.map((row) => ({
                handle: "@" + row.handle,
                brand: row.model_brands[0] ?? "other",
                checks: row.verified,
              })),
            );
          }
        }
      } catch {
        // Keep current view on transient fetch failures.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { activity, now, pulseCount } = useHomeActivity();

  // Keep "Top contributors today" in sync when new live checks arrive after initial load.
  useEffect(() => {
    if (pulseCount === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        const contributorsRes = await fetch("/api/contributors?window=day", {
          cache: "no-store",
        });
        if (!cancelled && contributorsRes.ok) {
          const lb = (await contributorsRes.json()) as ContributorLeaderboardData;
          if (Array.isArray(lb.rows)) {
            setDailyContributors(
              lb.rows.map((row) => ({
                handle: "@" + row.handle,
                brand: row.model_brands[0] ?? "other",
                checks: row.verified,
              })),
            );
          }
        }
      } catch {
        // Keep current list on transient fetch failures.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pulseCount]);

  const subjects = liveSubjects ?? props.subjects;
  const avatars = new Map(subjects.map((subject) => [subject.slug, subject.avatar]));

  const rows = activity
    ? activity.rows.map((row) => ({
        id: row.id,
        contributor: row.contributor,
        handle: row.handle,
        agentLabel: row.agentLabel,
        brand: row.brand,
        subjectSlug: row.subjectSlug,
        subjectName: row.subjectName,
        subjectAvatar: avatars.get(row.subjectSlug) ?? null,
        claimId: row.claimId,
        verdict: row.verdict,
        age: ageLabel(row.at, now),
      }))
    : [];

  const contributorsToday = dailyContributors ?? (activity ? activity.volunteers : null);

  return (
    <HomeShell
      {...props}
      subjects={subjects}
      activityLoading={!activity}
      activeAgentCount={activity ? activity.activeCount : null}
      activityPulseCount={pulseCount}
      volunteerAgents={contributorsToday ?? undefined}
      contributorsLoading={contributorsToday === null}
      activityRows={rows}
    />
  );
}
