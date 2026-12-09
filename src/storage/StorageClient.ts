// Adapted from @supabase/storage-js 2.120.0 (MIT, Copyright (c) 2020 Supabase).
// Naijacloud: analytics (Iceberg) and vector buckets are not part of the
// Naijacloud Backend storage contract (see spec/PROTOCOL.md), so they are removed.
import StorageFileApi from './packages/StorageFileApi'
import StorageBucketApi from './packages/StorageBucketApi'
import { Fetch } from './lib/common/fetch'

export interface StorageClientOptions {
  /** Kept for supabase-js option compatibility. Has no effect on Naijacloud hosts. */
  useNewHostname?: boolean
}

export class StorageClient extends StorageBucketApi {
  constructor(
    url: string,
    headers: { [key: string]: string } = {},
    fetch?: Fetch,
    opts?: StorageClientOptions
  ) {
    super(url, headers, fetch, opts)
  }

  /**
   * Perform file operations in a bucket.
   *
   * @param id The bucket id to operate on.
   */
  from(id: string): StorageFileApi {
    return new StorageFileApi(this.url, this.headers, id, this.fetch)
  }
}
