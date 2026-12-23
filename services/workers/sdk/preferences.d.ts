export type WorkerThemeMode = 'light'|'dark';
export type WorkerContrastMode = 'standard'|'high';
export function getTheme(): WorkerThemeMode;
export function getContrastMode(): WorkerContrastMode;
export function subscribeToTheme(listener:(value:WorkerThemeMode)=>void): ()=>void;
export function subscribeToContrastMode(listener:(value:WorkerContrastMode)=>void): ()=>void;
