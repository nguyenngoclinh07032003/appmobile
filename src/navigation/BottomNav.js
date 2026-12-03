import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { C, shadow } from '../theme';
import { useApp } from '../context';
import { AppIcon } from '../components';
import { CUSTOMER_TABS, TECH_TABS } from './routes';

export default function BottomNav() {
  const { s, nav, d } = useApp();
  const role = s.auth?.role || s.role;
  const tabs = role === 'tech' ? TECH_TABS : CUSTOMER_TABS;
  const activeTab = tabs.some((t) => t.id === nav.tab) ? nav.tab : tabs[0]?.id;
  const badges = role === 'tech'
    ? { 'tech-jobs': d.newJobs.length }
    : { activity: d.activeOrders.length };

  return (
    <View style={styles.nav}>
      {tabs.map((t) => {
        const on = activeTab === t.id;
        return (
          <TouchableOpacity
            key={t.id}
            style={styles.navItem}
            onPress={() => nav.go(t.id)}
            activeOpacity={0.72}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            {on ? <View style={styles.activeIndicator} /> : null}
            <View style={[styles.navIcon, on && styles.navIconOn]}>
              <AppIcon
                icon={t.icon}
                size={20}
                color={on ? C.primary : C.muted}
                strokeWidth={on ? 2.4 : 1.9}
              />
              {badges[t.id] ? (
                <View style={styles.navBadge}>
                  <Text style={styles.navBadgeText}>{badges[t.id] > 99 ? '99+' : badges[t.id]}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.navLabel, on && styles.navLabelOn]} numberOfLines={1} maxFontSizeMultiplier={1.08}>{t.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.98)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.line,
    paddingTop: 7,
    paddingBottom: Platform.OS === 'ios' ? 24 : 10,
    ...shadow.sm,
  },
  navItem: { flex: 1, alignItems: 'center', position: 'relative' },
  activeIndicator: {
    position: 'absolute',
    top: -7,
    left: '30%',
    right: '30%',
    height: 3,
    borderRadius: 2,
    backgroundColor: '#F59E0B',
  },
  navIcon: { width: 48, height: 32, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  navIconOn: { backgroundColor: C.primarySoft },
  navLabel: { fontSize: 11, color: C.muted, marginTop: 3, fontWeight: '600' },
  navLabelOn: { color: C.primary, fontWeight: '800' },
  navBadge: {
    position: 'absolute',
    top: -4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: C.red,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  navBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
});

