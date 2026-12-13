const MAX_BYTES = 20 * 1024 * 1024; // 20 MB cap

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': '*',
        },
      });
    }

    const url = new URL(request.url);
    const target = url.searchParams.get('url');
    if (!target || !/^https?:\/\//i.test(target)) {
      return new Response('Missing or invalid ?url= parameter', {
        status: 400,
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }

    const upstream = await fetch(target, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; C2PABatchChecker/1.0)',
        Accept: 'image/*,video/*,*/*',
      },
    });
    const contentLength = Number(upstream.headers.get('content-length') || '0');
    if (contentLength > MAX_BYTES) {
      return new Response('File exceeds 20MB limit', {
        status: 413,
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }

    const headers = new Headers(upstream.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Expose-Headers', 'Content-Type, Content-Length');
    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  },
};
