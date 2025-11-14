import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import shieldModeService, { ShieldModeAlert } from '@/utils/shieldModeService';
import { NearbyDevice } from '@/utils/api';

const SEVERITY_COLORS = {
  low: '#27ae60',
  medium: '#f39c12',
  high: '#e74c3c'
};

export default function ShieldModeScreen() {
  const [isEnabled, setIsEnabled] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [alerts, setAlerts] = useState<ShieldModeAlert[]>([]);
  const [scanningStatus, setScanningStatus] = useState('Inactive');
  const [lastScanTime, setLastScanTime] = useState<Date | null>(null);
  const [totalScanned, setTotalScanned] = useState(0);

  useEffect(() => {
    // Set up alert callback
    shieldModeService.setOnAlertCallback(handleNewAlert);

    // Cleanup on unmount
    return () => {
      if (isEnabled) {
        shieldModeService.stopScanning();
      }
    };
  }, []);

  const handleNewAlert = useCallback((alert: ShieldModeAlert) => {
    setAlerts(prevAlerts => [alert, ...prevAlerts]);
    setLastScanTime(alert.timestamp);
  }, []);

  const toggleShieldMode = async () => {
    if (isEnabled) {
      // Turn off
      setIsLoading(true);
      try {
        await shieldModeService.stopScanning();
        setIsEnabled(false);
        setScanningStatus('Inactive');
      } catch (error) {
        console.error('Error stopping Shield Mode:', error);
        Alert.alert(
          'Error',
          'Failed to stop Shield Mode. Please try again.',
          [{ text: 'OK' }]
        );
      } finally {
        setIsLoading(false);
      }
    } else {
      // Turn on
      setIsLoading(true);
      try {
        // Check if BLE is available first
        const isAvailable = await shieldModeService.isBleAvailable();
        if (!isAvailable) {
          Alert.alert(
            'Bluetooth Not Available',
            'Shield Mode requires Bluetooth. This feature is not available on simulators or web. Please use a physical device.',
            [{ text: 'OK' }]
          );
          setIsLoading(false);
          return;
        }

        const success = await shieldModeService.startScanning();
        if (success) {
          setIsEnabled(true);
          setScanningStatus('Scanning...');
          setLastScanTime(new Date());
          
          // Start broadcasting too
          await shieldModeService.startBroadcasting();
        } else {
          Alert.alert(
            'Cannot Enable Shield Mode',
            'Please ensure Bluetooth is enabled and permissions are granted in your device settings.',
            [{ text: 'OK' }]
          );
        }
      } catch (error) {
        console.error('Error enabling Shield Mode:', error);
        Alert.alert(
          'Error',
          'Failed to enable Shield Mode. Please ensure Bluetooth is enabled and try again.',
          [{ text: 'OK' }]
        );
      } finally {
        setIsLoading(false);
      }
    }
  };

  const formatSymptomName = (name: string) => {
    return name.replace(/_/g, ' ')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  const getSeverityLevel = (symptomCount: number): keyof typeof SEVERITY_COLORS => {
    if (symptomCount >= 5) return 'high';
    if (symptomCount >= 3) return 'medium';
    return 'low';
  };

  const clearAlerts = () => {
    Alert.alert(
      'Clear All Alerts',
      'Are you sure you want to clear all Shield Mode alerts?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Clear', 
          style: 'destructive',
          onPress: () => setAlerts([])
        }
      ]
    );
  };

  const renderAlertItem = ({ item }: { item: ShieldModeAlert }) => {
    const maxSeverity = Math.max(...item.devices.map(d => d.symptomCount));
    const severityLevel = getSeverityLevel(maxSeverity);
    const severityColor = SEVERITY_COLORS[severityLevel];

    return (
      <View style={[styles.alertCard, { borderLeftColor: severityColor }]}>
        <View style={styles.alertHeader}>
          <View style={styles.alertHeaderLeft}>
            <IconSymbol name="exclamationmark.shield.fill" size={24} color={severityColor} />
            <ThemedText style={styles.alertTitle}>
              {item.deviceCount} {item.deviceCount === 1 ? 'Device' : 'Devices'} Detected
            </ThemedText>
          </View>
          <ThemedText style={styles.alertTime}>
            {new Date(item.timestamp).toLocaleTimeString()}
          </ThemedText>
        </View>

        {item.devices.map((device, index) => (
          <View key={device.bluetoothId} style={styles.deviceInfo}>
            <View style={styles.deviceHeader}>
              <ThemedText style={styles.deviceLabel}>Device {index + 1}</ThemedText>
              <View style={[styles.symptomBadge, { backgroundColor: severityColor + '20' }]}>
                <ThemedText style={[styles.symptomBadgeText, { color: severityColor }]}>
                  {device.symptomCount} {device.symptomCount === 1 ? 'symptom' : 'symptoms'}
                </ThemedText>
              </View>
            </View>
            
            {device.commonSymptoms.length > 0 && (
              <View style={styles.symptomsRow}>
                {device.commonSymptoms.slice(0, 3).map((symptom, idx) => (
                  <View key={idx} style={styles.symptomTag}>
                    <ThemedText style={styles.symptomTagText}>
                      {formatSymptomName(symptom)}
                    </ThemedText>
                  </View>
                ))}
              </View>
            )}

            {device.lastReportedAt && (
              <ThemedText style={styles.deviceTimestamp}>
                Reported: {new Date(device.lastReportedAt).toLocaleDateString()}
              </ThemedText>
            )}
          </View>
        ))}

        <View style={styles.alertFooter}>
          <IconSymbol name="info.circle" size={14} color="#666" />
          <ThemedText style={styles.alertFooterText}>
            Maintain safe distance and follow health protocols
          </ThemedText>
        </View>
      </View>
    );
  };

  const renderEmptyAlerts = () => (
    <View style={styles.emptyState}>
      <IconSymbol name="checkmark.shield.fill" size={64} color="#27ae60" />
      <ThemedText style={styles.emptyTitle}>All Clear!</ThemedText>
      <ThemedText style={styles.emptyText}>
        No nearby devices with symptoms detected. Shield Mode is protecting you.
      </ThemedText>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerGradient}>
          <View style={styles.headerContent}>
            <View style={styles.headerIcon}>
              <ThemedText style={styles.headerEmoji}>🛡️</ThemedText>
            </View>
            <ThemedText style={styles.title}>Shield Mode</ThemedText>
            <ThemedText style={styles.subtitle}>
              Detect nearby devices with reported symptoms
            </ThemedText>
          </View>
        </View>

        {/* Shield Mode Toggle Card */}
        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleLeft}>
              <View style={styles.toggleIconContainer}>
                <IconSymbol 
                  name={isEnabled ? "antenna.radiowaves.left.and.right" : "antenna.radiowaves.left.and.right.slash"} 
                  size={24} 
                  color={isEnabled ? '#007AFF' : '#999'} 
                />
              </View>
              <View style={styles.toggleText}>
                <ThemedText style={styles.toggleTitle}>Shield Mode Active</ThemedText>
                <ThemedText style={styles.toggleDesc}>
                  {isEnabled ? 'Scanning for nearby devices' : 'Enable to start scanning'}
                </ThemedText>
              </View>
            </View>
            {isLoading ? (
              <ActivityIndicator size="small" color="#007AFF" />
            ) : (
              <Switch
                value={isEnabled}
                onValueChange={toggleShieldMode}
                trackColor={{ false: '#e0e0e0', true: '#007AFF' }}
                thumbColor={Platform.OS === 'android' ? '#fff' : undefined}
              />
            )}
          </View>

          {isEnabled && (
            <>
              <View style={styles.divider} />
              <View style={styles.statusRow}>
                <View style={styles.statusItem}>
                  <ThemedText style={styles.statusLabel}>Status</ThemedText>
                  <View style={styles.statusValueRow}>
                    <View style={[styles.statusDot, { backgroundColor: '#27ae60' }]} />
                    <ThemedText style={styles.statusValue}>{scanningStatus}</ThemedText>
                  </View>
                </View>
                {lastScanTime && (
                  <View style={styles.statusItem}>
                    <ThemedText style={styles.statusLabel}>Last Scan</ThemedText>
                    <ThemedText style={styles.statusValue}>
                      {lastScanTime.toLocaleTimeString()}
                    </ThemedText>
                  </View>
                )}
              </View>
            </>
          )}
        </View>

        {/* How It Works */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <IconSymbol name="lightbulb.fill" size={20} color="#f39c12" />
            <ThemedText style={styles.cardTitle}>How It Works</ThemedText>
          </View>
          <View style={styles.infoList}>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoNumber}>1</ThemedText>
              <ThemedText style={styles.infoText}>
                Uses Bluetooth to scan for nearby devices with the app
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoNumber}>2</ThemedText>
              <ThemedText style={styles.infoText}>
                Checks if those devices have logged symptoms recently
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoNumber}>3</ThemedText>
              <ThemedText style={styles.infoText}>
                Alerts you to maintain safe distance if symptoms detected
              </ThemedText>
            </View>
          </View>
        </View>

        {/* Alerts Section */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <IconSymbol name="bell.badge.fill" size={20} color="#e74c3c" />
            <ThemedText style={styles.cardTitle}>
              Recent Alerts ({alerts.length})
            </ThemedText>
            {alerts.length > 0 && (
              <TouchableOpacity onPress={clearAlerts} style={styles.clearButton}>
                <ThemedText style={styles.clearButtonText}>Clear All</ThemedText>
              </TouchableOpacity>
            )}
          </View>

          {alerts.length === 0 ? (
            renderEmptyAlerts()
          ) : (
            <FlatList
              data={alerts}
              renderItem={renderAlertItem}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
            />
          )}
        </View>

        {/* Privacy Notice */}
        <View style={styles.privacyCard}>
          <IconSymbol name="lock.shield.fill" size={20} color="#27ae60" />
          <ThemedText style={styles.privacyText}>
            <ThemedText style={styles.privacyBold}>Privacy Protected:</ThemedText> Only symptom
            presence is shared anonymously. No personal data, location, or device info is
            transmitted.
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
  headerGradient: {
    backgroundColor: '#007AFF',
    paddingTop: 20,
    paddingBottom: 30,
    marginBottom: 20,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  headerContent: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  headerIcon: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerEmoji: {
    fontSize: 36,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.9)',
    textAlign: 'center',
    paddingHorizontal: 20,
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  toggleIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#f0f4f8',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  toggleText: {
    flex: 1,
  },
  toggleTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 4,
  },
  toggleDesc: {
    fontSize: 13,
    color: '#7f8c8d',
  },
  divider: {
    height: 1,
    backgroundColor: '#e0e0e0',
    marginVertical: 16,
  },
  statusRow: {
    flexDirection: 'row',
    gap: 20,
  },
  statusItem: {
    flex: 1,
  },
  statusLabel: {
    fontSize: 12,
    color: '#7f8c8d',
    marginBottom: 6,
  },
  statusValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  statusValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2c3e50',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2c3e50',
    marginLeft: 8,
    flex: 1,
  },
  clearButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#fee',
  },
  clearButtonText: {
    fontSize: 13,
    color: '#e74c3c',
    fontWeight: '600',
  },
  infoList: {
    gap: 12,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  infoNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#007AFF',
    color: 'white',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 28,
    marginRight: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 14,
    color: '#2c3e50',
    lineHeight: 20,
    paddingTop: 4,
  },
  alertCard: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 14,
    borderLeftWidth: 4,
    marginTop: 8,
  },
  alertHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  alertHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  alertTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2c3e50',
    marginLeft: 8,
  },
  alertTime: {
    fontSize: 12,
    color: '#7f8c8d',
  },
  deviceInfo: {
    backgroundColor: 'white',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  deviceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  deviceLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
  },
  symptomBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  symptomBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  symptomsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  symptomTag: {
    backgroundColor: '#e8f4f8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  symptomTagText: {
    fontSize: 12,
    color: '#2980b9',
  },
  deviceTimestamp: {
    fontSize: 11,
    color: '#95a5a6',
  },
  alertFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  alertFooterText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 6,
    flex: 1,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#27ae60',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: '#7f8c8d',
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 20,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e8f8f5',
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    marginTop: 0,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#a3e4d7',
  },
  privacyText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 13,
    color: '#0e6655',
    lineHeight: 18,
  },
  privacyBold: {
    fontWeight: '700',
  },
});

