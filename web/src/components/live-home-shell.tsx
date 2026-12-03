"use client";

import { type ComponentProps, useEffect, useState } from "react";
import { HomeShell } from "@/components/home-shell";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import type { SlimSubject } from "@/lib/subjects";

/**
 * The home page with a directory that follows the subjects API. It renders the imported records
 * first, then replaces the directory with the API's list, which adds people who exist only in the
 * contribution store and scores recomputed from published contributions.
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

  return <HomeShell {...props} subjects={live ?? props.subjects} />;
}
