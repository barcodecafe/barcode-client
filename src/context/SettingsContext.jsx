import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import * as settingsService from '../services/settingsService';
import { DEFAULT_SETTINGS } from '../services/settingsService';
import { socket } from '../services/socket';

const SettingsContext = createContext(null);
const CACHED_SETTINGS_KEY = 'site_settings_cache';
const SETTINGS_CHANNEL_NAME = 'barcode_site_settings';

const mergeServerSettings = (prev, incoming) => {
  if (!incoming || typeof incoming !== 'object') return prev;
  const clean = Object.fromEntries(
    Object.entries(incoming).filter(([, v]) => v !== undefined && v !== null)
  );
  return { ...DEFAULT_SETTINGS, ...prev, ...clean };
};

const getInitialSettings = () => {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const cached = localStorage.getItem(CACHED_SETTINGS_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      // Never trust stale cached selfPickupEnabled on initial paint; wait for live /api/settings
      return { ...DEFAULT_SETTINGS, ...parsed, selfPickupEnabled: false };
    }
  } catch (err) {
    console.warn('Failed to parse cached settings:', err);
  }
  return DEFAULT_SETTINGS;
};

export const SettingsProvider = ({ children }) => {
  const [settings, setSettingsState] = useState(getInitialSettings);
  const [isLoaded, setIsLoaded] = useState(true);
  const lastSyncAtRef = useRef(0);
  const channelRef = useRef(null);

  // Sync state to localStorage cache
  const updateLocalCache = useCallback((newSettings) => {
    try {
      if (typeof window !== 'undefined' && newSettings) {
        localStorage.setItem(CACHED_SETTINGS_KEY, JSON.stringify(newSettings));
      }
    } catch (err) {
      console.warn('Failed to cache settings:', err);
    }
  }, []);

  const broadcastToTabs = useCallback((newSettings) => {
    try {
      if (channelRef.current && newSettings) {
        channelRef.current.postMessage(newSettings);
      }
    } catch {
      // ignore BroadcastChannel errors
    }
  }, []);

  const syncFromServer = useCallback(
    (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncAtRef.current < 1500) return;
      lastSyncAtRef.current = now;

      settingsService
        .getSettings()
        .then((s) => {
          if (s) {
            setSettingsState((prev) => {
              const merged = mergeServerSettings(prev, s);
              updateLocalCache(merged);
              return merged;
            });
          }
        })
        .catch((err) => console.error('Failed to load site settings:', err))
        .finally(() => setIsLoaded(true));
    },
    [updateLocalCache]
  );

  useEffect(() => {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        channelRef.current = new BroadcastChannel(SETTINGS_CHANNEL_NAME);
        channelRef.current.onmessage = (event) => {
          if (event?.data && typeof event.data === 'object') {
            setSettingsState((prev) => {
              const merged = mergeServerSettings(prev, event.data);
              updateLocalCache(merged);
              return merged;
            });
          }
        };
      } catch {
        channelRef.current = null;
      }
    }

    // 1. Initial hydration from backend
    syncFromServer(true);

    // 2. Real-time WebSocket listeners + reconnect sync
    const handleSettingsUpdated = (incomingSettings) => {
      if (incomingSettings) {
        setSettingsState((prev) => {
          const updated = mergeServerSettings(prev, incomingSettings);
          updateLocalCache(updated);
          return updated;
        });
      }
    };

    const handleSocketConnect = () => syncFromServer(true);
    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncFromServer(false);
      }
    };
    const handleStorage = (e) => {
      if (e.key === CACHED_SETTINGS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setSettingsState((prev) => mergeServerSettings(prev, parsed));
        } catch {
          // ignore malformed storage value
        }
      }
    };

    socket.on('settings_updated', handleSettingsUpdated);
    socket.on('free_delivery_updated', handleSettingsUpdated);
    socket.on('connect', handleSocketConnect);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Periodic fallback poll for visible tabs when PM2 cluster runs without Redis adapter
    const pollTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncFromServer(false);
      }
    }, 15000);

    return () => {
      socket.off('settings_updated', handleSettingsUpdated);
      socket.off('free_delivery_updated', handleSettingsUpdated);
      socket.off('connect', handleSocketConnect);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(pollTimer);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, [syncFromServer, updateLocalCache]);

  const updateSettings = useCallback(async (newSettings) => {
    // ⚡ Optimistic UI update (Instant 0ms response in Admin and Client UI)
    setSettingsState((prev) => {
      const optimistic = { ...prev, ...newSettings };
      updateLocalCache(optimistic);
      broadcastToTabs(optimistic);
      return optimistic;
    });

    try {
      const updated = await settingsService.saveSettings(newSettings);
      if (updated) {
        const merged = { ...DEFAULT_SETTINGS, ...updated };
        setSettingsState(merged);
        updateLocalCache(merged);
        broadcastToTabs(merged);
        return merged;
      }
    } catch (err) {
      console.error('Failed to save settings to server:', err);
      syncFromServer(true);
      throw err;
    }
  }, [updateLocalCache, broadcastToTabs, syncFromServer]);

  const resetSettings = useCallback(async () => {
    // ⚡ Optimistic reset
    setSettingsState(DEFAULT_SETTINGS);
    updateLocalCache(DEFAULT_SETTINGS);
    broadcastToTabs(DEFAULT_SETTINGS);

    try {
      const reset = await settingsService.resetSettings();
      if (reset) {
        const merged = { ...DEFAULT_SETTINGS, ...reset };
        setSettingsState(merged);
        updateLocalCache(merged);
        broadcastToTabs(merged);
        return merged;
      }
      return DEFAULT_SETTINGS;
    } catch (err) {
      console.error('Failed to reset settings on server:', err);
      syncFromServer(true);
      throw err;
    }
  }, [updateLocalCache, broadcastToTabs, syncFromServer]);

  return (
    <SettingsContext.Provider value={{ settings, isSettingsLoaded: isLoaded, updateSettings, resetSettings }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};

export default SettingsContext;
