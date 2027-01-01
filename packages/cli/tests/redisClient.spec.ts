import { resolveConnection } from '../src/config/connection';
import { parseFlags } from '../src/config/flags';
import { createRedisClient } from '../src/redisClient';

const url = `redis://localhost:${process.env.REDIS_PORT || 6379}/2`;

it.each([
  ['', 2],
  ['?enableAutoPipelining=false', 0],
] as const)('batches commands for BULL_BOARD_REDIS_URL%s unless disabled', async (query, size) => {
  const connection = resolveConnection({
    flags: parseFlags([]),
    env: { BULL_BOARD_REDIS_URL: url + query } as NodeJS.ProcessEnv,
    file: {},
  });
  if (connection.mode !== 'url') throw new Error('Expected a Redis URL');
  const client = createRedisClient(connection, { lazyConnect: true }, false);
  try {
    await client.connect();
    const replies = Promise.all([client.ping(), client.eval('return 42', 0)]);
    const pending = client.autoPipelineQueueSize;
    await expect(replies).resolves.toEqual(['PONG', 42]);
    expect(pending).toBe(size);
  } finally {
    client.disconnect();
  }
});

it('respects explicit Redis options', () => {
  const options = { lazyConnect: true, enableAutoPipelining: false };
  const client = createRedisClient({ mode: 'options', options }, options, false);
  expect(client.options.enableAutoPipelining).toBe(false);
});

it.each([undefined, false])('applies the cluster setting %s to the cluster client', (enabled) => {
  const client = createRedisClient(
    {
      mode: 'cluster',
      nodes: [{ host: 'localhost', port: 7101 }],
      options: {},
      clusterOptions: enabled === undefined ? {} : { enableAutoPipelining: enabled },
    },
    {},
    false
  );
  expect(client.options.enableAutoPipelining).toBe(enabled ?? true);
});
