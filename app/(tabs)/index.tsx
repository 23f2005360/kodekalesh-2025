import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  TouchableOpacity,
  Platform,
  TextInput,
  View,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import apiService, { Symptom, LocationData } from '@/utils/api';
import locationService from '@/utils/locationService';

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

  useEffect(() => {
    getCurrentLocation();
  }, []);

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
          setLocationName(`${geocoded.city || 'Unknown City'}, ${geocoded.state || 'Unknown State'}`);
          setLocation(prev => prev ? {
            ...prev,
            region: {
              city: geocoded.city,
              state: geocoded.state,
              country: geocoded.country
            }
          } : null);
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
      name: currentSymptom.toLowerCase().replace(/ /g, '_'),
      severity: severity as 'mild' | 'moderate' | 'severe',
      notes: notes.trim() || undefined,
    };

    setSelectedSymptoms([...selectedSymptoms, newSymptom]);
    setCurrentSymptom('');
    setSeverity('');
    setNotes('');
  };

  const removeSymptom = (index: number) => {
    const updated = [...selectedSymptoms];
    updated.splice(index, 1);
    setSelectedSymptoms(updated);
  };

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
    try {
      const reportData = {
        symptoms: selectedSymptoms,
        location,
        temperature: temperature ? parseFloat(temperature) : undefined,
      };

      const response = await apiService.reportSymptoms(reportData);

      if (response.status === 201) {
        Alert.alert(
          'Report Submitted',
          'Thank you for your anonymous symptom report. This helps track health trends in your community.',
          [
            {
              text: 'OK',
              onPress: () => {
                // Reset form
                setSelectedSymptoms([]);
                setTemperature('');
              }
            }
          ]
        );
      }
    } catch (error) {
      console.error('Error submitting report:', error);
      Alert.alert('Submission Failed', 'Unable to submit your report. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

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
              return (
                <View key={index} style={[styles.selectedSymptomCard, { borderLeftColor: severityData?.color || '#ccc' }]}>
                  <View style={styles.selectedSymptomLeft}>
                    <ThemedText style={styles.symptomEmoji}>{symptomData?.icon || '🔴'}</ThemedText>
                    <View style={styles.selectedSymptomInfo}>
                      <ThemedText style={styles.selectedSymptomName}>
                        {symptom.name.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                      </ThemedText>
                      <View style={styles.severityBadge}>
                        <ThemedText style={styles.severityBadgeText}>
                          {severityData?.emoji} {symptom.severity}
                        </ThemedText>
                      </View>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => removeSymptom(index)} style={styles.removeButton}>
                    <IconSymbol name="xmark.circle.fill" size={24} color="#e74c3c" />
                  </TouchableOpacity>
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
            <TouchableOpacity style={styles.addSymptomButton} onPress={addSymptom}>
              <IconSymbol name="plus.circle.fill" size={20} color="white" />
              <ThemedText style={styles.addSymptomButtonText}>Add This Symptom</ThemedText>
            </TouchableOpacity>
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
              <ThemedText style={styles.submitButtonText}>Submit Anonymous Report</ThemedText>
            </>
          )}
        </TouchableOpacity>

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
});
