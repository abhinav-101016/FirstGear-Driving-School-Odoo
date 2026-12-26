import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

function makeMockAdapter(channel, providerName) {
  return {
    name: providerName,
    async send(notification) {
      // Allow safe failure simulation for testing backoff & dead-letter queue
      if (notification.payload?.simulateFailure) {
        const failTimes = Number(notification.payload.failAttempts ?? 99);
        if (notification.attempts < failTimes) {
          throw new Error(`Simulated ${channel} provider outage (attempt ${notification.attempts + 1})`);
        }
      }
      logger.info(`Delivered ${channel} via ${providerName}`, {
        notificationId: notification.id,
        to: notification.recipient_contact,
        template: notification.template_code,
      });
      return {
        providerMessageId: `${providerName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        raw: { accepted: true, channel, mode: 'mock' },
      };
    },
  };
}

const providers = {
  SMS: makeMockAdapter('SMS', `${env.smsProvider}-sms`),
  EMAIL: makeMockAdapter('EMAIL', `${env.emailProvider}-email`),
  WHATSAPP: makeMockAdapter('WHATSAPP', `${env.whatsappProvider}-whatsapp`),
  IN_APP: {
    name: 'postgres-in-app',
    async send(notification) {
      // In-app notifications are persisted directly in notifications.notifications
      return {
        providerMessageId: `inapp-${notification.id}`,
        raw: { accepted: true, channel: 'IN_APP', delivered: true },
      };
    },
  },
};

export function getProviderForChannel(channel) {
  return providers[channel] || providers.IN_APP;
}

export function listProviderInfo() {
  return Object.fromEntries(Object.entries(providers).map(([k, v]) => [k, v.name]));
}
