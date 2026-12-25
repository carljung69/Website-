/**
 * Every widget component by its registry id. Pass it (or a subset: only what a page renders, so
 * only those widgets' CSS and scripts ship) to RoadmapLayout as `widgets`.
 */
import RoadmapHeader from './RoadmapHeader.astro';
import TodayPanel from './TodayPanel.astro';
import CatchUp from './CatchUp.astro';
import PathMap from './PathMap.astro';
import TrackSwitcher from './TrackSwitcher.astro';
import TopicDrawer from './TopicDrawer.astro';
import StepChecklist from './StepChecklist.astro';
import Timeline from './Timeline.astro';
import WeekRhythm from './WeekRhythm.astro';
import StreakCard from './StreakCard.astro';
import GoalCard from './GoalCard.astro';
import CheckpointQuiz from './CheckpointQuiz.astro';
import ReviewQueue from './ReviewQueue.astro';
import SessionWrap from './SessionWrap.astro';
import WeeklyReview from './WeeklyReview.astro';

export const allWidgets = {
  'roadmap-header': RoadmapHeader,
  'today-panel': TodayPanel,
  'catch-up': CatchUp,
  'path-map': PathMap,
  'track-switcher': TrackSwitcher,
  'topic-drawer': TopicDrawer,
  'step-checklist': StepChecklist,
  timeline: Timeline,
  'week-rhythm': WeekRhythm,
  'streak-card': StreakCard,
  'goal-card': GoalCard,
  'checkpoint-quiz': CheckpointQuiz,
  'review-queue': ReviewQueue,
  'session-wrap': SessionWrap,
  'weekly-review': WeeklyReview,
};
