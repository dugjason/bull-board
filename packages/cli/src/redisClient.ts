import { Cluster, Redis, type ClusterOptions } from 'ioredis';
import type { RedisConnectionConfig } from './config/connection';

export type RedisClient = Redis | Cluster;

export function isCluster(client: RedisClient): client is Cluster {
  return typeof (client as Partial<Cluster>).nodes === 'function';
}

/** SCAN carries no key, so a cluster client would answer from one arbitrary master. */
export function scanTargets(client: RedisClient): RedisClient[] {
  return isCluster(client) ? client.nodes('master') : [client];
}

const keepHostnameForTlsVerification: ClusterOptions['dnsLookup'] = (address, callback) =>
  callback(null, address);

export function createRedisClient(
  connection: RedisConnectionConfig,
  redisOptions: Record<string, unknown>,
  noRetry: boolean
): RedisClient {
  if (connection.mode === 'cluster') {
    const options: ClusterOptions = {
      ...(connection.options.tls ? { dnsLookup: keepHostnameForTlsVerification } : {}),
      enableAutoPipelining: true,
      ...connection.clusterOptions,
      lazyConnect: true,
      redisOptions,
    };
    if (noRetry) options.clusterRetryStrategy = () => null;

    return new Cluster(connection.nodes, options);
  }

  const options = { enableAutoPipelining: true, ...redisOptions };
  if (connection.mode !== 'url') return new Redis(options);

  const client = new Redis(connection.url, options);
  // ioredis gives URL parameters precedence but leaves boolean values as strings.
  if (String(client.options.enableAutoPipelining) === 'false') {
    client.options.enableAutoPipelining = false;
  }
  return client;
}
