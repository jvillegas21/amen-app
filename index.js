import 'react-native-url-polyfill/auto';
import './src/utils/interactionManagerShim';
import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
