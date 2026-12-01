import '@fontsource-variable/nunito';
import { render } from 'preact';
import { App } from './App';
import { initTheme } from './theme';
import './styles.css';

initTheme();
render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}
