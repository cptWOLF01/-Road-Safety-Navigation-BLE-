import React from 'react';
import Renderer from 'react-test-renderer';
import App, { meters } from '../App';
jest.setTimeout(45000);
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
}));
test('opens in scan-only mode and shows privacy limits', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await Renderer.act(async () => {
    tree = Renderer.create(<App />);
  });
  expect(JSON.stringify(tree.toJSON())).toContain('Start scan');
  await Renderer.act(async () => {
    tree.root
      .findAllByProps({ accessibilityRole: 'tab' })
      .filter(x => x.props.onPress).slice(-1)[0]
      .props.onPress();
  });
  expect(JSON.stringify(tree.toJSON())).toContain('Signal limits');
  await Renderer.act(async () => tree.unmount());
});
test('distance accounts for pending GPS and units', () => {
  expect([undefined, 0, 42.7, 1250].map(meters)).toEqual([
    '—',
    '0 m',
    '43 m',
    '1.3 km',
  ]);
});

