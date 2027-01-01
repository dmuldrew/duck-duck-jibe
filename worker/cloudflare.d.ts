// The few parts of Cloudflare that worker/index.ts uses.
declare module 'cloudflare:workers' {
  export interface State {
    storage: { sql: import('./scores.ts').Sql };
    exports: Context['exports'];
  }
  interface Named {
    getByName(name: string): { fetch(request: Request): Promise<Response> };
  }
  export interface Context {
    exports: { Leaderboard: Named; Room: Named; Door: Named };
  }
  export class DurableObject {
    constructor(state: State, env: unknown);
  }
}
/** Two ends of one connection: the first goes back to the player and the second stays here. */
declare const WebSocketPair: new () => { 0: WebSocket; 1: WebSocket & { accept(): void } };
