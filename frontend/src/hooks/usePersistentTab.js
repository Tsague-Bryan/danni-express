import { useEffect, useRef, useState } from 'react';

export function usePersistentTab(storageKey, defaultTab, allowedTabs) {
  const allowedTabsRef = useRef(allowedTabs);
  const skipNextHistoryPush = useRef(false);
  allowedTabsRef.current = allowedTabs;

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const savedTab = sessionStorage.getItem(storageKey);
      return allowedTabs.includes(savedTab) ? savedTab : defaultTab;
    } catch (_) {
      return defaultTab;
    }
  });

  useEffect(() => {
    const state = window.history.state || {};
    if (state.danniDashboardTabKey !== storageKey) {
      window.history.replaceState(
        { ...state, danniDashboardTabKey: storageKey, danniDashboardTab: activeTab },
        '',
        window.location.href
      );
    }

    const restoreTabFromHistory = (event) => {
      const nextTab = event.state?.danniDashboardTab;
      if (event.state?.danniDashboardTabKey === storageKey && allowedTabsRef.current.includes(nextTab)) {
        skipNextHistoryPush.current = true;
        setActiveTab(nextTab);
      }
    };

    window.addEventListener('popstate', restoreTabFromHistory);
    return () => window.removeEventListener('popstate', restoreTabFromHistory);
  }, [storageKey]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, activeTab);
    } catch (_) {
      // The dashboard remains usable when browser storage is unavailable.
    }

    if (skipNextHistoryPush.current) {
      skipNextHistoryPush.current = false;
      return;
    }

    const current = window.history.state || {};
    if (current.danniDashboardTabKey === storageKey && current.danniDashboardTab === activeTab) return;
    window.history.pushState(
      { ...current, danniDashboardTabKey: storageKey, danniDashboardTab: activeTab },
      '',
      window.location.href
    );
  }, [storageKey, activeTab]);

  return [activeTab, setActiveTab];
}
