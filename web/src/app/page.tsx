import {
  getAllSubjects,
  getOrderedSubScores,
  getSubjectBySlug,
  type Subject,
} from "@/lib/subjects";
import { type DirectorySubject } from "@/components/home-shell";
import { LiveHomeShell } from "@/components/live-home-shell";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import type {
  BlueskyTimelinePost,
  LinkedInTimelinePost,
  TimelineFeeds,
  TimelinePersonBase,
  XTimelinePost,
} from "@/components/timeline-feed";
import {
  FEATURED_BLUESKY_POSTS,
  FEATURED_LINKEDIN_POSTS,
  FEATURED_X_POSTS,
} from "./featured-posts";
import { pageMetadata } from "./page-metadata";

export const metadata = pageMetadata({ path: "/" });

function toTimelinePersonBase(subject: Subject): TimelinePersonBase {
  const subScores = getOrderedSubScores(subject.sub_scores, {
    excludeLowConfidence: true,
  })
    .slice(0, 3)
    .map((item) => ({
      label: item.label,
      score: Math.round(item.data.score),
    }));

  return {
    slug: subject.slug,
    name: subject.name,
    avatar: subject.avatar,
    score: subject.score,
    nResolved: subject.n_resolved,
    subScores:
      subScores.length > 0
        ? subScores
        : [{ label: "Factual", score: Math.round(subject.score) }],
  };
}

export default function HomePage() {
  const allSubjects = getAllSubjects();

  const xFeed: XTimelinePost[] = [];
  for (const post of FEATURED_X_POSTS) {
    const subject = getSubjectBySlug(post.slug);
    if (!subject || !subject.x_handle) continue;
    xFeed.push({
      ...toTimelinePersonBase(subject),
      xHandle: subject.x_handle,
      date: post.date,
      body: post.body,
      replies: post.replies,
      reposts: post.reposts,
      likes: post.likes,
      views: post.views,
    });
  }

  const linkedinFeed: LinkedInTimelinePost[] = [];
  for (const post of FEATURED_LINKEDIN_POSTS) {
    const subject = getSubjectBySlug(post.slug);
    if (!subject || !subject.linkedin_slug) continue;
    linkedinFeed.push({
      ...toTimelinePersonBase(subject),
      linkedinHeadline: post.linkedinHeadline,
      linkedinDegree: post.linkedinDegree,
      date: post.date,
      body: post.body,
    });
  }

  const blueskyFeed: BlueskyTimelinePost[] = [];
  for (const post of FEATURED_BLUESKY_POSTS) {
    const subject = getSubjectBySlug(post.slug);
    if (!subject || !subject.bluesky_handle) continue;
    blueskyFeed.push({
      ...toTimelinePersonBase(subject),
      bskyHandle: subject.bluesky_handle,
      date: post.date,
      body: post.body,
      replies: post.replies,
      reposts: post.reposts,
      likes: post.likes,
    });
  }

  const featuredFeeds: TimelineFeeds = {
    x: xFeed,
    linkedin: linkedinFeed,
    bluesky: blueskyFeed,
  };

  const directorySubjects: DirectorySubject[] = sortDirectory(
    allSubjects.map(toDirectorySubject),
  );

  return (
    <LiveHomeShell
      featuredFeeds={featuredFeeds}
      activityRows={[]}
      subjects={directorySubjects}
      activeAgentCount={null}
    />
  );
}
