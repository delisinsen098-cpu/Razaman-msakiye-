import React, { useEffect, useMemo, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";

type PrayerDay = {
  day: number;
  dateLabel: string;
  imsak: string;
  iftar: string;
};

type CityData = {
  id: string;
  name: string;
  days: PrayerDay[];
};

type SettingsState = {
  cityId: string;
  imsakOffsetMin: number;
  iftarOffsetMin: number;
  notificationsEnabled: boolean;
};

const STORAGE_KEY = "@ramazan_imsakiye_settings_v1";

const CITIES: CityData[] = [
  {
    id: "antalya",
    name: "Antalya",
    days: [
      { day: 1, dateLabel: "1. Gün", imsak: "06:02", iftar: "19:01" },
      { day: 2, dateLabel: "2. Gün", imsak: "06:01", iftar: "19:02" },
      { day: 3, dateLabel: "3. Gün", imsak: "06:00", iftar: "19:03" },
      { day: 4, dateLabel: "4. Gün", imsak: "05:58", iftar: "19:04" },
      { day: 5, dateLabel: "5. Gün", imsak: "05:57", iftar: "19:05" },
    ],
  },
  {
    id: "istanbul",
    name: "İstanbul",
    days: [
      { day: 1, dateLabel: "1. Gün", imsak: "06:16", iftar: "19:02" },
      { day: 2, dateLabel: "2. Gün", imsak: "06:15", iftar: "19:03" },
      { day: 3, dateLabel: "3. Gün", imsak: "06:13", iftar: "19:04" },
      { day: 4, dateLabel: "4. Gün", imsak: "06:12", iftar: "19:05" },
      { day: 5, dateLabel: "5. Gün", imsak: "06:10", iftar: "19:06" },
    ],
  },
  {
    id: "ankara",
    name: "Ankara",
    days: [
      { day: 1, dateLabel: "1. Gün", imsak: "06:00", iftar: "18:47" },
      { day: 2, dateLabel: "2. Gün", imsak: "05:59", iftar: "18:48" },
      { day: 3, dateLabel: "3. Gün", imsak: "05:57", iftar: "18:49" },
      { day: 4, dateLabel: "4. Gün", imsak: "05:56", iftar: "18:50" },
      { day: 5, dateLabel: "5. Gün", imsak: "05:54", iftar: "18:51" },
    ],
  },
];

const DEFAULT_SETTINGS: SettingsState = {
  cityId: "antalya",
  imsakOffsetMin: 0,
  iftarOffsetMin: 0,
  notificationsEnabled: false,
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function parseMinutes(hhmm: string, offsetMin: number): number {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (h * 60 + m + offsetMin + 1440) % 1440;
  return total;
}

function formatMinutes(totalMin: number): string {
  const normalized = ((totalMin % 1440) + 1440) % 1440;
  const h = String(Math.floor(normalized / 60)).padStart(2, "0");
  const m = String(normalized % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function formatCountdown(diffSec: number): string {
  const safe = Math.max(0, diffSec);
  const h = String(Math.floor(safe / 3600)).padStart(2, "0");
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export default function App() {
  const [tab, setTab] = useState<"today" | "imsakiye" | "settings">("today");
  const [settings, setSettings] = useState<SettingsState>(DEFAULT_SETTINGS);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
        }
      } catch {
        // İlk açılışta varsayılan ayarlar kullanılır
      }
    })();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const updateSettings = async (next: SettingsState) => {
    setSettings(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Kayıt hatası yok sayılır
    }
  };

  const activeCity = useMemo(
    () => CITIES.find((c) => c.id === settings.cityId) ?? CITIES[0],
    [settings.cityId]
  );

  const todayRow = activeCity.days[0];
  const imsakMin = parseMinutes(todayRow.imsak, settings.imsakOffsetMin);
  const iftarMin = parseMinutes(todayRow.iftar, settings.iftarOffsetMin);

  const countdownInfo = useMemo(() => {
    const nowSec =
      now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const imsakSec = imsakMin * 60;
    const iftarSec = iftarMin * 60;

    if (nowSec < imsakSec) {
      return { label: "İmsaka kalan", diff: imsakSec - nowSec };
    }
    if (nowSec < iftarSec) {
      return { label: "İftara kalan", diff: iftarSec - nowSec };
    }
    return {
      label: "Yarınki imsaka kalan",
      diff: 24 * 3600 - nowSec + imsakSec,
    };
  }, [now, imsakMin, iftarMin]);

  const schedulePrayerNotifications = async (enable: boolean) => {
    if (!enable) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      await updateSettings({ ...settings, notificationsEnabled: false });
      return;
    }

    const perm = await Notifications.requestPermissionsAsync();
    if (perm.status !== "granted") {
      Alert.alert("İzin Gerekli", "Bildirimler için telefon ayarlarından izin ver.");
      return;
    }

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("prayer-times", {
        name: "Vakit Bildirimleri",
        importance: Notifications.AndroidImportance.HIGH,
      
