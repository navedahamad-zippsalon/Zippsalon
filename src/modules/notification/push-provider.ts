export type PushMessage = {
  userId: string;
  token: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

export interface PushProvider {
  send(message: PushMessage): Promise<void>;
}

export class MockPushProvider implements PushProvider {
  async send(message: PushMessage): Promise<void> {
    void message;
  }
}

