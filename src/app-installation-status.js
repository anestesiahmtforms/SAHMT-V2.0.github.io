import {isReconnectionReceipt} from './app-reconnection-receipts.js';

function installationTimestamp(value) {
  const seconds = value?.seconds ?? value?._seconds;
  const nanoseconds = value?.nanoseconds ?? value?._nanoseconds ?? 0;
  const timestamp = value?.toMillis?.() ?? value?.toDate?.()?.getTime() ??
    (Number.isFinite(seconds) ? seconds * 1000 + nanoseconds / 1e6 :
      typeof value === 'string' ? Date.parse(value) : value);
  return Number.isFinite(timestamp) && timestamp > 0 && timestamp <= 8.64e15 ? timestamp : 0;
}

export function latestAppConnection(devices, target, displayMode) {
  let latest = null;
  for (const device of devices) {
    if (device.target !== target || device.displayMode !== displayMode || isReconnectionReceipt(device)) continue;
    const lastSeenAt = installationTimestamp(device.lastSeenAt);
    if (lastSeenAt > (latest?.lastSeenAt ?? 0)) latest = {device, lastSeenAt};
  }
  return latest;
}
