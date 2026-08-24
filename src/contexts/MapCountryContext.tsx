// src/contexts/MapCountryContext.tsx
// 지도·개척 통계에 쓸 나라(경계 팩)를 저장합니다.
// UI 언어·복음 제시 언어와는 별개입니다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FC,
  type ReactNode,
} from 'react';

import {
  DEFAULT_MAP_COUNTRY,
  isMapCountryCode,
  type MapCountryCode,
} from '@/lib/admin-codes';
import { getMapCountryOption, type MapCountryOption } from '@/lib/admin-geo';

export const MAP_COUNTRY_STORAGE_KEY = 'missiotrack_lite_map_country';

type MapCountryContextValue = {
  mapCountry: MapCountryCode;
  mapCountryOption: MapCountryOption;
  setMapCountry: (country: MapCountryCode) => Promise<void>;
  /** 이 기기에서 지도 나라를 한 번이라도 고른 경우 true. 기본값 태국과 구분합니다. */
  hasChosenMapCountry: boolean;
  isMapCountryLoading: boolean;
};

const MAP_COUNTRY_CONTEXT_KEY = '__missiotrack_lite_map_country_context__';

type GlobalWithMapCountryContext = typeof globalThis & {
  [MAP_COUNTRY_CONTEXT_KEY]?: React.Context<MapCountryContextValue | null>;
};

const MapCountryContext =
  (globalThis as GlobalWithMapCountryContext)[MAP_COUNTRY_CONTEXT_KEY] ??
  createContext<MapCountryContextValue | null>(null);

(globalThis as GlobalWithMapCountryContext)[MAP_COUNTRY_CONTEXT_KEY] = MapCountryContext;

export const MapCountryProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [mapCountry, setMapCountryState] = useState<MapCountryCode>(DEFAULT_MAP_COUNTRY);
  const [hasChosenMapCountry, setHasChosenMapCountry] = useState(false);
  const [isMapCountryLoading, setIsMapCountryLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function loadCountry() {
      try {
        const saved = await AsyncStorage.getItem(MAP_COUNTRY_STORAGE_KEY);
        if (isMounted && isMapCountryCode(saved)) {
          setMapCountryState(saved);
          setHasChosenMapCountry(true);
        }
      } catch {
        // 기본 나라(TH) 유지, 미선택으로 둡니다.
      } finally {
        if (isMounted) {
          setIsMapCountryLoading(false);
        }
      }
    }

    void loadCountry();
    return () => {
      isMounted = false;
    };
  }, []);

  const setMapCountry = useCallback(async (country: MapCountryCode) => {
    setMapCountryState(country);
    setHasChosenMapCountry(true);
    try {
      await AsyncStorage.setItem(MAP_COUNTRY_STORAGE_KEY, country);
    } catch {
      console.warn('[MapCountryContext] Failed to persist map country', country);
    }
  }, []);

  const value = useMemo(
    () => ({
      mapCountry,
      mapCountryOption: getMapCountryOption(mapCountry),
      setMapCountry,
      hasChosenMapCountry,
      isMapCountryLoading,
    }),
    [hasChosenMapCountry, isMapCountryLoading, mapCountry, setMapCountry]
  );

  return <MapCountryContext.Provider value={value}>{children}</MapCountryContext.Provider>;
};

export function useMapCountry() {
  const context = useContext(MapCountryContext);
  if (!context) {
    throw new Error('useMapCountry must be used within a MapCountryProvider');
  }
  return context;
}
