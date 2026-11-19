import type { RequeueResult, ResumeQueue } from '../../src/queue/resume-queue.js';

export class FakeQueue implements ResumeQueue {
  readonly enqueued: string[] = [];
  failNext = false;

  enqueue(applicationId: string): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('redis down'));
    }
    if (!this.enqueued.includes(applicationId)) this.enqueued.push(applicationId);
    return Promise.resolve();
  }

  async requeue(applicationId: string): Promise<RequeueResult> {
    await this.enqueue(applicationId);
    return 'queued';
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
