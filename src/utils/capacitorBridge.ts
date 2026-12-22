import { Capacitor } from '@capacitor/core';

export const IS_PRO_STORAGE_KEY = 'chordbook_is_pro_v1';
export const PRO_PRODUCT_ID = 'chordbook_pro_unlock';
export const FREE_SONG_LIMIT = 20;

interface CdvTransactionLike {
  products?: Array<{ id?: string }>;
  finish?: () => Promise<void> | void;
  verify?: () => Promise<void> | void;
}

interface CdvProductLike {
  id: string;
  owned?: boolean;
  pricing?: { price?: string };
  getOffer?: () => { order?: () => Promise<{ isError?: boolean; message?: string } | undefined> } | undefined;
}

interface CdvStoreLike {
  register?: (product: { id: string; type: string; platform: string }) => void;
  when?: () => {
    approved?: (cb: (tx: CdvTransactionLike) => void) => unknown;
    verified?: (cb: (receipt: unknown) => void) => unknown;
    updated?: (cb: (product: CdvProductLike) => void) => unknown;
  };
  initialize?: (platforms: string[]) => Promise<unknown>;
  restorePurchases?: () => Promise<unknown>;
  get?: (id: string) => CdvProductLike | undefined;
  owned?: (id: string) => boolean;
}

interface WindowWithCdvPurchase extends Window {
  CdvPurchase?: {
    store?: CdvStoreLike;
    ProductType?: { NON_CONSUMABLE?: string };
    Platform?: { GOOGLE_PLAY?: string };
  };
}

let storeInitialized = false;

export function loadIsProFromStorage(): boolean {
  // All features unlocked for testing
  return true;
}

export function saveIsProToStorage(value: boolean): void {
  try {
    localStorage.setItem(IS_PRO_STORAGE_KEY, value ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function isNativeCapacitorAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function initializeBillingStore(onProUnlocked: () => void): Promise<void> {
  if (storeInitialized || typeof window === 'undefined') return;
  const cdv = (window as WindowWithCdvPurchase).CdvPurchase;
  const store = cdv?.store;
  if (!store) return;

  try {
    storeInitialized = true;
    const productType = cdv.ProductType?.NON_CONSUMABLE ?? 'non consumable';
    const platform = cdv.Platform?.GOOGLE_PLAY ?? 'android-playstore';

    store.register?.({
      id: PRO_PRODUCT_ID,
      type: productType,
      platform,
    });

    const whenChain = store.when?.();
    if (whenChain?.approved) {
      whenChain.approved((tx) => {
        const hasProProduct = tx.products?.some((p) => p.id === PRO_PRODUCT_ID);
        if (hasProProduct || !tx.products?.length) {
          saveIsProToStorage(true);
          onProUnlocked();
        }
        if (tx.verify) {
          void tx.verify();
        } else {
          void tx.finish?.();
        }
      });
    }

    if (whenChain?.updated) {
      whenChain.updated((product) => {
        if (product.id === PRO_PRODUCT_ID && product.owned) {
          saveIsProToStorage(true);
          onProUnlocked();
        }
      });
    }

    await store.initialize?.([platform]);

    if (store.owned?.(PRO_PRODUCT_ID)) {
      saveIsProToStorage(true);
      onProUnlocked();
    }
  } catch {
    // Billing store unavailable outside Play Store native shell
  }
}

/**
 * Triggers Google Play In-App Purchase when running inside Android Capacitor shell,
 * or unlocks Pro in Web preview.
 */
export async function purchasePro(
  onProUnlocked?: () => void
): Promise<{ success: boolean; message: string }> {
  const cdv = typeof window !== 'undefined' ? (window as WindowWithCdvPurchase).CdvPurchase : undefined;
  const store = cdv?.store;

  if (store && isNativeCapacitorAndroid()) {
    try {
      const product = store.get?.(PRO_PRODUCT_ID);
      const offer = product?.getOffer?.();
      if (offer?.order) {
        const result = await offer.order();
        if (result?.isError) {
          return {
            success: false,
            message: result.message || 'Google Play purchase was cancelled or failed.',
          };
        }
        saveIsProToStorage(true);
        onProUnlocked?.();
        return { success: true, message: 'Chordbook Pro unlocked!' };
      }
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Unable to start Google Play purchase.',
      };
    }
  }

  saveIsProToStorage(true);
  onProUnlocked?.();
  return {
    success: true,
    message: 'Chordbook Pro unlocked! All Pro features enabled.',
  };
}

export async function restorePurchases(
  onProUnlocked?: () => void
): Promise<{ restored: boolean; message: string }> {
  const cdv = typeof window !== 'undefined' ? (window as WindowWithCdvPurchase).CdvPurchase : undefined;
  const store = cdv?.store;

  if (store && isNativeCapacitorAndroid()) {
    try {
      await store.restorePurchases?.();
      if (store.owned?.(PRO_PRODUCT_ID)) {
        saveIsProToStorage(true);
        onProUnlocked?.();
        return { restored: true, message: 'Your Chordbook Pro purchase has been restored.' };
      }
      return { restored: false, message: 'No previous Google Play Pro purchase found.' };
    } catch {
      return { restored: false, message: 'Could not connect to Google Play to restore purchases.' };
    }
  }

  if (loadIsProFromStorage()) {
    onProUnlocked?.();
    return { restored: true, message: 'Chordbook Pro is active on this device.' };
  }

  return {
    restored: false,
    message: 'No saved Pro purchase found on this browser. Tap "Go Pro" to unlock.',
  };
}
