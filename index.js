/**
 * @format
 */

// Polyfills for Node.js modules in React Native
global.Buffer = require('buffer').Buffer;

import { AppRegistry } from 'react-native';
import App from './frontend/App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);

