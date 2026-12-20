import {NativeModules} from 'react-native';

interface BleAdvertiserModule {
  startAdvertising(deviceName: string, locationData: string): Promise<{
    status: string;
    message: string;
    mode?: number;
    txPower?: number;
  }>;
  stopAdvertising(): Promise<string>;
  isAdvertisingSupported(): Promise<{
    supported: boolean;
    bluetoothEnabled: boolean;
    adapterExists: boolean;
    bleSupported: boolean;
    multipleAdvSupported: boolean;
    advertiserAvailable: boolean;
    adapterName?: string;
    adapterState?: number;
  }>;
}

const {BleAdvertiserModule} = NativeModules;

export default BleAdvertiserModule as BleAdvertiserModule;