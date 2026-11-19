import {
  assertSafeKey,
  StorageNotFoundError,
  type StorageService,
} from '../../src/storage/storage-service.js';

export class MemoryStorage implements StorageService {
  readonly files = new Map<string, Buffer>();

  save(key: string, data: Buffer): Promise<void> {
    assertSafeKey(key);
    this.files.set(key, Buffer.from(data));
    return Promise.resolve();
  }

  read(key: string): Promise<Buffer> {
    const data = this.files.get(key);
    return data ? Promise.resolve(data) : Promise.reject(new StorageNotFoundError(key));
  }

  delete(key: string): Promise<void> {
    this.files.delete(key);
    return Promise.resolve();
  }
}
