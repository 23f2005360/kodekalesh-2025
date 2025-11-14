import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import apiService, { LocationData, Symptom, SymptomReportData } from '@/utils/api';
import locationService from '@/utils/locationService';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SYMPTOMS_LIST = [
  { name: 'Fever', icon: '🌡️', color: '#ff6b6b' },
  { name: 'Cough', icon: '🤧', color: '#4ecdc4' },
  { name: 'Headache', icon: '🤕', color: '#9b59b6' },
  { name: 'Fatigue', icon: '😴', color: '#f39c12' },
  { name: 'Nausea', icon: '🤢', color: '#e74c3c' },
  { name: 'Rash', icon: '🔴', color: '#e67e22' },
  { name: 'Shortness of Breath', icon: '💨', color: '#3498db' },
  { name: 'Sore Throat', icon: '😷', color: '#1abc9c' },
  { name: 'Muscle Pain', icon: '💪', color: '#e84393' },
  { name: 'Chills', icon: '🥶', color: '#74b9ff' },
  { name: 'Loss of Taste', icon: '👅', color: '#fd79a8' },
  { name: 'Loss of Smell', icon: '👃', color: '#fdcb6e' },
  { name: 'Chest Pain', icon: '💔', color: '#d63031' },
  { name: 'Dizziness', icon: '🌀', color: '#a29bfe' },
  { name: 'Other', icon: '➕', color: '#636e72' }
];

const SEVERITY_LEVELS = [
  { label: 'Mild', value: 'mild', emoji: '😊', color: '#2ecc71', description: 'Slightly uncomfortable' },
  { label: 'Moderate', value: 'moderate', emoji: '😐', color: '#f39c12', description: 'Noticeably bothersome' },
  { label: 'Severe', value: 'severe', emoji: '😣', color: '#e74c3c', description: 'Very uncomfortable' },
];

const REPORT_CACHE_KEY = 'cachedSymptomReport';

const normalizeSymptomKey = (label: string) => label.toLowerCase().replace(/ /g, '_');
const formatSymptomLabel = (value: string) =>
  value.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
const findSymptomOptionByValue = (value: string) =>
  SYMPTOMS_LIST.find(option => normalizeSymptomKey(option.name) === value);

type CachedSymptomReport = {
  reportId: string;
  symptoms: Symptom[];
  location: LocationData | null;
  temperature?: number;
  symptomStartDate?: string;
  updatedAt: string;
};

const normalizeServerLocation = (serverLocation: any): LocationData | null => {
  if (
    !serverLocation ||
    !Array.isArray(serverLocation.coordinates) ||
    serverLocation.coordinates.length !== 2
  ) {
    return null;
  }

  return {
    coordinates: serverLocation.coordinates,
    region: serverLocation.region,
    accuracy: serverLocation.accuracy,
  };
};

