export interface Theme {
  id: string;
  label: string;
}

export declare const THEMES: Theme[];
export declare const DEFAULT_THEME: string;
/** The theme on the page now. */
export declare function currentTheme(): string;
/** Switch to a theme and remember it. Unknown names are ignored. */
export declare function setTheme(id: string): void;
/** A script to inline in <head> so a remembered theme applies before paint. */
export declare const themeScript: string;
