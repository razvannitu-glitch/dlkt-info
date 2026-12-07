/** Synchronous sign-out preflight, including an enrollment started in a different tab. */
export const DEVICE_BINDING_KEY = 'dlkt.reminder.device.v1';
export function hasStoredDeviceBinding() {
    try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(DEVICE_BINDING_KEY) !== null;
    }
    catch {
        return false;
    }
}
