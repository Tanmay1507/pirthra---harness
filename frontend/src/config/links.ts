const rawGithubIssuesUrl = import.meta.env.VITE_GITHUB_ISSUES_URL?.trim();
const rawDiscordUrl = import.meta.env.VITE_DISCORD_URL?.trim();

export const GITHUB_ISSUES_URL =
  rawGithubIssuesUrl || 'https://github.com/Tanmay1507/pirthra---harness/issues';

export const DISCORD_INVITE_URL = rawDiscordUrl || '';
