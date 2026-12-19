import type { MemoryCategory } from '../shared/types.js';

export interface DemoMemorySeed {
  documentId: string;
  category: MemoryCategory;
  context: string;
  content: string;
}

/**
 * Synthetic demonstration memories preloaded ONLY via real Hindsight Cloud retain() calls.
 * Clearly tagged as synthetic_demo so they are distinguished from live customer interactions.
 */
export const DEMO_SEEDS_BY_CUSTOMER: Record<string, DemoMemorySeed[]> = {
  'CUST-DEMO-01': [
    {
      documentId: 'demo-elena-env-01',
      category: 'environment',
      context: 'Customer device environment (synthetic demo)',
      content:
        'Elena Vance uses a Dell XPS 15 laptop running Windows 11 Home for daily remote work and video calls.',
    },
    {
      documentId: 'demo-elena-ticket-01',
      category: 'past_ticket',
      context: 'Previous support ticket TKT-1041 (synthetic demo)',
      content:
        'On her previous visit (ticket TKT-1041), Elena reported that her Dell laptop Wi-Fi keeps disconnecting every 20 minutes during meetings.',
    },
    {
      documentId: 'demo-elena-failed-01',
      category: 'solution_failed',
      context: 'Unsuccessful troubleshooting step (synthetic demo)',
      content:
        'Restarting the Wi-Fi router was already tried and DID NOT solve the Wi-Fi disconnecting issue on Elena’s Dell Windows 11 laptop. Do not suggest restarting the router again.',
    },
    {
      documentId: 'demo-elena-worked-01',
      category: 'solution_worked',
      context: 'Successful resolution (synthetic demo)',
      content:
        'Updating the Intel Wi-Fi network adapter driver and restarting the Dell laptop successfully fixed the Wi-Fi disconnecting problem previously.',
    },
    {
      documentId: 'demo-elena-pref-01',
      category: 'frustration_context',
      context: 'Customer support experience note (synthetic demo)',
      content:
        'Elena explicitly asked not to repeat basic troubleshooting steps she already tried and prefers short, clear, step-by-step instructions.',
    },
  ],
  'CUST-DEMO-02': [
    {
      documentId: 'demo-marcus-env-01',
      category: 'environment',
      context: 'Customer device environment (synthetic demo)',
      content:
        'Marcus Reed uses a MacBook Air M2 running macOS Sequoia with wireless Bluetooth headphones for conference calls.',
    },
    {
      documentId: 'demo-marcus-ticket-01',
      category: 'past_ticket',
      context: 'Previous support ticket TKT-2019 (synthetic demo)',
      content:
        'On his previous visit (ticket TKT-2019), Marcus reported that Bluetooth headphone audio keeps cutting out during calls.',
    },
    {
      documentId: 'demo-marcus-failed-01',
      category: 'solution_failed',
      context: 'Unsuccessful troubleshooting step (synthetic demo)',
      content:
        'Toggling Bluetooth off and back on did NOT resolve the audio dropouts on Marcus’s MacBook Air M2. Avoid recommending a simple Bluetooth toggle again.',
    },
    {
      documentId: 'demo-marcus-worked-01',
      category: 'solution_worked',
      context: 'Successful resolution (synthetic demo)',
      content:
        'Resetting the Audio MIDI Setup sample rate to 48 kHz and re-pairing the headphones fixed Marcus’s audio cutting out issue.',
    },
  ],
};
