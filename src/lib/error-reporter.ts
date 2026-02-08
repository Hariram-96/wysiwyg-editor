/**
 * Frontend Error Reporter Service
 * 
 * Captures and reports frontend errors to the backend for centralized logging.
 * Includes global error handlers for uncaught exceptions, unhandled rejections,
 * and React error boundaries.
 */

// Types
export interface ErrorContext {
  url?: string;
  route?: string;
  component?: string;
  action?: string;
}

export interface UserInfo {
  user_id?: string;
  user_email?: string;
  session_id?: string;
  project_id?: string;
  page_id?: string;
}

export interface DeviceInfo {
  user_agent?: string;
  viewport_width?: number;
  viewport_height?: number;
  platform?: string;
}

export type ErrorSeverity = 'debug' | 'info' | 'warning' | 'error' | 'critical';
export type ErrorType = 'unhandled_exception' | 'unhandled_rejection' | 'react_error' | 'api_error' | 'custom';

export interface FrontendErrorReport {
  error_type: ErrorType;
  message: string;
  stack_trace?: string;
  source_file?: string;
  line_number?: number;
  column_number?: number;
  context?: ErrorContext;
  user?: UserInfo;
  device?: DeviceInfo;
  severity?: ErrorSeverity;
  timestamp?: string;
  app_version?: string;
  extra?: Record<string, unknown>;
}

interface ErrorReporterConfig {
  apiUrl: string;
  enabled: boolean;
  batchSize: number;
  flushInterval: number;
  maxRetries: number;
  sampleRate: number; // 0-1, percentage of errors to report
  ignorePatterns: RegExp[];
}

// Default configuration
const DEFAULT_CONFIG: ErrorReporterConfig = {
  apiUrl: `${import.meta.env.VITE_API_BASE_URL || ''}/api/errors/frontend`,
  enabled: import.meta.env.PROD || import.meta.env.VITE_ERROR_REPORTING_ENABLED === 'true',
  batchSize: 5,
  flushInterval: 5000, // 5 seconds
  maxRetries: 2,
  sampleRate: 1.0, // Report all errors
  ignorePatterns: [
    /ResizeObserver loop/i,
    /Loading chunk \d+ failed/i,
    /Network request failed/i,
    /AbortError/i,
    /cancelled/i,
  ],
};

class ErrorReporter {
  private config: ErrorReporterConfig;
  private errorQueue: FrontendErrorReport[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private isInitialized = false;
  private userInfo: UserInfo = {};
  private sessionId: string;
  private reportedErrors = new Set<string>(); // Dedupe errors

  constructor(config: Partial<ErrorReporterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.sessionId = this.generateSessionId();
  }

  /**
   * Initialize the error reporter and attach global handlers
   */
  public init(): void {
    if (this.isInitialized || typeof window === 'undefined') {
      return;
    }

    // Global error handler for uncaught exceptions
    window.addEventListener('error', this.handleGlobalError);

    // Global handler for unhandled promise rejections
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection);

    // Start the flush timer for batched reporting
    this.startFlushTimer();

    this.isInitialized = true;

    console.debug('[ErrorReporter] Initialized with config:', {
      enabled: this.config.enabled,
      apiUrl: this.config.apiUrl,
    });
  }

  /**
   * Cleanup and remove global handlers
   */
  public destroy(): void {
    if (!this.isInitialized) {
      return;
    }

    window.removeEventListener('error', this.handleGlobalError);
    window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);

    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    // Flush any remaining errors
    this.flush();

