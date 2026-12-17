import { createRoot } from 'react-dom/client';

import App from '../page';
import './styles.css';
import '@astryxdesign/theme-neutral/fonts.css';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';

createRoot(document.getElementById('root')!).render(<App />);
