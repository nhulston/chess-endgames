import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/inter/index.css'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.brown.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './base.css'
import './trainer/trainer.css'
import './trainer/maia.css'
import './trainer/result.css'
import './positions/library.css'
import './settings/settings.css'

createRoot(document.getElementById('root')!).render(<App />)
