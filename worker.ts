import { onRequest } from './functions/api/[[route]].ts';

interface WorkerEnv {
  DB: Parameters<typeof onRequest>[0]['env']['DB'];
  TEACHER_ADMIN_PASSWORD?: string;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
