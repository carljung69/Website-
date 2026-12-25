// The roadmap JSON chosen at build time (astro.config.mjs aliases it).
declare module 'rm:roadmap' {
  const roadmap: unknown;
  export default roadmap;
}

// The checked roadmaps of a project, by folder name (integration/index.mjs).
declare module 'virtual:roadmap-kit/roadmaps' {
  const roadmaps: Record<string, unknown>;
  export default roadmaps;
}
