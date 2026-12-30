"""Free-only OpenRouter model swarm: sends one task to several free models and saves every answer.

Usage:
  set OPENROUTER_API_KEY first (never put the key in code or chat), then
  py tools/swarm.py "task text" [--lens "geometry and rigging" --lens "PBR shaders" ...] [--models 3] [--max-tokens 3500]
  py tools/swarm.py --file task.md --lens "animation and performance"

Answers go to swarm/runs/<timestamp>/<model>.md. They are drafts and ideas only.
Only models whose id ends in ':free' AND whose every listed price is 0 are used; there is no paid fallback.
Standard library only (no pip install needed).
"""
import argparse, datetime, json, os, re, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

API = 'https://openrouter.ai/api/v1'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def http(method, url, key=None, body=None, timeout=90):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header('Content-Type', 'application/json')
    if key:
        req.add_header('Authorization', 'Bearer ' + key)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))


def env_key():
    """Key from the git-ignored .env file in the game folder (line OPENROUTER_API_KEY=...)."""
    path = os.path.join(ROOT, '.env')
    if not os.path.exists(path):
        return None
    for line in open(path, encoding='utf-8-sig'):
        k, _, v = line.strip().partition('=')
        if k.strip() == 'OPENROUTER_API_KEY':
            return v.strip().strip('"').strip("'") or None
    return None


def is_zero(v):
    try:
        return float(v) == 0.0
    except (TypeError, ValueError):
        return False


def free_models():
    data = http('GET', API + '/models', timeout=30).get('data', [])
    out = []
    for m in data:
        mid, pr = m.get('id', ''), m.get('pricing') or {}
        if not mid.endswith(':free') or not pr:
            continue
        if all(is_zero(pr.get(k, '0')) for k in ('prompt', 'completion', 'request', 'image')) and all(is_zero(v) for v in pr.values()):
            out.append(mid)
    return out


class Pacer:
    """At most `slots` requests in flight, and starts at least `gap` seconds apart."""
    def __init__(self, slots=3, gap=3.2):
        self.sem, self.lock, self.gap, self.last = threading.Semaphore(slots), threading.Lock(), gap, 0.0

    def __enter__(self):
        self.sem.acquire()
        with self.lock:
            wait = self.last + self.gap - time.time()
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()

    def __exit__(self, *a):
        self.sem.release()


def ask(model, prompt, key, max_tokens, pacer):
    body = {'model': model, 'max_tokens': max_tokens, 'messages': [{'role': 'user', 'content': prompt}]}
    for attempt in (1, 2):                                  # one retry on 429 or an empty answer, then skip
        try:
            with pacer:
                r = http('POST', API + '/chat/completions', key, body, timeout=90)
            text = ((r.get('choices') or [{}])[0].get('message') or {}).get('content') or ''
            if text.strip():
                return text
            why = 'empty response'
        except urllib.error.HTTPError as e:
            why = 'HTTP %d' % e.code
            if e.code != 429:
                return None, why
        except Exception as e:                              # timeout, network
            return None, type(e).__name__
        if attempt == 1:
            print('  %s: %s, retrying once' % (model, why))
    return None, why


def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')   # Cyrillic folder names crashed print on Windows
    except Exception:
        pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('task', nargs='?', help='task text')
    ap.add_argument('--file', help='read the task from a file')
    ap.add_argument('--lens', action='append', default=[], help='a focus for one model; repeat for more models')
    ap.add_argument('--models', type=int, default=3, help='models to use when no --lens is given')
    ap.add_argument('--only', action='append', default=[], help='use this free model id (repeatable)')
    ap.add_argument('--max-tokens', type=int, default=3500)
    ap.add_argument('--list', action='store_true', help='list the free models and exit')
    a = ap.parse_args()

    models = free_models()
    if a.list:
        print('\n'.join(models)); return
    key = os.environ.get('OPENROUTER_API_KEY') or env_key()
    if not key:
        sys.exit('Put your key after OPENROUTER_API_KEY= in the .env file in the game folder, or set the OPENROUTER_API_KEY environment variable.')
    task = open(a.file, encoding='utf-8').read() if a.file else a.task
    if not task:
        sys.exit('Give a task, or --file task.md')
    if a.only:
        bad = [m for m in a.only if m not in models]
        if bad:
            sys.exit('Not a free model right now: ' + ', '.join(bad))
        models = a.only
    n = len(a.lens) or (len(a.only) if a.only else a.models)
    if not models:
        sys.exit('No free models are listed right now.')
    jobs = [(models[i % len(models)], (a.lens[i] if a.lens else None)) for i in range(n)]

    run = os.path.join(ROOT, 'swarm', 'runs', datetime.datetime.now().strftime('%Y%m%d-%H%M%S'))
    os.makedirs(run, exist_ok=True)
    pacer = Pacer()

    def work(job):
        model, lens = job
        prompt = task if not lens else 'Focus only on this angle: %s.\n\n%s' % (lens, task)
        res = ask(model, prompt, key, a.max_tokens, pacer)
        name = re.sub(r'[^A-Za-z0-9._-]+', '_', model) + ('__' + re.sub(r'[^A-Za-z0-9]+', '_', lens)[:40] if lens else '')
        if isinstance(res, tuple):
            print('  skipped %s (%s)' % (model, res[1])); return
        with open(os.path.join(run, name + '.md'), 'w', encoding='utf-8') as f:
            f.write('# %s\n\nLens: %s\n\n%s\n' % (model, lens or '-', res))
        print('  HTTP 200, saved %s' % os.path.join(run, name + '.md'))

    print('Running %d request(s) on free models; answers in %s' % (len(jobs), run))
    with ThreadPoolExecutor(max_workers=len(jobs)) as ex:
        list(ex.map(work, jobs))


if __name__ == '__main__':
    main()
