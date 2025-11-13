import React, { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import apiService from '@/utils/api';
import locationService from '@/utils/locationService';
import socketService from '@/utils/socketService';

interface RealtimeStats {
  totalReports: number;
  lastHourReports: number;
  activeAlerts: number;
  topLocations: Array<{
    location: string;
    reports: number;
  }>;
}

interface AlertData {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: string;
  validUntil: Date;
  createdAt: Date;
}

export default function DashboardScreen() {
  const [stats, setStats] = useState<RealtimeStats | null>(null);
  const [alerts, setAlerts] = useState<AlertData[]>([]);
  const [location, setLocation] = useState<{ city: string; state: string } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [pulseAnim] = useState(new Animated.Value(1));

  useEffect(() => {
    initializeDashboard();
    // Pulse animation for stats
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.05, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ])
    ).start();
    return () => {
      socketService.disconnect();
    };
  }, []);

  const initializeDashboard = async () => {
    try {
      const locationData = await locationService.getCurrentLocation();
      if (locationData) {
        const geocoded = await locationService.reverseGeocode(
          locationData.latitude,
          locationData.longitude
        );
        if (geocoded) {
          setLocation({
            city: geocoded.city || 'Unknown',
            state: geocoded.state || 'Unknown'
          });
          if (geocoded.city) {
            socketService.joinRegion(geocoded.city);
          }
        }
      }
      await loadDashboardData();
      setupRealtimeListeners();
    } catch (error) {
      console.error('Error initializing dashboard:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const setupRealtimeListeners = () => {
    socketService.onSymptomReported((data) => {
      loadDashboardData();
    });
    socketService.onNewAlert((alertData) => {
      loadAlerts();
    });
    socketService.onRiskUpdate((riskData) => {
      loadDashboardData();
    });
  };

  const loadDashboardData = async () => {
    try {
      const locationData = await locationService.getCurrentLocation();
      const [statsResponse, alertsResponse] = await Promise.all([
        apiService.getRealtimeStats(),
        locationData
          ? apiService.getActiveAlerts(locationData.longitude, locationData.latitude)
          : apiService.getActiveAlerts()
      ]);
      setStats(statsResponse.data);
      setAlerts(alertsResponse.data.alerts || []);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
      setStats({ totalReports: 0, lastHourReports: 0, activeAlerts: 0, topLocations: [] });
      setAlerts([]);
    }
  };

  const loadAlerts = async () => {
    try {
      const locationData = await locationService.getCurrentLocation();
      const response = locationData
        ? await apiService.getActiveAlerts(locationData.longitude, locationData.latitude)
        : await apiService.getActiveAlerts();
      setAlerts(response.data.alerts || []);
    } catch (error) {
      console.error('Error loading alerts:', error);
      setAlerts([]);
    }
  };

  const onRefresh = async () => {
    setIsRefreshing(true);
    await loadDashboardData();
    setIsRefreshing(false);
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return '#e74c3c';
      case 'high': return '#e67e22';
      case 'medium': return '#f39c12';
      case 'low': return '#27ae60';
      default: return '#95a5a6';
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'critical': return '🚨';
      case 'high': return '⚠️';
      case 'medium': return '🔔';
      case 'low': return 'ℹ️';
      default: return '📢';
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ThemedText style={styles.loadingEmoji}>📊</ThemedText>
          <ThemedText style={styles.loadingText}>Loading Dashboard...</ThemedText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor="#007AFF" />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View>
              <ThemedText style={styles.greeting}>Health Monitor</ThemedText>
              {location && (
                <View style={styles.locationBadge}>
                  <ThemedText style={styles.locationEmoji}>📍</ThemedText>
                  <ThemedText style={styles.locationText}>
                    {location.city}, {location.state}
                  </ThemedText>
                </View>
              )}
            </View>
            <View style={styles.connectionBadge}>
              <View style={[styles.connectionDot, { backgroundColor: socketService.isConnected() ? '#27ae60' : '#e74c3c' }]} />
              <ThemedText style={styles.connectionText}>
                {socketService.isConnected() ? 'Live' : 'Offline'}
              </ThemedText>
            </View>
          </View>
        </View>

        {/* Statistics Grid */}
        {stats && (
          <View style={styles.statsGrid}>
            <Animated.View style={[styles.statCard, styles.statCardPrimary, { transform: [{ scale: pulseAnim }] }]}>
              <ThemedText style={styles.statEmoji}>👥</ThemedText>
              <ThemedText style={styles.statNumber}>{stats.totalReports}</ThemedText>
              <ThemedText style={styles.statLabel}>Total Reports</ThemedText>
            </Animated.View>

            <View style={[styles.statCard, styles.statCardSuccess]}>
              <ThemedText style={styles.statEmoji}>⏱️</ThemedText>
              <ThemedText style={styles.statNumber}>{stats.lastHourReports}</ThemedText>
              <ThemedText style={styles.statLabel}>Last Hour</ThemedText>
            </View>

            <View style={[styles.statCard, styles.statCardDanger]}>
              <ThemedText style={styles.statEmoji}>🚨</ThemedText>
              <ThemedText style={styles.statNumber}>{stats.activeAlerts}</ThemedText>
              <ThemedText style={styles.statLabel}>Active Alerts</ThemedText>
            </View>
          </View>
        )}

        {/* Top Locations */}
        {stats && stats.topLocations.length > 0 && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <ThemedText style={styles.cardIcon}>🔥</ThemedText>
              <ThemedText style={styles.cardTitle}>Hotspot Areas</ThemedText>
            </View>
            {stats.topLocations.slice(0, 5).map((loc, index) => (
              <View key={loc.location} style={styles.locationRow}>
                <View style={[styles.locationRank, { backgroundColor: index === 0 ? '#e74c3c' : index === 1 ? '#e67e22' : '#f39c12' }]}>
                  <ThemedText style={styles.locationRankText}>#{index + 1}</ThemedText>
                </View>
                <View style={styles.locationInfo}>
                  <ThemedText style={styles.locationName}>{loc.location}</ThemedText>
                  <ThemedText style={styles.locationReports}>{loc.reports} reports</ThemedText>
                </View>
                <View style={styles.trendBadge}>
                  <ThemedText style={styles.trendText}>📈</ThemedText>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Active Alerts */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <ThemedText style={styles.cardIcon}>🚨</ThemedText>
            <ThemedText style={styles.cardTitle}>Health Alerts</ThemedText>
            {alerts.length > 0 && (
              <View style={styles.alertCount}>
                <ThemedText style={styles.alertCountText}>{alerts.length}</ThemedText>
              </View>
            )}
          </View>
          {alerts.length > 0 ? (
            alerts.map((alert) => (
              <TouchableOpacity
                key={alert.id}
                style={[styles.alertCard, { borderLeftColor: getSeverityColor(alert.severity) }]}
                onPress={() => {
                  Alert.alert(alert.title, alert.message, [{ text: 'OK' }]);
                }}
                activeOpacity={0.7}
              >
                <View style={styles.alertTop}>
                  <View style={styles.alertHeader}>
                    <ThemedText style={styles.alertEmoji}>{getSeverityIcon(alert.severity)}</ThemedText>
                    <View style={styles.alertTitleContainer}>
                      <ThemedText style={styles.alertTitle}>{alert.title}</ThemedText>
                      <View style={[styles.severityPill, { backgroundColor: getSeverityColor(alert.severity) }]}>
                        <ThemedText style={styles.severityPillText}>{alert.severity}</ThemedText>
                      </View>
                    </View>
                  </View>
                </View>
                <ThemedText style={styles.alertMessage} numberOfLines={2}>
                  {alert.message}
                </ThemedText>
                <ThemedText style={styles.alertTime}>
                  {new Date(alert.createdAt).toLocaleDateString('en-US', { 
                    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
                  })}
                </ThemedText>
              </TouchableOpacity>
            ))
          ) : (
            <View style={styles.noAlertsContainer}>
              <ThemedText style={styles.noAlertsEmoji}>✅</ThemedText>
              <ThemedText style={styles.noAlertsTitle}>All Clear!</ThemedText>
              <ThemedText style={styles.noAlertsText}>
                No active health alerts in your area
              </ThemedText>
            </View>
          )}
        </View>

        {/* Connection Status */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <ThemedText style={styles.cardIcon}>🔄</ThemedText>
            <ThemedText style={styles.cardTitle}>Real-Time Status</ThemedText>
          </View>
          <View style={styles.statusCard}>
            <View style={styles.statusRow}>
              <ThemedText style={styles.statusLabel}>Connection:</ThemedText>
              <View style={styles.statusValue}>
                <View style={[styles.statusDot, { backgroundColor: socketService.isConnected() ? '#27ae60' : '#e74c3c' }]} />
                <ThemedText style={[styles.statusValueText, { color: socketService.isConnected() ? '#27ae60' : '#e74c3c' }]}>
                  {socketService.isConnected() ? 'Connected' : 'Disconnected'}
                </ThemedText>
              </View>
            </View>
            <View style={styles.statusRow}>
              <ThemedText style={styles.statusLabel}>Server:</ThemedText>
              <ThemedText style={styles.statusValueText} numberOfLines={1}>
                {socketService.getServerUrl()}
              </ThemedText>
            </View>
          </View>
          {!socketService.isConnected() && (
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => {
                socketService.reconnect();
                Alert.alert('Reconnecting', 'Attempting to reconnect to server...');
              }}
            >
              <IconSymbol name="arrow.clockwise" size={18} color="white" />
              <ThemedText style={styles.retryButtonText}>Retry Connection</ThemedText>
            </TouchableOpacity>
          )}
          <ThemedText style={styles.envHint}>
            💡 Change server URL in .env file
          </ThemedText>
        </View>

        <View style={styles.refreshHint}>
          <ThemedText style={styles.refreshHintText}>
            Pull down to refresh 🔄
          </ThemedText>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f7fa',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingBottom: 30,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingEmoji: {
    fontSize: 64,
    marginBottom: 16,
  },
  loadingText: {
    fontSize: 18,
    color: '#7f8c8d',
  },
  header: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    marginBottom: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  greeting: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 6,
  },
  locationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e8f4f8',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  locationEmoji: {
    fontSize: 14,
    marginRight: 4,
  },
  locationText: {
    fontSize: 13,
    color: '#2980b9',
    fontWeight: '500',
  },
  connectionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  connectionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#34495e',
  },
  statsGrid: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 20,
    gap: 12,
  },
  statCard: {
    flex: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  statCardPrimary: {
    backgroundColor: '#3498db',
  },
  statCardSuccess: {
    backgroundColor: '#27ae60',
  },
  statCardDanger: {
    backgroundColor: '#e74c3c',
  },
  statEmoji: {
    fontSize: 28,
    marginBottom: 8,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    fontWeight: '500',
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 18,
    marginHorizontal: 16,
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  cardIcon: {
    fontSize: 24,
    marginRight: 10,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2c3e50',
    flex: 1,
  },
  alertCount: {
    backgroundColor: '#e74c3c',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 24,
    alignItems: 'center',
  },
  alertCountText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  locationRank: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  locationRankText: {
    color: 'white',
    fontSize: 13,
    fontWeight: 'bold',
  },
  locationInfo: {
    flex: 1,
  },
  locationName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 2,
  },
  locationReports: {
    fontSize: 12,
    color: '#7f8c8d',
  },
  trendBadge: {
    backgroundColor: '#e8f4f8',
    borderRadius: 8,
    padding: 6,
  },
  trendText: {
    fontSize: 16,
  },
  alertCard: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderLeftWidth: 4,
  },
  alertTop: {
    marginBottom: 8,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  alertEmoji: {
    fontSize: 24,
    marginRight: 10,
  },
  alertTitleContainer: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 6,
  },
  severityPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  severityPillText: {
    color: 'white',
    fontSize: 11,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  alertMessage: {
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
    marginBottom: 8,
  },
  alertTime: {
    fontSize: 11,
    color: '#95a5a6',
    fontStyle: 'italic',
  },
  noAlertsContainer: {
    alignItems: 'center',
    paddingVertical: 30,
  },
  noAlertsEmoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  noAlertsTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#27ae60',
    marginBottom: 6,
  },
  noAlertsText: {
    fontSize: 14,
    color: '#7f8c8d',
    textAlign: 'center',
  },
  statusCard: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 14,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  statusLabel: {
    fontSize: 14,
    color: '#7f8c8d',
    fontWeight: '500',
  },
  statusValue: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  statusValueText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    padding: 12,
    borderRadius: 12,
    marginTop: 12,
    gap: 8,
  },
  retryButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  envHint: {
    fontSize: 11,
    color: '#95a5a6',
    textAlign: 'center',
    marginTop: 10,
    fontStyle: 'italic',
  },
  refreshHint: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  refreshHintText: {
    fontSize: 12,
    color: '#95a5a6',
  },
});
