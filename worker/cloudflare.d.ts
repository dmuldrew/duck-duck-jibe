// The few parts of Cloudflare that worker/index.ts uses.
declare module 'cloudflare:workers' {
  export interface State {
    storage: { sql: import('./scores.ts').Sql };
  }
  export interface Context {
    exports: { Leaderboard: { getByName(name: string): { fetch(request: Request): Promise<Response> } } };
  }
  export class DurableObject {
    constructor(state: State, env: unknown);
  }
}
