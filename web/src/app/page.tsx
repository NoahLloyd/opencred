import {
  getAllSubjects,
  getOrderedSubScores,
  getSubjectBySlug,
} from "@/lib/subjects";
import { type DirectorySubject } from "@/components/home-shell";
import { LiveHomeShell } from "@/components/live-home-shell";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import type { TimelinePerson } from "@/components/timeline-feed";
import { FEATURED_POSTS, FEATURED_SLUGS } from "./featured-posts";
import { pageMetadata } from "./page-metadata";

export const metadata = pageMetadata({ path: "/" });

export default function HomePage() {
  const allSubjects = getAllSubjects();

  const featuredPeople: TimelinePerson[] = [];
  for (const slug of FEATURED_SLUGS) {
    const subject = getSubjectBySlug(slug);
    if (!subject) continue;
    const postConfig = FEATURED_POSTS[slug];
    const subScores = getOrderedSubScores(subject.sub_scores, {
      excludeLowConfidence: true,
    })
      .slice(0, 3)
      .map((item) => ({
        label: item.label,
        score: Math.round(item.data.score),
      }));

    featuredPeople.push({
      slug: subject.slug,
      name: subject.name,
      avatar: subject.avatar,
      score: subject.score,
      nResolved: subject.n_resolved,
      xHandle: subject.x_handle ?? slug,
      bskyHandle: postConfig.bskyHandle,
      linkedinHeadline: postConfig.linkedinHeadline,
      linkedinDegree: postConfig.linkedinDegree,
      subScores:
        subScores.length > 0
          ? subScores
          : [{ label: "Factual", score: Math.round(subject.score) }],
      xPost: postConfig.xPost,
      linkedinPost: postConfig.linkedinPost,
      blueskyPost: postConfig.blueskyPost,
    });
  }

  const directorySubjects: DirectorySubject[] = sortDirectory(
    allSubjects.map(toDirectorySubject),
  );

  return (
    <LiveHomeShell
      featuredPeople={featuredPeople}
      activityRows={[]}
      subjects={directorySubjects}
      activeAgentCount={null}
    />
  );
}
