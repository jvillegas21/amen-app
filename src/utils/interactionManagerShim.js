/**
 * React Native 0.88 removed InteractionManager, but the card animation in
 * @react-navigation/stack 6 still calls it, which crashes iOS and Android when
 * the first screen mounts. This provides the two methods the card uses.
 * Delete this file once the app is on React Navigation 7.
 *
 * Web is left alone: react-native-web still ships InteractionManager.
 */
const ReactNative = require('react-native');

if (ReactNative.Platform.OS !== 'web') {
  let lastHandle = 0;

  Object.defineProperty(ReactNative, 'InteractionManager', {
    configurable: true,
    value: {
      createInteractionHandle: () => ++lastHandle,
      clearInteractionHandle: () => {},
    },
  });
}
