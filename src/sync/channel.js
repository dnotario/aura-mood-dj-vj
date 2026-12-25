/**
 * Low-latency same-origin BroadcastChannel bridge between the Controller booth
 * window and one or more fullscreen Stage output windows.
 */

export const CHANNEL_NAME = 'aura-dj-vj-v1';

export function createSyncChannel(role, onMessage) {
  if (typeof BroadcastChannel === 'undefined') {
    return {
      post: () => {},
      close: () => {},
      supported: false,
    };
  }

  const bc = new BroadcastChannel(CHANNEL_NAME);
  bc.onmessage = (event) => {
    const data = event.data;
    if (!data || data.from === role) return;
    onMessage(data);
  };

  return {
    supported: true,
    post(type, payload = {}) {
      try {
        bc.postMessage({ type, from: role, ts: performance.now(), ...payload });
      } catch {
        // Channel closed
      }
    },
    close() {
      try {
        bc.close();
      } catch {
        // ignore
      }
    },
  };
}
