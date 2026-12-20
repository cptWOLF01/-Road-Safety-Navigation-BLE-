import {NativeModules} from 'react-native';

interface ForegroundServiceModule {
  startService(): Promise<boolean>;
  stopService(): Promise<boolean>;
}

// Get the native module
const {ForegroundServiceModule} = NativeModules;

class ForegroundService {
  private isRunning = false;

  // Start the foreground service
  async start(): Promise<boolean> {
    try {
      console.log('🚀 Starting foreground service...');
      const result = await ForegroundServiceModule.startService();
      this.isRunning = true;
      console.log('✅ Foreground service started');
      return result;
    } catch (error) {
      console.log('❌ Error starting foreground service:', error);
      return false;
    }
  }

  // Stop the foreground service
  async stop(): Promise<boolean> {
    try {
      console.log('🛑 Stopping foreground service...');
      const result = await ForegroundServiceModule.stopService();
      this.isRunning = false;
      console.log('✅ Foreground service stopped');
      return result;
    } catch (error) {
      console.log('❌ Error stopping foreground service:', error);
      return false;
    }
  }

  // Check if service is running
  isServiceRunning(): boolean {
    return this.isRunning;
  }
}

export default new ForegroundService();