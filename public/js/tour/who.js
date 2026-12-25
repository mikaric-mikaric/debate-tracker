// Whom a step is for, on a team page: its coach and admins give the work, and its speakers do it
import { state } from '../core.js';

export const coaches = () => !!state.cur?.manage;
export const speaks = () => !!state.cur && !state.cur.manage;
export const isAdmin = () => state.me?.role === 'admin';
export const isGuest = () => !state.me;