export default function SymptomReportScreen() {
  const [selectedSymptoms, setSelectedSymptoms] = useState<Symptom[]>([]);
  const [currentSymptom, setCurrentSymptom] = useState<string>('');
  const [severity, setSeverity] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [temperature, setTemperature] = useState<string>('');
  const [location, setLocation] = useState<LocationData | null>(null);
  const [locationName, setLocationName] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [existingReportId, setExistingReportId] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [editingSymptomIndex, setEditingSymptomIndex] = useState<number | null>(null);
  const [isDeletingReport, setIsDeletingReport] = useState(false);
  const isEditingSymptom = editingSymptomIndex !== null;
  const editingSymptomLabel =
    editingSymptomIndex !== null && selectedSymptoms[editingSymptomIndex]
      ? formatSymptomLabel(selectedSymptoms[editingSymptomIndex].name)
      : '';

  const updateLocationNameFromRegion = useCallback((loc: LocationData | null) => {
    if (loc?.region?.city || loc?.region?.state) {
      const city = loc.region?.city || 'Unknown City';
      const state = loc.region?.state || 'Unknown State';
      setLocationName(`${city}, ${state}`);
    }
  }, []);

  const loadCachedReport = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(REPORT_CACHE_KEY);
      if (!stored) {
        return;
      }
      const parsed: CachedSymptomReport = JSON.parse(stored);
      if (parsed.symptoms) {
        setSelectedSymptoms(parsed.symptoms);
      }
      if (parsed.location) {
        setLocation(parsed.location);
        updateLocationNameFromRegion(parsed.location);
      }
      if (typeof parsed.temperature === 'number') {
        setTemperature(parsed.temperature.toString());
      }
      setExistingReportId(parsed.reportId);
      setLastUpdatedAt(parsed.updatedAt || null);
    } catch (error) {
      console.error('Error loading cached symptom report:', error);
    }
  }, [updateLocationNameFromRegion]);

  useEffect(() => {
    loadCachedReport();
  }, [loadCachedReport]);

  useEffect(() => {
    getCurrentLocation();
  }, []);

  const resetSymptomForm = useCallback(() => {
    setCurrentSymptom('');
    setSeverity('');
    setNotes('');
    setEditingSymptomIndex(null);
  }, []);

  const persistReportLocally = useCallback(async (
    reportId: string,
    payload: {
      symptoms: Symptom[];
      location: LocationData | null;
      temperature?: number;
      symptomStartDate?: string;
    }
  ) => {
    try {
      const cached: CachedSymptomReport = {
        reportId,
        symptoms: payload.symptoms ?? [],
        location: payload.location ?? null,
        temperature: payload.temperature,
        symptomStartDate: payload.symptomStartDate,
        updatedAt: new Date().toISOString(),
      };

      await AsyncStorage.setItem(REPORT_CACHE_KEY, JSON.stringify(cached));
      setExistingReportId(reportId);
      setLastUpdatedAt(cached.updatedAt);
    } catch (error) {
      console.error('Error caching symptom report:', error);
    }
  }, []);

  const clearCachedReport = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(REPORT_CACHE_KEY);
    } catch (error) {
      console.error('Error clearing cached report:', error);
    } finally {
      setExistingReportId(null);
      setLastUpdatedAt(null);
      setSelectedSymptoms([]);
      setTemperature('');
      resetSymptomForm();
    }
  }, [resetSymptomForm]);

  const getCurrentLocation = async () => {
    setIsGettingLocation(true);
    try {
      const locationData = await locationService.getCurrentLocation();
      if (locationData) {
        setLocation({
          coordinates: [locationData.longitude, locationData.latitude],
          accuracy: 'medium'
        });

        // Reverse geocode to get location name
        const geocoded = await locationService.reverseGeocode(
          locationData.latitude,
          locationData.longitude
        );
        if (geocoded) {
          setLocation(prev => {
            if (!prev) {
              return prev;
            }
            const updatedLocation: LocationData = {
              ...prev,
              region: {
                city: geocoded.city,
                state: geocoded.state,
                country: geocoded.country
              }
            };
            updateLocationNameFromRegion(updatedLocation);
            return updatedLocation;
          });
        }
      }
    } catch (error) {
      console.error('Error getting location:', error);
      Alert.alert('Location Error', 'Unable to get your location. Please check permissions.');
    } finally {
      setIsGettingLocation(false);
    }
  };

  const addSymptom = () => {
    if (!currentSymptom || !severity) {
      Alert.alert('Incomplete', 'Please select a symptom and severity level.');
      return;
    }

    const newSymptom: Symptom = {
      name: normalizeSymptomKey(currentSymptom),
      severity: severity as 'mild' | 'moderate' | 'severe',
      notes: notes.trim() || undefined,
    };

    setSelectedSymptoms(prev => {
      const updated = [...prev];
      if (editingSymptomIndex !== null && updated[editingSymptomIndex]) {
        updated[editingSymptomIndex] = newSymptom;
      } else {
        updated.push(newSymptom);
      }
      return updated;
    });

    resetSymptomForm();
  };

  const handleEditSymptom = (index: number) => {
    const symptom = selectedSymptoms[index];
    if (!symptom) {
      return;
    }

    const matchedOption = findSymptomOptionByValue(symptom.name);
    setCurrentSymptom(matchedOption ? matchedOption.name : formatSymptomLabel(symptom.name));
    setSeverity(symptom.severity);
    setNotes(symptom.notes || '');
    setEditingSymptomIndex(index);
  };

  const cancelSymptomEdit = () => {
    resetSymptomForm();
  };

  const removeSymptom = (index: number) => {
    setSelectedSymptoms(prev => {
      const updated = [...prev];
      updated.splice(index, 1);
      return updated;
    });

    if (editingSymptomIndex !== null) {
      if (editingSymptomIndex === index) {
        resetSymptomForm();
      } else if (editingSymptomIndex > index) {
        setEditingSymptomIndex(editingSymptomIndex - 1);
      }
    }
  };

  const performDeleteReport = useCallback(async () => {
    if (!existingReportId) {
      return;
    }

    setIsDeletingReport(true);
    try {
      await apiService.deleteSymptomReport(existingReportId);
      await clearCachedReport();
      
      // Update Shield Mode symptom flag
      try {
        await apiService.updateSymptomFlag();
      } catch (shieldError) {
        console.error('Error updating Shield Mode flag:', shieldError);
      }
      
      Alert.alert('Report deleted', 'Your saved report has been removed.');
    } catch (error) {
      console.error('Error deleting report:', error);
      Alert.alert('Delete failed', 'Unable to delete your report. Please try again.');
    } finally {
      setIsDeletingReport(false);
    }
  }, [existingReportId, clearCachedReport]);

  const confirmDeleteReport = useCallback(() => {
    if (!existingReportId || isDeletingReport) {
      return;
    }

    Alert.alert(
      'Delete Report',
      'This will permanently remove your saved report and all symptoms. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => performDeleteReport() }
      ]
    );
  }, [existingReportId, performDeleteReport, isDeletingReport]);

  const submitReport = async () => {
    if (selectedSymptoms.length === 0) {
      Alert.alert('No Symptoms', 'Please add at least one symptom before submitting.');
      return;
    }

    if (!location) {
      Alert.alert('Location Required', 'Location is required to submit symptom reports.');
      return;
    }

    setIsLoading(true);
    const parsedTemperature = temperature ? parseFloat(temperature) : undefined;
    const normalizedTemperature = typeof parsedTemperature === 'number' && !Number.isNaN(parsedTemperature)
      ? parsedTemperature
      : undefined;

    try {
      const reportData: SymptomReportData = {
        symptoms: selectedSymptoms,
        location,
        temperature: normalizedTemperature,
      };

      const response = existingReportId
        ? await apiService.updateSymptomReport(existingReportId, reportData)
        : await apiService.reportSymptoms(reportData);

      const serverReport = response?.data?.report;
      const savedReportId: string | null = response?.data?.reportId || existingReportId;
      const normalizedLocation = normalizeServerLocation(serverReport?.location) ?? location;
      const finalTemperature = typeof serverReport?.temperature === 'number'
        ? serverReport.temperature
        : normalizedTemperature;

      if (savedReportId) {
        await persistReportLocally(savedReportId, {
          symptoms: serverReport?.symptoms ?? reportData.symptoms,
          location: normalizedLocation,
          temperature: finalTemperature,
          symptomStartDate: serverReport?.symptomStartDate,
        });
      }

      if (serverReport?.symptoms) {
        setSelectedSymptoms(serverReport.symptoms);
      }

      if (normalizedLocation) {
        setLocation(normalizedLocation);
        updateLocationNameFromRegion(normalizedLocation);
      }

      setTemperature(
        typeof finalTemperature === 'number' && !Number.isNaN(finalTemperature)
          ? finalTemperature.toString()
          : ''
      );

      // Update Shield Mode symptom flag
      try {
        await apiService.updateSymptomFlag();
      } catch (shieldError) {
        console.error('Error updating Shield Mode flag:', shieldError);
      }

      Alert.alert(
        existingReportId ? 'Report Updated' : 'Report Submitted',
        existingReportId
          ? 'Your existing report has been updated. Thank you for keeping your information current.'
          : 'Thank you for your anonymous report. You can edit it anytime from this device.'
      );
    } catch (error: any) {
      if (!existingReportId && error?.response?.status === 409) {
        const conflictReport = error.response.data?.report;
        const conflictReportId = error.response.data?.reportId;
        const normalizedLocation = normalizeServerLocation(conflictReport?.location) ?? location;

        if (conflictReport?.symptoms) {
          setSelectedSymptoms(conflictReport.symptoms);
        }

        if (normalizedLocation) {
          setLocation(normalizedLocation);
          updateLocationNameFromRegion(normalizedLocation);
        }

        if (typeof conflictReport?.temperature === 'number') {
          setTemperature(conflictReport.temperature.toString());
        }

        if (conflictReportId) {
          await persistReportLocally(conflictReportId, {
            symptoms: conflictReport?.symptoms || [],
            location: normalizedLocation,
            temperature: conflictReport?.temperature,
            symptomStartDate: conflictReport?.symptomStartDate,
          });
        }

        Alert.alert(
          'Existing Report Found',
          'A report from this device already exists. We loaded it so you can edit and resubmit.'
        );
      } else {
        console.error('Error submitting report:', error);
        Alert.alert('Submission Failed', 'Unable to submit your report. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const submitButtonLabel = existingReportId ? 'Update Saved Report' : 'Submit Anonymous Report';
  const addSymptomButtonLabel = isEditingSymptom ? 'Save Symptom Changes' : 'Add This Symptom';
  const addSymptomButtonIcon = isEditingSymptom ? 'pencil.circle.fill' : 'plus.circle.fill';
  const editingNoticeLabel = editingSymptomLabel || 'this symptom';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header with gradient */}
        <View style={styles.headerGradient}>
          <View style={styles.headerContent}>
            <View style={styles.headerIcon}>
              <ThemedText style={styles.headerEmoji}>🏥</ThemedText>
            </View>
            <ThemedText style={styles.title}>
              Report Symptoms
            </ThemedText>
            <ThemedText style={styles.subtitle}>
              Help protect your community. Stay anonymous, stay safe.
            </ThemedText>
          </View>
        </View>

        {/* Location Card */}
        {existingReportId && (
          <View style={styles.existingReportBanner}>
            <View style={styles.bannerHeader}>
              <IconSymbol name="info.circle.fill" size={18} color="#f39c12" />
              <ThemedText style={styles.bannerTitle}>Existing report detected</ThemedText>
            </View>
            <ThemedText style={styles.bannerText}>
              Updates from this device will edit your saved report. This helps keep community data accurate.
            </ThemedText>
            {lastUpdatedAt && (
              <ThemedText style={styles.bannerTimestamp}>
                Last updated {new Date(lastUpdatedAt).toLocaleString()}
              </ThemedText>
            )}
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <ThemedText style={styles.cardIcon}>📍</ThemedText>
            <ThemedText style={styles.cardTitle}>Location</ThemedText>
          </View>
          {isGettingLocation ? (
            <View style={styles.loadingLocation}>
              <ActivityIndicator size="small" color="#007AFF" />
              <ThemedText style={styles.loadingText}>Getting your location...</ThemedText>
            </View>
          ) : locationName ? (
            <View style={styles.locationFound}>
              <ThemedText style={styles.locationText}>{locationName}</ThemedText>
              <TouchableOpacity onPress={getCurrentLocation} style={styles.refreshLocation}>
                <IconSymbol name="arrow.clockwise" size={16} color="#007AFF" />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.locationButton} onPress={getCurrentLocation}>
              <IconSymbol name="location.fill" size={20} color="white" />
              <ThemedText style={styles.locationButtonText}>Enable Location</ThemedText>
            </TouchableOpacity>
          )}
        </View>

        {/* Temperature Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <ThemedText style={styles.cardIcon}>🌡️</ThemedText>
            <ThemedText style={styles.cardTitle}>Temperature</ThemedText>
            <ThemedText style={styles.optional}>(Optional)</ThemedText>
          </View>
          <TextInput
            style={styles.temperatureInput}
            placeholder="Enter your temperature (°C)"
            value={temperature}
            onChangeText={setTemperature}
            keyboardType="decimal-pad"
            placeholderTextColor="#999"
          />
        </View>

        {/* Selected Symptoms Display */}
        {selectedSymptoms.length > 0 && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <ThemedText style={styles.cardIcon}>✅</ThemedText>
              <ThemedText style={styles.cardTitle}>Added Symptoms ({selectedSymptoms.length})</ThemedText>
            </View>
            {selectedSymptoms.map((symptom, index) => {
              const symptomData = SYMPTOMS_LIST.find(s => s.name.toLowerCase().replace(/ /g, '_') === symptom.name);
              const severityData = SEVERITY_LEVELS.find(s => s.value === symptom.severity);
              const isEditingThis = isEditingSymptom && editingSymptomIndex === index;
              return (
                <View
                  key={index}
                  style={[
                    styles.selectedSymptomCard,
                    { borderLeftColor: severityData?.color || '#ccc' },
                    isEditingThis && styles.selectedSymptomCardEditing
                  ]}
                >
                  <View style={styles.selectedSymptomLeft}>
                    <ThemedText style={styles.symptomEmoji}>{symptomData?.icon || '🔴'}</ThemedText>
                    <View style={styles.selectedSymptomInfo}>
                      <ThemedText style={styles.selectedSymptomName}>
                        {formatSymptomLabel(symptom.name)}
                      </ThemedText>
                      <View style={styles.severityBadge}>
                        <ThemedText style={styles.severityBadgeText}>
                          {severityData?.emoji} {symptom.severity}
                        </ThemedText>
                      </View>
                    </View>
                  </View>
                  <View style={styles.selectedSymptomActions}>
                    <TouchableOpacity onPress={() => handleEditSymptom(index)} style={styles.editButton}>
                      <IconSymbol name="square.and.pencil" size={22} color="#2980b9" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => removeSymptom(index)} style={styles.removeButton}>
                      <IconSymbol name="xmark.circle.fill" size={24} color="#e74c3c" />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Add Symptoms Section */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <ThemedText style={styles.cardIcon}>🤒</ThemedText>
            <ThemedText style={styles.cardTitle}>Select Symptoms</ThemedText>
          </View>
          
          {isEditingSymptom && (
            <View style={styles.editingNotice}>
              <IconSymbol name="pencil.circle.fill" size={20} color="#d35400" />
              <View style={styles.editingNoticeText}>
                <ThemedText style={styles.editingNoticeTitle}>Editing {editingNoticeLabel}</ThemedText>
                <ThemedText style={styles.editingNoticeSubtitle}>Update the details below or cancel to keep the original entry.</ThemedText>
              </View>
            </View>
          )}
          
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.symptomsScroll}>
            {SYMPTOMS_LIST.map((symptom) => (
              <TouchableOpacity
                key={symptom.name}
                style={[
                  styles.symptomChip,
                  currentSymptom === symptom.name && { backgroundColor: symptom.color, borderColor: symptom.color }
                ]}
                onPress={() => setCurrentSymptom(symptom.name)}
              >
                <ThemedText style={styles.symptomChipIcon}>{symptom.icon}</ThemedText>
                <ThemedText style={[
                  styles.symptomChipText,
                  currentSymptom === symptom.name && styles.selectedChipText
                ]}>
                  {symptom.name}
                </ThemedText>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {currentSymptom && (
            <View style={styles.severitySection}>
              <ThemedText style={styles.severityLabel}>How severe is it?</ThemedText>
              <View style={styles.severityRow}>
                {SEVERITY_LEVELS.map((level) => (
                  <TouchableOpacity
                    key={level.value}
                    style={[
                      styles.severityButton,
                      severity === level.value && { backgroundColor: level.color, borderColor: level.color }
                    ]}
                    onPress={() => setSeverity(level.value)}
                  >
                    <ThemedText style={styles.severityEmoji}>{level.emoji}</ThemedText>
                    <ThemedText style={[
                      styles.severityButtonText,
                      severity === level.value && styles.selectedSeverityText
                    ]}>
                      {level.label}
                    </ThemedText>
                    <ThemedText style={[
                      styles.severityDesc,
                      severity === level.value && styles.selectedSeverityText
                    ]}>
                      {level.description}
                    </ThemedText>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {severity && (
            <View style={styles.notesSection}>
              <ThemedText style={styles.notesLabel}>Additional notes (optional)</ThemedText>
              <TextInput
                style={styles.notesInput}
                placeholder="Any additional details about this symptom..."
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={3}
                placeholderTextColor="#999"
              />
            </View>
          )}

          {currentSymptom && severity && (
            <>
              <TouchableOpacity style={styles.addSymptomButton} onPress={addSymptom}>
                <IconSymbol name={addSymptomButtonIcon} size={20} color="white" />
                <ThemedText style={styles.addSymptomButtonText}>{addSymptomButtonLabel}</ThemedText>
              </TouchableOpacity>
              {isEditingSymptom && (
                <TouchableOpacity style={styles.cancelEditButton} onPress={cancelSymptomEdit}>
                  <IconSymbol name="xmark.circle.fill" size={18} color="#8c6d1f" />
                  <ThemedText style={styles.cancelEditButtonText}>Cancel editing</ThemedText>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={[
            styles.submitButton,
            (selectedSymptoms.length === 0 || !location || isLoading) && styles.submitButtonDisabled
          ]}
          onPress={submitReport}
          disabled={selectedSymptoms.length === 0 || !location || isLoading}
          activeOpacity={0.8}
        >
          {isLoading ? (
            <ActivityIndicator color="white" size="small" />
          ) : (
            <>
              <IconSymbol name="checkmark.circle.fill" size={24} color="white" />
              <ThemedText style={styles.submitButtonText}>{submitButtonLabel}</ThemedText>
            </>
          )}
        </TouchableOpacity>

        {existingReportId && (
          <TouchableOpacity
            style={[
              styles.deleteReportButton,
              isDeletingReport && styles.deleteReportButtonDisabled
            ]}
            onPress={confirmDeleteReport}
            disabled={isDeletingReport}
            activeOpacity={0.85}
          >
            {isDeletingReport ? (
              <ActivityIndicator color="white" size="small" />
            ) : (
              <>
                <IconSymbol name="trash.fill" size={18} color="white" />
                <ThemedText style={styles.deleteReportButtonText}>Delete Saved Report</ThemedText>
              </>
            )}
          </TouchableOpacity>
        )}

        {/* Privacy Notice */}
        <View style={styles.privacyCard}>
          <IconSymbol name="lock.shield.fill" size={20} color="#27ae60" />
          <ThemedText style={styles.privacyText}>
            <ThemedText style={styles.privacyBold}>100% Anonymous:</ThemedText> Your privacy is our priority. No personal data is collected or stored.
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
  },
  optional: {
    fontSize: 13,
    color: '#95a5a6',
    marginLeft: 6,
    fontStyle: 'italic',
  },
  loadingLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
  },
  loadingText: {
    marginLeft: 12,
    color: '#666',
    fontSize: 14,
  },
  locationFound: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    backgroundColor: '#e8f5e9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#c8e6c9',
  },
  locationText: {
    fontSize: 15,
    color: '#2e7d32',
    fontWeight: '500',
    flex: 1,
  },
  refreshLocation: {
    padding: 6,
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    padding: 14,
    borderRadius: 12,
    gap: 8,
  },
  locationButtonText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '600',
  },
  temperatureInput: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    backgroundColor: '#fafafa',
    color: '#2c3e50',
  },
  selectedSymptomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8f9fa',
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    borderLeftWidth: 4,
  },
  selectedSymptomCardEditing: {
    borderWidth: 1,
    borderColor: '#fde3a7',
    backgroundColor: '#fff9f0',
  },
  selectedSymptomLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  symptomEmoji: {
    fontSize: 32,
    marginRight: 12,
  },
  selectedSymptomInfo: {
    flex: 1,
  },
  selectedSymptomName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 4,
  },
  severityBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#e8f4f8',
  },
  severityBadgeText: {
    fontSize: 12,
    color: '#2980b9',
    fontWeight: '500',
  },
  selectedSymptomActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  editButton: {
    padding: 6,
    marginRight: 4,
  },
  removeButton: {
    padding: 6,
  },
  symptomsScroll: {
    marginBottom: 16,
  },
  symptomChip: {
    backgroundColor: '#f8f9fa',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 10,
    borderWidth: 2,
    borderColor: '#e0e0e0',
    alignItems: 'center',
    minWidth: 100,
  },
  symptomChipIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  symptomChipText: {
    fontSize: 13,
    color: '#2c3e50',
    fontWeight: '500',
    textAlign: 'center',
  },
  selectedChipText: {
    color: 'white',
    fontWeight: '600',
  },
  severitySection: {
    marginTop: 16,
  },
  severityLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 12,
  },
  severityRow: {
    flexDirection: 'row',
    gap: 10,
  },
  severityButton: {
    flex: 1,
    backgroundColor: '#f8f9fa',
    padding: 14,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#e0e0e0',
  },
  severityEmoji: {
    fontSize: 28,
    marginBottom: 6,
  },
  severityButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 2,
  },
  severityDesc: {
    fontSize: 10,
    color: '#7f8c8d',
    textAlign: 'center',
  },
  selectedSeverityText: {
    color: 'white',
  },
  notesSection: {
    marginTop: 16,
  },
  notesLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#2c3e50',
    marginBottom: 8,
  },
  notesInput: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    backgroundColor: '#fafafa',
    color: '#2c3e50',
    textAlignVertical: 'top',
    minHeight: 80,
  },
  addSymptomButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#27ae60',
    padding: 14,
    borderRadius: 12,
    marginTop: 16,
    gap: 8,
  },
  addSymptomButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    marginHorizontal: 16,
    padding: 18,
    borderRadius: 16,
    marginTop: 8,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#007AFF',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  submitButtonDisabled: {
    backgroundColor: '#bdc3c7',
    ...Platform.select({
      ios: {
        shadowOpacity: 0,
      },
      android: {
        elevation: 0,
      },
    }),
  },
  submitButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: '700',
  },
  deleteReportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#c0392b',
    marginHorizontal: 16,
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    gap: 8,
  },
  deleteReportButtonDisabled: {
    backgroundColor: '#a93226',
    opacity: 0.8,
  },
  deleteReportButtonText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '600',
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e8f8f5',
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    marginTop: 12,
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
  editingNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#fff6e5',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#ffe0b2',
  },
  editingNoticeText: {
    flex: 1,
    marginLeft: 10,
  },
  editingNoticeTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#c0392b',
    marginBottom: 2,
  },
  editingNoticeSubtitle: {
    fontSize: 12,
    color: '#8c6d1f',
    lineHeight: 16,
  },
  existingReportBanner: {
    backgroundColor: '#fffbea',
    borderRadius: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ffe58f',
  },
  bannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    gap: 6,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#b37a00',
  },
  bannerText: {
    fontSize: 13,
    color: '#8c6d1f',
    lineHeight: 18,
  },
  bannerTimestamp: {
    marginTop: 6,
    fontSize: 12,
    color: '#a67c00',
  },
  cancelEditButton: {
    marginTop: 10,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef4e6',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#fde3a7',
  },
  cancelEditButtonText: {
    marginLeft: 8,
    fontSize: 13,
    color: '#8c6d1f',
    fontWeight: '500',
  },
});
