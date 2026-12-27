export interface RecentErrorEvent {
  id: string;
  timestamp: string;
  source: 'server' | 'compactor' | 'webFetcher' | 'youtubeFetcher' | 'mcp' | 'sandbox';
  message: string;
  path?: string;
  statusCode?: number;
}

const MAX_RECENT_ERRORS = 50;

class AdminTelemetryStore {
  private compactor = {
    totalRuns: 0,
    successes: 0,
    failures: 0,
    activeCount: 0,
    lastRunAt: undefined as string | undefined,
    lastError: undefined as string | undefined,
  };

  private tools = {
    webFetcherCalls: 0,
    webFetcherErrors: 0,
    youtubeFetcherCalls: 0,
    youtubeFetcherErrors: 0,
    mcpOAuthFailures: 0,
    mcpToolErrors: 0,
    sandboxRuns: 0,
    sandboxErrors: 0,
  };

  private recentErrors: RecentErrorEvent[] = [];

  recordCompactorStart(): void {
    this.compactor.totalRuns += 1;
    this.compactor.activeCount += 1;
    this.compactor.lastRunAt = new Date().toISOString();
  }

  recordCompactorFinish(success: boolean, error?: string): void {
    this.compactor.activeCount = Math.max(0, this.compactor.activeCount - 1);
    if (success) {
      this.compactor.successes += 1;
    } else {
      this.compactor.failures += 1;
      if (error) {
        this.compactor.lastError = error;
        this.pushError('compactor', error);
      }
    }
  }

  recordWebFetcher(success: boolean, error?: string): void {
    this.tools.webFetcherCalls += 1;
    if (!success) {
      this.tools.webFetcherErrors += 1;
      if (error) this.pushError('webFetcher', error);
    }
  }

  recordYouTubeFetcher(success: boolean, error?: string): void {
    this.tools.youtubeFetcherCalls += 1;
    if (!success) {
      this.tools.youtubeFetcherErrors += 1;
      if (error) this.pushError('youtubeFetcher', error);
    }
  }

  recordMcpOAuthFailure(error: string): void {
    this.tools.mcpOAuthFailures += 1;
    this.pushError('mcp', error);
  }

  recordMcpToolError(error: string): void {
    this.tools.mcpToolErrors += 1;
    this.pushError('mcp', error);
  }

  recordSandboxRun(success: boolean, error?: string): void {
    this.tools.sandboxRuns += 1;
    if (!success) {
      this.tools.sandboxErrors += 1;
      if (error) this.pushError('sandbox', error);
    }
  }

  recordServerError(message: string, path?: string, statusCode = 500): void {
    this.pushError('server', message, path, statusCode);
  }

  private pushError(
    source: RecentErrorEvent['source'],
    message: string,
    path?: string,
    statusCode?: number
  ): void {
    this.recentErrors.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      source,
      message: message.slice(0, 300),
      path,
      statusCode,
    });
    if (this.recentErrors.length > MAX_RECENT_ERRORS) {
      this.recentErrors.length = MAX_RECENT_ERRORS;
    }
  }

  getSnapshot() {
    return {
      compactor: { ...this.compactor },
      tools: { ...this.tools },
      recentErrors: [...this.recentErrors],
    };
  }
}

export const adminTelemetry = new AdminTelemetryStore();