    this.isInitialized = false;
  }

  /**
   * Set user information for error context
   */
  public setUser(user: UserInfo): void {
    this.userInfo = { ...this.userInfo, ...user };
  }

  /**
   * Clear user information (e.g., on logout)
   */
  public clearUser(): void {
    this.userInfo = {};
  }

  /**
   * Report a custom error manually
   */
  public reportError(
    error: Error | string,
    options: {
      type?: ErrorType;
      severity?: ErrorSeverity;
      context?: ErrorContext;
      extra?: Record<string, unknown>;
    } = {}
  ): void {
    const errorObj = typeof error === 'string' ? new Error(error) : error;

    this.queueError({
      error_type: options.type || 'custom',
      message: errorObj.message,
      stack_trace: errorObj.stack,
      severity: options.severity || 'error',
      context: options.context,
      extra: options.extra,
    });
  }

  /**
   * Report a React error boundary catch
   */
  public reportReactError(
    error: Error,
    errorInfo: { componentStack?: string },
    componentName?: string
  ): void {
    this.queueError({
      error_type: 'react_error',
      message: error.message,
      stack_trace: error.stack,
      severity: 'error',
      context: {
        component: componentName,
        url: window.location.href,
        route: window.location.pathname,
      },
      extra: {
        componentStack: errorInfo.componentStack,
      },
    });

    // React errors should be flushed immediately
    this.flush();
  }

  /**
   * Report an API error
   */
  public reportApiError(
    error: Error,
    endpoint: string,
    method: string,
    statusCode?: number
  ): void {
    this.queueError({
      error_type: 'api_error',
      message: error.message,
      stack_trace: error.stack,
      severity: statusCode && statusCode >= 500 ? 'error' : 'warning',
      context: {
        url: endpoint,
        action: method,
      },
      extra: {
        statusCode,
        endpoint,
        method,
      },
    });
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  private handleGlobalError = (event: ErrorEvent): void => {
    // Don't report if we caused the error ourselves
    if (event.filename?.includes('error-reporter')) {
      return;
    }

    this.queueError({
      error_type: 'unhandled_exception',
      message: event.message || 'Unknown error',
      stack_trace: event.error?.stack,
      source_file: event.filename,
      line_number: event.lineno,
      column_number: event.colno,
      severity: 'error',
      context: {
        url: window.location.href,
        route: window.location.pathname,
      },
    });
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent): void => {
    const error = event.reason;
    const message = error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unhandled promise rejection';

    this.queueError({
      error_type: 'unhandled_rejection',
      message,
      stack_trace: error instanceof Error ? error.stack : undefined,
      severity: 'error',
      context: {
        url: window.location.href,
        route: window.location.pathname,
      },
      extra: {
        reason: typeof error === 'object' ? JSON.stringify(error) : String(error),
      },
    });
  };

  private queueError(report: Omit<FrontendErrorReport, 'user' | 'device' | 'timestamp'>): void {
    if (!this.config.enabled) {
      return;
    }

    // Check ignore patterns
    if (this.shouldIgnore(report.message)) {
      return;
    }

    // Apply sample rate
    if (Math.random() > this.config.sampleRate) {
      return;
    }

    // Dedupe similar errors within session
    const errorKey = this.getErrorKey(report);
    if (this.reportedErrors.has(errorKey)) {
      return;
    }
    this.reportedErrors.add(errorKey);

    // Build complete error report
    const fullReport: FrontendErrorReport = {
      ...report,
      timestamp: new Date().toISOString(),
      app_version: import.meta.env.VITE_APP_VERSION || 'unknown',
      user: {
        ...this.userInfo,
        session_id: this.sessionId,
      },
      device: this.getDeviceInfo(),
    };

    this.errorQueue.push(fullReport);

    // Flush immediately if queue is full
    if (this.errorQueue.length >= this.config.batchSize) {
      this.flush();
    }
  }

  private shouldIgnore(message: string): boolean {
    return this.config.ignorePatterns.some(pattern => pattern.test(message));
  }

  private getErrorKey(report: Omit<FrontendErrorReport, 'user' | 'device' | 'timestamp'>): string {
    // Create a key based on error type, message, and source
    return `${report.error_type}:${report.message.slice(0, 100)}:${report.source_file || ''}:${report.line_number || ''}`;
  }

  private startFlushTimer(): void {
    if (this.flushTimer) {
      return;
    }

    this.flushTimer = setInterval(() => {
      this.flush();
    }, this.config.flushInterval);
  }

  private async flush(): Promise<void> {
    if (this.errorQueue.length === 0) {
      return;
    }

    const errorsToSend = [...this.errorQueue];
    this.errorQueue = [];

    // Send each error individually (API expects single error per request)
    for (const error of errorsToSend) {
      await this.sendError(error);
    }
  }

  private async sendError(error: FrontendErrorReport, retryCount = 0): Promise<void> {
    try {
      const response = await fetch(this.config.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(error),
        // Don't include credentials to keep it simple for unauthenticated endpoint
      });

      if (!response.ok) {
        // If rate limited, don't retry
        if (response.status === 429) {
          console.warn('[ErrorReporter] Rate limited, skipping error report');
          return;
        }

        throw new Error(`HTTP ${response.status}`);
      }
    } catch (err) {
      // Retry on failure
      if (retryCount < this.config.maxRetries) {
        setTimeout(() => {
          this.sendError(error, retryCount + 1);
        }, Math.pow(2, retryCount) * 1000); // Exponential backoff
      } else {
        // Log to console as fallback
        console.error('[ErrorReporter] Failed to send error report:', error.message);
      }
    }
  }

  private getDeviceInfo(): DeviceInfo {
    return {
      user_agent: navigator.userAgent,
      viewport_width: window.innerWidth,
      viewport_height: window.innerHeight,
      platform: navigator.platform,
    };
  }

  private generateSessionId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}

// Export singleton instance
export const errorReporter = new ErrorReporter();

// Auto-initialize in browser environment
if (typeof window !== 'undefined') {
  // Initialize after DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => errorReporter.init());
  } else {
    errorReporter.init();
  }
}

export default errorReporter;
