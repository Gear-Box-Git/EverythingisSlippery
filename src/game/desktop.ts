/** Put on the page by the Windows app before the game loads. Missing in a browser. */
export interface Desktop {
  quit(): void;
  /** Where a browser on the same network finds this computer's game, such as http://192.168.1.20:8787. */
  address: string | null;
}
export const desktop: Desktop | null = (window as { slipperyDesktop?: Desktop }).slipperyDesktop ?? null;
