export interface McpCatalogEntry {
  name: string;
  label: string;
  description: string;
  url: string;
  authNote: string;
}

export const MCP_CATALOG: McpCatalogEntry[] = [
  {
    name: 'notion',
    label: 'Notion',
    description: 'Search, read, and update Notion pages and databases.',
    url: 'https://mcp.notion.com/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'linear',
    label: 'Linear',
    description: 'Manage issues, projects, teams, and cycles.',
    url: 'https://mcp.linear.app/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'github',
    label: 'GitHub',
    description: 'Browse repos, pull requests, issues, and code.',
    url: 'https://api.githubcopilot.com/mcp/',
    authNote: 'OAuth / Token',
  },
  {
    name: 'figma',
    label: 'Figma',
    description: 'Inspect Figma designs, components, and variables.',
    url: 'https://mcp.figma.com/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'sentry',
    label: 'Sentry',
    description: 'Inspect error events, stack traces, and issues.',
    url: 'https://mcp.sentry.dev/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'supabase',
    label: 'Supabase',
    description: 'Query databases, manage tables, and inspect projects.',
    url: 'https://mcp.supabase.com/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'vercel',
    label: 'Vercel',
    description: 'Manage deployments, projects, logs, and domains.',
    url: 'https://mcp.vercel.com',
    authNote: 'OAuth',
  },
  {
    name: 'cloudflare',
    label: 'Cloudflare',
    description: 'Manage Workers, KV, R2, D1, and DNS.',
    url: 'https://mcp.cloudflare.com/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'stripe',
    label: 'Stripe',
    description: 'Inspect customers, payments, invoices, and subscriptions.',
    url: 'https://mcp.stripe.com',
    authNote: 'OAuth',
  },
  {
    name: 'atlassian',
    label: 'Atlassian',
    description: 'Access Jira issues and Confluence pages.',
    url: 'https://mcp.atlassian.com/v2/mcp',
    authNote: 'OAuth',
  },
  {
    name: 'context7',
    label: 'Context7',
    description: 'Fetch up-to-date library and framework documentation.',
    url: 'https://mcp.context7.com/mcp',
    authNote: 'Direct',
  },
];
