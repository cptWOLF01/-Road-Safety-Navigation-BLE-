export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
}

export interface LogEntry {
  timestamp: number;
  level: LogLevel;
  category: string;
  message: string;
}

class Logger {
  private logs: LogEntry[] = [];
  private maxLogs = 1000; // Keep last 1000 logs
  private logLevel = LogLevel.DEBUG; // Current log level
  private listeners: Array<(log: LogEntry) => void> = [];

  // Add a log entry
  private addLog(level: LogLevel, category: string, message: string): void {
    const logEntry: LogEntry = {
      timestamp: Date.now(),
      level,
      category,
      message,
    };

    // Add to internal log array
    this.logs.push(logEntry);
    
    // Keep only the last maxLogs entries
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }

    // Console log with appropriate level
    const formattedMessage = `[${category}] ${message}`;
    switch (level) {
      case LogLevel.DEBUG:
        console.log(`🔍 ${formattedMessage}`);
        break;
      case LogLevel.INFO:
        console.log(`ℹ️ ${formattedMessage}`);
        break;
      case LogLevel.WARN:
        console.warn(`⚠️ ${formattedMessage}`);
        break;
      case LogLevel.ERROR:
        console.error(`❌ ${formattedMessage}`);
        break;
    }

    // Notify listeners
    this.listeners.forEach(listener => listener(logEntry));
  }

  // Public logging methods
  debug(category: string, message: string): void {
    if (this.logLevel <= LogLevel.DEBUG) {
      this.addLog(LogLevel.DEBUG, category, message);
    }
  }

  info(category: string, message: string): void {
    if (this.logLevel <= LogLevel.INFO) {
      this.addLog(LogLevel.INFO, category, message);
    }
  }

  warn(category: string, message: string): void {
    if (this.logLevel <= LogLevel.WARN) {
      this.addLog(LogLevel.WARN, category, message);
    }
  }

  error(category: string, message: string): void {
    if (this.logLevel <= LogLevel.ERROR) {
      this.addLog(LogLevel.ERROR, category, message);
    }
  }

  // Location-specific logging
  location = {
    update: (lat: number, lng: number, accuracy: number) => {
      this.info('LOCATION', `GPS update: ${lat.toFixed(6)}, ${lng.toFixed(6)} (±${accuracy.toFixed(1)}m)`);
    },
    error: (error: string) => {
      this.error('LOCATION', `GPS error: ${error}`);
    },
    permission: (granted: boolean) => {
      this.info('LOCATION', `Permission ${granted ? 'granted' : 'denied'}`);
    },
    started: () => {
      this.info('LOCATION', 'Location tracking started');
    },
    stopped: () => {
      this.info('LOCATION', 'Location tracking stopped');
    },
  };

  // BLE-specific logging
  ble = {
    scanStart: () => {
      this.info('BLE', 'Scan started');
    },
    scanStop: () => {
      this.info('BLE', 'Scan stopped');
    },
    deviceFound: (deviceId: string, rssi: number) => {
      this.info('BLE', `Device discovered: ${deviceId} (${rssi} dBm)`);
    },
    deviceLost: (deviceId: string) => {
      this.info('BLE', `Device lost: ${deviceId}`);
    },
    dataReceived: (deviceId: string, data: string) => {
      this.debug('BLE', `Data from ${deviceId}: ${data}`);
    },
    dataSent: (data: string) => {
      this.debug('BLE', `Advertising: ${data}`);
    },
    permission: (granted: boolean) => {
      this.info('BLE', `Permission ${granted ? 'granted' : 'denied'}`);
    },
    error: (error: string) => {
      this.error('BLE', error);
    },
    initialized: () => {
      this.info('BLE', 'Service initialized');
    },
  };

  // Service-specific logging
  service = {
    started: (serviceName: string) => {
      this.info('SERVICE', `${serviceName} started`);
    },
    stopped: (serviceName: string) => {
      this.info('SERVICE', `${serviceName} stopped`);
    },
    error: (serviceName: string, error: string) => {
      this.error('SERVICE', `${serviceName} error: ${error}`);
    },
  };

  // App lifecycle logging
  app = {
    started: () => {
      this.info('APP', 'Application started');
    },
    background: () => {
      this.info('APP', 'App went to background');
    },
    foreground: () => {
      this.info('APP', 'App came to foreground');
    },
    error: (error: string) => {
      this.error('APP', error);
    },
  };

  // Get logs with optional filtering
  getLogs(
    category?: string,
    level?: LogLevel,
    limit?: number
  ): LogEntry[] {
    let filteredLogs = this.logs;

    if (category) {
      filteredLogs = filteredLogs.filter(log => log.category === category);
    }

    if (level !== undefined) {
      filteredLogs = filteredLogs.filter(log => log.level >= level);
    }

    if (limit) {
      filteredLogs = filteredLogs.slice(-limit);
    }

    return filteredLogs;
  }

  // Get formatted logs for display
  getFormattedLogs(limit = 50): string[] {
    return this.getLogs(undefined, undefined, limit).map(log => {
      const timestamp = new Date(log.timestamp).toLocaleTimeString();
      const levelIcon = ['🔍', 'ℹ️', '⚠️', '❌'][log.level];
      return `${timestamp} ${levelIcon} [${log.category}] ${log.message}`;
    });
  }

  // Add listener for real-time log updates
  addListener(listener: (log: LogEntry) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  // Clear all logs
  clearLogs(): void {
    this.logs = [];
    this.info('LOGGER', 'Logs cleared');
  }

  // Set log level
  setLogLevel(level: LogLevel): void {
    this.logLevel = level;
    this.info('LOGGER', `Log level set to ${LogLevel[level]}`);
  }

  // Export logs as text
  exportLogs(): string {
    const header = `BLE Location Sharing - Log Export\nGenerated: ${new Date().toISOString()}\n\n`;
    const logLines = this.logs.map(log => {
      const timestamp = new Date(log.timestamp).toISOString();
      const level = LogLevel[log.level];
      return `${timestamp} [${level}] [${log.category}] ${log.message}`;
    }).join('\n');
    
    return header + logLines;
  }
}

export default new Logger();