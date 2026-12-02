// In short: `npm run dev` answers the streamed layers' addresses (/streams/<id>,
// /streams/<id>/<z>/<x>/<y>) as the site's worker does, with the same code (shared/tools/streams-handler.mjs).
// Each key comes from the shell (export NATIVE_LAND_KEY=...), or else from a
// line `export NAME=value` in a file in ~/.config/ecoscapes/ (*.env), never
// from the repo. Without its key, a streamed layer just doesn't draw.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { answerStream } from './streams-handler.mjs';
import { STREAMS_PATH, portalStreams } from '../streams.mjs';

const KEYS = path.join(os.homedir(), '.config', 'ecoscapes');

/** A key by its setting's name: the shell's, else a ~/.config/ecoscapes/*.env file's. */
export function keyOf(name) {
  if (process.env[name]) return process.env[name];
  if (!existsSync(KEYS)) return '';
  for (const f of readdirSync(KEYS).filter((f) => f.endsWith('.env'))) {
    const m = readFileSync(path.join(KEYS, f), 'utf8').match(new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*["']?([^"'\\s]+)`, 'm'));
    if (m) return m[1];
  }
  return '';
}

/** @param {string} base the site's base path */
export default function devStreams(base = '/') {
  const prefix = `${base.replace(/\/$/, '')}${STREAMS_PATH}`;
  return {
    name: 'ecoscapes:dev-streams',
    hooks: {
      'astro:server:setup': ({ server, logger }) => {
        server.middlewares.use(async (req, res, next) => {
          const url = (req.url || '').split('?')[0];
          if (!url.startsWith(prefix)) return next();
          // Read afresh each time: a sync while dev runs adds a stream.
          const r = await answerStream(portalStreams(), url.slice(prefix.length), (name) => {
            const k = keyOf(name);
            if (!k) logger.warn(`no ${name} in the shell or ~/.config/ecoscapes/*.env, so its layer can't be drawn`);
            return k;
          });
          res.statusCode = r.status;
          res.setHeader('content-type', r.status === 200 ? r.type : 'text/plain; charset=utf-8');
          res.setHeader('cache-control', r.cache || 'no-store');
          res.end(r.body ? (typeof r.body === 'string' ? r.body : Buffer.from(r.body)) : undefined);
        });
      },
    },
  };
}
