export type OutboundSms = {
to: string; // E.164 with leading +40
text: string;
orgId: string;
reminderIds: string[]; // one coalesced SMS may cover several reminders
};

export type SendResult =
| { ok: true; providerMessageId: string; parts: number }
| { ok: false; error: string; retryable: boolean };

export interface MessageSender {
send(msg: OutboundSms): Promise<SendResult>;
}
