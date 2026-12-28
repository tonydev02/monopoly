// Menus, the player panel, the action bar and the dialogs: plain DOM and CSS over the canvas. Rules are not here:
// the screen reads the session (session.ts) and sends it actions.
import './ui.css';

export { mountApp as mountUi, type App, type AppOptions, type BoardPort } from './app.ts';
